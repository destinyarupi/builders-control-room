// Gallery file storage: chunked uploads, magic-byte MIME detection, range streaming,
// 7-day soft delete bin, and signed 1-hour links for MCP clients.
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type { IncomingMessage, OutgoingHttpHeaders, ServerResponse } from 'http';
import { pipeline } from 'stream/promises';
import { Transform } from 'stream';
import config from './config';
import * as db from './db';
import * as auth from './auth';
import * as records from './records';
import type { RecordRow } from './records';
import { HttpError, isHttpError, sendJson } from './http';

const MAX_FILE = 500 * 1024 * 1024;
const MAX_THUMB = 1024 * 1024;
const KEEP_FREE = 512 * 1024 * 1024;
const UPLOAD_MS = 60 * 60 * 1000;
const LINK_MS = 60 * 60 * 1000;
const KEEP_DAYS = 7;

export interface GalleryRow extends RecordRow {
  title: string;
  origin: string;
  use_for: string | null;
  status: string;
  notes: string | null;
  mime: string;
  bytes: number;
  has_thumb: boolean;
  deleted_at: string | Date | null;
}

interface PendingUpload {
  size: number;
  fields: Record<string, unknown>;
  done: number;
  busy: boolean;
  until: number;
}

export const galleryDir = (): string => path.join(config.dataDir, 'gallery');
export const filePath = (id: number | string): string => path.join(galleryDir(), String(Number(id)));
export const thumbPath = (id: number | string): string => filePath(id) + '.thumb';

function typeOf(head: Buffer): string | null {
  if (head.length < 12) return null;
  const at = (start: number, end: number): string => head.toString('latin1', start, end);
  if (head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff) return 'image/jpeg';
  if (at(0, 8) === '\x89PNG\r\n\x1a\n') return 'image/png';
  if (at(0, 4) === 'RIFF' && at(8, 12) === 'WEBP') return 'image/webp';
  if (at(0, 4) === 'RIFF' && at(8, 12) === 'WAVE') return 'audio/wav';
  if (at(0, 4) === 'GIF8') return 'image/gif';
  if (at(0, 3) === 'ID3' || (head[0] === 0xff && (head[1] & 0xe0) === 0xe0)) return 'audio/mpeg';
  if (at(0, 4) === '\x1aE\xdf\xa3') return 'video/webm';
  if (at(4, 8) === 'ftyp') {
    const brand = at(8, 12);
    if (/^(hei|hev|mif1|msf1)/.test(brand)) {
      throw new HttpError(415, 'HEIC photos cannot be shown in browsers. Save as JPG first.');
    }
    if (brand.startsWith('avi')) return null;
    if (brand === 'M4A ' || brand === 'M4B ') return 'audio/mp4';
    return brand === 'qt  ' ? 'video/quicktime' : 'video/mp4';
  }
  return null;
}

function headOf(name: string): Buffer {
  const fd = fs.openSync(name, 'r');
  try {
    const head = Buffer.alloc(12);
    return head.subarray(0, fs.readSync(fd, head, 0, 12, 0));
  } finally {
    fs.closeSync(fd);
  }
}

function mp4HasOnlyAudio(target: string): boolean {
  const fd = fs.openSync(target, 'r');
  try {
    const fileSize = fs.fstatSync(fd).size;
    const hdr = Buffer.alloc(16);
    let offset = 0;
    for (let i = 0; i < 64 && offset + 8 <= fileSize; i++) {
      const n = fs.readSync(fd, hdr, 0, 16, offset);
      if (n < 8) break;
      let size = hdr.readUInt32BE(0);
      const type = hdr.toString('latin1', 4, 8);
      let headerLen = 8;
      if (size === 1) {
        if (n < 16) break;
        size = Number(hdr.readBigUInt64BE(8));
        headerLen = 16;
      } else if (size === 0) {
        size = fileSize - offset;
      }
      if (size < headerLen || offset + size > fileSize) break;
      if (type === 'moov') {
        const readLen = Math.min(size, 4 * 1024 * 1024);
        const moov = Buffer.alloc(readLen);
        fs.readSync(fd, moov, 0, readLen, offset);
        let hasVideo = false;
        let hasAudio = false;
        let pos = 0;
        while ((pos = moov.indexOf('hdlr', pos, 'latin1')) !== -1) {
          if (pos + 16 <= moov.length) {
            const handler = moov.toString('latin1', pos + 12, pos + 16);
            if (handler === 'vide') hasVideo = true;
            if (handler === 'soun') hasAudio = true;
          }
          pos += 4;
        }
        return hasAudio && !hasVideo;
      }
      offset += size;
    }
    return false;
  } finally {
    fs.closeSync(fd);
  }
}

function detectMime(target: string): string | null {
  const head = headOf(target);
  const mime = typeOf(head);
  if ((mime === 'video/mp4' || mime === 'video/quicktime') && mp4HasOnlyAudio(target)) return 'audio/mp4';
  return mime;
}

const uploads = new Map<string, PendingUpload>();

function drop(id: string): void {
  uploads.delete(id);
  fs.rmSync(path.join(galleryDir(), id + '.part'), { force: true });
}

export async function begin(size: unknown, details: Record<string, unknown>): Promise<string> {
  if (!config.dataDir) throw new HttpError(503, 'The server has no DATA_DIR configured to store files.');
  if (typeof size !== 'number' || !Number.isSafeInteger(size) || size < 1) {
    throw new HttpError(400, 'size must be the number of bytes');
  }
  if (size > MAX_FILE) throw new HttpError(413, 'Files can be up to 500 MB');
  const fields = records.check('gallery', details);
  const dir = galleryDir();
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  for (const [id, u] of uploads) if (u.until < Date.now()) drop(id);
  if (uploads.size >= 20) throw new HttpError(429, 'Too many uploads at once. Wait for some to finish.');
  if (fs.promises.statfs) {
    const disk = await fs.promises.statfs(dir);
    if (disk.bavail * disk.bsize - size < KEEP_FREE) throw new HttpError(507, 'The disk is nearly full. Delete some files first.');
  }
  const id = crypto.randomBytes(16).toString('hex');
  fs.writeFileSync(path.join(dir, id + '.part'), '', { mode: 0o600 });
  uploads.set(id, { size, fields, done: 0, busy: false, until: Date.now() + UPLOAD_MS });
  return id;
}

export async function receive(req: IncomingMessage, id: string, offset: number): Promise<RecordRow | null> {
  const u = uploads.get(id);
  if (!u) throw new HttpError(404, 'That upload has expired. Start again.');
  if (u.busy || offset !== u.done) throw new HttpError(409, 'That piece is out of order. Start again.');
  u.busy = true;
  const part = path.join(galleryDir(), id + '.part');
  let got = 0;
  const guard = new Transform({
    transform(chunk: Buffer, _enc, next) {
      got += chunk.length;
      next(u.done + got > u.size ? new HttpError(413, 'The file is larger than it said') : null, chunk);
    },
  });
  try {
    await pipeline(req, guard, fs.createWriteStream(part, { flags: 'r+', start: u.done }));
  } catch (err) {
    if (isHttpError(err)) drop(id);
    throw isHttpError(err) ? err : new HttpError(400, 'The upload was cut off');
  } finally {
    u.busy = false;
  }
  u.done += got;
  if (u.done < u.size) return null;
  try {
    const mime = detectMime(part);
    if (!mime) throw new HttpError(415, 'Only JPG, PNG, WebP, GIF, MP4, MOV, WebM, M4A, MP3 and WAV files work here');
    return await db.transaction(async (client) => {
      const row = await records.insert(client, 'gallery', { ...u.fields, mime, bytes: u.size }, 'added');
      fs.renameSync(part, filePath(row.id));
      return row;
    });
  } finally {
    drop(id);
  }
}

async function readJpeg(req: IncomingMessage, most: number): Promise<Buffer> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += buf.length;
    if (size > most) throw new HttpError(413, 'That preview is too large');
    chunks.push(buf);
  }
  const body = Buffer.concat(chunks);
  if (typeOf(body) !== 'image/jpeg') throw new HttpError(415, 'A preview must be a JPG');
  return body;
}

export async function saveThumb(req: IncomingMessage, id: number | string): Promise<void> {
  await rowOf(id);
  const body = await readJpeg(req, MAX_THUMB);
  await fs.promises.writeFile(thumbPath(id), body, { mode: 0o600 });
  await db.query('UPDATE gallery SET has_thumb = true WHERE id = $1', [id]);
}

async function rowOf(id: number | string): Promise<GalleryRow> {
  const { rows } = await db.query<GalleryRow>('SELECT * FROM gallery WHERE id = $1', [id]);
  if (!rows[0]) throw new HttpError(404, 'That file no longer exists');
  return rows[0];
}

export async function send(req: IncomingMessage, res: ServerResponse, id: number | string, small?: boolean): Promise<void> {
  const row = await rowOf(id);
  const name = small && row.has_thumb ? thumbPath(id) : filePath(id);
  let size: number;
  try {
    size = (await fs.promises.stat(name)).size;
  } catch {
    throw new HttpError(404, 'The file itself is missing from the server');
  }
  const headers: OutgoingHttpHeaders = {
    'Content-Type': small && row.has_thumb ? 'image/jpeg' : row.mime,
    'Cache-Control': 'private, max-age=86400',
    'Accept-Ranges': 'bytes',
    'Content-Disposition': 'inline',
  };
  const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
  let start = 0;
  let end = size - 1;
  if (range && (range[1] || range[2])) {
    start = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]));
    if (range[1] && range[2]) end = Math.min(end, Number(range[2]));
    if (start > end) {
      res.writeHead(416, { 'Content-Range': `bytes */${size}` });
      res.end();
      return;
    }
    headers['Content-Range'] = `bytes ${start}-${end}/${size}`;
  }
  res.writeHead(headers['Content-Range'] ? 206 : 200, { ...headers, 'Content-Length': end - start + 1 });
  if (req.method === 'HEAD') {
    res.end();
    return;
  }
  await pipeline(fs.createReadStream(name, { start, end }), res).catch((err: NodeJS.ErrnoException) => {
    if (err.code !== 'ERR_STREAM_PREMATURE_CLOSE') throw err;
  });
}

export async function setDeleted(id: number | string, deleted: boolean): Promise<GalleryRow> {
  return db.transaction(async (client) => {
    const { rows } = await client.query<GalleryRow>(
      `UPDATE gallery SET deleted_at = ${deleted ? 'COALESCE(deleted_at, now())' : 'NULL'}, updated_at = now() WHERE id = $1 RETURNING *`,
      [id],
    );
    if (!rows[0]) throw new HttpError(404, 'That file no longer exists');
    await records.logActivity(client, 'gallery', rows[0], deleted ? 'deleted, kept for 7 days' : 'brought back');
    return rows[0];
  });
}

export async function emptyBin(): Promise<void> {
  const { rows } = await db.query<{ id: number }>(
    'SELECT id FROM gallery WHERE deleted_at < now() - make_interval(days => $1)',
    [KEEP_DAYS],
  );
  for (const { id } of rows) {
    await records.remove('gallery', id);
    fs.rmSync(filePath(id), { force: true });
    fs.rmSync(thumbPath(id), { force: true });
  }
}

const signature = (what: string, until: string | number): string =>
  crypto
    .createHmac('sha256', config.sessionSecret + '\0' + config.password)
    .update(`media\0${what}\0${until}`)
    .digest('base64url');

export function downloadLink(id: number | string, until: number = Date.now() + LINK_MS): string {
  return `${config.publicUrl}/media/${id}/${until}/${signature('get' + id, until)}`;
}

const isSigned = (what: string, id: string | undefined, until: string | undefined, given: string | undefined): boolean =>
  /^\d{1,15}$/.test(id || '')
  && /^\d{1,15}$/.test(until || '')
  && auth.loginReady()
  && Number(until) > Date.now()
  && auth.safeEqual(given || '', signature(what + id, until as string));

export async function uploadLink(size: unknown, details: Record<string, unknown>): Promise<string> {
  return `${config.publicUrl}/media/upload/${await begin(size, details)}`;
}

export async function publicRoute(req: IncomingMessage, res: ServerResponse, url: URL): Promise<void> {
  const [, , a, b, c, extra] = url.pathname.split('/');
  if (a === 'upload' && req.method === 'PUT' && c === undefined && b) {
    const row = await receive(req, b, Number(url.searchParams.get('offset') || 0));
    sendJson(res, row ? 201 : 200, row || { received: true });
    return;
  }
  if (['GET', 'HEAD'].includes(req.method || '') && extra === undefined && a && isSigned('get', a, b, c)) {
    await send(req, res, a);
    return;
  }
  throw new HttpError(404, 'This link has expired');
}

export interface PreviewResult {
  row: GalleryRow;
  mime?: string;
  data?: string;
}

export async function preview(id: number | string): Promise<PreviewResult> {
  const row = await rowOf(id);
  const name = row.has_thumb ? thumbPath(id) : filePath(id);
  if (!row.has_thumb && (!row.mime.startsWith('image/') || row.bytes > MAX_THUMB * 3)) return { row };
  return { row, mime: row.has_thumb ? 'image/jpeg' : row.mime, data: (await fs.promises.readFile(name)).toString('base64') };
}
