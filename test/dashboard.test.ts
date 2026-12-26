import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { createHash } from 'node:crypto';

if (!process.env.TEST_DATABASE_URL) {
  throw new Error('Set TEST_DATABASE_URL to an empty throwaway Postgres database. The tests wipe it.');
}

const PASSWORD = 'test-dashboard-password-123';
const INGEST_KEY = 'i'.repeat(40);
const CONNECTIONS_KEY = 'c'.repeat(40);
const TEMP_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'bcr-test-'));

Object.assign(process.env, {
  DATABASE_URL: process.env.TEST_DATABASE_URL,
  DASHBOARD_PASSWORD: PASSWORD,
  SESSION_SECRET: 's'.repeat(40),
  INGEST_KEY,
  CONNECTIONS_KEY,
  DATA_DIR: TEMP_DIR,
  PUBLIC_URL: 'https://control.example',
  SECURE_COOKIES: 'false',
  PORT: '0',
});

// Load app modules after setting process.env so config reads the test values.
import type * as ConfigMod from '../src/config';
import type * as BrandMod from '../src/brand';
import type * as DbMod from '../src/db';
import type * as ServerMod from '../src/server';
import type * as SampleMod from '../scripts/sample-data';

const config = (require('../src/config') as typeof ConfigMod).default;
const brand = require('../src/brand') as typeof BrandMod;
const db = require('../src/db') as typeof DbMod;
const { start } = require('../src/server') as typeof ServerMod;
const { loadSampleData, clearSampleData } = require('../scripts/sample-data') as typeof SampleMod;

type JsonValue = Record<string, unknown>;

let server: Server;
let base: string;
let cookie: string;

interface CallOptions {
  method?: string;
  body?: unknown;
  headers?: Record<string, string>;
  auth?: boolean;
}

interface CallResult<T = unknown> {
  status: number;
  data: T;
  headers: Headers;
}

async function call<T = JsonValue>(pathname: string, { method = 'GET', body, headers = {}, auth = true }: CallOptions = {}): Promise<CallResult<T>> {
  const res = await fetch(base + pathname, {
    method,
    headers: {
      ...(body !== undefined && { 'Content-Type': 'application/json' }),
      ...(auth && cookie && { Cookie: cookie }),
      ...headers,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let data: unknown = text;
  try {
    data = JSON.parse(text) as unknown;
  } catch {
    // plain text or HTML response
  }
  return { status: res.status, data: data as T, headers: res.headers };
}

test.before(async () => {
  await db.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public');
  server = await start();
  const addr = server.address() as AddressInfo;
  base = 'http://localhost:' + addr.port;
});

test.after(async () => {
  server.close();
  if (db.pool) await db.pool.end();
  fs.rmSync(TEMP_DIR, { recursive: true, force: true });
});

test('health, brand settings, and strict auth boundaries', async () => {
  const health = await call<{ ok: boolean; service: string; backups: string }>('/health', { auth: false });
  assert.equal(health.status, 200);
  assert.equal(health.data.ok, true);
  assert.equal(health.data.service, 'builders-control-room');
  assert.equal(health.data.backups, 'off', 'backups must report off when the backup job is not running');

  const brandJson = await call<{ name: string; currency: { code: string } }>('/brand.json', { auth: false });
  assert.equal(brandJson.status, 200);
  assert.equal(brandJson.data.name, "Builder's Control Room");
  assert.equal(brandJson.data.currency.code, 'USD');

  const brandCss = await call<string>('/brand.css', { auth: false });
  assert.equal(brandCss.status, 200);
  assert.match(brandCss.data, /--signal:#3e6ae1;/);

  for (const p of ['overview', 'leads', 'jobs', 'outreach', 'tasks', 'posts', 'gallery', 'tools', 'subscriptions', 'builds', 'money', 'apps', 'settings']) {
    assert.equal((await call('/api/' + p, { auth: false })).status, 401, p);
  }
  const home = await call<string>('/', { auth: false });
  assert.match(home.data, /<form id="login">/);
  assert.equal((await call('/app.html', { auth: false })).status, 404);
  assert.equal((await call('/api/leads', { auth: false, headers: { Cookie: `bcr=${Date.now() + 1e9}.forged` } })).status, 401);
});

test('brand loader validates settings file fields cleanly', () => {
  const customFile = path.join(TEMP_DIR, 'custom-settings.json');
  fs.writeFileSync(customFile, JSON.stringify({
    name: 'Studio Desk',
    ownerName: 'Jordan',
    logo: '/custom-logo.svg',
    accentColor: '#1d7a46',
    currency: { code: 'EUR', symbol: '€', locale: 'de-DE' },
    timezone: 'Europe/Berlin',
    oauthCallbacks: { 'https://claude.ai/api/mcp/auth_callback': 'Claude', 'http://insecure.example/cb': 'Bad' },
  }));
  const loaded = brand.load(customFile);
  assert.equal(loaded.name, 'Studio Desk');
  assert.equal(loaded.ownerName, 'Jordan');
  assert.equal(loaded.logo, '/custom-logo.svg');
  assert.equal(loaded.accentColor, '#1d7a46');
  assert.equal(loaded.currency.code, 'EUR');
  assert.equal(loaded.timezone, 'Europe/Berlin');
  assert.deepEqual(Object.keys(loaded.oauthCallbacks), ['https://claude.ai/api/mcp/auth_callback']);
  assert.match(brand.cssFor(loaded), /--signal:#1d7a46;/);
  assert.equal(brand.formatMoney(loaded, 25), '€25');
});

test('password sign-in sets HttpOnly cookie and opens the app', async () => {
  assert.equal((await call('/api/login', { method: 'POST', body: { password: 'wrong' }, auth: false })).status, 401);
  const ok = await call('/api/login', { method: 'POST', body: { password: PASSWORD }, auth: false });
  assert.equal(ok.status, 200);
  const setCookie = ok.headers.get('set-cookie') || '';
  assert.match(setCookie, /HttpOnly; SameSite=Strict/);
  cookie = setCookie.split(';')[0];
  assert.match((await call<string>('/')).data, /id="view"/);
});

test('all dashboard lists start empty and support create, update, validation, and delete', async () => {
  for (const list of ['leads', 'jobs', 'outreach', 'tasks', 'posts', 'gallery', 'tools', 'subscriptions', 'builds']) {
    const res = await call<unknown[]>('/api/' + list);
    assert.equal(res.status, 200);
    assert.deepEqual(res.data, [], `${list} should start empty`);
  }

  const made = await call<{ id: number; status: string }>('/api/outreach', { method: 'POST', body: { company: 'Northwind', contact: 'Sam' } });
  assert.equal(made.status, 201);
  assert.equal(made.data.status, 'to_contact');
  const p = '/api/outreach/' + made.data.id;
  const updated = await call<{ status: string }>(p, { method: 'PATCH', body: { status: 'sent', sent_on: '2026-12-20' } });
  assert.equal(updated.status, 200);
  assert.equal(updated.data.status, 'sent');

  for (const bad of [
    { status: 'interview' },
    { company: '' },
    { url: 'javascript:alert(1)' },
    { sent_on: '2026-02-31' },
    { due_at: 'tomorrow' },
    { id: '9' },
    {},
  ]) {
    assert.equal((await call(p, { method: 'PATCH', body: bad })).status, 400);
  }

  // Subscription card protection: reject full card numbers, accept last 4 digits only.
  assert.equal((await call('/api/subscriptions', { method: 'POST', body: { name: 'Card 4111 1111 1111 1111' } })).status, 400);
  assert.equal((await call('/api/subscriptions', { method: 'POST', body: { name: 'Stream', card_last4: '12345' } })).status, 400);
  const sub = await call<{ id: number }>('/api/subscriptions', { method: 'POST', body: { name: 'Stream', amount: 15, billing: 'monthly', card_last4: '4242' } });
  assert.equal(sub.status, 201);

  assert.equal((await call(p, { method: 'DELETE' })).status, 200);
  assert.equal((await call('/api/subscriptions/' + sub.data.id, { method: 'DELETE' })).status, 200);
});

test('tools key expiry appears in overview and reminders digest', async () => {
  const soon = new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10);
  const tool = await call<{ id: number }>('/api/tools', {
    method: 'POST',
    body: { name: 'Example API', status: 'in_use', plan: 'paid', cost_amount: 20, billing: 'monthly', key_name: 'Deploy token', key_expires_on: soon },
  });
  assert.equal(tool.status, 201);

  const overview = (await call<{ expiring_keys: number; money: { tools: { total: number } }; due: Array<{ entity: string; label: string }> }>('/api/overview')).data;
  assert.equal(overview.expiring_keys, 1);
  assert.equal(overview.money.tools.total, 20);
  assert.ok(overview.due.some((d) => d.entity === 'tool' && d.label === 'Example API'));

  // Reminders endpoint requires ingest or connections key.
  assert.equal((await call('/api/ingest/today', { auth: false })).status, 401);
  const digest = await call<{ items: Array<{ key: string }> }>('/api/ingest/today', { auth: false, headers: { Authorization: 'Bearer ' + INGEST_KEY } });
  assert.equal(digest.status, 200);
  const keyReminder = digest.data.items.find((i) => i.key.startsWith('key:'));
  assert.ok(keyReminder, 'key expiry reminder should be in daily digest');

  const mark = await call('/api/ingest/reminded', {
    method: 'POST',
    auth: false,
    headers: { Authorization: 'Bearer ' + INGEST_KEY },
    body: { keys: [keyReminder.key] },
  });
  assert.equal(mark.status, 200);
  const digest2 = await call<{ items: Array<{ key: string }> }>('/api/ingest/today', { auth: false, headers: { Authorization: 'Bearer ' + INGEST_KEY } });
  assert.ok(!digest2.data.items.some((i) => i.key === keyReminder.key), 'sent reminder should not repeat');

  await call('/api/tools/' + tool.data.id, { method: 'DELETE' });
});

test('lead ingest deduplicates by ref and preserves dashboard edits', async () => {
  const row = { ref: 'form-1', name: 'Alex Rivera', email: 'alex@example.com', problem: 'Need automation', at: '2026-12-20T10:00:00Z' };
  const first = await call('/api/ingest/leads', { method: 'POST', auth: false, body: row, headers: { Authorization: 'Bearer ' + INGEST_KEY } });
  assert.deepEqual(first.data, { received: 1, added: 1 });
  const lead = (await call<Array<{ id: number }>>('/api/leads')).data[0];
  await call('/api/leads/' + lead.id, { method: 'PATCH', body: { status: 'replied' } });
  const again = await call('/api/ingest/leads', { method: 'POST', auth: false, body: { ...row, email_status: 'sent' }, headers: { 'X-Connections-Key': CONNECTIONS_KEY } });
  assert.deepEqual(again.data, { received: 1, added: 0 });
  const saved = (await call<Array<{ status: string; email_status: string }>>('/api/leads')).data[0];
  assert.equal(saved.status, 'replied');
  assert.equal(saved.email_status, 'sent');
  await call('/api/leads/' + lead.id, { method: 'DELETE' });
});

test('gallery upload, download, soft delete, and restore work cleanly', async () => {
  const png = Buffer.from('89504e470d0a1a0a0000000d4948445200000001000000010802000000907753de0000000c49444154789c63f8cfc000000301010018dd8db00000000049454e44ae426082', 'hex');
  const startRes = await call<{ upload: string }>('/api/gallery/upload', { method: 'POST', body: { size: png.length, title: 'Pixel', use_for: 'work' } });
  assert.equal(startRes.status, 201);
  const putRes = await fetch(`${base}/api/gallery/upload/${startRes.data.upload}?offset=0`, {
    method: 'PUT',
    headers: { Cookie: cookie },
    body: png,
  });
  assert.equal(putRes.status, 200);
  const item = (await putRes.json()) as { id: number; mime: string };
  assert.equal(item.mime, 'image/png');

  const fileRes = await fetch(`${base}/api/gallery/${item.id}/file`, { headers: { Cookie: cookie } });
  assert.equal(fileRes.status, 200);
  assert.equal(Buffer.from(await fileRes.arrayBuffer()).length, png.length);

  assert.equal((await call(`/api/gallery/${item.id}`, { method: 'DELETE' })).status, 200);
  assert.ok((await call<Array<{ deleted_at: string | null }>>('/api/gallery')).data[0].deleted_at);
  assert.equal((await call(`/api/gallery/${item.id}/restore`, { method: 'POST', body: {} })).status, 200);
  assert.equal((await call<Array<{ deleted_at: string | null }>>('/api/gallery')).data[0].deleted_at, null);

  await db.query('DELETE FROM gallery WHERE id = $1', [item.id]);
});

const CLAUDE_CB = 'https://claude.ai/api/mcp/auth_callback';
const VERIFIER = 'v'.repeat(50);
const CHALLENGE = createHash('sha256').update(VERIFIER).digest('base64url');

interface OauthGrant {
  client_id: string;
  access_token: string;
  refresh_token: string;
}

async function oauthConnect(redirect = CLAUDE_CB): Promise<OauthGrant> {
  const reg = await call<{ client_id: string }>('/oauth/register', { method: 'POST', auth: false, body: { redirect_uris: [redirect] } });
  assert.equal(reg.status, 201);
  const client_id = reg.data.client_id;
  const params = new URLSearchParams({ client_id, redirect_uri: redirect, response_type: 'code', code_challenge: CHALLENGE, code_challenge_method: 'S256', state: 'st1' });
  const approved = await call<{ redirect: string }>('/oauth/approve', { method: 'POST', auth: false, body: { password: PASSWORD, request: '?' + params } });
  assert.equal(approved.status, 200);
  const back = new URL(approved.data.redirect);
  const tokRes = await fetch(base + '/oauth/token', {
    method: 'POST',
    body: new URLSearchParams({
      grant_type: 'authorization_code',
      code: back.searchParams.get('code') || '',
      client_id,
      redirect_uri: redirect,
      code_verifier: VERIFIER,
    }),
  });
  assert.equal(tokRes.status, 200);
  const tok = (await tokRes.json()) as { access_token: string; refresh_token: string };
  return { client_id, ...tok };
}

interface McpReply<T = JsonValue> {
  result: T;
}

interface McpToolResult {
  content: Array<{ type: string; text: string }>;
  isError?: boolean;
}

async function mcpCall<T = JsonValue>(token: string, method: string, params: Record<string, unknown>): Promise<CallResult<McpReply<T>>> {
  return call<McpReply<T>>('/mcp', {
    method: 'POST',
    auth: false,
    headers: { Authorization: 'Bearer ' + token },
    body: { jsonrpc: '2.0', id: 1, method, params },
  });
}

test('MCP OAuth 2.1, list tools, build log archive, and outside service write lock', async () => {
  // Reject unknown callback URLs.
  assert.equal((await call('/oauth/register', { method: 'POST', auth: false, body: { redirect_uris: ['https://evil.example/cb'] } })).status, 400);

  // Connect via Claude callback.
  const grant = await oauthConnect(CLAUDE_CB);
  const init = await mcpCall<{ serverInfo: { name: string } }>(grant.access_token, 'initialize', { protocolVersion: '2025-11-25' });
  assert.equal(init.status, 200);
  assert.equal(init.data.result.serverInfo.name, 'builders-control-room');

  const toolsRes = await mcpCall<{ tools: Array<{ name: string }> }>(grant.access_token, 'tools/list', {});
  const toolNames = toolsRes.data.result.tools.map((t) => t.name).sort();
  assert.deepEqual(toolNames, [
    'add_record',
    'check_connections',
    'delete_record',
    'gallery_download_link',
    'gallery_restore',
    'gallery_upload_link',
    'gallery_view',
    'get_overview',
    'list_records',
    'service_delete',
    'service_read',
    'service_write',
    'update_record',
  ]);

  // Add and archive a build record.
  const added = await mcpCall<McpToolResult>(grant.access_token, 'tools/call', {
    name: 'add_record',
    arguments: { list: 'builds', fields: { title: 'Old shipped work', builder: 'claude', project: 'Core', status: 'done' } },
  });
  const buildRow = JSON.parse(added.data.result.content[0].text) as { id: number };
  await db.query("UPDATE builds SET done_at = now() - interval '20 days' WHERE id = $1", [buildRow.id]);

  const activeRes = await mcpCall<McpToolResult>(grant.access_token, 'tools/call', { name: 'list_records', arguments: { list: 'builds' } });
  const activeBuilds = JSON.parse(activeRes.data.result.content[0].text) as unknown[];
  assert.equal(activeBuilds.length, 0, 'done builds older than 14 days are archived by default');
  const allRes = await mcpCall<McpToolResult>(grant.access_token, 'tools/call', { name: 'list_records', arguments: { list: 'builds', include_archived: true } });
  const allBuilds = JSON.parse(allRes.data.result.content[0].text) as unknown[];
  assert.equal(allBuilds.length, 1);

  // Stand-in n8n webhook server to verify service_read works while service_write/delete stay blocked until enabled.
  const seen: Array<{ key: string | string[] | undefined; body: { route: string } }> = [];
  const mockN8n = http.createServer(async (req, res) => {
    const chunks: Buffer[] = [];
    for await (const c of req) chunks.push(Buffer.isBuffer(c) ? c : Buffer.from(c));
    seen.push({ key: req.headers['x-connections-key'], body: JSON.parse(Buffer.concat(chunks).toString('utf8')) as { route: string } });
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ status: 200, body: { ok: true } }));
  });
  await new Promise<void>((resolve) => mockN8n.listen(0, resolve));
  const mockAddr = mockN8n.address() as AddressInfo;
  const prevUrl = config.connectionsUrl;
  config.connectionsUrl = `http://localhost:${mockAddr.port}/webhook`;

  try {
    // Read works immediately.
    const readRes = await mcpCall<McpToolResult>(grant.access_token, 'tools/call', {
      name: 'service_read',
      arguments: { service: 'github', path: '/user' },
    });
    assert.equal(readRes.data.result.isError, false);
    assert.equal(seen.length, 1);
    assert.equal(seen[0].key, CONNECTIONS_KEY);
    assert.equal(seen[0].body.route, 'github_read');

    // Write and delete are OFF by default and must never hit n8n.
    const writeBlocked = await mcpCall<McpToolResult>(grant.access_token, 'tools/call', {
      name: 'service_write',
      arguments: { service: 'github', method: 'POST', path: '/user/repos', body: { name: 'demo' } },
    });
    assert.equal(writeBlocked.data.result.isError, true);
    assert.match(writeBlocked.data.result.content[0].text, /switched off/i);

    const deleteBlocked = await mcpCall<McpToolResult>(grant.access_token, 'tools/call', {
      name: 'service_delete',
      arguments: { service: 'github', path: '/repos/example/demo' },
    });
    assert.equal(deleteBlocked.data.result.isError, true);
    assert.match(deleteBlocked.data.result.content[0].text, /switched off/i);
    assert.equal(seen.length, 1, 'blocked write and delete must never contact n8n');

    // Switch outside service writes ON from the signed-in dashboard settings API.
    const enable = await call<{ allow_service_writes: boolean }>('/api/settings/allow_service_writes', { method: 'PATCH', body: { value: true } });
    assert.equal(enable.status, 200);
    assert.equal(enable.data.allow_service_writes, true);

    const writeOk = await mcpCall<McpToolResult>(grant.access_token, 'tools/call', {
      name: 'service_write',
      arguments: { service: 'github', method: 'POST', path: '/user/repos', body: { name: 'demo' } },
    });
    assert.equal(writeOk.data.result.isError, false);
    assert.equal(seen.length, 2);
    assert.equal(seen[1].body.route, 'github_write');

    // Switch back OFF and confirm it blocks again.
    await call('/api/settings/allow_service_writes', { method: 'PATCH', body: { value: false } });
    const blockedAgain = await mcpCall<McpToolResult>(grant.access_token, 'tools/call', {
      name: 'service_delete',
      arguments: { service: 'github', path: '/repos/example/demo' },
    });
    assert.equal(blockedAgain.data.result.isError, true);
    assert.equal(seen.length, 2);
  } finally {
    config.connectionsUrl = prevUrl;
    mockN8n.close();
  }

  await db.query('DELETE FROM builds');
  const apps = (await call<Array<{ id: number }>>('/api/apps')).data;
  assert.equal(apps.length, 1);
  assert.equal((await call('/api/apps/' + apps[0].id, { method: 'DELETE' })).status, 200);
});

test('sample data loads cleanly and clears without touching real records', async () => {
  const realLead = await call<{ id: number }>('/api/leads', { method: 'POST', body: { name: 'Real Customer' } });
  assert.equal(realLead.status, 201);

  const loaded = await loadSampleData();
  assert.ok(loaded.added > 15);
  const leadsWithSample = (await call<Array<{ is_sample: boolean }>>('/api/leads')).data;
  assert.equal(leadsWithSample.length, 4);
  assert.equal(leadsWithSample.filter((l) => l.is_sample).length, 3);

  const cleared = await clearSampleData();
  assert.ok(cleared.removed > 15);
  const leadsAfter = (await call<Array<{ name: string }>>('/api/leads')).data;
  assert.equal(leadsAfter.length, 1);
  assert.equal(leadsAfter[0].name, 'Real Customer');

  await call('/api/leads/' + realLead.data.id, { method: 'DELETE' });
});
