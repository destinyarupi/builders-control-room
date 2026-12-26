'use strict';

const fs = require('fs');
const http = require('http');
const path = require('path');
const brand = require('./brand');
const config = require('./config');
const db = require('./db');
const auth = require('./auth');
const records = require('./records');
const reports = require('./reports');
const ingest = require('./ingest');
const backup = require('./backup');
const oauth = require('./oauth');
const mcp = require('./mcp');
const media = require('./media');
const personal = require('./personal');
const connections = require('./connections');
const settings = require('./settings');
const { HttpError, readJson, readObject, sendJson } = require('./http');

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
};
const PUBLIC = path.join(__dirname, '..', 'public');
const files = new Map(
  fs.readdirSync(PUBLIC)
    .filter((name) => TYPES[path.extname(name)])
    .map((name) => ['/' + name, { body: fs.readFileSync(path.join(PUBLIC, name)), type: TYPES[path.extname(name)] }])
);

const SECURITY_HEADERS = {
  'Content-Security-Policy':
    "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' blob: https:; media-src 'self' blob:; font-src 'self'; connect-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'X-Robots-Tag': 'noindex, nofollow',
};

function sendFile(res, name) {
  const file = files.get(name);
  res.writeHead(200, { 'Content-Type': file.type, 'Cache-Control': 'no-cache' });
  res.end(file.body);
}

async function health(res) {
  let database = 'not_configured';
  if (db.pool) {
    try {
      await db.query('SELECT 1');
      database = 'ok';
    } catch (err) {
      console.error('health check: database failed:', err.message);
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

async function login(req, res) {
  if (!auth.loginReady()) throw new HttpError(503, 'Sign-in is not configured. Set DASHBOARD_PASSWORD (12+ chars) and SESSION_SECRET (32+ chars) in .env.');
  if (auth.tooManyFailures(req)) throw new HttpError(429, 'Too many tries. Wait 15 minutes.');
  const { password } = await readObject(req);
  if (!auth.checkPassword(req, password)) throw new HttpError(401, 'That password is not right.');
  sendJson(res, 200, { ok: true }, { 'Set-Cookie': auth.newSession() });
}

function requireDatabase() {
  if (!db.pool) throw new HttpError(503, 'The database is not connected yet.');
}

async function ingestRoute(req, res, what) {
  if (!auth.hasIngestKey(req)) throw new HttpError(401, 'Missing or wrong key');
  if (what === 'today' && req.method === 'GET') {
    requireDatabase();
    return sendJson(res, 200, await personal.today());
  }
  const run = what === 'reminded' ? personal.reminded : Object.hasOwn(ingest, what) && ingest[what];
  if (!run) throw new HttpError(404, 'Not found');
  if (req.method !== 'POST') throw new HttpError(405, 'Use POST');
  requireDatabase();
  sendJson(res, 200, await run(await readJson(req)));
}

async function settingsRoute(req, res, key, extra) {
  if (extra !== undefined) throw new HttpError(404, 'Not found');
  if (req.method === 'GET' && !key) return sendJson(res, 200, await settings.show());
  if (req.method === 'GET' && key === 'photo') {
    const data = await settings.photo();
    res.writeHead(200, { 'Content-Type': 'image/jpeg', 'Content-Length': data.length, 'Cache-Control': 'private, max-age=86400' });
    return res.end(data);
  }
  if (req.method !== 'PATCH' || !key) throw new HttpError(404, 'Not found');
  const { value } = await readObject(req);
  sendJson(res, 200, await settings.save(key, value));
}

async function galleryRoute(req, res, url, id, extra) {
  if (id === 'upload' && !extra && req.method === 'POST') {
    const { size, ...details } = await readObject(req);
    return sendJson(res, 201, { upload: await media.begin(size, details) });
  }
  if (id === 'upload' && extra && req.method === 'PUT') {
    return sendJson(res, 200, await media.receive(req, extra, Number(url.searchParams.get('offset') || 0)) || {});
  }
  if (/^\d{1,15}$/.test(id)) {
    if (extra === 'thumb' && req.method === 'PUT') {
      await media.saveThumb(req, id);
      return sendJson(res, 200, { ok: true });
    }
    if (extra === 'restore' && req.method === 'POST') return sendJson(res, 200, await media.setDeleted(id, false));
    if (['file', 'thumb'].includes(extra) && ['GET', 'HEAD'].includes(req.method)) return media.send(req, res, id, extra === 'thumb');
  }
  throw new HttpError(404, 'Not found');
}

async function api(req, res, url) {
  const [, , name, id, extra] = url.pathname.split('/');
  if (name === 'login' && req.method === 'POST') return login(req, res);
  if (name === 'ingest') return ingestRoute(req, res, id);

  if (!auth.hasSession(req)) throw new HttpError(401, 'Sign in first');
  if (name === 'logout' && req.method === 'POST') return sendJson(res, 200, { ok: true }, { 'Set-Cookie': auth.endSession() });
  requireDatabase();
  if (name === 'settings') return settingsRoute(req, res, id, extra);
  if (name === 'gallery' && id && !(extra === undefined && /^\d+$/.test(id))) return galleryRoute(req, res, url, id, extra);

  if (extra !== undefined) throw new HttpError(404, 'Not found');
  if (req.method === 'GET' && !id) {
    if (name === 'overview') return sendJson(res, 200, await reports.overview());
    if (name === 'money') return sendJson(res, 200, await personal.money());
    if (name === 'apps') return sendJson(res, 200, await oauth.list());
  }
  if (name === 'connections' && !id && req.method === 'POST') return sendJson(res, 200, await connections.check());
  if (name === 'connections' && id === 'key' && req.method === 'POST') {
    return sendJson(res, 200, { key: config.connectionsKey, configured: Boolean(config.connectionsUrl && config.connectionsKey.length >= 32) });
  }
  if (name === 'apps' && /^\d{1,15}$/.test(id || '') && req.method === 'DELETE') {
    await oauth.disconnect(id);
    return sendJson(res, 200, { ok: true });
  }

  const target = Object.hasOwn(records.COLLECTIONS, name) ? records.COLLECTIONS[name] : null;
  if (!target) throw new HttpError(404, 'Not found');
  if (!id) {
    if (req.method === 'GET') return sendJson(res, 200, await records.list(target.entity, target.kind));
    if (req.method === 'POST' && !target.files) return sendJson(res, 201, await records.create(target.entity, await readObject(req), target.kind));
    throw new HttpError(405, 'Method not allowed');
  }
  if (!/^\d{1,15}$/.test(id)) throw new HttpError(404, 'Not found');
  if (req.method === 'PATCH') return sendJson(res, 200, await records.update(target.entity, id, await readObject(req), target.kind));
  if (req.method === 'DELETE') {
    if (target.files) await media.setDeleted(id, true);
    else await records.remove(target.entity, id, target.kind);
    return sendJson(res, 200, { ok: true });
  }
  throw new HttpError(405, 'Method not allowed');
}

async function mcpRoute(req, res) {
  requireDatabase();
  const grant = await oauth.appFor(req);
  if (!grant) return sendJson(res, 401, { error: 'Sign in first' }, { 'WWW-Authenticate': oauth.challenge() });
  return mcp.handle(req, res, grant.app);
}

async function handle(req, res) {
  for (const [k, v] of Object.entries(SECURITY_HEADERS)) res.setHeader(k, v);
  if (config.secureCookies) res.setHeader('Strict-Transport-Security', 'max-age=31536000');
  try {
    const url = new URL(req.url, 'http://localhost');
    if (url.pathname === '/health') return await health(res);
    if (url.pathname === '/brand.css' && (req.method === 'GET' || req.method === 'HEAD')) {
      res.writeHead(200, { 'Content-Type': 'text/css; charset=utf-8', 'Cache-Control': 'no-cache' });
      return res.end(req.method === 'HEAD' ? undefined : brand.cssFor(config.brand));
    }
    if (url.pathname === '/brand.json' && (req.method === 'GET' || req.method === 'HEAD')) {
      return sendJson(res, 200, brand.publicBrand(config.brand));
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
    if (url.pathname === '/') return sendFile(res, auth.hasSession(req) ? '/app.html' : '/login.html');
    if (files.has(url.pathname) && !url.pathname.endsWith('.html')) return sendFile(res, url.pathname);
    throw new HttpError(404, 'Not found');
  } catch (err) {
    const status = err.status || 500;
    if (status === 500) console.error(req.method, req.url.split('?')[0], 'failed:', err);
    if (res.headersSent) return res.destroy();
    sendJson(res, status, { error: status === 500 ? 'Something broke on the server. It has been logged.' : err.message });
  }
}

async function start() {
  if (db.pool) {
    await db.migrate();
  } else {
    console.warn('DATABASE_URL is not set: the dashboard has nowhere to read or save data');
  }
  if (!auth.loginReady()) {
    console.warn('Sign-in is locked: set DASHBOARD_PASSWORD (12+ chars) and SESSION_SECRET (32+ chars) in .env');
  }
  const server = http.createServer(handle);
  await new Promise((resolve) => server.listen(config.port, resolve));
  console.log(`${config.brand.name} listening on ${server.address().port}`);
  if (config.secureCookies) backup.start();
  if (db.pool) {
    const roll = () => records.rollRenewals().catch((err) => console.error('renewal dates not moved on:', err.message));
    roll();
    setInterval(roll, 3600 * 1000).unref();
    const bin = () => media.emptyBin().catch((err) => console.error('deleted files not cleared:', err.message));
    bin();
    setInterval(bin, 3600 * 1000).unref();
  }
  return server;
}

if (require.main === module) {
  start().catch((err) => {
    console.error('startup failed:', err);
    process.exit(1);
  });
}

module.exports = { start, handle };
