// OAuth 2.1 for AI apps connecting to /mcp: dynamic client registration, PKCE S256,
// 1-hour access tokens, and 90-day rotating refresh tokens with reuse detection.
import crypto from 'crypto';
import type { IncomingMessage, ServerResponse } from 'http';
import config from './config';
import * as db from './db';
import * as auth from './auth';
import { HttpError, readForm, readObject, sendJson } from './http';

const ACCESS_SECONDS = 3600;
const GRANT_DAYS = 90;
const CODE_MS = 5 * 60 * 1000;
const GRACE_MS = 60 * 1000;

interface AuthCode {
  clientId: string;
  redirectUri: string;
  challenge: string;
  until: number;
}

interface TokenResponse {
  access_token: string;
  token_type: 'Bearer';
  expires_in: number;
  refresh_token: string;
}

interface AppGrantRow {
  id: number;
  app: string;
  refresh_hash: string;
  previous_hash: string | null;
  rotated_at: Date;
  live: boolean;
}

export interface ConnectedApp {
  id: number;
  app: string;
  created_at: Date;
  last_used_at: Date;
}

const resourceUrl = (): string => config.publicUrl + '/mcp';
const hash = (value: string): string => auth.digest(value).toString('hex');
const random = (): string => crypto.randomBytes(32).toString('base64url');

// The password is part of the signing key, so changing it disconnects every app.
function sign(purpose: string, value: string): string {
  return crypto
    .createHmac('sha256', config.sessionSecret + '\0' + config.password)
    .update(purpose + '\0' + value)
    .digest('base64url');
}

function callbackApp(uri: unknown): string | null {
  if (typeof uri !== 'string') return null;
  const allowed = config.brand.oauthCallbacks || {};
  if (Object.hasOwn(allowed, uri)) return allowed[uri];
  return /^http:\/\/(localhost|127\.0\.0\.1)(:\d{1,5})?\/callback$/.test(uri) ? 'Local MCP client' : null;
}

const withoutPort = (uri: string): string => uri.replace(/^(http:\/\/[^/:]+):\d+/, '$1');

class OauthError extends Error {
  readonly code: string;
  readonly status: number;

  constructor(code: string, message: string, status = 400) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

async function register(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const body = await readObject(req);
  const uris = body.redirect_uris;
  if (!Array.isArray(uris) || !uris.length || uris.length > 5 || !uris.every(callbackApp)) {
    throw new OauthError('invalid_redirect_uri', 'This app is not on the allowed list in settings.json');
  }
  const data = Buffer.from(JSON.stringify(uris)).toString('base64url');
  sendJson(res, 201, {
    client_id: `${data}.${sign('client', data)}`,
    client_id_issued_at: Math.floor(Date.now() / 1000),
    redirect_uris: uris,
    token_endpoint_auth_method: 'none',
    grant_types: ['authorization_code', 'refresh_token'],
    response_types: ['code'],
  });
}

function clientUris(clientId: string | undefined): string[] | null {
  const [data, signature, extra] = String(clientId || '').split('.');
  if (!data || !signature || extra !== undefined || !auth.safeEqual(signature, sign('client', data))) return null;
  return JSON.parse(Buffer.from(data, 'base64url').toString('utf8')) as string[];
}

function checkRequest(p: Record<string, string | undefined>): void {
  const uris = clientUris(p.client_id);
  if (!uris) throw new HttpError(400, 'This app is not registered here. Remove the connector and add it again.');
  if (!p.redirect_uri || !callbackApp(p.redirect_uri) || !uris.some((u) => withoutPort(u) === withoutPort(p.redirect_uri as string))) {
    throw new HttpError(400, 'The app asked to be sent to an address it did not register.');
  }
  if (p.response_type !== 'code') throw new HttpError(400, 'Only response_type=code works here.');
  if (p.code_challenge_method !== 'S256' || !/^[\w-]{43}$/.test(p.code_challenge || '')) {
    throw new HttpError(400, 'The app did not send a PKCE challenge.');
  }
  if (p.resource && p.resource.replace(/\/$/, '') !== resourceUrl()) {
    throw new HttpError(400, 'The app asked for a different server.');
  }
}

const codes = new Map<string, AuthCode>();

async function approve(req: IncomingMessage, res: ServerResponse): Promise<void> {
  if (!auth.loginReady()) throw new HttpError(503, 'Sign-in is not set up yet.');
  if (auth.tooManyFailures(req)) throw new HttpError(429, 'Too many tries. Wait 15 minutes.');
  const { password, request } = await readObject(req);
  const p = Object.fromEntries(new URLSearchParams(String(request || '')));
  checkRequest(p);
  if (!auth.checkPassword(req, password)) throw new HttpError(401, 'That password is not right.');
  for (const [key, c] of codes) if (c.until < Date.now()) codes.delete(key);
  const code = random();
  codes.set(hash(code), {
    clientId: p.client_id,
    redirectUri: p.redirect_uri,
    challenge: p.code_challenge,
    until: Date.now() + CODE_MS,
  });
  const back = new URL(p.redirect_uri);
  back.searchParams.set('code', code);
  if (p.state) back.searchParams.set('state', p.state);
  sendJson(res, 200, { redirect: back.href });
}

function tokens(grantId: number, refresh: string): TokenResponse {
  const data = `${grantId}.${Date.now() + ACCESS_SECONDS * 1000}`;
  return { access_token: `${data}.${sign('access', data)}`, token_type: 'Bearer', expires_in: ACCESS_SECONDS, refresh_token: refresh };
}

async function exchangeCode(form: URLSearchParams): Promise<TokenResponse> {
  const key = hash(form.get('code') || '');
  const code = codes.get(key);
  codes.delete(key);
  const verifier = form.get('code_verifier') || '';
  if (
    !code
    || code.until < Date.now()
    || code.clientId !== form.get('client_id')
    || code.redirectUri !== form.get('redirect_uri')
    || !auth.safeEqual(auth.digest(verifier).toString('base64url'), code.challenge)
  ) {
    throw new OauthError('invalid_grant', 'That sign-in has expired. Connect again.');
  }
  const refresh = random();
  await db.query('DELETE FROM app_grants WHERE expires_at < now()');
  const { rows } = await db.query<{ id: number }>(
    'INSERT INTO app_grants (app, client_id, refresh_hash, expires_at) VALUES ($1,$2,$3, now() + make_interval(days => $4)) RETURNING id',
    [callbackApp(code.redirectUri), hash(code.clientId), hash(refresh), GRANT_DAYS],
  );
  return tokens(rows[0].id, refresh);
}

async function refreshGrant(form: URLSearchParams): Promise<TokenResponse> {
  const given = hash(form.get('refresh_token') || '');
  const result = await db.transaction(async (client) => {
    const grant = (await client.query<AppGrantRow>(
      'SELECT *, expires_at > now() AS live FROM app_grants WHERE (refresh_hash = $1 OR previous_hash = $1) AND client_id = $2 FOR UPDATE',
      [given, hash(form.get('client_id') || '')],
    )).rows[0];
    if (!grant || !grant.live) return null;
    if (grant.refresh_hash !== given && Date.now() - grant.rotated_at.getTime() > GRACE_MS) {
      await client.query('DELETE FROM app_grants WHERE id = $1', [grant.id]);
      console.warn('an old refresh token was used again: disconnected', grant.app);
      return null;
    }
    const refresh = random();
    await client.query(
      `UPDATE app_grants SET refresh_hash = $2, previous_hash = $3, rotated_at = now(), last_used_at = now(),
         expires_at = now() + make_interval(days => $4) WHERE id = $1`,
      [grant.id, hash(refresh), grant.refresh_hash, GRANT_DAYS],
    );
    return tokens(grant.id, refresh);
  });
  if (!result) throw new OauthError('invalid_grant', 'Signed out. Connect again.');
  return result;
}

async function token(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const form = await readForm(req);
  const grants: Record<string, (f: URLSearchParams) => Promise<TokenResponse>> = {
    authorization_code: exchangeCode,
    refresh_token: refreshGrant,
  };
  const type = form.get('grant_type') || '';
  if (!Object.hasOwn(grants, type)) throw new OauthError('unsupported_grant_type', 'Use authorization_code or refresh_token');
  sendJson(res, 200, await grants[type](form));
}

export async function appFor(req: IncomingMessage): Promise<{ app: string } | null> {
  if (!auth.loginReady()) return null;
  const match = /^Bearer (\d{1,15})\.(\d{1,15})\.([\w-]+)$/i.exec(req.headers.authorization || '');
  if (!match) return null;
  const [, id, expires, signature] = match;
  if (Number(expires) < Date.now() || !auth.safeEqual(signature, sign('access', `${id}.${expires}`))) return null;
  const { rows } = await db.query<{ app: string }>(
    'UPDATE app_grants SET last_used_at = now() WHERE id = $1 AND expires_at > now() RETURNING app',
    [id],
  );
  return rows[0] || null;
}

function metadataFor(pathname: string): Record<string, unknown> | null {
  const cleanPath = pathname.replace(/\/mcp$/, '');
  if (cleanPath === '/.well-known/oauth-protected-resource') {
    return { resource: resourceUrl(), authorization_servers: [config.publicUrl], bearer_methods_supported: ['header'] };
  }
  if (cleanPath === '/.well-known/oauth-authorization-server') {
    return {
      issuer: config.publicUrl,
      authorization_endpoint: config.publicUrl + '/oauth/authorize',
      token_endpoint: config.publicUrl + '/oauth/token',
      registration_endpoint: config.publicUrl + '/oauth/register',
      response_types_supported: ['code'],
      grant_types_supported: ['authorization_code', 'refresh_token'],
      code_challenge_methods_supported: ['S256'],
      token_endpoint_auth_methods_supported: ['none'],
    };
  }
  return null;
}

export async function route(
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
  showConsent: () => void,
): Promise<void> {
  const meta = metadataFor(url.pathname);
  if (meta && req.method === 'GET') {
    sendJson(res, 200, meta);
    return;
  }
  if (url.pathname === '/oauth/authorize' && req.method === 'GET') {
    checkRequest(Object.fromEntries(url.searchParams));
    showConsent();
    return;
  }
  const posts: Record<string, (r: IncomingMessage, s: ServerResponse) => Promise<void>> = {
    '/oauth/register': register,
    '/oauth/token': token,
    '/oauth/approve': approve,
  };
  if (!Object.hasOwn(posts, url.pathname) || req.method !== 'POST') throw new HttpError(404, 'Not found');
  try {
    await posts[url.pathname](req, res);
  } catch (err) {
    if (!(err instanceof OauthError)) throw err;
    sendJson(res, err.status, { error: err.code, error_description: err.message });
  }
}

export async function list(): Promise<ConnectedApp[]> {
  return (
    await db.query<ConnectedApp>('SELECT id, app, created_at, last_used_at FROM app_grants WHERE expires_at > now() ORDER BY last_used_at DESC')
  ).rows;
}

export async function disconnect(id: number | string): Promise<void> {
  const { rowCount } = await db.query('DELETE FROM app_grants WHERE id = $1', [id]);
  if (!rowCount) throw new HttpError(404, 'That app is already disconnected');
}

export const challenge = (): string => `Bearer resource_metadata="${config.publicUrl}/.well-known/oauth-protected-resource/mcp"`;
