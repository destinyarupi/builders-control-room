import * as brandLoader from './brand';
import type { BrandConfig } from './brand';

const env = process.env;
const brand: BrandConfig = brandLoader.load(env.SETTINGS_FILE);

function parseBool(value: string | undefined, fallback: boolean): boolean {
  if (value === undefined || value === '') return fallback;
  return /^(1|true|yes|on)$/i.test(String(value).trim());
}

export interface AppConfig {
  port: number;
  databaseUrl: string;
  databaseCa: string;
  dataDir: string;
  password: string;
  sessionSecret: string;
  ingestKey: string;
  connectionsUrl: string;
  connectionsKey: string;
  publicUrl: string;
  timezone: string;
  secureCookies: boolean;
  minPasswordLength: number;
  brand: BrandConfig;
}

const config: AppConfig = {
  port: Number(env.PORT) || 3000,
  databaseUrl: env.DATABASE_URL || '',
  databaseCa: env.DATABASE_CA || '',
  dataDir: env.DATA_DIR || '',
  // No secret has a default. Set these in .env before starting.
  password: env.DASHBOARD_PASSWORD || '',
  sessionSecret: env.SESSION_SECRET || '',
  ingestKey: env.INGEST_KEY || '',
  connectionsUrl: (env.CONNECTIONS_URL || '').trim(),
  connectionsKey: env.CONNECTIONS_KEY || '',
  publicUrl: (env.PUBLIC_URL || 'http://localhost:3000').replace(/\/$/, ''),
  timezone: env.DASHBOARD_TIMEZONE || brand.timezone,
  secureCookies: parseBool(env.SECURE_COOKIES, false),
  minPasswordLength: 12,
  brand,
};

export default config;
