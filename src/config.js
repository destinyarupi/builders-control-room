'use strict';

const brandLoader = require('./brand');

const env = process.env;
const brand = brandLoader.load(env.SETTINGS_FILE);

function parseBool(value, fallback) {
  if (value === undefined || value === '') return fallback;
  return /^(1|true|yes|on)$/i.test(String(value).trim());
}

module.exports = {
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
