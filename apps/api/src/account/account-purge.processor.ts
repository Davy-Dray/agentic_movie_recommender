import { type DbConnection, schema, sql } from "@movie-app/db";
import { InjectQueue, OnWorkerEvent, Processor, WorkerHost } from "@nestjs/bullmq";
import { Inject, Injectable, Logger, type OnModuleInit } from "@nestjs/common";
import type { Job, Queue } from "bullmq";
import type Redis from "ioredis";
import { PURGED_USER_KEY_PREFIX, PURGED_USER_TTL_SECONDS } from "../auth/auth.types";
import { AuditLoggerService } from "../common/audit/audit-logger.service";
import { reportTerminalWorkerFailure } from "../common/sentry/sentry.bootstrap";
import { DB_CONNECTION } from "../infrastructure/database/database.module";
import { REDIS_CACHE_CLIENT } from "../infrastructure/redis/redis.module";
import { SupabaseAdminService } from "../infrastructure/supabase/supabase-admin.service";

export const ACCOUNT_PURGE_QUEUE = "account-purge";
const SCAN_JOB_NAME = "scan-expired-accounts";
const PURGE_USER_JOB_NAME = "purge-user";
const SCAN_BATCH_LIMIT = 100;

interface PurgeUserJobData {
  userId: string;
}

@Injectable()
@Processor(ACCOUNT_PURGE_QUEUE)
export class AccountPurgeProcessor extends WorkerHost implements OnModuleInit {
  private readonly logger = new Logger(AccountPurgeProcessor.name);

  constructor(
    @InjectQueue(ACCOUNT_PURGE_QUEUE) private readonly queue: Queue,
    @Inject(DB_CONNECTION) private readonly dbConn: DbConnection,
    @Inject(REDIS_CACHE_CLIENT) private readonly redisCache: Redis,
    private readonly supabaseAdmin: SupabaseAdminService,
    private readonly auditLogger: AuditLoggerService,
  ) {
    super();
  }

  async onModuleInit(): Promise<void> {
    await this.queue.upsertJobScheduler(
      "daily-account-purge",
      {
        pattern: "0 3 * * *",
        tz: "UTC",
      },
      {
        name: SCAN_JOB_NAME,
        opts: {
          attempts: 3,
          backoff: { type: "exponential", delay: 60_000 },
        },
      },
    );
    this.logger.log("Registered daily UTC 03:00 account-purge scheduler");
  }

  async process(job: Job<PurgeUserJobData>): Promise<void> {
    if (job.name === SCAN_JOB_NAME) {
      await this.scanExpiredAccounts();
      return;
    }
    if (job.name === PURGE_USER_JOB_NAME) {
      await this.purgeUser(job.data.userId);
      return;
    }
    this.logger.warn(`Unknown job name on ${ACCOUNT_PURGE_QUEUE}: ${job.name}`);
  }

  async scanExpiredAccounts(): Promise<number> {
    const todayUtc = new Date().toISOString().slice(0, 10);
    let lastId: string | null = null;
    let totalEnqueued = 0;

    while (true) {
      const batch: { id: string }[] = await this.dbConn.db
        .select({ id: schema.users.id })
        .from(schema.users)
        .where(
          lastId
            ? sql`${schema.users.deletedAt} IS NOT NULL AND ${schema.users.purgeAfter} <= now() AND ${schema.users.id} > ${lastId}`
            : sql`${schema.users.deletedAt} IS NOT NULL AND ${schema.users.purgeAfter} <= now()`,
        )
        .orderBy(sql`${schema.users.id} ASC`)
        .limit(SCAN_BATCH_LIMIT);

      if (batch.length === 0) {
        break;
      }

      await this.queue.addBulk(
        batch.map((row) => ({
          name: PURGE_USER_JOB_NAME,
          data: { userId: row.id },
          opts: {
            jobId: `purge-${row.id}-${todayUtc}`,
            attempts: 5,
            backoff: { type: "exponential", delay: 30_000 },
          },
        })),
      );

      totalEnqueued += batch.length;
      lastId = batch[batch.length - 1]?.id ?? null;

      if (batch.length < SCAN_BATCH_LIMIT) {
        break;
      }
    }

    if (totalEnqueued > 0) {
      this.logger.log(`Enqueued ${totalEnqueued} expired accounts for permanent purge`);
    }

    return totalEnqueued;
  }

  /**
   * Purge order prevents accidental deletion and mid-flight JWT resurrection:
   * 1. Verify eligibility in Postgres (`deleted_at IS NOT NULL AND purge_after <= now()`).
   * 2. Delete Supabase auth.users first (idempotent on user_not_found/404).
   * 3. Write 15m Redis tombstone (> 10m JWT TTL) so ActiveUserGuard rejects any remaining JWT.
   * 4. Atomically delete public.users (cascading all 7 user-owned tables).
   */
  async purgeUser(userId: string): Promise<void> {
    const eligible = await this.dbConn.db
      .select({ id: schema.users.id })
      .from(schema.users)
      .where(
        sql`${schema.users.id} = ${userId} AND ${schema.users.deletedAt} IS NOT NULL AND ${schema.users.purgeAfter} <= now()`,
      )
      .limit(1);

    if (eligible.length === 0) {
      return;
    }

    await this.supabaseAdmin.deleteAuthUser(userId);

    await this.redisCache.set(
      `${PURGED_USER_KEY_PREFIX}${userId}`,
      "1",
      "EX",
      PURGED_USER_TTL_SECONDS,
    );

    const deleted = await this.dbConn.db
      .delete(schema.users)
      .where(
        sql`${schema.users.id} = ${userId} AND ${schema.users.deletedAt} IS NOT NULL AND ${schema.users.purgeAfter} <= now()`,
      )
      .returning({ id: schema.users.id });

    if (deleted.length > 0) {
      this.auditLogger.log({
        event: "user.purged",
        userId,
        ip: null,
        userAgent: null,
      });
    }
  }

  @OnWorkerEvent("failed")
  onFailed(job: Job | undefined, error: Error): void {
    reportTerminalWorkerFailure(job, error);
  }
}
