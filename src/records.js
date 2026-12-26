'use strict';

// One definition per record type. The web API and the MCP server both read and
// write through these functions so every validation rule lives in one place.
const config = require('./config');
const db = require('./db');
const { HttpError } = require('./http');

const text = (max, required) => ({ type: 'text', max, required });

const TYPES = {
  lead: {
    table: 'leads',
    label: (r) => r.name,
    statuses: () => ['new', 'replied', 'call', 'proposal', 'won', 'lost'],
    order: 'received_at DESC, id DESC',
    fields: {
      name: text(200, true),
      email: text(320),
      company: text(200),
      problem: text(5000),
      cost: text(500),
      timing: text(500),
      status: { type: 'status' },
      next_step: text(500),
      due_at: { type: 'time' },
      notes: text(10000),
    },
  },
  opportunity: {
    table: 'opportunities',
    label: (r) => [r.company, r.title].filter(Boolean).join(', '),
    statuses: (kind) =>
      kind === 'job'
        ? ['saved', 'applied', 'interview', 'offer', 'rejected', 'withdrawn']
        : ['to_contact', 'sent', 'replied', 'call', 'won', 'closed'],
    order: 'due_at ASC NULLS LAST, updated_at DESC, id DESC',
    fields: {
      company: text(200, true),
      title: text(300),
      contact: text(300),
      email: text(320),
      url: { type: 'url', max: 2000 },
      source: text(200),
      status: { type: 'status' },
      pay: text(200),
      place: text(300),
      posted_on: { type: 'date' },
      reason: text(3000),
      sent_on: { type: 'date' },
      next_step: text(500),
      due_at: { type: 'time' },
      notes: text(10000),
    },
  },
  tool: {
    table: 'tools',
    label: (r) => r.name,
    statuses: () => ['connected', 'in_use', 'planned', 'off'],
    order: 'least(key_expires_on, renews_on) ASC NULLS LAST, name',
    fields: {
      name: text(200, true),
      purpose: text(500),
      status: { type: 'status' },
      plan: { type: 'choice', options: ['free', 'paid'] },
      cost_amount: { type: 'number' },
      billing: { type: 'choice', options: ['monthly', 'yearly'] },
      cost_note: text(200),
      key_name: text(200),
      key_expires_on: { type: 'date' },
      renews_on: { type: 'date' },
      url: { type: 'url', max: 2000 },
      notes: text(10000),
    },
  },
  gallery: {
    table: 'gallery',
    label: (r) => r.title,
    statuses: () => ['ready', 'used', 'archived'],
    order: 'id DESC',
    fields: {
      title: text(300, true),
      origin: { type: 'choice', options: ['upload', 'generated'], required: true, start: 'upload' },
      use_for: { type: 'choice', options: ['personal', 'work', 'website', 'brand'] },
      status: { type: 'status' },
      notes: text(5000),
    },
  },
  post: {
    table: 'posts',
    label: (r) => r.title,
    statuses: () => ['idea', 'draft', 'scheduled', 'posted', 'skipped'],
    order: 'post_at DESC NULLS FIRST, id DESC',
    fields: {
      title: text(300, true),
      body: text(20000),
      platform: { type: 'choice', options: ['linkedin', 'x', 'instagram', 'threads', 'youtube', 'newsletter', 'website'] },
      topic: { type: 'choice', options: ['work', 'news', 'personal'] },
      status: { type: 'status' },
      post_at: { type: 'time' },
      media: { type: 'ids', max: 300 },
      url: { type: 'url', max: 2000 },
      impressions: { type: 'number', whole: true },
      likes: { type: 'number', whole: true },
      comments: { type: 'number', whole: true },
      shares: { type: 'number', whole: true },
      notes: text(10000),
    },
  },
  task: {
    table: 'tasks',
    label: (r) => r.title,
    statuses: () => ['todo', 'doing', 'done', 'dropped'],
    order: 'due_on NULLS LAST, id',
    fields: {
      title: text(300, true),
      status: { type: 'status' },
      area: { type: 'choice', options: ['work', 'jobs', 'personal', 'side_project'] },
      due_on: { type: 'date' },
      repeats: { type: 'choice', options: ['daily', 'weekly', 'monthly'] },
      notes: text(5000),
    },
  },
  build: {
    table: 'builds',
    label: (r) => r.title,
    statuses: () => ['doing', 'review', 'changes', 'done'],
    order: 'updated_at DESC, id DESC',
    fields: {
      title: text(200, true),
      builder: { type: 'choice', options: ['human', 'claude', 'antigravity', 'codex', 'cursor', 'other'], required: true, start: 'human' },
      project: text(200),
      status: { type: 'status' },
      summary: text(5000),
      review: text(5000),
      next_step: text(500),
      url: { type: 'url', max: 2000 },
    },
  },
  subscription: {
    table: 'subscriptions',
    label: (r) => r.name,
    statuses: () => ['active', 'ending', 'cancelled'],
    order: 'renews_on NULLS LAST, lower(name)',
    fields: {
      name: { ...text(200, true), noCard: true },
      status: { type: 'status' },
      amount: { type: 'number' },
      billing: { type: 'choice', options: ['monthly', 'yearly'], required: true, start: 'monthly' },
      renews_on: { type: 'date' },
      card_last4: { type: 'last4' },
      remind_days: { type: 'number', whole: true, most: 60 },
      url: { type: 'url', max: 2000 },
      notes: { ...text(5000), noCard: true },
    },
  },
};

const COLLECTIONS = {
  leads: { entity: 'lead' },
  jobs: { entity: 'opportunity', kind: 'job' },
  outreach: { entity: 'opportunity', kind: 'outreach' },
  tools: { entity: 'tool' },
  gallery: { entity: 'gallery', files: true },
  posts: { entity: 'post' },
  tasks: { entity: 'task' },
  subscriptions: { entity: 'subscription' },
  builds: { entity: 'build' },
};

function describe(name) {
  const { entity, kind } = COLLECTIONS[name];
  const fields = Object.entries(TYPES[entity].fields).map(([field, rule]) => (rule.options ? `${field} (${rule.options.join(' or ')})` : field));
  return { fields, statuses: TYPES[entity].statuses(kind) };
}

function clean(name, rule, value, statuses) {
  const bad = (why) => new HttpError(400, `${name} ${why}`);
  if (rule.type === 'status') {
    if (!statuses.includes(value)) throw bad('is not a known status');
    return value;
  }
  if (value === null || value === undefined || (typeof value === 'string' && !value.trim())) {
    if (rule.required) throw bad('is required');
    return null;
  }
  if (rule.type === 'number') {
    const n = Number(value);
    if (!Number.isFinite(n) || n < 0 || n > 1e12 || (rule.whole && !Number.isInteger(n))) throw bad(`must be a ${rule.whole ? 'whole ' : ''}number, 0 or more`);
    if (rule.most !== undefined && n > rule.most) throw bad(`can be at most ${rule.most}`);
    return n;
  }
  if (rule.type === 'last4') {
    if (!/^\d{4}$/.test(String(value).trim())) throw bad('must be only the last 4 digits of the card');
    return String(value).trim();
  }
  if (typeof value !== 'string') throw bad('must be text');
  const v = value.trim();
  if (rule.type === 'choice' && !rule.options.includes(v)) throw bad(`must be ${rule.options.join(' or ')}`);
  if (rule.type === 'ids' && !/^\d+(\s*,\s*\d+)*$/.test(v)) throw bad('must be gallery ids, like 4, 7');
  if (rule.noCard && /\d(?:[ -]?\d){12,18}/.test(v)) throw bad('looks like it holds a full card number. Keep only the last 4 digits.');
  if (rule.max && v.length > rule.max) throw bad(`is longer than ${rule.max} characters`);
  if (rule.type === 'url' && !/^https?:\/\/\S+$/i.test(v)) throw bad('must start with http:// or https://');
  if (rule.type === 'time' && Number.isNaN(Date.parse(v))) throw bad('is not a valid date and time');
  if (rule.type === 'date') {
    const d = new Date(v + 'T00:00:00Z');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(v) || Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== v) {
      throw bad('is not a valid date');
    }
  }
  return v;
}

function parse(type, body, statuses, partial) {
  const out = {};
  for (const key of Object.keys(body)) {
    if (!type.fields[key]) throw new HttpError(400, `${key} is not a field that can be set`);
  }
  for (const [name, rule] of Object.entries(type.fields)) {
    if (!partial && rule.start && !body[name]) out[name] = rule.start;
    else if (name in body) out[name] = clean(name, rule, body[name], statuses);
    else if (!partial && rule.required) throw new HttpError(400, `${name} is required`);
  }
  return out;
}

function logActivity(client, entity, row, detail) {
  return client.query('INSERT INTO activity (entity, entity_id, label, detail) VALUES ($1,$2,$3,$4)', [
    entity, row.id, TYPES[entity].label(row), detail,
  ]);
}

const BRIEF_TITLE = 'read first: project brief';

async function list(entity, kind, opts = {}) {
  const type = TYPES[entity];
  const where = [];
  const params = [];
  if (kind) {
    params.push(kind);
    where.push(`kind = $${params.length}`);
  }
  if (entity === 'build' && opts.excludeArchived) {
    where.push(`NOT (status = 'done' AND COALESCE(done_at, updated_at) <= now() - interval '14 days' AND lower(title) <> '${BRIEF_TITLE}')`);
  }
  const filter = where.length ? `WHERE ${where.join(' AND ')}` : '';
  return (await db.query(`SELECT * FROM ${type.table} ${filter} ORDER BY ${type.order} LIMIT 1000`, params)).rows;
}

function check(entity, body, kind) {
  const statuses = TYPES[entity].statuses(kind);
  return { status: statuses[0], ...parse(TYPES[entity], body, statuses, false) };
}

async function insert(client, entity, values, detail) {
  const cols = Object.keys(values);
  const { rows } = await client.query(
    `INSERT INTO ${TYPES[entity].table} (${cols.join(',')}) VALUES (${cols.map((_, i) => '$' + (i + 1)).join(',')}) RETURNING *`,
    Object.values(values)
  );
  await logActivity(client, entity, rows[0], detail);
  return rows[0];
}

async function create(entity, body, kind) {
  const values = check(entity, body, kind);
  if (entity === 'build' && values.status === 'done') values.done_at = new Date();
  if (kind) values.kind = kind;
  return db.transaction((client) => insert(client, entity, values, 'added'));
}

async function update(entity, id, body, kind) {
  const type = TYPES[entity];
  return db.transaction(async (client) => {
    const before = (await client.query(`SELECT * FROM ${type.table} WHERE id = $1 FOR UPDATE`, [id])).rows[0];
    if (!before || (kind && before.kind !== kind)) throw new HttpError(404, 'That record no longer exists');
    const values = parse(type, body, type.statuses(before.kind), true);
    if (!Object.keys(values).length) throw new HttpError(400, 'Nothing to change');
    if (entity === 'build' && 'status' in values && values.status !== before.status) {
      values.done_at = values.status === 'done' ? new Date() : null;
    }
    const cols = Object.keys(values);
    const { rows } = await client.query(
      `UPDATE ${type.table} SET ${cols.map((c, i) => `${c} = $${i + 2}`).join(', ')}, updated_at = now() WHERE id = $1 RETURNING *`,
      [id, ...Object.values(values)]
    );
    const moved = values.status && values.status !== before.status;
    await logActivity(client, entity, rows[0], moved ? `moved to ${values.status.replace('_', ' ')}` : 'updated');
    return rows[0];
  });
}

async function remove(entity, id, kind) {
  const type = TYPES[entity];
  return db.transaction(async (client) => {
    const { rows } = await client.query(`DELETE FROM ${type.table} WHERE id = $1 RETURNING *`, [id]);
    if (!rows[0] || (kind && rows[0].kind !== kind)) throw new HttpError(404, 'That record no longer exists');
    await logActivity(client, entity, rows[0], 'deleted');
  });
}

// Plans renew by themselves, so a past renewal date advances to the next billing cycle.
// A repeating task marked done returns to todo on its next due date.
async function rollRenewals() {
  const today = '(now() AT TIME ZONE $1)::date';
  const roll = (table, column, every, where) => db.query(
    `UPDATE ${table} SET ${column} = (
       SELECT min(${column} + n * CASE ${every} WHEN 'daily' THEN interval '1 day' WHEN 'weekly' THEN interval '1 week' WHEN 'monthly' THEN interval '1 month' ELSE interval '1 year' END)::date
       FROM generate_series(1, 5000) AS n
       WHERE ${column} + n * CASE ${every} WHEN 'daily' THEN interval '1 day' WHEN 'weekly' THEN interval '1 week' WHEN 'monthly' THEN interval '1 month' ELSE interval '1 year' END >= ${today}
     )${table === 'tasks' ? ", status = 'todo'" : ''}
     WHERE ${every} IS NOT NULL AND ${column} < ${today} AND ${where}`, [config.timezone]);
  await roll('subscriptions', 'renews_on', 'billing', "status = 'active'");
  await db.query(`UPDATE tasks SET due_on = (updated_at AT TIME ZONE $1)::date WHERE status = 'done' AND repeats IS NOT NULL AND due_on IS NULL`, [config.timezone]);
  await roll('tasks', 'due_on', 'repeats', "status = 'done'");
  await db.query("UPDATE subscriptions SET status = 'cancelled' WHERE status = 'ending' AND renews_on < (now() AT TIME ZONE $1)::date", [config.timezone]);
  await roll('tools', 'renews_on', 'billing', "status <> 'off'");
}

module.exports = { COLLECTIONS, describe, check, insert, logActivity, rollRenewals, list, create, update, remove };
