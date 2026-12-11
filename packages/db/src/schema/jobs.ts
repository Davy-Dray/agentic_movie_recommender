import { index, jsonb, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { backgroundJobStatusEnum, backgroundJobTypeEnum } from "./enums.js";
import type { BackgroundJobProgress, BackgroundJobResultSummary } from "./types.js";
import { users } from "./users.js";

export const backgroundJobs = pgTable(
  "background_jobs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    type: backgroundJobTypeEnum("type").notNull(),
    status: backgroundJobStatusEnum("status").notNull().default("queued"),
    bullmqJobId: text("bullmq_job_id"),
    progress: jsonb("progress").$type<BackgroundJobProgress>(),
    resultSummary: jsonb("result_summary").$type<BackgroundJobResultSummary>(),
    errorMessage: text("error_message"),
    startedAt: timestamp("started_at", { withTimezone: true }),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("background_jobs_user_id_type_created_at_idx").on(
      table.userId,
      table.type,
      table.createdAt.desc(),
    ),
  ],
).enableRLS();
