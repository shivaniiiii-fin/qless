import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadConfig, isDatabaseUrlValid } from '../config/env.js';
import { createDatabase, type DatabaseHandle } from '../config/database.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export interface MigrationResult {
  applied: string[];
  skipped: string[];
}

export async function runMigrations(
  db: DatabaseHandle,
  migrationsDir = path.resolve(__dirname, '../../migrations'),
): Promise<MigrationResult> {
  await db.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      filename TEXT PRIMARY KEY,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);

  const entries = await fs.readdir(migrationsDir);
  const sqlFiles = entries.filter((name) => name.endsWith('.sql')).sort();

  const existingResult = await db.query<{ filename: string }>(
    'SELECT filename FROM schema_migrations',
  );
  const alreadyApplied = new Set(existingResult.rows.map((row) => row.filename));

  const applied: string[] = [];
  const skipped: string[] = [];

  for (const filename of sqlFiles) {
    if (alreadyApplied.has(filename)) {
      skipped.push(filename);
      continue;
    }

    const sql = await fs.readFile(path.join(migrationsDir, filename), 'utf8');
    await db.withTransaction(async (client) => {
      await client.query(sql);
      await client.query(
        'INSERT INTO schema_migrations (filename) VALUES ($1)',
        [filename],
      );
    });
    applied.push(filename);
  }

  return { applied, skipped };
}

async function main(): Promise<void> {
  const config = loadConfig();
  if (!isDatabaseUrlValid(config.databaseUrl)) {
    console.error(
      '[migrate] DATABASE_URL is missing or invalid. Set a valid PostgreSQL connection string in your local .env file.',
    );
    process.exitCode = 1;
    return;
  }

  const db = createDatabase(config);
  try {
    const result = await runMigrations(db);
    console.log(
      `[migrate] complete — applied: ${result.applied.length}, skipped: ${result.skipped.length}`,
    );
    for (const file of result.applied) {
      console.log(`  + ${file}`);
    }
  } finally {
    await db.close();
  }
}

const isDirectExecution =
  process.argv[1] !== undefined &&
  path.resolve(process.argv[1]) === path.resolve(__filename);

if (isDirectExecution) {
  main().catch((err: unknown) => {
    console.error(
      '[migrate] failed:',
      err instanceof Error ? err.message : 'Unknown error',
    );
    process.exit(1);
  });
}
