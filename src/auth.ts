import crypto from 'crypto';
import type { IncomingMessage } from 'http';
import config from './config';

const cookieName = (): string => (config.secureCookies ? '__Host-bcr' : 'bcr');
const SESSION_DAYS = 14;
const WINDOW_MS = 15 * 60 * 1000;
const MAX_PER_IP = 8;
const MAX_TOTAL = 100;

export function digest(value: string): Buffer {
  return crypto.createHash('sha256').update(String(value)).digest();
}

export function safeEqual(a: string, b: string): boolean {
  return crypto.timingSafeEqual(digest(a), digest(b));
}

export function loginReady(): boolean {
  return config.password.length >= config.minPasswordLength && config.sessionSecret.length >= 32;
}

// The password is part of the signing key, so changing it signs every device out.
function sign(expires: string | number): string {
  return crypto
    .createHmac('sha256', config.sessionSecret + '\0' + config.password)
    .update(String(expires))
    .digest('base64url');
}

function cookieHeader(value: string, maxAge: number): string {
  return `${cookieName()}=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${config.secureCookies ? '; Secure' : ''}`;
}

export function newSession(): string {
  const maxAge = SESSION_DAYS * 86400;
  const expires = Date.now() + maxAge * 1000;
  return cookieHeader(`${expires}.${sign(expires)}`, maxAge);
}

export function endSession(): string {
  return cookieHeader('', 0);
}

export function hasSession(req: IncomingMessage): boolean {
  if (!loginReady()) return false;
  const prefix = cookieName() + '=';
  const found = (req.headers.cookie || '').split(/;\s*/).find((c) => c.startsWith(prefix));
  if (!found) return false;
  const [expires, signature] = found.slice(prefix.length).split('.');
  if (!expires || !signature || !(Number(expires) > Date.now())) return false;
  return safeEqual(signature, sign(expires));
}

// n8n may send either INGEST_KEY or CONNECTIONS_KEY when calling /api/ingest/*.
export function hasIngestKey(req: IncomingMessage): boolean {
  const bearer = /^Bearer (.+)$/.exec(req.headers.authorization || '');
  const connHeader = req.headers['x-connections-key'];
  const connKey = typeof connHeader === 'string' ? connHeader : '';
  const matches = (given: string | null | undefined, key: string): boolean =>
    Boolean(given) && key.length >= 32 && safeEqual(given as string, key);
  return matches(bearer && bearer[1], config.ingestKey) || matches(connKey, config.connectionsKey);
}

let failures: Array<{ ip: string; at: number }> = [];

function clientIp(req: IncomingMessage): string {
  const raw = req.headers['x-forwarded-for'];
  const header = Array.isArray(raw) ? raw.join(',') : raw || '';
  const forwarded = (header.split(',').pop() || '').trim();
  return forwarded || req.socket.remoteAddress || 'unknown';
}

export function tooManyFailures(req: IncomingMessage): boolean {
  const now = Date.now();
  failures = failures.filter((f) => now - f.at < WINDOW_MS);
  const ip = clientIp(req);
  return failures.length >= MAX_TOTAL || failures.filter((f) => f.ip === ip).length >= MAX_PER_IP;
}

export function checkPassword(req: IncomingMessage, password: unknown): boolean {
  const ok = typeof password === 'string' && safeEqual(password, config.password);
  if (!ok) failures.push({ ip: clientIp(req), at: Date.now() });
  return ok;
}
