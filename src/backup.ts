// Optional nightly Postgres dump saved to DATA_DIR/backups, keeping the last 30 days.
import { execFile } from 'child_process';
import fs from 'fs';
import path from 'path';
import { promisify } from 'util';
import config from './config';
import { errorMessage } from './http';

const run = promisify(execFile);
const HOUR = 3600 * 1000;
const KEEP_DAYS = 30;
const LATE_AFTER = 36 * HOUR;

const backupDir = (): string => path.join(config.dataDir, 'backups');
const enabled = (): boolean => Boolean(config.secureCookies && config.dataDir && config.databaseUrl);
let running = false;

function list(): string[] {
  const dir = backupDir();
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).filter((f) => /^\d{4}-\d{2}-\d{2}\.dump$/.test(f)).sort();
}

function newestAge(): number {
  const last = list().pop();
  return last ? Date.now() - fs.statSync(path.join(backupDir(), last)).mtimeMs : Infinity;
}

export async function backup(): Promise<string> {
  const dir = backupDir();
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const file = path.join(dir, new Date().toISOString().slice(0, 10) + '.dump');
  const partial = file + '.partial';
  const ssl: Record<string, string> = config.databaseCa
    ? { PGSSLMODE: 'verify-full', PGSSLROOTCERT: config.databaseCa }
    : {};
  await run(
    'pg_dump',
    ['--format=custom', '--schema=public', '--no-owner', '--no-privileges', '--file=' + partial, '--dbname=' + config.databaseUrl],
    { env: { ...process.env, ...ssl }, timeout: 10 * 60 * 1000 },
  );
  const { stdout } = await run('pg_restore', ['--list', partial]);
  if (!stdout.includes('TABLE DATA public leads')) throw new Error('the backup is missing the leads table');
  fs.renameSync(partial, file);
  for (const old of list().slice(0, -KEEP_DAYS)) fs.unlinkSync(path.join(dir, old));
  console.log('backup saved:', path.basename(file), fs.statSync(file).size, 'bytes');
  return file;
}

async function tick(): Promise<void> {
  try {
    if (newestAge() > 23 * HOUR) await backup();
  } catch (err) {
    console.error('backup failed, trying again in an hour:', errorMessage(err));
  }
}

export function start(): void {
  if (!enabled()) return;
  running = true;
  fs.mkdirSync(backupDir(), { recursive: true, mode: 0o700 });
  void tick();
  setInterval(() => { void tick(); }, HOUR).unref();
}

export function status(): 'off' | 'ok' | 'late' {
  if (!running || !enabled()) return 'off';
  return newestAge() < LATE_AFTER ? 'ok' : 'late';
}
