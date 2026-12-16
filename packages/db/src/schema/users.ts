import { sql } from "drizzle-orm";
import { boolean, check, index, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";

export const users = pgTable(
  "users",
  {
    id: uuid("id").primaryKey(),
    email: text("email").notNull(),
    displayName: text("display_name"),
    region: text("region").notNull().default("US"),
    onboardingCompletedAt: timestamp("onboarding_completed_at", { withTimezone: true }),
    analyticsConsent: boolean("analytics_consent").notNull().default(false),
    analyticsConsentUpdatedAt: timestamp("analytics_consent_updated_at", { withTimezone: true }),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
    purgeAfter: timestamp("purge_after", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check("users_region_iso2_check", sql`${table.region} ~ '^[A-Z]{2}$'`),
    check(
      "users_soft_delete_pair_check",
      sql`(${table.deletedAt} IS NULL AND ${table.purgeAfter} IS NULL) OR (${table.deletedAt} IS NOT NULL AND ${table.purgeAfter} IS NOT NULL AND ${table.purgeAfter} > ${table.deletedAt})`,
    ),
    index("users_lower_email_idx").on(sql`lower(${table.email})`),
    index("users_purge_after_idx").on(table.purgeAfter).where(sql`${table.deletedAt} IS NOT NULL`),
  ],
).enableRLS();
