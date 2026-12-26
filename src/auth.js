'use strict';

const crypto = require('crypto');
const config = require('./config');

const cookieName = () => (config.secureCookies ? '__Host-bcr' : 'bcr');
const SESSION_DAYS = 14;
const WINDOW_MS = 15 * 60 * 1000;
const MAX_PER_IP = 8;
const MAX_TOTAL = 100;

function digest(value) {
  return crypto.createHash('sha256').update(String(value)).digest();
}

function safeEqual(a, b) {
  return crypto.timingSafeEqual(digest(a), digest(b));
}

function loginReady() {
  return config.password.length >= config.minPasswordLength && config.sessionSecret.length >= 32;
}

// The password is part of the signing key, so changing it signs every device out.
function sign(expires) {
  return crypto
    .createHmac('sha256', config.sessionSecret + '\0' + config.password)
    .update(String(expires))
    .digest('base64url');
}

function cookieHeader(value, maxAge) {
  return `${cookieName()}=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${config.secureCookies ? '; Secure' : ''}`;
}

function newSession() {
  const maxAge = SESSION_DAYS * 86400;
  const expires = Date.now() + maxAge * 1000;
  return cookieHeader(`${expires}.${sign(expires)}`, maxAge);
}

function endSession() {
  return cookieHeader('', 0);
}

function hasSession(req) {
  if (!loginReady()) return false;
  const prefix = cookieName() + '=';
  const found = (req.headers.cookie || '').split(/;\s*/).find((c) => c.startsWith(prefix));
  if (!found) return false;
  const [expires, signature] = found.slice(prefix.length).split('.');
  if (!expires || !signature || !(Number(expires) > Date.now())) return false;
  return safeEqual(signature, sign(expires));
}

// n8n may send either INGEST_KEY or CONNECTIONS_KEY when calling /api/ingest/*.
function hasIngestKey(req) {
  const bearer = /^Bearer (.+)$/.exec(req.headers.authorization || '');
  const matches = (given, key) => Boolean(given) && key.length >= 32 && safeEqual(given, key);
  return matches(bearer && bearer[1], config.ingestKey) || matches(req.headers['x-connections-key'], config.connectionsKey);
}

let failures = [];

function clientIp(req) {
  const forwarded = (req.headers['x-forwarded-for'] || '').split(',').pop().trim();
  return forwarded || req.socket.remoteAddress || 'unknown';
}

function tooManyFailures(req) {
  const now = Date.now();
  failures = failures.filter((f) => now - f.at < WINDOW_MS);
  const ip = clientIp(req);
  return failures.length >= MAX_TOTAL || failures.filter((f) => f.ip === ip).length >= MAX_PER_IP;
}

function checkPassword(req, password) {
  const ok = typeof password === 'string' && safeEqual(password, config.password);
  if (!ok) failures.push({ ip: clientIp(req), at: Date.now() });
  return ok;
}

module.exports = { digest, safeEqual, loginReady, newSession, endSession, hasSession, hasIngestKey, tooManyFailures, checkPassword };
