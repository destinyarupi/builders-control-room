'use strict';

// User profile settings and the safety switch for outside service writes.
const config = require('./config');
const db = require('./db');
const { HttpError } = require('./http');

const PHOTO = /^data:image\/jpeg;base64,([A-Za-z0-9+/]+={0,2})$/;

const all = async () => Object.fromEntries((await db.query("SELECT key, value FROM settings WHERE key <> 'photo'")).rows.map((r) => [r.key, r.value]));
const get = async (key) => (await db.query('SELECT value FROM settings WHERE key = $1', [key])).rows[0]?.value || null;
const put = (key, value, client = db) => client.query(
  'INSERT INTO settings (key, value) VALUES ($1,$2) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, at = now()',
  [key, value]
);

// Off by default until the user switches it on in the dashboard.
async function serviceWritesEnabled() {
  return (await get('allow_service_writes')) === 'true';
}

async function show() {
  const [kept, { rows: [photoRow] }] = await Promise.all([
    all(),
    db.query("SELECT extract(epoch FROM at)::bigint::text AS at FROM settings WHERE key = 'photo'"),
  ]);
  return {
    name: kept.name || config.brand.ownerName,
    photo: photoRow ? photoRow.at : null,
    allow_service_writes: kept.allow_service_writes === 'true',
  };
}

function check(key, value) {
  if (key === 'allow_service_writes') {
    if (typeof value !== 'boolean') throw new HttpError(400, 'Send true or false');
    return value ? 'true' : 'false';
  }
  if (typeof value !== 'string') throw new HttpError(400, 'Send some text');
  const said = value.trim();
  if (key === 'photo') {
    if (!said) return '';
    const jpeg = Buffer.from((PHOTO.exec(said) || [])[1] || '', 'base64');
    if (jpeg.length < 100 || jpeg[0] !== 0xff || jpeg[1] !== 0xd8) throw new HttpError(400, 'That picture could not be read');
    if (jpeg.length > 200 * 1024) throw new HttpError(400, 'That picture is too large');
    return said;
  }
  if (key === 'name') {
    if (!said || said.length > 60) throw new HttpError(400, 'A name is 1 to 60 characters');
    return said;
  }
  throw new HttpError(404, 'Not found');
}

async function save(key, value) {
  const said = check(key, value);
  if (said) await put(key, said);
  else await db.query('DELETE FROM settings WHERE key = $1', [key]);
  return show();
}

async function photo() {
  const kept = PHOTO.exec(await get('photo') || '');
  if (!kept) throw new HttpError(404, 'Not found');
  return Buffer.from(kept[1], 'base64');
}

module.exports = { show, save, get, put, photo, serviceWritesEnabled };
