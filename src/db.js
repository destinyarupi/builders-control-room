'use strict';

const fs = require('fs');
const path = require('path');
const pg = require('pg');
const config = require('./config');

// Keep DATE columns as plain YYYY-MM-DD strings, and counts as numbers.
pg.types.setTypeParser(1082, (v) => v);
pg.types.setTypeParser(20, Number);

const pool = config.databaseUrl
  ? new pg.Pool({
      connectionString: config.databaseUrl,
      ssl: config.databaseCa ? { ca: fs.readFileSync(config.databaseCa, 'utf8') } : undefined,
      max: 5,
      connectionTimeoutMillis: 10000,
    })
  : null;

if (pool) pool.on('error', (err) => console.error('idle database connection failed:', err.message));

function query(text, params) {
  return pool.query(text, params);
}

async function transaction(fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

// Runs each file in /migrations once, in name order, all or nothing.
async function migrate() {
  const dir = path.join(__dirname, '..', 'migrations');
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.sql')).sort();
  await transaction(async (client) => {
    await client.query('SELECT pg_advisory_xact_lock(727275)');
    await client.query(
      'CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())'
    );
    const done = new Set((await client.query('SELECT name FROM schema_migrations')).rows.map((r) => r.name));
    for (const file of files) {
      if (done.has(file)) continue;
      await client.query(fs.readFileSync(path.join(dir, file), 'utf8'));
      await client.query('INSERT INTO schema_migrations (name) VALUES ($1)', [file]);
      console.log('migration applied:', file);
    }
  });
}

module.exports = { pool, query, transaction, migrate };
