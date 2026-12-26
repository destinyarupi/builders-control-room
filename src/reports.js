'use strict';

const db = require('./db');
const personal = require('./personal');
const { summary } = require('./activity');
const config = require('./config');

const all = async (sql, params) => (await db.query(sql, params)).rows;

async function overview() {
  const tz = config.timezone;
  const [leads, jobs, outreach, tasks, due, activity, money, expiringKeys] = await Promise.all([
    all("SELECT count(*) FILTER (WHERE status = 'new') AS new, count(*) FILTER (WHERE status IN ('replied','call','proposal')) AS open, count(*) AS total FROM leads"),
    all("SELECT count(*) FILTER (WHERE status IN ('applied','interview','offer')) AS live, count(*) FILTER (WHERE status = 'interview') AS interviews, count(*) AS total FROM opportunities WHERE kind = 'job'"),
    all("SELECT count(*) FILTER (WHERE status IN ('sent','replied','call')) AS live, count(*) FILTER (WHERE status IN ('replied','call')) AS replies, count(*) AS total FROM opportunities WHERE kind = 'outreach'"),
    all("SELECT count(*) FILTER (WHERE status IN ('todo','doing')) AS open, count(*) FILTER (WHERE status = 'doing') AS doing, count(*) FILTER (WHERE status = 'done' AND (updated_at AT TIME ZONE $1)::date = (now() AT TIME ZONE $1)::date) AS done_today FROM tasks", [tz]),
    all(`SELECT t.*, false AS done FROM (
           SELECT 'lead' AS entity, NULL AS kind, id, name AS label, next_step, concat_ws(': ', name, COALESCE(NULLIF(next_step, ''), 'follow up')) AS says, due_at, NULL::date AS due_on FROM leads
             WHERE due_at IS NOT NULL AND status NOT IN ('won','lost')
           UNION ALL
           SELECT 'opportunity', kind, id, concat_ws(', ', company, title), next_step, concat_ws(': ', concat_ws(', ', company, title), COALESCE(NULLIF(next_step, ''), 'follow up')), due_at, NULL FROM opportunities
             WHERE due_at IS NOT NULL AND status NOT IN ('offer','rejected','withdrawn','won','closed')
           UNION ALL
           SELECT 'post', NULL, id, title, CASE status WHEN 'scheduled' THEN 'Scheduled' ELSE 'Finish this post' END,
             CASE WHEN status = 'scheduled' THEN 'Post goes out: ' ELSE 'Finish the post: ' END || title, post_at, NULL FROM posts
             WHERE post_at IS NOT NULL AND status NOT IN ('posted','skipped')
           UNION ALL
           SELECT entity, NULL, id, label, step, says, (day + 1)::timestamp AT TIME ZONE $1, day FROM (
             SELECT 'tool' AS entity, id, name AS label, 'Replace the API key' AS step, 'Replace the API key for ' || name AS says, key_expires_on AS day, 14 AS ahead FROM tools WHERE status <> 'off'
             UNION ALL SELECT 'tool', id, name, 'Renew the plan', 'Renew ' || name, renews_on, 14 FROM tools WHERE status <> 'off'
             UNION ALL SELECT 'subscription', id, name, CASE status WHEN 'ending' THEN 'Subscription ends' ELSE 'Subscription renews' END, name || CASE status WHEN 'ending' THEN ' ends' ELSE ' renews' END, renews_on, 7 FROM subscriptions WHERE status <> 'cancelled'
           ) d WHERE day <= (now() AT TIME ZONE $1)::date + ahead
         ) t
         UNION ALL
         SELECT 'task', NULL, id, title, CASE status WHEN 'doing' THEN 'Task, in progress' ELSE 'Task' END, title, (due_on + 1)::timestamp AT TIME ZONE $1, due_on, status = 'done' FROM tasks
           WHERE status IN ('todo','doing') OR (status = 'done' AND (updated_at AT TIME ZONE $1)::date = (now() AT TIME ZONE $1)::date)
         ORDER BY due_at NULLS LAST, id LIMIT 100`, [tz]),
    all('SELECT entity, label, detail, at FROM activity ORDER BY at DESC, id DESC LIMIT 400'),
    personal.money(),
    all("SELECT count(*) AS count FROM tools WHERE status <> 'off' AND key_expires_on IS NOT NULL AND key_expires_on <= (now() AT TIME ZONE $1)::date + 14", [tz]),
  ]);
  return {
    leads: leads[0],
    jobs: jobs[0],
    outreach: outreach[0],
    tasks: tasks[0],
    expiring_keys: expiringKeys[0].count,
    due,
    activity: summary(activity, 30),
    money,
  };
}

module.exports = { overview };
