import "reflect-metadata";
import { type DbConnection, eq, schema } from "@movie-app/db";
import { Logger, Module, NotFoundException } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import { NestFactory } from "@nestjs/core";
import { DEFAULT_REGION } from "../catalog/catalog.constants";
import { CatalogService } from "../catalog/catalog.service";
import { CatalogCoreModule } from "../catalog/catalog-core.module";
import { TmdbNotFoundError } from "../catalog/tmdb/tmdb.types";
import { DatabaseModule, DB_CONNECTION } from "../infrastructure/database/database.module";
import { RedisModule } from "../infrastructure/redis/redis.module";
import { CURATED_VIBES_MANIFEST } from "./curated-vibes.manifest";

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
class VibesSeedModule {}

async function seedCuratedVibes(): Promise<void> {
  const logger = new Logger("SeedVibesCli");
  const app = await NestFactory.createApplicationContext(VibesSeedModule, {
    logger: ["log", "warn", "error"],
  });

  try {
    const catalogService = app.get(CatalogService);
    const dbConn = app.get<DbConnection>(DB_CONNECTION);

    logger.log(`Seeding ${CURATED_VIBES_MANIFEST.length} curated vibe collections...`);

    let totalMoviesLinked = 0;

    for (const collection of CURATED_VIBES_MANIFEST) {
      const seenTmdbIds = new Set<number>();
      const resolvedItems: Array<{ movieId: string; rank: number; reason: string }> = [];

      for (const entry of collection.movies) {
        if (seenTmdbIds.has(entry.tmdbId)) {
          logger.warn(
            `[${collection.slug}] Skipping duplicate TMDB ID ${entry.tmdbId} in manifest.`,
          );
          continue;
        }
        seenTmdbIds.add(entry.tmdbId);

        try {
          const movie = await catalogService.getOrFetchMovieByTmdbId(entry.tmdbId, DEFAULT_REGION, {
            mode: "cli",
          });
          resolvedItems.push({
            movieId: movie.id,
            rank: resolvedItems.length + 1,
            reason: entry.reason,
          });
        } catch (error) {
          if (error instanceof NotFoundException || error instanceof TmdbNotFoundError) {
            logger.warn(
              `[${collection.slug}] TMDB ID ${entry.tmdbId} not found; skipping and repacking ranks.`,
            );
            continue;
          }
          throw error;
        }
      }

      if (resolvedItems.length === 0) {
        throw new Error(
          `Curated vibe "${collection.slug}" resolved zero movies; aborting seed to avoid empty collection.`,
        );
      }

      const now = new Date();
      await dbConn.db.transaction(async (tx) => {
        const [vibe] = await tx
          .insert(schema.curatedVibes)
          .values({
            slug: collection.slug,
            title: collection.title,
            description: collection.description,
            prompt: collection.prompt,
            isPublished: true,
            updatedAt: now,
          })
          .onConflictDoUpdate({
            target: schema.curatedVibes.slug,
            set: {
              title: collection.title,
              description: collection.description,
              prompt: collection.prompt,
              isPublished: true,
              updatedAt: now,
            },
          })
          .returning({ id: schema.curatedVibes.id });

        if (!vibe) {
          throw new Error(`Failed to upsert curated_vibes row for "${collection.slug}"`);
        }

        await tx
          .delete(schema.curatedVibeMovies)
          .where(eq(schema.curatedVibeMovies.curatedVibeId, vibe.id));

        await tx.insert(schema.curatedVibeMovies).values(
          resolvedItems.map((item) => ({
            curatedVibeId: vibe.id,
            movieId: item.movieId,
            rank: item.rank,
            reason: item.reason,
          })),
        );
      });

      totalMoviesLinked += resolvedItems.length;
      logger.log(
        `Upserted "${collection.slug}" (${collection.title}) with ${resolvedItems.length} films.`,
      );
    }

    logger.log(
      `Curated vibes seed complete: ${CURATED_VIBES_MANIFEST.length} collections, ${totalMoviesLinked} movie links.`,
    );
  } finally {
    await app.close();
  }
}

void seedCuratedVibes().catch((error: unknown) => {
  const logger = new Logger("SeedVibesCli");
  logger.error(
    `Curated vibes seed failed: ${error instanceof Error ? error.message : String(error)}`,
  );
  process.exit(1);
});
