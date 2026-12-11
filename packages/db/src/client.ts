import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres, { type Sql } from "postgres";
import * as schema from "./schema/index.js";

export type Database = PostgresJsDatabase<typeof schema>;

export interface DbConnection {
  db: Database;
  sqlClient: Sql;
  close: () => Promise<void>;
}

function isLocalDatabaseUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return (
      parsed.hostname === "localhost" ||
      parsed.hostname === "127.0.0.1" ||
      parsed.hostname === "::1"
    );
  } catch {
    return false;
  }
}

export function createDb(connectionString: string): DbConnection {
  const isLocal = isLocalDatabaseUrl(connectionString);

  // Supavisor Session Pooler (:5432, IPv4 safe, TLS) capped at max: 5 per process per Spec 0001.
  const sqlClient = postgres(connectionString, {
    max: 5,
    idle_timeout: 20,
    connect_timeout: 10,
    ssl: isLocal ? false : "require",
  });

  const db = drizzle(sqlClient, { schema });

  return {
    db,
    sqlClient,
    close: async () => {
      await sqlClient.end({ timeout: 5 });
    },
  };
}
