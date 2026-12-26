// Turns raw activity rows into short plain-language lines for the Overview feed,
// grouping repeated steps of the same action on one line.

export interface ActivityRow {
  entity: string;
  label: string;
  detail: string;
  at: string | Date;
}

export interface ActivitySummaryItem {
  label: string | null;
  at: string | Date;
  detail: string;
}

interface PlainItem {
  label: string;
  detail: string;
  at: string | Date;
  things?: string;
  names?: Set<string>;
  steps?: number;
  failed?: number;
}

const PLAIN: Record<string, (method: string, path: string) => string> = {
  GitHub: () => 'changed code in GitHub',
  Supabase: (_method, p) => (p.endsWith('/database/query') ? 'ran a database query' : 'changed Supabase settings'),
  n8n: () => 'worked on an automation in n8n',
  Gmail: (_method, p) => (p.endsWith('/send') ? 'sent an email' : 'changed something in Gmail'),
};

const THINGS: Record<string, string> = {
  lead: 'leads',
  tool: 'tools',
  gallery: 'files',
  post: 'posts',
  task: 'tasks',
  subscription: 'subscriptions',
  build: 'builds',
};

function plain(row: ActivityRow): PlainItem {
  const match = row.entity === 'connection' ? /^([A-Z]+) (\S*) from (.+): (.*)$/.exec(row.detail) : null;
  if (!match) {
    return { label: row.label, detail: row.detail, at: row.at, things: THINGS[row.entity], names: new Set([row.label]) };
  }
  const [, method, p, app, result] = match;
  const words = PLAIN[row.label] || (() => `made a change in ${row.label}`);
  return {
    label: row.label,
    detail: `${app} ${method === 'DELETE' ? 'deleted something' : words(method, p)}`,
    at: row.at,
    steps: 1,
    failed: /^(done|sent)$/.test(result) ? 0 : 1,
  };
}

export function summary(rows: ActivityRow[], limit: number): ActivitySummaryItem[] {
  const out: PlainItem[] = [];
  for (const row of rows.map(plain)) {
    const last = out[out.length - 1];
    if (last && row.steps && last.steps && last.label === row.label && last.detail === row.detail) {
      last.steps += 1;
      last.failed = (last.failed || 0) + (row.failed || 0);
    } else if (last && row.things && last.things === row.things && last.detail === row.detail && last.names) {
      last.names.add(row.label);
      if (last.names.size > 1) last.label = `${last.names.size} ${last.things}`;
    } else {
      out.push(row);
    }
  }
  return out.slice(0, limit).map(({ label, detail, at, steps, failed }) => ({
    label: steps ? null : label,
    at,
    detail:
      detail
      + (steps && steps > 1 ? `, ${steps} steps` : '')
      + (failed ? (steps && steps > 1 ? `, ${failed} failed` : ', but it failed') : ''),
  }));
}
