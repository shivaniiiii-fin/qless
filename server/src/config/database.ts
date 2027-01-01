import pg from 'pg';
import type { AppConfig } from './env.js';
import { isDatabaseUrlValid } from './env.js';

const { Pool } = pg;

export interface QueryResultLike<Row = Record<string, unknown>> {
  rows: Row[];
  rowCount: number | null;
}

export interface DbClient {
  query<Row = Record<string, unknown>>(
    text: string,
    values?: readonly unknown[],
  ): Promise<QueryResultLike<Row>>;
}

export interface DatabaseHandle extends DbClient {
  isConfigured(): boolean;
  ping(): Promise<boolean>;
  withTransaction<T>(fn: (client: DbClient) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}

export function createDatabase(config: AppConfig): DatabaseHandle {
  const configured = isDatabaseUrlValid(config.databaseUrl);

  const pool = configured
    ? new Pool({
        connectionString: config.databaseUrl!,
        ssl: config.pgSsl ? { rejectUnauthorized: true } : false,
        max: 10,
        idleTimeoutMillis: 30_000,
        connectionTimeoutMillis: 5_000,
      })
    : null;

  if (pool) {
    // Log only non-secret operational error messages.
    pool.on('error', (err) => {
      console.error('[db] unexpected idle client error:', err.message);
    });
  }

  function requirePool(): pg.Pool {
    if (!pool) {
      throw new Error(
        'PostgreSQL is not configured. Set DATABASE_URL in your local .env file.',
      );
    }
    return pool;
  }

  return {
    isConfigured(): boolean {
      return pool !== null;
    },

    async query<Row = Record<string, unknown>>(
      text: string,
      values?: readonly unknown[],
    ): Promise<QueryResultLike<Row>> {
      const activePool = requirePool();
      const result = await activePool.query<Row & pg.QueryResultRow>(
        text,
        values ? [...values] : undefined,
      );
      return { rows: result.rows, rowCount: result.rowCount };
    },

    async ping(): Promise<boolean> {
      if (!pool) {
        return false;
      }
      try {
        await pool.query('SELECT 1');
        return true;
      } catch {
        return false;
      }
    },

    async withTransaction<T>(fn: (client: DbClient) => Promise<T>): Promise<T> {
      const activePool = requirePool();
      const client = await activePool.connect();
      try {
        await client.query('BEGIN');
        const dbClient: DbClient = {
          async query<Row = Record<string, unknown>>(
            text: string,
            values?: readonly unknown[],
          ): Promise<QueryResultLike<Row>> {
            const result = await client.query<Row & pg.QueryResultRow>(
              text,
              values ? [...values] : undefined,
            );
            return { rows: result.rows, rowCount: result.rowCount };
          },
        };
        const output = await fn(dbClient);
        await client.query('COMMIT');
        return output;
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      } finally {
        client.release();
      }
    },

    async close(): Promise<void> {
      if (pool) {
        await pool.end();
      }
    },
  };
}
