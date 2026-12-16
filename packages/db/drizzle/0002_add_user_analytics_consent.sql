ALTER TABLE "users" ADD COLUMN "analytics_consent" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "analytics_consent_updated_at" timestamp with time zone;