CREATE TYPE "public"."background_job_status" AS ENUM('queued', 'running', 'completed', 'failed');--> statement-breakpoint
CREATE TYPE "public"."background_job_type" AS ENUM('letterboxd_import', 'recommendation_refresh');--> statement-breakpoint
CREATE TYPE "public"."share_target_type" AS ENUM('watchlist', 'vibe_search');--> statement-breakpoint
CREATE TYPE "public"."swipe_sentiment" AS ENUM('like', 'dislike', 'skip');--> statement-breakpoint
CREATE TYPE "public"."taste_signal_source" AS ENUM('swipe', 'letterboxd', 'manual');--> statement-breakpoint
CREATE TYPE "public"."user_movie_status" AS ENUM('watchlist', 'watched', 'dismissed');--> statement-breakpoint
CREATE TABLE "user_movies" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"movie_id" uuid NOT NULL,
	"status" "user_movie_status" NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "user_movies" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "user_taste_signals" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"movie_id" uuid NOT NULL,
	"source" "taste_signal_source" NOT NULL,
	"sentiment" "swipe_sentiment",
	"rating" numeric(2, 1),
	"watched_on" date,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_taste_signals_rating_step_check" CHECK ("user_taste_signals"."rating" IS NULL OR ("user_taste_signals"."rating" >= 0.5 AND "user_taste_signals"."rating" <= 5.0 AND mod("user_taste_signals"."rating" * 10, 5) = 0)),
	CONSTRAINT "user_taste_signals_source_fields_check" CHECK (("user_taste_signals"."source" = 'swipe' AND "user_taste_signals"."sentiment" IS NOT NULL AND "user_taste_signals"."rating" IS NULL) OR ("user_taste_signals"."source" IN ('letterboxd', 'manual') AND "user_taste_signals"."rating" IS NOT NULL AND "user_taste_signals"."sentiment" IS NULL))
);
--> statement-breakpoint
ALTER TABLE "user_taste_signals" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "background_jobs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"type" "background_job_type" NOT NULL,
	"status" "background_job_status" DEFAULT 'queued' NOT NULL,
	"bullmq_job_id" text,
	"progress" jsonb,
	"result_summary" jsonb,
	"error_message" text,
	"started_at" timestamp with time zone,
	"completed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "background_jobs" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "genres" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tmdb_id" integer NOT NULL,
	"name" text NOT NULL,
	"slug" text NOT NULL
);
--> statement-breakpoint
ALTER TABLE "genres" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "movie_availability" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"movie_id" uuid NOT NULL,
	"region" text NOT NULL,
	"tmdb_link" text,
	"providers" jsonb DEFAULT '{"flatrate":[],"rent":[],"buy":[],"free":[]}'::jsonb NOT NULL,
	"fetched_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "movie_availability_region_iso2_check" CHECK ("movie_availability"."region" ~ '^[A-Z]{2}$')
);
--> statement-breakpoint
ALTER TABLE "movie_availability" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "movie_embeddings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"movie_id" uuid NOT NULL,
	"model" text NOT NULL,
	"content_hash" text NOT NULL,
	"embedding" vector(768) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "movie_embeddings" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "movie_genres" (
	"movie_id" uuid NOT NULL,
	"genre_id" uuid NOT NULL,
	CONSTRAINT "movie_genres_pk" PRIMARY KEY("movie_id","genre_id")
);
--> statement-breakpoint
ALTER TABLE "movie_genres" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "movies" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tmdb_id" integer NOT NULL,
	"slug" text NOT NULL,
	"title" text NOT NULL,
	"original_title" text,
	"overview" text,
	"release_date" date,
	"release_year" smallint,
	"runtime_minutes" smallint,
	"poster_path" text,
	"backdrop_path" text,
	"original_language" text,
	"vote_average" numeric(3, 1),
	"vote_count" integer,
	"popularity" double precision,
	"credits" jsonb DEFAULT '{"directors":[],"cast":[]}'::jsonb NOT NULL,
	"starter_deck_rank" smallint,
	"tmdb_synced_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "movies_runtime_positive_check" CHECK ("movies"."runtime_minutes" IS NULL OR "movies"."runtime_minutes" > 0),
	CONSTRAINT "movies_starter_deck_rank_positive_check" CHECK ("movies"."starter_deck_rank" IS NULL OR "movies"."starter_deck_rank" > 0)
);
--> statement-breakpoint
ALTER TABLE "movies" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "user_recommendations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"movie_id" uuid NOT NULL,
	"rank" smallint NOT NULL,
	"reason" text NOT NULL,
	"model" text NOT NULL,
	"generated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_recommendations_rank_positive_check" CHECK ("user_recommendations"."rank" > 0)
);
--> statement-breakpoint
ALTER TABLE "user_recommendations" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY NOT NULL,
	"email" text NOT NULL,
	"display_name" text,
	"region" text DEFAULT 'US' NOT NULL,
	"onboarding_completed_at" timestamp with time zone,
	"deleted_at" timestamp with time zone,
	"purge_after" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "users_region_iso2_check" CHECK ("users"."region" ~ '^[A-Z]{2}$'),
	CONSTRAINT "users_soft_delete_pair_check" CHECK (("users"."deleted_at" IS NULL AND "users"."purge_after" IS NULL) OR ("users"."deleted_at" IS NOT NULL AND "users"."purge_after" IS NOT NULL AND "users"."purge_after" > "users"."deleted_at"))
);
--> statement-breakpoint
ALTER TABLE "users" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "curated_vibe_movies" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"curated_vibe_id" uuid NOT NULL,
	"movie_id" uuid NOT NULL,
	"rank" smallint NOT NULL,
	"reason" text NOT NULL,
	CONSTRAINT "curated_vibe_movies_rank_positive_check" CHECK ("curated_vibe_movies"."rank" > 0)
);
--> statement-breakpoint
ALTER TABLE "curated_vibe_movies" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "curated_vibes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"slug" text NOT NULL,
	"title" text NOT NULL,
	"description" text NOT NULL,
	"prompt" text NOT NULL,
	"is_published" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "curated_vibes" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "share_links" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"slug" text NOT NULL,
	"owner_user_id" uuid NOT NULL,
	"target_type" "share_target_type" NOT NULL,
	"vibe_search_id" uuid,
	"title" text,
	"revoked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "share_links_target_type_vibe_check" CHECK (("share_links"."target_type" = 'watchlist' AND "share_links"."vibe_search_id" IS NULL) OR ("share_links"."target_type" = 'vibe_search' AND "share_links"."vibe_search_id" IS NOT NULL))
);
--> statement-breakpoint
ALTER TABLE "share_links" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "vibe_search_results" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"vibe_search_id" uuid NOT NULL,
	"movie_id" uuid NOT NULL,
	"rank" smallint NOT NULL,
	"reason" text NOT NULL,
	"similarity_score" double precision,
	CONSTRAINT "vibe_search_results_rank_positive_check" CHECK ("vibe_search_results"."rank" > 0)
);
--> statement-breakpoint
ALTER TABLE "vibe_search_results" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "vibe_searches" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"prompt" text NOT NULL,
	"normalized_prompt" text NOT NULL,
	"model" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "vibe_searches_id_user_id_uq" UNIQUE("id","user_id")
);
--> statement-breakpoint
ALTER TABLE "vibe_searches" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "user_movies" ADD CONSTRAINT "user_movies_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_movies" ADD CONSTRAINT "user_movies_movie_id_movies_id_fk" FOREIGN KEY ("movie_id") REFERENCES "public"."movies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_taste_signals" ADD CONSTRAINT "user_taste_signals_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_taste_signals" ADD CONSTRAINT "user_taste_signals_movie_id_movies_id_fk" FOREIGN KEY ("movie_id") REFERENCES "public"."movies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "background_jobs" ADD CONSTRAINT "background_jobs_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "movie_availability" ADD CONSTRAINT "movie_availability_movie_id_movies_id_fk" FOREIGN KEY ("movie_id") REFERENCES "public"."movies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "movie_embeddings" ADD CONSTRAINT "movie_embeddings_movie_id_movies_id_fk" FOREIGN KEY ("movie_id") REFERENCES "public"."movies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "movie_genres" ADD CONSTRAINT "movie_genres_movie_id_movies_id_fk" FOREIGN KEY ("movie_id") REFERENCES "public"."movies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "movie_genres" ADD CONSTRAINT "movie_genres_genre_id_genres_id_fk" FOREIGN KEY ("genre_id") REFERENCES "public"."genres"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_recommendations" ADD CONSTRAINT "user_recommendations_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_recommendations" ADD CONSTRAINT "user_recommendations_movie_id_movies_id_fk" FOREIGN KEY ("movie_id") REFERENCES "public"."movies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "curated_vibe_movies" ADD CONSTRAINT "curated_vibe_movies_curated_vibe_id_curated_vibes_id_fk" FOREIGN KEY ("curated_vibe_id") REFERENCES "public"."curated_vibes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "curated_vibe_movies" ADD CONSTRAINT "curated_vibe_movies_movie_id_movies_id_fk" FOREIGN KEY ("movie_id") REFERENCES "public"."movies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "share_links" ADD CONSTRAINT "share_links_owner_user_id_users_id_fk" FOREIGN KEY ("owner_user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "share_links" ADD CONSTRAINT "share_links_vibe_search_owner_fk" FOREIGN KEY ("vibe_search_id","owner_user_id") REFERENCES "public"."vibe_searches"("id","user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vibe_search_results" ADD CONSTRAINT "vibe_search_results_vibe_search_id_vibe_searches_id_fk" FOREIGN KEY ("vibe_search_id") REFERENCES "public"."vibe_searches"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vibe_search_results" ADD CONSTRAINT "vibe_search_results_movie_id_movies_id_fk" FOREIGN KEY ("movie_id") REFERENCES "public"."movies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vibe_searches" ADD CONSTRAINT "vibe_searches_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "user_movies_user_id_movie_id_uidx" ON "user_movies" USING btree ("user_id","movie_id");--> statement-breakpoint
CREATE INDEX "user_movies_user_id_status_updated_at_idx" ON "user_movies" USING btree ("user_id","status","updated_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "user_movies_movie_id_idx" ON "user_movies" USING btree ("movie_id");--> statement-breakpoint
CREATE UNIQUE INDEX "user_taste_signals_user_id_movie_id_source_uidx" ON "user_taste_signals" USING btree ("user_id","movie_id","source");--> statement-breakpoint
CREATE INDEX "user_taste_signals_user_id_updated_at_idx" ON "user_taste_signals" USING btree ("user_id","updated_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "user_taste_signals_movie_id_idx" ON "user_taste_signals" USING btree ("movie_id");--> statement-breakpoint
CREATE INDEX "background_jobs_user_id_type_created_at_idx" ON "background_jobs" USING btree ("user_id","type","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE UNIQUE INDEX "genres_tmdb_id_uidx" ON "genres" USING btree ("tmdb_id");--> statement-breakpoint
CREATE UNIQUE INDEX "genres_slug_uidx" ON "genres" USING btree ("slug");--> statement-breakpoint
CREATE UNIQUE INDEX "movie_availability_movie_id_region_uidx" ON "movie_availability" USING btree ("movie_id","region");--> statement-breakpoint
CREATE INDEX "movie_availability_fetched_at_idx" ON "movie_availability" USING btree ("fetched_at");--> statement-breakpoint
CREATE UNIQUE INDEX "movie_embeddings_movie_id_model_uidx" ON "movie_embeddings" USING btree ("movie_id","model");--> statement-breakpoint
CREATE INDEX "movie_embeddings_embedding_hnsw_idx" ON "movie_embeddings" USING hnsw ("embedding" vector_cosine_ops);--> statement-breakpoint
CREATE INDEX "movie_genres_genre_id_movie_id_idx" ON "movie_genres" USING btree ("genre_id","movie_id");--> statement-breakpoint
CREATE UNIQUE INDEX "movies_tmdb_id_uidx" ON "movies" USING btree ("tmdb_id");--> statement-breakpoint
CREATE UNIQUE INDEX "movies_slug_uidx" ON "movies" USING btree ("slug");--> statement-breakpoint
CREATE INDEX "movies_release_year_idx" ON "movies" USING btree ("release_year");--> statement-breakpoint
CREATE INDEX "movies_tmdb_synced_at_idx" ON "movies" USING btree ("tmdb_synced_at");--> statement-breakpoint
CREATE UNIQUE INDEX "movies_starter_deck_rank_uidx" ON "movies" USING btree ("starter_deck_rank") WHERE "movies"."starter_deck_rank" IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "user_recommendations_user_id_movie_id_uidx" ON "user_recommendations" USING btree ("user_id","movie_id");--> statement-breakpoint
CREATE UNIQUE INDEX "user_recommendations_user_id_rank_uidx" ON "user_recommendations" USING btree ("user_id","rank");--> statement-breakpoint
CREATE INDEX "user_recommendations_movie_id_idx" ON "user_recommendations" USING btree ("movie_id");--> statement-breakpoint
CREATE INDEX "users_lower_email_idx" ON "users" USING btree (lower("email"));--> statement-breakpoint
CREATE INDEX "users_purge_after_idx" ON "users" USING btree ("purge_after") WHERE "users"."deleted_at" IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "curated_vibe_movies_curated_vibe_id_movie_id_uidx" ON "curated_vibe_movies" USING btree ("curated_vibe_id","movie_id");--> statement-breakpoint
CREATE UNIQUE INDEX "curated_vibe_movies_curated_vibe_id_rank_uidx" ON "curated_vibe_movies" USING btree ("curated_vibe_id","rank");--> statement-breakpoint
CREATE INDEX "curated_vibe_movies_movie_id_idx" ON "curated_vibe_movies" USING btree ("movie_id");--> statement-breakpoint
CREATE UNIQUE INDEX "curated_vibes_slug_uidx" ON "curated_vibes" USING btree ("slug");--> statement-breakpoint
CREATE INDEX "curated_vibes_published_slug_idx" ON "curated_vibes" USING btree ("slug") WHERE "curated_vibes"."is_published" = true;--> statement-breakpoint
CREATE UNIQUE INDEX "share_links_slug_uidx" ON "share_links" USING btree ("slug");--> statement-breakpoint
CREATE INDEX "share_links_owner_user_id_created_at_idx" ON "share_links" USING btree ("owner_user_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "share_links_vibe_search_id_idx" ON "share_links" USING btree ("vibe_search_id");--> statement-breakpoint
CREATE UNIQUE INDEX "vibe_search_results_vibe_search_id_movie_id_uidx" ON "vibe_search_results" USING btree ("vibe_search_id","movie_id");--> statement-breakpoint
CREATE UNIQUE INDEX "vibe_search_results_vibe_search_id_rank_uidx" ON "vibe_search_results" USING btree ("vibe_search_id","rank");--> statement-breakpoint
CREATE INDEX "vibe_search_results_movie_id_idx" ON "vibe_search_results" USING btree ("movie_id");--> statement-breakpoint
CREATE INDEX "vibe_searches_user_id_created_at_idx" ON "vibe_searches" USING btree ("user_id","created_at" DESC NULLS LAST);