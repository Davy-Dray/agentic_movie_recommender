import "reflect-metadata";
import { Logger, Module } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import { NestFactory } from "@nestjs/core";
import { DatabaseModule } from "../infrastructure/database/database.module";
import { RedisModule } from "../infrastructure/redis/redis.module";
import { DEFAULT_REGION, MOVIE_FRESHNESS_MS } from "./catalog.constants";
import { CatalogRepository } from "./catalog.repository";
import { CatalogService } from "./catalog.service";
import { CatalogCoreModule } from "./catalog-core.module";
import { STARTER_DECK_TMDB_IDS } from "./starter-deck.manifest";
import { TmdbNotFoundError } from "./tmdb/tmdb.types";
import { TmdbClientService } from "./tmdb/tmdb-client.service";

const MAX_PAGES_PER_LIST = 15;
const TARGET_POPULAR_UNIQUE = 400;

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: [".env.local", ".env", "apps/api/.env"],
    }),
    DatabaseModule,
    RedisModule,
    CatalogCoreModule.register({ withQueue: false }),
  ],
})
class CatalogSeedModule {}

async function seedCatalog(): Promise<void> {
  const logger = new Logger("SeedCatalogCli");
  const app = await NestFactory.createApplicationContext(CatalogSeedModule, {
    logger: ["log", "warn", "error"],
  });

  try {
    const catalogService = app.get(CatalogService);
    const catalogRepo = app.get(CatalogRepository);
    const tmdbClient = app.get(TmdbClientService);

    logger.log("Step 1/4: Syncing TMDB movie genres...");
    const genres = await catalogService.syncGenres({ mode: "cli" });
    logger.log(`Synced ${genres.length} genres.`);

    const freshnessCutoff = new Date(Date.now() - MOVIE_FRESHNESS_MS);

    logger.log(
      `Step 2/4: Ensuring ${STARTER_DECK_TMDB_IDS.length} curated starter deck films are cached...`,
    );
    const freshStarterIds = await catalogRepo.findFreshTmdbIds(
      [...STARTER_DECK_TMDB_IDS],
      freshnessCutoff,
    );
    const validStarterDeckIds: number[] = [];

    for (const tmdbId of STARTER_DECK_TMDB_IDS) {
      if (freshStarterIds.has(tmdbId)) {
        validStarterDeckIds.push(tmdbId);
        continue;
      }
      try {
        await catalogService.getOrFetchMovieByTmdbId(tmdbId, DEFAULT_REGION, { mode: "cli" });
        validStarterDeckIds.push(tmdbId);
      } catch (error) {
        if (error instanceof TmdbNotFoundError) {
          logger.warn(`Skipping starter deck tmdbId=${tmdbId}: ${error.message}`);
          continue;
        }
        throw error;
      }
    }

    logger.log("Step 3/4: Reassigning starter_deck_rank atomically...");
    const assignedCount = await catalogRepo.reassignStarterDeckRanks(validStarterDeckIds);
    logger.log(`Assigned starter_deck_rank 1..${assignedCount}.`);

    logger.log(
      `Step 4/4: Discovering up to ${TARGET_POPULAR_UNIQUE} popular and top rated TMDB films...`,
    );
    const starterSet = new Set<number>(STARTER_DECK_TMDB_IDS);
    const candidateIds: number[] = [];
    const seen = new Set<number>(STARTER_DECK_TMDB_IDS);

    for (const listType of ["popular", "top_rated"] as const) {
      for (let page = 1; page <= MAX_PAGES_PER_LIST; page++) {
        if (candidateIds.length >= TARGET_POPULAR_UNIQUE) {
          break;
        }
        const pageData = await tmdbClient.fetchMovieListPage(listType, page, { mode: "cli" });
        for (const item of pageData.results ?? []) {
          if (item.adult === true || !item.poster_path) {
            continue;
          }
          if (!seen.has(item.id)) {
            seen.add(item.id);
            candidateIds.push(item.id);
            if (candidateIds.length >= TARGET_POPULAR_UNIQUE) {
              break;
            }
          }
        }
        if (page >= (pageData.total_pages ?? 0)) {
          break;
        }
      }
    }

    const freshPopularIds = await catalogRepo.findFreshTmdbIds(candidateIds, freshnessCutoff);
    const toFetch = candidateIds.filter((id) => !freshPopularIds.has(id) && !starterSet.has(id));
    logger.log(
      `Found ${candidateIds.length} popular/top rated candidates (${freshPopularIds.size} already fresh, fetching ${toFetch.length}).`,
    );

    let fetchedCount = 0;
    let skippedCount = 0;
    for (const tmdbId of toFetch) {
      try {
        await catalogService.getOrFetchMovieByTmdbId(tmdbId, DEFAULT_REGION, { mode: "cli" });
        fetchedCount += 1;
        if (fetchedCount % 50 === 0) {
          logger.log(`Seeded ${fetchedCount}/${toFetch.length} popular films...`);
        }
      } catch (error) {
        if (error instanceof TmdbNotFoundError) {
          skippedCount += 1;
          continue;
        }
        throw error;
      }
    }

    logger.log(
      `Catalog seed complete: ${genres.length} genres, ${assignedCount} starter deck films, ${fetchedCount} newly fetched popular films (${freshPopularIds.size} fresh skipped, ${skippedCount} excluded).`,
    );
  } finally {
    await app.close();
  }
}

seedCatalog().catch((error) => {
  console.error("Catalog seed failed:", error);
  process.exit(1);
});
