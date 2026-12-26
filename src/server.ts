import fs from 'fs';
import http from 'http';
import type { IncomingMessage, Server, ServerResponse } from 'http';
import type { AddressInfo } from 'net';
import path from 'path';
import * as brand from './brand';
import config from './config';
import * as db from './db';
import * as auth from './auth';
import * as records from './records';
import type { CollectionName } from './records';
import * as reports from './reports';
import * as ingest from './ingest';
import * as backup from './backup';
import * as oauth from './oauth';
import * as mcp from './mcp';
import * as media from './media';
import * as personal from './personal';
import * as connections from './connections';
import * as settings from './settings';
import { HttpError, errorMessage, isHttpError, readJson, readObject, sendJson } from './http';

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
};

interface StaticFile {
  body: Buffer;
  type: string;
}

function loadStaticFiles(): Map<string, StaticFile> {
  const map = new Map<string, StaticFile>();
  // Static assets live in /public; compiled browser scripts live in /dist/public.
  const dirs = [
    path.join(__dirname, '..', '..', 'public'),
    path.join(__dirname, '..', 'public'),
  ];
  for (const dir of dirs) {
    if (!fs.existsSync(dir)) continue;
    for (const name of fs.readdirSync(dir)) {
      const mime = TYPES[path.extname(name)];
      if (!mime) continue;
      map.set('/' + name, { body: fs.readFileSync(path.join(dir, name)), type: mime });
    }
  }
  return map;
}

const files = loadStaticFiles();

const SECURITY_HEADERS: Record<string, string> = {
  'Content-Security-Policy':
    "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' blob: https:; media-src 'self' blob:; font-src 'self'; connect-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'X-Robots-Tag': 'noindex, nofollow',
};

function sendFile(res: ServerResponse, name: string): void {
  const file = files.get(name);
  if (!file) throw new HttpError(404, 'Not found');
  res.writeHead(200, { 'Content-Type': file.type, 'Cache-Control': 'no-cache' });
  res.end(file.body);
}

async function health(res: ServerResponse): Promise<void> {
  let database: 'ok' | 'error' | 'not_configured' = 'not_configured';
  if (db.pool) {
    try {
      await db.query('SELECT 1');
      database = 'ok';
    } catch (err) {
      console.error('health check: database failed:', errorMessage(err));
      database = 'error';
    }
  }
  const login = auth.loginReady() ? 'ok' : 'not_configured';
  const backups = backup.status();
  sendJson(res, database === 'error' ? 503 : 200, {
    ok: database === 'ok' && login === 'ok',
    service: 'builders-control-room',
    database,
    login,
    backups,
  });
}

async function login(req: IncomingMessage, res: ServerResponse): Promise<void> {
  if (!auth.loginReady()) {
    throw new HttpError(503, 'Sign-in is not configured. Set DASHBOARD_PASSWORD (12+ chars) and SESSION_SECRET (32+ chars) in .env.');
  }
  if (auth.tooManyFailures(req)) throw new HttpError(429, 'Too many tries. Wait 15 minutes.');
  const { password } = await readObject(req);
  if (!auth.checkPassword(req, password)) throw new HttpError(401, 'That password is not right.');
  sendJson(res, 200, { ok: true }, { 'Set-Cookie': auth.newSession() });
}

function requireDatabase(): void {
  if (!db.pool) throw new HttpError(503, 'The database is not connected yet.');
}

async function ingestRoute(req: IncomingMessage, res: ServerResponse, what: string | undefined): Promise<void> {
  if (!auth.hasIngestKey(req)) throw new HttpError(401, 'Missing or wrong key');
  if (what === 'today' && req.method === 'GET') {
    requireDatabase();
    sendJson(res, 200, await personal.today());
    return;
  }
  const handlers: Record<string, (body: unknown) => Promise<unknown>> = {
    reminded: personal.reminded,
    leads: ingest.leads,
  };
  const run = what && Object.hasOwn(handlers, what) ? handlers[what] : null;
  if (!run) throw new HttpError(404, 'Not found');
  if (req.method !== 'POST') throw new HttpError(405, 'Use POST');
  requireDatabase();
  sendJson(res, 200, await run(await readJson(req)));
}

async function settingsRoute(
  req: IncomingMessage,
  res: ServerResponse,
  key: string | undefined,
  extra: string | undefined,
): Promise<void> {
  if (extra !== undefined) throw new HttpError(404, 'Not found');
  if (req.method === 'GET' && !key) {
    sendJson(res, 200, await settings.show());
    return;
  }
  if (req.method === 'GET' && key === 'photo') {
    const data = await settings.photo();
    res.writeHead(200, { 'Content-Type': 'image/jpeg', 'Content-Length': data.length, 'Cache-Control': 'private, max-age=86400' });
    res.end(data);
    return;
  }
  if (req.method !== 'PATCH' || !key) throw new HttpError(404, 'Not found');
  const { value } = await readObject(req);
  sendJson(res, 200, await settings.save(key, value));
}

async function galleryRoute(
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
  id: string,
  extra: string | undefined,
): Promise<void> {
  if (id === 'upload' && !extra && req.method === 'POST') {
    const { size, ...details } = await readObject(req);
    sendJson(res, 201, { upload: await media.begin(size, details) });
    return;
  }
  if (id === 'upload' && extra && req.method === 'PUT') {
    sendJson(res, 200, (await media.receive(req, extra, Number(url.searchParams.get('offset') || 0))) || {});
    return;
  }
  if (/^\d{1,15}$/.test(id)) {
    if (extra === 'thumb' && req.method === 'PUT') {
      await media.saveThumb(req, id);
      sendJson(res, 200, { ok: true });
      return;
    }
    if (extra === 'restore' && req.method === 'POST') {
      sendJson(res, 200, await media.setDeleted(id, false));
      return;
    }
    if ((extra === 'file' || extra === 'thumb') && (req.method === 'GET' || req.method === 'HEAD')) {
      await media.send(req, res, id, extra === 'thumb');
      return;
    }
  }
  throw new HttpError(404, 'Not found');
}

async function api(req: IncomingMessage, res: ServerResponse, url: URL): Promise<void> {
  const [, , name, id, extra] = url.pathname.split('/');
  if (name === 'login' && req.method === 'POST') return login(req, res);
  if (name === 'ingest') return ingestRoute(req, res, id);

  if (!auth.hasSession(req)) throw new HttpError(401, 'Sign in first');
  if (name === 'logout' && req.method === 'POST') {
    sendJson(res, 200, { ok: true }, { 'Set-Cookie': auth.endSession() });
    return;
  }
  requireDatabase();
  if (name === 'settings') return settingsRoute(req, res, id, extra);
  if (name === 'gallery' && id && !(extra === undefined && /^\d+$/.test(id))) {
    return galleryRoute(req, res, url, id, extra);
  }

  if (extra !== undefined) throw new HttpError(404, 'Not found');
  if (req.method === 'GET' && !id) {
    if (name === 'overview') {
      sendJson(res, 200, await reports.overview());
      return;
    }
    if (name === 'money') {
      sendJson(res, 200, await personal.money());
      return;
    }
    if (name === 'apps') {
      sendJson(res, 200, await oauth.list());
      return;
    }
  }
  if (name === 'connections' && !id && req.method === 'POST') {
    sendJson(res, 200, await connections.check());
    return;
  }
  if (name === 'connections' && id === 'key' && req.method === 'POST') {
    sendJson(res, 200, {
      key: config.connectionsKey,
      configured: Boolean(config.connectionsUrl && config.connectionsKey.length >= 32),
    });
    return;
  }
  if (name === 'apps' && /^\d{1,15}$/.test(id || '') && req.method === 'DELETE') {
    await oauth.disconnect(id as string);
    sendJson(res, 200, { ok: true });
    return;
  }

  const target = name && Object.hasOwn(records.COLLECTIONS, name) ? records.COLLECTIONS[name as CollectionName] : null;
  if (!target) throw new HttpError(404, 'Not found');
  if (!id) {
    if (req.method === 'GET') {
      sendJson(res, 200, await records.list(target.entity, target.kind));
      return;
    }
    if (req.method === 'POST' && !target.files) {
      sendJson(res, 201, await records.create(target.entity, await readObject(req), target.kind));
      return;
    }
    throw new HttpError(405, 'Method not allowed');
  }
  if (!/^\d{1,15}$/.test(id)) throw new HttpError(404, 'Not found');
  if (req.method === 'PATCH') {
    sendJson(res, 200, await records.update(target.entity, id, await readObject(req), target.kind));
    return;
  }
  if (req.method === 'DELETE') {
    if (target.files) await media.setDeleted(id, true);
    else await records.remove(target.entity, id, target.kind);
    sendJson(res, 200, { ok: true });
    return;
  }
  throw new HttpError(405, 'Method not allowed');
}

async function mcpRoute(req: IncomingMessage, res: ServerResponse): Promise<void> {
  requireDatabase();
  const grant = await oauth.appFor(req);
  if (!grant) {
    sendJson(res, 401, { error: 'Sign in first' }, { 'WWW-Authenticate': oauth.challenge() });
    return;
  }
  await mcp.handle(req, res, grant.app);
}

export async function handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
  for (const [k, v] of Object.entries(SECURITY_HEADERS)) res.setHeader(k, v);
  if (config.secureCookies) res.setHeader('Strict-Transport-Security', 'max-age=31536000');
  try {
    const url = new URL(req.url || '/', 'http://localhost');
    if (url.pathname === '/health') return await health(res);
    if (url.pathname === '/brand.css' && (req.method === 'GET' || req.method === 'HEAD')) {
      res.writeHead(200, { 'Content-Type': 'text/css; charset=utf-8', 'Cache-Control': 'no-cache' });
      res.end(req.method === 'HEAD' ? undefined : brand.cssFor(config.brand));
      return;
    }
    if (url.pathname === '/brand.json' && (req.method === 'GET' || req.method === 'HEAD')) {
      sendJson(res, 200, brand.publicBrand(config.brand));
      return;
    }
    if (url.pathname.startsWith('/api/')) return await api(req, res, url);
    if (url.pathname === '/mcp') return await mcpRoute(req, res);
    if (url.pathname.startsWith('/media/')) {
      requireDatabase();
      return await media.publicRoute(req, res, url);
    }
    if (url.pathname.startsWith('/oauth/') || url.pathname.startsWith('/.well-known/')) {
      requireDatabase();
      return await oauth.route(req, res, url, () => sendFile(res, '/connect.html'));
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') throw new HttpError(405, 'Method not allowed');
    if (url.pathname === '/') {
      sendFile(res, auth.hasSession(req) ? '/app.html' : '/login.html');
      return;
    }
    if (files.has(url.pathname) && !url.pathname.endsWith('.html')) {
      sendFile(res, url.pathname);
      return;
    }
    throw new HttpError(404, 'Not found');
  } catch (err) {
    const status = isHttpError(err) ? err.status : 500;
    if (status === 500) console.error(req.method, (req.url || '').split('?')[0], 'failed:', err);
    if (res.headersSent) {
      res.destroy();
      return;
    }
    sendJson(res, status, { error: status === 500 ? 'Something broke on the server. It has been logged.' : errorMessage(err) });
  }
}

export async function start(): Promise<Server> {
  if (db.pool) {
    await db.migrate();
  } else {
    console.warn('DATABASE_URL is not set: the dashboard has nowhere to read or save data');
  }
  if (!auth.loginReady()) {
    console.warn('Sign-in is locked: set DASHBOARD_PASSWORD (12+ chars) and SESSION_SECRET (32+ chars) in .env');
  }
  const server = http.createServer((req, res) => { void handle(req, res); });
  await new Promise<void>((resolve) => server.listen(config.port, resolve));
  const address = server.address() as AddressInfo | null;
  console.log(`${config.brand.name} listening on ${address ? address.port : config.port}`);
  if (config.secureCookies) backup.start();
  if (db.pool) {
    const roll = (): void => {
      records.rollRenewals().catch((err: unknown) => console.error('renewal dates not moved on:', errorMessage(err)));
    };
    roll();
    setInterval(roll, 3600 * 1000).unref();
    const bin = (): void => {
      media.emptyBin().catch((err: unknown) => console.error('deleted files not cleared:', errorMessage(err)));
    };
    bin();
    setInterval(bin, 3600 * 1000).unref();
  }
  return server;
}

if (require.main === module) {
  start().catch((err: unknown) => {
    console.error('startup failed:', err);
    process.exit(1);
  });
}
