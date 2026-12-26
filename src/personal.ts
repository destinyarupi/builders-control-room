// Monthly cost splits for tools and subscriptions, and the daily reminder digest.
import type { QueryResultRow } from 'pg';
import config from './config';
import * as brand from './brand';
import * as db from './db';
import { HttpError } from './http';

interface MonthlyRow extends QueryResultRow {
  name: string;
  monthly: number | null;
}

export interface CostSplit {
  parts: Array<{ name: string; monthly: number }>;
  total: number;
  missing: string[];
  active: number;
}

export interface MoneySummary {
  tools: CostSplit;
  subscriptions: CostSplit;
}

interface ReminderRow extends QueryResultRow {
  entity: 'subscription' | 'tool' | 'key' | 'due' | 'lead';
  id: number;
  label: string;
  what: string | null;
  on_day: string;
  ahead: number;
  amount: number | null;
  card_last4: string | null;
}

interface TaskDueRow extends QueryResultRow {
  id: number;
  title: string;
  due_on: string | null;
}

export interface TodayItem {
  key: string;
  kind: 'reminder' | 'task';
  text: string;
}

export interface TodayDigest {
  day: string;
  items: TodayItem[];
}

const all = async <R extends QueryResultRow>(sql: string, params?: unknown[]): Promise<R[]> =>
  (await db.query<R>(sql, params)).rows;

const split = (rows: MonthlyRow[]): CostSplit => ({
  parts: rows
    .filter((r): r is MonthlyRow & { monthly: number } => r.monthly !== null && r.monthly > 0)
    .map(({ name, monthly }) => ({ name, monthly })),
  total: rows.reduce((sum, r) => sum + (r.monthly || 0), 0),
  missing: rows.filter((r) => r.monthly === null).map((r) => r.name),
  active: rows.length,
});

export async function money(): Promise<MoneySummary> {
  const [tools, subscriptions] = await Promise.all([
    all<MonthlyRow>(
      `SELECT name, cost_amount / CASE billing WHEN 'yearly' THEN 12 ELSE 1 END AS monthly
       FROM tools WHERE status IN ('connected','in_use') ORDER BY 2 DESC NULLS LAST, name`,
    ),
    all<MonthlyRow>(
      "SELECT name, amount / CASE billing WHEN 'yearly' THEN 12 ELSE 1 END AS monthly FROM subscriptions WHERE status = 'active' ORDER BY 2 DESC NULLS LAST, name",
    ),
  ]);
  return { tools: split(tools), subscriptions: split(subscriptions) };
}

const price = (r: ReminderRow): string =>
  r.amount === null ? '' : ', ' + brand.formatMoney(config.brand, r.amount);

const day = (v: string): string =>
  new Date(v + 'T12:00:00Z')
    .toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })
    .replace(',', '');

// Upcoming renewals, expiring tool keys, due leads/jobs/outreach, and open tasks.
export async function today(): Promise<TodayDigest> {
  const tz = config.timezone;
  const [{ now }] = await all<{ now: string }>("SELECT to_char(now() AT TIME ZONE $1, 'YYYY-MM-DD') AS now", [tz]);
  const rows = await all<ReminderRow>(
    `SELECT * FROM (
       SELECT 'subscription' AS entity, id, name AS label, status AS what, renews_on AS on_day, COALESCE(remind_days, CASE billing WHEN 'yearly' THEN 7 ELSE 3 END) AS ahead, amount, card_last4 FROM subscriptions WHERE status <> 'cancelled'
       UNION ALL SELECT 'tool', id, name, 'plan', renews_on, CASE billing WHEN 'monthly' THEN 3 ELSE 7 END, NULLIF(cost_amount, 0), NULL FROM tools WHERE status <> 'off'
       UNION ALL SELECT 'key', id, name, 'key', key_expires_on, 7, NULL, NULL FROM tools WHERE status <> 'off'
       UNION ALL SELECT 'due', id, concat_ws(', ', company, title), next_step, (due_at AT TIME ZONE $2)::date, 1, NULL, NULL FROM opportunities WHERE status NOT IN ('offer','rejected','withdrawn','won','closed')
       UNION ALL SELECT 'lead', id, name, next_step, (due_at AT TIME ZONE $2)::date, 1, NULL, NULL FROM leads WHERE status NOT IN ('won','lost')
     ) r WHERE on_day BETWEEN $1::date AND $1::date + ahead ORDER BY on_day, label`,
    [now, tz],
  );
  const sent = new Set(
    (await all<{ key: string }>("SELECT key FROM reminders_sent WHERE sent_at > now() - interval '100 days'")).map((r) => r.key),
  );
  const items: TodayItem[] = [];
  for (const r of rows) {
    const key = `${r.entity}:${r.id}:${r.on_day}:${r.on_day === now ? 'day' : 'ahead'}`;
    if (sent.has(key)) continue;
    const when = r.on_day === now ? 'today' : 'on ' + day(r.on_day);
    const formatters: Record<ReminderRow['entity'], () => string> = {
      subscription: () =>
        `${r.label} ${r.what === 'ending' ? 'ends' : 'renews'} ${when}${r.what === 'ending' ? '' : price(r)}${r.card_last4 ? `, card ${r.card_last4}` : ''}`,
      tool: () => `${r.label} renews ${when}${price(r)}`,
      key: () => `Replace the ${r.label} key, it expires ${when}`,
      due: () => `${r.what || 'Follow up'} ${when}: ${r.label}`,
      lead: () => `${r.what || 'Follow up'} ${when}: ${r.label}`,
    };
    items.push({ key, kind: 'reminder', text: formatters[r.entity]() });
  }
  const tasks = await all<TaskDueRow>(
    `SELECT id, title, due_on FROM tasks WHERE status IN ('todo','doing') AND (due_on IS NULL OR due_on <= $1::date)
     ORDER BY due_on NULLS LAST, (status = 'doing') DESC, id LIMIT 20`,
    [now],
  );
  for (const t of tasks) items.push({ key: `task:${t.id}`, kind: 'task', text: t.title });
  return { day: now, items };
}

export async function reminded(body: unknown): Promise<{ ok: true }> {
  const keys = body && typeof body === 'object' ? (body as Record<string, unknown>).keys : null;
  if (
    !Array.isArray(keys)
    || keys.length > 100
    || keys.some((k): boolean => typeof k !== 'string' || !/^[a-z]+:\d+(:\d{4}-\d{2}-\d{2}:(day|ahead))?$/.test(k))
  ) {
    throw new HttpError(400, 'keys must be a list of reminder keys');
  }
  for (const k of (keys as string[]).filter((key) => !/^task:/.test(key))) {
    await db.query('INSERT INTO reminders_sent (key) VALUES ($1) ON CONFLICT DO NOTHING', [k]);
  }
  return { ok: true };
}
