'use strict';

// Connects to outside services through the user's own n8n workflow.
// Service credentials live only in n8n, never in this dashboard.
// Changing or deleting things in outside services is off until the user turns it on.
const config = require('./config');
const db = require('./db');
const settings = require('./settings');
const { HttpError } = require('./http');

const SERVICES = {
  github: { name: 'GitHub', check: '/user', hint: 'GitHub REST API, for example /user/repos?affiliation=owner.' },
  n8n: { name: 'n8n', check: '/workflows?limit=1', hint: 'n8n public API without the /api/v1 prefix, for example /workflows or /executions.' },
  gmail: { name: 'Gmail', check: '/profile', hint: 'Gmail API inside your mailbox, for example /messages?q=is:unread&maxResults=10.' },
  supabase: { name: 'Supabase', check: '/v1/projects', hint: 'Supabase Management API, for example /v1/projects.' },
  custom: { name: 'Custom service', check: '/health', hint: 'Your own service branch in n8n/connections-workflow.json.' },
};

const MAX_ANSWER = 100000;
const TIMEOUT_MS = 60000;

async function send(service, method, path, body) {
  if (!Object.hasOwn(SERVICES, service)) throw new HttpError(400, `service must be one of ${Object.keys(SERVICES).join(', ')}`);
  if (typeof path !== 'string' || !/^\/(?!\/)[^\s\\#]*$/.test(path)) throw new HttpError(400, 'path must start with one / and have no spaces');
  if (body !== undefined && (body === null || typeof body !== 'object')) throw new HttpError(400, 'body must be a JSON object or array');
  if (!config.connectionsUrl || config.connectionsKey.length < 32) {
    throw new HttpError(503, 'Connections are not set up yet. Set CONNECTIONS_URL and CONNECTIONS_KEY (32+ chars) in .env and import n8n/connections-workflow.json.');
  }
  let res, answer;
  try {
    res = await fetch(config.connectionsUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Connections-Key': config.connectionsKey },
      body: JSON.stringify({ route: `${service}_${method === 'GET' ? 'read' : 'write'}`, method, path, body: body ?? {} }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    answer = await res.text();
  } catch (err) {
    console.error('connections workflow unreachable:', err.message);
    throw new HttpError(502, method === 'GET'
      ? 'n8n did not answer. Check CONNECTIONS_URL and make sure n8n is running.'
      : 'n8n did not answer, so this change may or may not have gone through. Check before trying again.');
  }
  if (res.status === 404) throw new HttpError(502, 'The connections workflow in n8n is switched off or the webhook path is wrong.');
  if (res.status === 401 || res.status === 403) throw new HttpError(502, 'n8n refused the connections key. Check that CONNECTIONS_KEY matches your n8n header credential.');
  try {
    const out = JSON.parse(answer);
    if (out.status === 400 && out.body === 'Unknown service') throw new HttpError(503, 'Not connected yet in n8n');
    if (!res.ok || !Number.isInteger(out.status)) throw new Error('no status in the answer');
    return out;
  } catch (err) {
    if (err.status) throw err;
    console.error('connections workflow failed:', res.status, err.message);
    throw new HttpError(502, `The connections workflow in n8n failed on ${SERVICES[service].name}. Check its latest execution in n8n.`);
  }
}

function shape({ status, body }) {
  const text = typeof body === 'string' ? body : JSON.stringify(body ?? null, null, 1);
  const cut = text.length > MAX_ANSWER;
  return {
    ok: status >= 200 && status < 300,
    status,
    text: cut ? `${text.slice(0, MAX_ANSWER)}\n[Cut: ${text.length} characters in full. Ask for a smaller page.]` : text,
  };
}

async function read(service, path) {
  return shape(await send(service, 'GET', path));
}

// Every write is blocked unless the user explicitly turned on allow_service_writes.
// When enabled, every write is logged in activity before being sent.
async function write(app, service, method, path, body) {
  if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) throw new HttpError(400, 'method must be POST, PUT, PATCH or DELETE');
  if (!(await settings.serviceWritesEnabled())) {
    throw new HttpError(403, 'Changing or deleting things in outside services is switched off. Turn it on from the Tools page in the dashboard first.');
  }
  const label = Object.hasOwn(SERVICES, service) ? SERVICES[service].name : String(service).slice(0, 50);
  const { rows } = await db.query("INSERT INTO activity (entity, label, detail) VALUES ('connection',$1,$2) RETURNING id", [
    label, `${method} ${String(path).split('?')[0].slice(0, 200)} from ${app}: sent`,
  ]);
  const note = (result) => db.query("UPDATE activity SET detail = regexp_replace(detail, 'sent$', '') || $2 WHERE id = $1", [rows[0].id, result]);
  try {
    const out = shape(await send(service, method, path, body));
    await note(out.ok ? 'done' : `refused (${out.status})`);
    return out;
  } catch (err) {
    await note('failed');
    throw err;
  }
}

async function check() {
  const checks = Object.entries(SERVICES).map(async ([id, { name, check: path }]) => {
    try {
      const { ok, status } = await read(id, path);
      return { id, name, ok, detail: ok ? 'Connected' : status === 401 || status === 403 ? 'The key was refused' : `Answered with error ${status}` };
    } catch (err) {
      if (!err.status) throw err;
      return { id, name, ok: false, detail: err.message };
    }
  });
  return Promise.all(checks);
}

module.exports = { SERVICES, send, read, write, check };
