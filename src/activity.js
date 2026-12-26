'use strict';

// Turns raw activity rows into short plain-language lines for the Overview feed,
// grouping repeated steps of the same action on one line.
const PLAIN = {
  GitHub: () => 'changed code in GitHub',
  Supabase: (method, path) => (path.endsWith('/database/query') ? 'ran a database query' : 'changed Supabase settings'),
  n8n: () => 'worked on an automation in n8n',
  Gmail: (method, path) => (path.endsWith('/send') ? 'sent an email' : 'changed something in Gmail'),
};
const THINGS = { lead: 'leads', tool: 'tools', gallery: 'files', post: 'posts', task: 'tasks', subscription: 'subscriptions', build: 'builds' };

function plain(row) {
  const [, method, path, app, result] = (row.entity === 'connection' && /^([A-Z]+) (\S*) from (.+): (.*)$/.exec(row.detail)) || [];
  if (!method) return { label: row.label, detail: row.detail, at: row.at, things: THINGS[row.entity], names: new Set([row.label]) };
  const words = PLAIN[row.label] || (() => `made a change in ${row.label}`);
  return { label: row.label, detail: `${app} ${method === 'DELETE' ? 'deleted something' : words(method, path)}`, at: row.at, steps: 1, failed: /^(done|sent)$/.test(result) ? 0 : 1 };
}

function summary(rows, limit) {
  const out = [];
  for (const row of rows.map(plain)) {
    const last = out[out.length - 1];
    if (last && row.steps && last.steps && last.label === row.label && last.detail === row.detail) {
      last.steps += 1;
      last.failed += row.failed;
    } else if (last && row.things && last.things === row.things && last.detail === row.detail) {
      last.names.add(row.label);
      if (last.names.size > 1) last.label = `${last.names.size} ${last.things}`;
    } else out.push(row);
  }
  return out.slice(0, limit).map(({ label, detail, at, steps, failed }) => ({
    label: steps ? null : label, at,
    detail: detail + (steps > 1 ? `, ${steps} steps` : '') + (failed ? (steps > 1 ? `, ${failed} failed` : ', but it failed') : ''),
  }));
}

module.exports = { summary };
