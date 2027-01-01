import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { z } from 'zod';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load root .env first (for monorepo convenience), then server/.env if present.
dotenv.config({ path: path.resolve(__dirname, '../../../.env') });
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const envSchema = z.object({
  NODE_ENV: z
    .enum(['development', 'test', 'production'])
    .default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  DATABASE_URL: z.string().trim().optional(),
  JWT_SECRET: z.string().trim().optional(),
  JWT_EXPIRES_IN: z.string().trim().default('8h'),
  CLIENT_ORIGIN: z.string().trim().default('http://localhost:5173'),
  COOKIE_NAME: z.string().trim().min(1).default('qless_session'),
  COOKIE_SECURE: z
    .enum(['true', 'false'])
    .optional()
    .transform((value) => value === 'true'),
  PG_SSL: z
    .enum(['true', 'false'])
    .optional()
    .transform((value) => value === 'true'),
});

export interface AppConfig {
  nodeEnv: 'development' | 'test' | 'production';
  port: number;
  databaseUrl: string | null;
  jwtSecret: string | null;
  jwtExpiresIn: string;
  clientOrigins: string[];
  cookieName: string;
  cookieSecure: boolean;
  pgSsl: boolean;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const parsed = envSchema.parse(env);

  const clientOrigins = parsed.CLIENT_ORIGIN.split(',')
    .map((origin) => origin.trim().replace(/\/$/, ''))
    .filter((origin) => origin.length > 0);

  return {
    nodeEnv: parsed.NODE_ENV,
    port: parsed.PORT,
    databaseUrl:
      parsed.DATABASE_URL && parsed.DATABASE_URL.length > 0
        ? parsed.DATABASE_URL
        : null,
    jwtSecret:
      parsed.JWT_SECRET && parsed.JWT_SECRET.length > 0
        ? parsed.JWT_SECRET
        : null,
    jwtExpiresIn: parsed.JWT_EXPIRES_IN,
    clientOrigins,
    cookieName: parsed.COOKIE_NAME,
    cookieSecure: parsed.COOKIE_SECURE ?? parsed.NODE_ENV === 'production',
    pgSsl: parsed.PG_SSL ?? parsed.NODE_ENV === 'production',
  };
}

export function isDatabaseUrlValid(url: string | null): boolean {
  if (!url) {
    return false;
  }
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'postgres:' || parsed.protocol === 'postgresql:';
  } catch {
    return false;
  }
}

export function assertProductionSecrets(config: AppConfig): void {
  if (config.nodeEnv !== 'production') {
    return;
  }
  if (!config.jwtSecret || config.jwtSecret.length < 32) {
    throw new Error(
      'JWT_SECRET must be set to at least 32 characters in production',
    );
  }
  if (!isDatabaseUrlValid(config.databaseUrl)) {
    throw new Error(
      'DATABASE_URL must be a valid postgres:// or postgresql:// URL in production',
    );
  }
}
