'use strict';

// Optional nightly Postgres dump saved to DATA_DIR/backups, keeping the last 30 days.
const { execFile } = require('child_process');
const fs = require('fs');
const path = require('path');
const { promisify } = require('util');
const config = require('./config');

const run = promisify(execFile);
const HOUR = 3600 * 1000;
const KEEP_DAYS = 30;
const LATE_AFTER = 36 * HOUR;

const backupDir = () => path.join(config.dataDir, 'backups');
const enabled = () => Boolean(config.secureCookies && config.dataDir && config.databaseUrl);
let running = false;

function list() {
  const dir = backupDir();
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).filter((f) => /^\d{4}-\d{2}-\d{2}\.dump$/.test(f)).sort();
}

function newestAge() {
  const last = list().pop();
  return last ? Date.now() - fs.statSync(path.join(backupDir(), last)).mtimeMs : Infinity;
}

async function backup() {
  const dir = backupDir();
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const file = path.join(dir, new Date().toISOString().slice(0, 10) + '.dump');
  const partial = file + '.partial';
  const ssl = config.databaseCa ? { PGSSLMODE: 'verify-full', PGSSLROOTCERT: config.databaseCa } : {};
  await run('pg_dump', ['--format=custom', '--schema=public', '--no-owner', '--no-privileges', '--file=' + partial, '--dbname=' + config.databaseUrl], {
    env: { ...process.env, ...ssl }, timeout: 10 * 60 * 1000,
  });
  const { stdout } = await run('pg_restore', ['--list', partial]);
  if (!stdout.includes('TABLE DATA public leads')) throw new Error('the backup is missing the leads table');
  fs.renameSync(partial, file);
  for (const old of list().slice(0, -KEEP_DAYS)) fs.unlinkSync(path.join(dir, old));
  console.log('backup saved:', path.basename(file), fs.statSync(file).size, 'bytes');
  return file;
}

async function tick() {
  try {
    if (newestAge() > 23 * HOUR) await backup();
  } catch (err) {
    console.error('backup failed, trying again in an hour:', err.message);
  }
}

function start() {
  if (!enabled()) return;
  running = true;
  fs.mkdirSync(backupDir(), { recursive: true, mode: 0o700 });
  tick();
  setInterval(tick, HOUR).unref();
}

function status() {
  if (!running || !enabled()) return 'off';
  return newestAge() < LATE_AFTER ? 'ok' : 'late';
}

module.exports = { start, status, backup };
