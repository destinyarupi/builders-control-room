// Connects to outside services through the user's own n8n workflow.
// Service credentials live only in n8n, never in this dashboard.
// Changing or deleting things in outside services is off until the user turns it on.
import config from './config';
import * as db from './db';
import * as settings from './settings';
import { HttpError, errorMessage, isHttpError } from './http';

export interface ServiceDef {
  name: string;
  check: string;
  hint: string;
}

export const SERVICES: Record<string, ServiceDef> = {
  github: { name: 'GitHub', check: '/user', hint: 'GitHub REST API, for example /user/repos?affiliation=owner.' },
  n8n: { name: 'n8n', check: '/workflows?limit=1', hint: 'n8n public API without the /api/v1 prefix, for example /workflows or /executions.' },
  gmail: { name: 'Gmail', check: '/profile', hint: 'Gmail API inside your mailbox, for example /messages?q=is:unread&maxResults=10.' },
  supabase: { name: 'Supabase', check: '/v1/projects', hint: 'Supabase Management API, for example /v1/projects.' },
  custom: { name: 'Custom service', check: '/health', hint: 'Your own service branch in n8n/connections-workflow.json.' },
};

const MAX_ANSWER = 100000;
const TIMEOUT_MS = 60000;

interface RawResponse {
  status: number;
  body?: unknown;
}

export interface ShapedResponse {
  ok: boolean;
  status: number;
  text: string;
}

export interface ConnectionStatus {
  id: string;
  name: string;
  ok: boolean;
  detail: string;
}

export async function send(service: string, method: string, reqPath: string, body?: unknown): Promise<RawResponse> {
  if (!Object.hasOwn(SERVICES, service)) {
    throw new HttpError(400, `service must be one of ${Object.keys(SERVICES).join(', ')}`);
  }
  if (typeof reqPath !== 'string' || !/^\/(?!\/)[^\s\\#]*$/.test(reqPath)) {
    throw new HttpError(400, 'path must start with one / and have no spaces');
  }
  if (body !== undefined && (body === null || typeof body !== 'object')) {
    throw new HttpError(400, 'body must be a JSON object or array');
  }
  if (!config.connectionsUrl || config.connectionsKey.length < 32) {
    throw new HttpError(
      503,
      'Connections are not set up yet. Set CONNECTIONS_URL and CONNECTIONS_KEY (32+ chars) in .env and import n8n/connections-workflow.json.',
    );
  }
  let res: Response;
  let answer: string;
  try {
    res = await fetch(config.connectionsUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Connections-Key': config.connectionsKey },
      body: JSON.stringify({ route: `${service}_${method === 'GET' ? 'read' : 'write'}`, method, path: reqPath, body: body ?? {} }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    answer = await res.text();
  } catch (err) {
    console.error('connections workflow unreachable:', errorMessage(err));
    throw new HttpError(
      502,
      method === 'GET'
        ? 'n8n did not answer. Check CONNECTIONS_URL and make sure n8n is running.'
        : 'n8n did not answer, so this change may or may not have gone through. Check before trying again.',
    );
  }
  if (res.status === 404) throw new HttpError(502, 'The connections workflow in n8n is switched off or the webhook path is wrong.');
  if (res.status === 401 || res.status === 403) {
    throw new HttpError(502, 'n8n refused the connections key. Check that CONNECTIONS_KEY matches your n8n header credential.');
  }
  try {
    const out = JSON.parse(answer) as Partial<RawResponse>;
    if (out.status === 400 && out.body === 'Unknown service') throw new HttpError(503, 'Not connected yet in n8n');
    if (!res.ok || !Number.isInteger(out.status)) throw new Error('no status in the answer');
    return { status: out.status as number, body: out.body };
  } catch (err) {
    if (isHttpError(err)) throw err;
    console.error('connections workflow failed:', res.status, errorMessage(err));
    throw new HttpError(502, `The connections workflow in n8n failed on ${SERVICES[service].name}. Check its latest execution in n8n.`);
  }
}

function shape({ status, body }: RawResponse): ShapedResponse {
  const text = typeof body === 'string' ? body : JSON.stringify(body ?? null, null, 1);
  const cut = text.length > MAX_ANSWER;
  return {
    ok: status >= 200 && status < 300,
    status,
    text: cut ? `${text.slice(0, MAX_ANSWER)}\n[Cut: ${text.length} characters in full. Ask for a smaller page.]` : text,
  };
}

export async function read(service: string, reqPath: string): Promise<ShapedResponse> {
  return shape(await send(service, 'GET', reqPath));
}

// Every write is blocked unless the user explicitly turned on allow_service_writes.
// When enabled, every write is logged in activity before being sent.
export async function write(
  app: string,
  service: string,
  method: string,
  reqPath: string,
  body?: unknown,
): Promise<ShapedResponse> {
  if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) {
    throw new HttpError(400, 'method must be POST, PUT, PATCH or DELETE');
  }
  if (!(await settings.serviceWritesEnabled())) {
    throw new HttpError(
      403,
      'Changing or deleting things in outside services is switched off. Turn it on from the Tools page in the dashboard first.',
    );
  }
  const label = Object.hasOwn(SERVICES, service) ? SERVICES[service].name : String(service).slice(0, 50);
  const { rows } = await db.query<{ id: number }>(
    "INSERT INTO activity (entity, label, detail) VALUES ('connection',$1,$2) RETURNING id",
    [label, `${method} ${String(reqPath).split('?')[0].slice(0, 200)} from ${app}: sent`],
  );
  const note = (result: string) =>
    db.query("UPDATE activity SET detail = regexp_replace(detail, 'sent$', '') || $2 WHERE id = $1", [rows[0].id, result]);
  try {
    const out = shape(await send(service, method, reqPath, body));
    await note(out.ok ? 'done' : `refused (${out.status})`);
    return out;
  } catch (err) {
    await note('failed');
    throw err;
  }
}

export async function check(): Promise<ConnectionStatus[]> {
  const checks = Object.entries(SERVICES).map(async ([id, { name, check: reqPath }]): Promise<ConnectionStatus> => {
    try {
      const { ok, status } = await read(id, reqPath);
      return {
        id,
        name,
        ok,
        detail: ok ? 'Connected' : status === 401 || status === 403 ? 'The key was refused' : `Answered with error ${status}`,
      };
    } catch (err) {
      if (!isHttpError(err)) throw err;
      return { id, name, ok: false, detail: err.message };
    }
  });
  return Promise.all(checks);
}
