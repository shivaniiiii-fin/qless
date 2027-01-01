import { describe, expect, it } from 'vitest';
import {
  assertProductionSecrets,
  isDatabaseUrlValid,
  loadConfig,
} from '../src/config/env.js';
import { createDatabase, type DatabaseHandle } from '../src/config/database.js';
import { runMigrations } from '../src/db/migrate.js';

describe('database configuration and migrations', () => {
  it('accepts only postgres:// and postgresql:// URLs', () => {
    expect(isDatabaseUrlValid('postgresql://user:pass@localhost:5432/qless')).toBe(
      true,
    );
    expect(isDatabaseUrlValid('postgres://user:pass@host:5432/qless')).toBe(true);
    expect(isDatabaseUrlValid('mongodb://localhost:27017/qless')).toBe(false);
    expect(isDatabaseUrlValid('not-a-url')).toBe(false);
    expect(isDatabaseUrlValid(null)).toBe(false);
  });

  it('fails production secret assertions if DATABASE_URL or JWT_SECRET is missing', () => {
    const missingDb = loadConfig({
      NODE_ENV: 'production',
      JWT_SECRET: 'a'.repeat(40),
    });
    expect(() => assertProductionSecrets(missingDb)).toThrow(/DATABASE_URL/);

    const weakJwt = loadConfig({
      NODE_ENV: 'production',
      DATABASE_URL: 'postgresql://user:pass@localhost:5432/qless',
      JWT_SECRET: 'short-secret',
    });
    expect(() => assertProductionSecrets(weakJwt)).toThrow(/JWT_SECRET/);
  });

  it('reports unconfigured cleanly without connecting when DATABASE_URL is absent', async () => {
    const db = createDatabase(loadConfig({ NODE_ENV: 'test' }));
    expect(db.isConfigured()).toBe(false);
    expect(await db.ping()).toBe(false);
    await expect(db.query('SELECT 1')).rejects.toThrow(/DATABASE_URL/);
    await db.close();
  });

  it('runs SQL migrations reproducibly and skips already applied files', async () => {
    const appliedFiles = new Set<string>();
    const executedSql: string[] = [];

    const mockDb: DatabaseHandle = {
      isConfigured: () => true,
      ping: async () => true,
      close: async () => undefined,
      async query(text) {
        if (text.includes('SELECT filename FROM schema_migrations')) {
          return {
            rows: Array.from(appliedFiles).map((filename) => ({ filename })) as never,
            rowCount: appliedFiles.size,
          };
        }
        return { rows: [], rowCount: 0 };
      },
      async withTransaction(fn) {
        return fn({
          async query(text, values) {
            executedSql.push(text);
            if (text.includes('INSERT INTO schema_migrations') && values?.[0]) {
              appliedFiles.add(String(values[0]));
            }
            return { rows: [], rowCount: 1 };
          },
        });
      },
    };

    const firstRun = await runMigrations(mockDb);
    expect(firstRun.applied).toContain('001_initial_schema.sql');
    expect(firstRun.skipped).toEqual([]);
    expect(
      executedSql.some((sql) => sql.includes('CREATE TABLE IF NOT EXISTS doctor_clinics')),
    ).toBe(true);

    const secondRun = await runMigrations(mockDb);
    expect(secondRun.applied).toEqual([]);
    expect(secondRun.skipped).toContain('001_initial_schema.sql');
  });
});
