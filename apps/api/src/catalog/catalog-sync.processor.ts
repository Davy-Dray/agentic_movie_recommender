import { InjectQueue, OnWorkerEvent, Processor, WorkerHost } from "@nestjs/bullmq";
import { Injectable, Logger, type OnModuleInit } from "@nestjs/common";
import { type Job, type Queue, UnrecoverableError } from "bullmq";
import { reportTerminalWorkerFailure } from "../common/sentry/sentry.bootstrap";
import {
  CATALOG_SYNC_QUEUE,
  DEFAULT_REGION,
  REFRESH_MOVIE_JOB,
  SEED_POPULAR_CATALOG_JOB,
  SYNC_GENRES_JOB,
} from "./catalog.constants";
import { CatalogService, type RefreshMovieJobData } from "./catalog.service";
import { STARTER_DECK_TMDB_IDS } from "./starter-deck.manifest";
import { TmdbNotFoundError, TmdbUnavailableError } from "./tmdb/tmdb.types";
import { TmdbClientService } from "./tmdb/tmdb-client.service";
import { TmdbRateLimiterService } from "./tmdb/tmdb-rate-limiter.service";

const WEEKLY_SEED_PAGES_PER_LIST = 15;
const WEEKLY_SEED_MAX_POPULAR = 400;

@Injectable()
@Processor(CATALOG_SYNC_QUEUE)
export class CatalogSyncProcessor extends WorkerHost implements OnModuleInit {
  private readonly logger = new Logger(CatalogSyncProcessor.name);

  constructor(
    @InjectQueue(CATALOG_SYNC_QUEUE) private readonly queue: Queue,
    private readonly catalogService: CatalogService,
    private readonly tmdbClient: TmdbClientService,
    private readonly rateLimiter: TmdbRateLimiterService,
  ) {
    super();
  }

  async onModuleInit(): Promise<void> {
    await this.queue.upsertJobScheduler(
      "weekly-catalog-sync",
      {
        pattern: "0 4 * * 0",
        tz: "UTC",
      },
      {
        name: SEED_POPULAR_CATALOG_JOB,
        opts: {
          attempts: 3,
          backoff: { type: "exponential", delay: 60_000 },
        },
      },
    );
    this.logger.log("Registered weekly Sunday UTC 04:00 catalog-sync scheduler");
  }

  async process(job: Job<RefreshMovieJobData | Record<string, never>>): Promise<void> {
    if (job.name === SYNC_GENRES_JOB) {
      await this.handleSyncGenres(job);
      return;
    }
    if (job.name === REFRESH_MOVIE_JOB) {
      await this.handleRefreshMovie(job as Job<RefreshMovieJobData>);
      return;
    }
    if (job.name === SEED_POPULAR_CATALOG_JOB) {
      await this.handleWeeklySeedFanOut(job);
      return;
    }
    this.logger.warn(`Unknown job name on ${CATALOG_SYNC_QUEUE}: ${job.name}`);
  }

  private async handleSyncGenres(job: Job): Promise<void> {
    try {
      const genres = await this.catalogService.syncGenres({ mode: "worker" });
      this.logger.log(`Synced ${genres.length} TMDB genres`);
    } catch (error) {
      await this.handleWorkerTmdbError(job, error);
    }
  }

  private async handleRefreshMovie(job: Job<RefreshMovieJobData>): Promise<void> {
    const { tmdbId, region } = job.data;
    try {
      await this.catalogService.getOrFetchMovieByTmdbId(tmdbId, region || DEFAULT_REGION, {
        mode: "worker",
      });
    } catch (error) {
      await this.handleWorkerTmdbError(job, error);
    }
  }

  private async handleWeeklySeedFanOut(job: Job): Promise<void> {
    try {
      await this.catalogService.syncGenres({ mode: "worker" });

      const tmdbIds = new Set<number>(STARTER_DECK_TMDB_IDS);

      for (const listType of ["popular", "top_rated"] as const) {
        for (let page = 1; page <= WEEKLY_SEED_PAGES_PER_LIST; page++) {
          if (tmdbIds.size >= STARTER_DECK_TMDB_IDS.length + WEEKLY_SEED_MAX_POPULAR) {
            break;
          }
          const pageData = await this.tmdbClient.fetchMovieListPage(listType, page, {
            mode: "worker",
          });
          for (const item of pageData.results ?? []) {
            if (item.adult === true || !item.poster_path) {
              continue;
            }
            tmdbIds.add(item.id);
            if (tmdbIds.size >= STARTER_DECK_TMDB_IDS.length + WEEKLY_SEED_MAX_POPULAR) {
              break;
            }
          }
          if (page >= (pageData.total_pages ?? 0)) {
            break;
          }
        }
      }

      const idList = [...tmdbIds];
      const batchSize = 100;
      for (let i = 0; i < idList.length; i += batchSize) {
        const chunk = idList.slice(i, i + batchSize);
        await this.queue.addBulk(
          chunk.map((tmdbId) => ({
            name: REFRESH_MOVIE_JOB,
            data: { tmdbId, region: DEFAULT_REGION },
            opts: {
              jobId: `${REFRESH_MOVIE_JOB}-${tmdbId}-${DEFAULT_REGION}`,
              removeOnComplete: true,
              removeOnFail: true,
              attempts: 3,
              backoff: { type: "exponential", delay: 2_000 },
            },
          })),
        );
      }

      this.logger.log(`Weekly catalog sync fanned out ${idList.length} movie refresh jobs`);
    } catch (error) {
      await this.handleWorkerTmdbError(job, error);
    }
  }

  private async handleWorkerTmdbError(job: Job, error: unknown): Promise<never> {
    if (error instanceof TmdbNotFoundError) {
      throw new UnrecoverableError(error.message);
    }

    if (error instanceof TmdbUnavailableError) {
      if (!error.retryable) {
        if (error.statusCode === 401 || error.statusCode === 403 || error.statusCode === 503) {
          await this.rateLimiter.tripCircuit(error.message);
        }
        throw new UnrecoverableError(error.message);
      }

      const maxAttempts = job.opts.attempts ?? 1;
      if (job.attemptsMade + 1 >= maxAttempts) {
        await this.rateLimiter.tripCircuit(error.message);
      }
      throw error;
    }

    throw error;
  }

  @OnWorkerEvent("failed")
  onFailed(job: Job | undefined, error: Error): void {
    reportTerminalWorkerFailure(job, error, {
      ignoredErrorNames: [TmdbNotFoundError.name],
    });
  }
}
