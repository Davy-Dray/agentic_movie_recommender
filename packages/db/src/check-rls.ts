import postgres from "postgres";

const DEFAULT_LOCAL_URL = "postgresql://postgres:postgres@127.0.0.1:54322/postgres";
const EXPECTED_MIN_TABLES = 15;

interface TableRlsRow {
  table_name: string;
  relrowsecurity: boolean;
}

interface PolicyRow {
  tablename: string;
  policyname: string;
}

interface UnindexedFkRow {
  table_name: string;
  constraint_name: string;
  column_name: string;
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

async function main(): Promise<void> {
  const connectionString = process.env.DATABASE_URL ?? DEFAULT_LOCAL_URL;
  const sql = postgres(connectionString, {
    max: 1,
    connect_timeout: 10,
    ssl: isLocalDatabaseUrl(connectionString) ? false : "require",
  });

  try {
    const tables = await sql<TableRlsRow[]>`
      SELECT c.relname AS table_name, c.relrowsecurity
      FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public'
        AND c.relkind IN ('r', 'p')
      ORDER BY c.relname
    `;

    const failures: string[] = [];

    if (tables.length < EXPECTED_MIN_TABLES) {
      failures.push(
        `Expected at least ${EXPECTED_MIN_TABLES} tables in public schema, found ${tables.length}.`,
      );
    }

    const rlsDisabled = tables.filter((row) => !row.relrowsecurity);
    if (rlsDisabled.length > 0) {
      failures.push(
        `RLS disabled on public tables: ${rlsDisabled.map((r) => r.table_name).join(", ")}`,
      );
    }

    const policies = await sql<PolicyRow[]>`
      SELECT tablename, policyname
      FROM pg_policies
      WHERE schemaname = 'public'
      ORDER BY tablename, policyname
    `;
    if (policies.length > 0) {
      failures.push(
        `Unexpected PostgREST policies on public tables: ${policies
          .map((p) => `${p.tablename}.${p.policyname}`)
          .join(", ")}`,
      );
    }

    const unindexedFks = await sql<UnindexedFkRow[]>`
      SELECT
        c.conrelid::regclass::text AS table_name,
        c.conname AS constraint_name,
        a.attname AS column_name
      FROM pg_constraint c
      JOIN pg_namespace n ON n.oid = c.connamespace
      CROSS JOIN LATERAL unnest(c.conkey) AS fk_col(attnum)
      JOIN pg_attribute a
        ON a.attrelid = c.conrelid
       AND a.attnum = fk_col.attnum
      WHERE n.nspname = 'public'
        AND c.contype = 'f'
        AND NOT EXISTS (
          SELECT 1
          FROM pg_index i
          WHERE i.indrelid = c.conrelid
            AND i.indisvalid
            AND i.indpred IS NULL
            AND i.indkey[0] = fk_col.attnum
        )
      ORDER BY table_name, constraint_name, column_name
    `;
    if (unindexedFks.length > 0) {
      failures.push(
        `Unindexed foreign key columns: ${unindexedFks
          .map((fk) => `${fk.table_name}.${fk.column_name} (${fk.constraint_name})`)
          .join(", ")}`,
      );
    }

    if (failures.length > 0) {
      for (const failure of failures) {
        console.error(`[check:rls] FAIL: ${failure}`);
      }
      process.exitCode = 1;
      return;
    }

    console.log(
      `[check:rls] PASS: ${tables.length} public tables verified (RLS enabled, 0 PostgREST policies, 0 unindexed FK columns).`,
    );
  } finally {
    await sql.end({ timeout: 5 });
  }
}

await main();
