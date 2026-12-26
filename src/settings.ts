// User profile settings and the safety switch for outside service writes.
import type { PoolClient, QueryResult } from 'pg';
import config from './config';
import * as db from './db';
import { HttpError } from './http';

const PHOTO = /^data:image\/jpeg;base64,([A-Za-z0-9+/]+={0,2})$/;

export interface SettingsView {
  name: string;
  photo: string | null;
  allow_service_writes: boolean;
}

interface Queryable {
  query: (text: string, params?: unknown[]) => Promise<QueryResult>;
}

const all = async (): Promise<Record<string, string>> => {
  const { rows } = await db.query<{ key: string; value: string }>(
    "SELECT key, value FROM settings WHERE key <> 'photo'",
  );
  return Object.fromEntries(rows.map((r) => [r.key, r.value]));
};

export const get = async (key: string): Promise<string | null> => {
  const { rows } = await db.query<{ value: string }>('SELECT value FROM settings WHERE key = $1', [key]);
  return rows[0]?.value || null;
};

export const put = (key: string, value: string, client: Queryable | PoolClient = db): Promise<QueryResult> =>
  client.query(
    'INSERT INTO settings (key, value) VALUES ($1,$2) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, at = now()',
    [key, value],
  );

// Off by default until the user switches it on in the dashboard.
export async function serviceWritesEnabled(): Promise<boolean> {
  return (await get('allow_service_writes')) === 'true';
}

export async function show(): Promise<SettingsView> {
  const [kept, { rows }] = await Promise.all([
    all(),
    db.query<{ at: string }>("SELECT extract(epoch FROM at)::bigint::text AS at FROM settings WHERE key = 'photo'"),
  ]);
  const photoRow = rows[0];
  return {
    name: kept.name || config.brand.ownerName,
    photo: photoRow ? photoRow.at : null,
    allow_service_writes: kept.allow_service_writes === 'true',
  };
}

function check(key: string, value: unknown): string {
  if (key === 'allow_service_writes') {
    if (typeof value !== 'boolean') throw new HttpError(400, 'Send true or false');
    return value ? 'true' : 'false';
  }
  if (typeof value !== 'string') throw new HttpError(400, 'Send some text');
  const said = value.trim();
  if (key === 'photo') {
    if (!said) return '';
    const jpeg = Buffer.from((PHOTO.exec(said) || [])[1] || '', 'base64');
    if (jpeg.length < 100 || jpeg[0] !== 0xff || jpeg[1] !== 0xd8) {
      throw new HttpError(400, 'That picture could not be read');
    }
    if (jpeg.length > 200 * 1024) throw new HttpError(400, 'That picture is too large');
    return said;
  }
  if (key === 'name') {
    if (!said || said.length > 60) throw new HttpError(400, 'A name is 1 to 60 characters');
    return said;
  }
  throw new HttpError(404, 'Not found');
}

export async function save(key: string, value: unknown): Promise<SettingsView> {
  const said = check(key, value);
  if (said) await put(key, said);
  else await db.query('DELETE FROM settings WHERE key = $1', [key]);
  return show();
}

export async function photo(): Promise<Buffer> {
  const kept = PHOTO.exec((await get('photo')) || '');
  if (!kept) throw new HttpError(404, 'Not found');
  return Buffer.from(kept[1], 'base64');
}
