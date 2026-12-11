import { createDb, type DbConnection } from "@movie-app/db";
import { Global, Inject, Module, type OnModuleDestroy } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";

export const DB_CONNECTION = Symbol("DB_CONNECTION");

@Global()
@Module({
  providers: [
    {
      provide: DB_CONNECTION,
      inject: [ConfigService],
      useFactory: (config: ConfigService): DbConnection => {
        const databaseUrl =
          config.get<string>("DATABASE_URL") ??
          "postgresql://postgres:postgres@127.0.0.1:54322/postgres";
        return createDb(databaseUrl);
      },
    },
  ],
  exports: [DB_CONNECTION],
})
export class DatabaseModule implements OnModuleDestroy {
  constructor(@Inject(DB_CONNECTION) private readonly connection: DbConnection) {}

  async onModuleDestroy(): Promise<void> {
    await this.connection.close();
  }
}
