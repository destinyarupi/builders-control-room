'use strict';

/* Small helpers */

const $ = (id) => document.getElementById(id);
const view = $('view');
const editor = $('editor');

let brand = {
  name: "Builder's Control Room",
  ownerName: 'Builder',
  logo: '/logo.svg',
  currency: { code: 'USD', symbol: '$', locale: 'en-US' },
  timezone: 'UTC',
};

function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else if (k === 'value') el.value = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...kids.flat(3).filter((c) => c !== null && c !== undefined && c !== false));
  return el;
}

async function api(path, method, body) {
  let res;
  try {
    res = await fetch('/api/' + path, {
      method: method || 'GET',
      headers: body ? { 'Content-Type': body instanceof Blob ? body.type : 'application/json' } : {},
      body: body instanceof Blob ? body : body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new Error('Could not reach the dashboard. Check your connection.');
  }
  if (res.status === 401) {
    location.reload();
    return new Promise(() => {});
  }
  const data = await res.json();
  if (!res.ok) throw new Error(data.error);
  return data;
}

let toastTimer;
function toast(message, bad) {
  const el = $('toast');
  el.textContent = message;
  el.className = bad ? 'on bad' : 'on';
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.className = ''; }, bad ? 6000 : 2500);
}

const money = (n) => brand.currency.symbol + Number(n).toLocaleString(brand.currency.locale, {
  minimumFractionDigits: n % 1 ? 2 : 0,
  maximumFractionDigits: 2,
});
const count = (n, one, many) => `${n.toLocaleString('en-GB')} ${n === 1 ? one : many || one + 's'}`;
const niceDate = (v) => new Date(v.length === 10 ? v + 'T12:00:00' : v).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
const niceTime = (v) => new Date(v).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const fullDate = (v) => new Date(v + 'T12:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
const daysLeft = (v) => {
  const days = Math.round((new Date(v + 'T00:00:00') - new Date().setHours(0, 0, 0, 0)) / 86400000);
  return days < 0 ? 'Expired' : days === 0 ? 'Last day' : `${days} day${days === 1 ? '' : 's'}`;
};
const isSoon = (v) => Boolean(v) && new Date(v + 'T00:00:00') - Date.now() < 14 * 86400000;
const isLate = (v) => new Date(v) < new Date();
const fileSize = (n) => (n < 1e6 ? `${Math.ceil(n / 1e3)} KB` : `${(n / 1e6).toFixed(1)} MB`);

function ago(v) {
  const mins = Math.max(0, Math.round((Date.now() - new Date(v)) / 60000));
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  if (mins < 1440) return `${Math.floor(mins / 60)}h ago`;
  return niceDate(v);
}

function inline(text) {
  return text.split(/(\*\*[^*]+\*\*|\[[^\]]+\]\(https?:\/\/[^\s)]+\)|https?:\/\/[^\s<>)]+[^\s<>).,;:!?'"])/).map((part, i) => {
    if (i % 2 === 0) return part;
    if (part.startsWith('**')) return h('strong', {}, inline(part.slice(2, -2)));
    const named = /^\[([^\]]+)\]\((.+)\)$/.exec(part);
    return h('a', { href: named ? named[2] : part, target: '_blank', rel: 'noopener' }, named ? named[1] : part);
  });
}

function prose(text) {
  const out = [];
  let list = null;
  let lines = null;
  for (const line of text.split('\n')) {
    const item = /^\s*(?:[-*]|(\d+)[.)])\s+(.*)$/.exec(line);
    if (item) {
      const tag = item[1] ? 'ol' : 'ul';
      if (!list || list.localName !== tag) out.push(list = h(tag, { start: item[1] }));
      list.append(h('li', {}, inline(item[2])));
      lines = null;
    } else if (!line.trim()) {
      lines = null;
    } else {
      list = null;
      if (lines) lines.append(h('br'), ...inline(line));
      else out.push(lines = h('p', {}, inline(line.replace(/^#+\s+/, ''))));
    }
  }
  return out;
}

/* Record list definitions */

const BILLED = { monthly: 'Monthly', yearly: 'Yearly' };
const TOOL_PLANS = { '': 'Not set', free: 'Free', paid: 'Paid' };
const USES = { '': 'Anything', personal: 'Personal', work: 'Work', website: 'Website' };
const PLATFORMS = { '': 'Not set', linkedin: 'LinkedIn', x: 'X', instagram: 'Instagram', threads: 'Threads', youtube: 'YouTube', newsletter: 'Newsletter', website: 'Website' };
const AREAS = { '': 'Not set', work: 'Work', jobs: 'Jobs', personal: 'Personal', side_project: 'Side project' };
const TASK_REPEATS = { '': 'Never', daily: 'Every day', weekly: 'Every week', monthly: 'Every month' };
const BUILDERS = { human: 'Human', claude: 'Claude', antigravity: 'Antigravity', codex: 'Codex', cursor: 'Cursor', other: 'Other' };
const ARCHIVE_MS = 14 * 86400000;

const isBrand = (r) => r.use_for === 'brand';
const hasOwnTab = (r) => isBrand(r) || r.use_for === 'website';
const goneOn = (r) => new Date(new Date(r.deleted_at).getTime() + 7 * 86400000).toISOString();
const fileName = (r) => `${r.title}.${{ 'image/jpeg': 'jpg', 'video/quicktime': 'mov', 'audio/mp4': 'm4a', 'audio/mpeg': 'mp3', 'audio/wav': 'wav' }[r.mime] || r.mime.split('/')[1]}`;
const isBrief = (r) => String(r.title || '').trim().toLowerCase() === 'read first: project brief';
const isArchivedBuild = (r) => r.status === 'done' && Date.now() - new Date(r.done_at || r.updated_at).getTime() >= ARCHIVE_MS;

const RESULTS = [['impressions', 'Views'], ['likes', 'Likes'], ['comments', 'Comments'], ['shares', 'Shares']];
function postResults(r) {
  const shown = RESULTS.filter(([k]) => typeof r[k] === 'number');
  return [
    shown.length > 0 && h('dl', { class: 'results' }, shown.map(([k, label]) => h('div', {}, h('dt', {}, label), h('dd', {}, r[k].toLocaleString('en-GB'))))),
    r.body && h('p', { class: 'post-text' }, r.body),
    r.url && h('a', { class: 'btn', href: r.url, target: '_blank', rel: 'noreferrer' }, 'Open the post'),
  ].filter(Boolean);
}

function openBrief(brief) {
  editor.classList.remove('popup');
  editor.replaceChildren(
    h('div', { class: 'editor' },
      h('div', { class: 'editor__head' },
        h('h2', { id: 'editor-title' }, 'Project brief'),
        h('button', { class: 'btn', type: 'button', onclick: () => editor.close() }, 'Close')),
      h('div', { class: 'editor__body' },
        h('div', { class: 'wide prose' }, brief.summary ? prose(brief.summary) : h('p', { class: 'muted' }, 'No project brief written yet.')),
        h('dl', { class: 'facts' },
          h('div', {}, h('dt', {}, 'Updated'), h('dd', {}, niceTime(brief.updated_at))),
          brief.next_step && h('div', {}, h('dt', {}, 'Note'), h('dd', {}, brief.next_step)))),
      h('div', { class: 'editor__foot' },
        h('button', { class: 'btn', type: 'button', onclick: () => { editor.close(); openEditor('builds', brief); } }, 'Edit')))
  );
  editor.showModal();
}

const LISTS = {
  leads: {
    title: 'Leads', one: 'lead', add: 'Add lead',
    intro: 'People who have asked about working with you.',
    empty: 'Add your first lead, or send form submissions from n8n to /api/ingest/leads.',
    name: (r) => r.name,
    sub: (r) => r.company || r.email,
    about: { label: 'Problem', value: (r) => r.problem },
    date: { label: 'Came in', value: (r) => niceDate(r.received_at) },
    statuses: {
      new: ['New', 'active'], replied: ['Replied', 'active'], call: ['Call booked', 'active'],
      proposal: ['Proposal sent', 'active'], won: ['Won', 'good'], lost: ['Lost', 'closed'],
    },
    fields: [
      ['name', 'Name', 'text', { required: true }], ['email', 'Email', 'email'], ['company', 'Company', 'text'], ['status', 'Status', 'status'],
      ['problem', 'Problem', 'textarea'], ['cost', 'Budget or impact', 'text'], ['timing', 'Timeline', 'text'],
      ['next_step', 'Next step', 'text', { wide: true }], ['due_at', 'Due', 'datetime-local'], ['notes', 'Notes', 'textarea'],
    ],
    facts: (r) => [
      ['Source', r.source === 'website' ? 'Website form' : 'Added by hand'], ['Page', r.page],
      ['Alert email', r.email_status], ['Auto-reply', r.autoreply_status],
    ],
  },
  jobs: {
    title: 'Jobs', one: 'application', add: 'Add job',
    intro: 'Every job application, where it stands and what comes next.',
    empty: 'Add the first role you want to track.',
    name: (r) => r.title || r.company,
    sub: (r) => (r.title ? r.company : null),
    columns: [
      { label: 'Next step', text: true, value: (r) => r.next_step },
      { label: 'Pay', value: (r) => r.pay },
      { label: 'Applied', value: (r) => r.sent_on && niceDate(r.sent_on) },
      { label: 'Due', value: (r) => r.due_at && niceTime(r.due_at), late: (r) => isLate(r.due_at) },
    ],
    statuses: {
      saved: ['Saved', ''], applied: ['Applied', 'active'], interview: ['Interview', 'active'],
      offer: ['Offer', 'good'], rejected: ['Rejected', 'closed'], withdrawn: ['Withdrawn', 'closed'],
    },
    fields: [
      ['title', 'Role', 'text'], ['company', 'Company', 'text', { required: true }], ['status', 'Status', 'status'], ['sent_on', 'Applied on', 'date'],
      ['next_step', 'Next step', 'text', { wide: true }], ['due_at', 'Due', 'datetime-local'], ['pay', 'Pay', 'text'],
      ['url', 'Link', 'url', { wide: true }], ['source', 'Found through', 'text'], ['contact', 'Recruiter', 'text'], ['email', 'Email', 'email'],
      ['place', 'Location or remote', 'text'], ['posted_on', 'Posted on', 'date'], ['notes', 'Notes', 'textarea'],
    ],
  },
  outreach: {
    title: 'Outreach', one: 'contact', add: 'Add contact',
    intro: 'People and companies you are reaching out to.',
    empty: 'Add the first person or company you want to contact.',
    name: (r) => r.contact || r.company,
    sub: (r) => (r.contact ? r.company : null),
    about: { label: 'Next step', value: (r) => r.next_step },
    date: { label: 'Sent', value: (r) => r.sent_on && niceDate(r.sent_on) },
    statuses: {
      to_contact: ['To contact', ''], sent: ['Sent', 'active'], replied: ['Replied', 'active'],
      call: ['Call booked', 'active'], won: ['Won', 'good'], closed: ['Closed', 'closed'],
    },
    fields: [
      ['company', 'Company', 'text', { required: true }], ['contact', 'Person', 'text'], ['status', 'Status', 'status'], ['sent_on', 'Sent on', 'date'],
      ['title', 'Topic', 'text', { wide: true }], ['next_step', 'Next step', 'text', { wide: true }], ['due_at', 'Due', 'datetime-local'],
      ['source', 'Channel', 'text'], ['email', 'Email', 'email'], ['reason', 'Why now', 'textarea', { rows: 2 }], ['url', 'Link', 'url', { wide: true }], ['notes', 'Notes', 'textarea'],
    ],
  },
  tasks: {
    title: 'Tasks', one: 'task', add: 'Add task',
    intro: 'Your open tasks and repeating routines. Open tasks also appear in Coming up on the overview.',
    empty: 'Add your first task.',
    name: (r) => r.title,
    sub: (r) => r.area && AREAS[r.area],
    checkbox: true,
    columns: [
      { label: 'Due', value: (r) => r.due_on && fullDate(r.due_on), late: (r) => r.due_on && new Date(r.due_on + 'T23:59:59') < new Date() },
      { label: 'Repeats', value: (r) => r.repeats && TASK_REPEATS[r.repeats] },
      { label: 'Notes', text: true, value: (r) => r.notes },
    ],
    statuses: { todo: ['To do', ''], doing: ['Doing', 'active'], done: ['Done', 'good'], dropped: ['Dropped', 'closed'] },
    closed: ['done', 'dropped'],
    groups: ['Open', 'Done'],
    fields: [
      ['title', 'Task', 'text', { required: true, wide: true }], ['status', 'Status', 'status'], ['area', 'Area', 'choice', { options: AREAS }],
      ['due_on', 'Due on', 'date'], ['repeats', 'Repeats', 'choice', { options: TASK_REPEATS }], ['notes', 'Notes', 'textarea'],
    ],
  },
  posts: {
    title: 'Posts', one: 'post', add: 'Add post',
    intro: 'Every post, from rough idea to published, with optional results.',
    edit: ['title', 'body', 'platform', 'status', 'post_at', 'notes'],
    empty: 'Write an idea above or click Add post.',
    draft: { status: 'draft' },
    name: (r) => r.title,
    sub: (r) => r.platform && PLATFORMS[r.platform],
    about: { label: 'Post', value: (r) => r.body },
    date: { label: 'Results', text: true, value: (r) => [[r.impressions, 'view'], [r.likes, 'like'], [r.comments, 'comment'], [r.shares, 'share']].filter(([n]) => n !== null).map(([n, one]) => count(n, one)).join(', ') },
    due: { label: 'Scheduled', value: (r) => r.post_at && niceTime(r.post_at), late: (r) => r.status !== 'posted' && isLate(r.post_at) },
    statuses: {
      idea: ['Idea', ''], draft: ['Draft', ''], scheduled: ['Scheduled', 'active'],
      posted: ['Posted', 'good'], skipped: ['Skipped', 'closed'],
    },
    groups: ['In progress', 'Done'],
    ideas: {
      empty: 'No ideas saved yet.',
      edit: ['title', 'notes', 'platform', 'status'],
      columns: [
        { label: 'Notes', value: (r) => r.notes, text: true },
        { label: 'Saved', value: (r) => niceDate(r.created_at) },
      ],
    },
    preview: (r) => r.status === 'posted' && postResults(r),
    fields: [
      ['title', 'Title', 'text', { required: true, wide: true }], ['platform', 'Platform', 'choice', { options: PLATFORMS }],
      ['topic', 'Topic', 'choice', { options: { '': 'Not set', work: 'Work', news: 'News', personal: 'Personal' } }], ['status', 'Status', 'status'],
      ['body', 'Post', 'textarea', { rows: 8 }], ['media', 'Gallery files', 'media', { wide: true }],
      ['post_at', 'Publish time', 'datetime-local'], ['url', 'Link to the post', 'url'],
      ['impressions', 'Views', 'number'], ['likes', 'Likes', 'number'], ['comments', 'Comments', 'number'], ['shares', 'Shares', 'number'], ['notes', 'Notes', 'textarea'],
    ],
  },
  tools: {
    title: 'Tools', one: 'tool', add: 'Add tool',
    intro: 'Every service you use, what it costs, and when plans renew or API keys expire. Keys themselves are never stored here.',
    empty: 'Add the first tool or service you use.',
    name: (r) => r.name,
    tables: [
      {
        title: 'Payments', sort: 'renews_on', edit: ['cost_amount', 'billing', 'renews_on', 'status', 'purpose'],
        columns: [
          { label: 'What it does', value: (r) => r.purpose, text: true },
          { label: 'Cost', value: (r) => (r.cost_amount === null ? '' : r.cost_amount ? money(r.cost_amount) : 'Free'), num: true },
          { label: 'Billed', value: (r) => r.cost_amount > 0 && BILLED[r.billing] },
          { label: 'Renews', value: (r) => r.renews_on && fullDate(r.renews_on), late: (r) => isSoon(r.renews_on) },
        ],
      },
      {
        title: 'Keys', sort: 'key_expires_on', only: (r) => r.key_name || r.key_expires_on, noStatus: true, edit: ['key_name', 'key_expires_on'], empty: 'No expiring keys tracked yet.',
        columns: [
          { label: 'Key label', value: (r) => r.key_name, text: true },
          { label: 'Expires', value: (r) => (r.key_expires_on ? fullDate(r.key_expires_on) : 'No date set'), late: (r) => isSoon(r.key_expires_on) },
          { label: 'Time left', value: (r) => r.key_expires_on && daysLeft(r.key_expires_on), late: (r) => isSoon(r.key_expires_on) },
        ],
      },
    ],
    statuses: { connected: ['Connected', 'good'], in_use: ['In use', 'active'], planned: ['Planned', ''], off: ['Off', 'closed'] },
    closed: ['off'],
    fields: [
      ['name', 'Name', 'text', { required: true }], ['status', 'Status', 'status'], ['purpose', 'What it does', 'text', { wide: true }],
      ['plan', 'Free or paid', 'choice', { options: TOOL_PLANS }], ['cost_amount', 'Price', 'number'],
      ['billing', 'Billed', 'choice', { options: { '': 'Not set', monthly: 'Every month', yearly: 'Every year' } }], ['cost_note', 'Cost note', 'text'],
      ['renews_on', 'Plan renews on', 'date'], ['key_expires_on', 'Key expires on', 'date'],
      ['key_name', 'Key label (never paste the key itself)', 'text', { wide: true }],
      ['url', 'Link', 'url', { wide: true }], ['notes', 'Notes', 'textarea'],
    ],
  },
  gallery: {
    title: 'Gallery', one: 'file',
    name: (r) => r.title,
    preview: (r) => [
      r.mime.startsWith('video/')
        ? h('video', { src: `/api/gallery/${r.id}/file`, controls: true, preload: 'metadata' })
        : r.mime.startsWith('audio/')
          ? h('audio', { src: `/api/gallery/${r.id}/file`, controls: true, preload: 'metadata' })
          : h('img', { class: isBrand(r) && 'on-gray', src: `/api/gallery/${r.id}/file`, alt: r.title }),
      h('a', { class: 'btn', href: `/api/gallery/${r.id}/file`, download: fileName(r) }, 'Download'),
    ],
    statuses: { ready: ['Ready to use', 'active'], used: ['Used', 'good'], archived: ['Archived', 'closed'] },
    fields: [
      ['title', 'Title', 'text', { required: true, wide: true }], ['status', 'Status', 'status'],
      ['use_for', 'Use for', 'choice', { options: { ...USES, brand: 'Brand asset' } }],
      ['origin', 'Origin', 'choice', { options: { upload: 'Uploaded', generated: 'Generated' } }], ['notes', 'Notes', 'textarea'],
    ],
    facts: (r) => [
      ['Number', String(r.id)], ['Added', niceDate(r.created_at)], ['Size', fileSize(r.bytes)],
      r.deleted_at && ['Deletes permanently', niceDate(goneOn(r))],
    ].filter(Boolean),
  },
  subscriptions: {
    title: 'Subscriptions', one: 'subscription', add: 'Add subscription',
    intro: 'Personal plans, renewal dates, and which card pays (last 4 digits only).',
    empty: 'Add your first subscription.',
    name: (r) => r.name,
    columns: [
      { label: 'Price', value: (r) => (r.amount === null ? 'Not filled in' : money(r.amount)), num: true },
      { label: 'Billed', value: (r) => BILLED[r.billing] },
      { label: 'Renews', value: (r) => r.renews_on && (r.status === 'ending' ? 'Ends ' : '') + fullDate(r.renews_on), late: (r) => r.renews_on && new Date(r.renews_on + 'T00:00:00') - Date.now() < 3 * 86400000 },
      { label: 'Card', value: (r) => r.card_last4 && `Ends in ${r.card_last4}` },
    ],
    statuses: { active: ['Active', 'good'], ending: ['Ending', 'active'], cancelled: ['Cancelled', 'closed'] },
    closed: ['cancelled'], groups: ['Active', 'Cancelled'],
    edit: ['amount', 'billing', 'renews_on', 'card_last4', 'status'],
    fields: [
      ['name', 'Name', 'text', { required: true, wide: true }], ['amount', 'Price', 'number'],
      ['billing', 'Billed', 'choice', { options: { monthly: 'Every month', yearly: 'Every year' } }],
      ['renews_on', 'Next renewal', 'date'], ['card_last4', 'Card (last 4 digits only)', 'last4'], ['status', 'Status', 'status'],
      ['remind_days', 'Remind days before', 'number'], ['url', 'Manage link', 'url', { wide: true }], ['notes', 'Notes', 'textarea'],
    ],
  },
  builds: {
    title: 'Build log', one: 'build', add: 'Add build',
    intro: 'Shared build log for you and your AI coding tools. Track what is being built, what needs review, and what shipped.',
    empty: 'Add the first build item or let an MCP client log its work here.',
    name: (r) => r.title,
    sub: (r) => r.project,
    exclude: isBrief,
    introFor: (rows) => {
      const brief = rows.find(isBrief);
      return brief
        ? [LISTS.builds.intro, ' ', h('button', { class: 'link link--inline', type: 'button', onclick: () => openBrief(brief) }, 'Project brief')]
        : LISTS.builds.intro;
    },
    tabs: (rows) => ({
      open: ['Open', rows.filter((r) => r.status !== 'done'), 'No open builds.'],
      done: ['Done', rows.filter((r) => r.status === 'done' && !isArchivedBuild(r)), 'No done builds.'],
      archive: ['Archive', rows.filter(isArchivedBuild), 'No archived builds yet. Done builds move here after 14 days.'],
    }),
    columns: [
      { label: 'Built by', value: (r) => BUILDERS[r.builder] || r.builder },
      { label: 'Next step', text: true, value: (r) => r.next_step },
      { label: 'Updated', value: (r) => niceTime(r.updated_at) },
    ],
    statuses: { doing: ['Building', 'active'], review: ['To review', 'active'], changes: ['Needs changes', 'active'], done: ['Done', 'good'] },
    closed: ['done'], groups: ['Open', 'Done'],
    facts: (r) => [r.url && ['Link', h('a', { class: 'link link--inline', href: r.url, target: '_blank', rel: 'noopener' }, r.url)]].filter(Boolean),
    fields: [
      ['title', 'Title', 'text', { required: true, wide: true }], ['builder', 'Built by', 'choice', { options: BUILDERS }], ['status', 'Status', 'status'],
      ['project', 'Project', 'text'], ['next_step', 'Next step', 'text', { wide: true }], ['url', 'Pull request or link', 'url', { wide: true }],
      ['summary', 'What changed', 'textarea'], ['review', 'Review notes', 'textarea'],
    ],
  },
};

const isClosed = (list, r) => (list.closed ? list.closed.includes(r.status) : ['good', 'closed'].includes(list.statuses[r.status][1]));

/* Editor panel */

function toInput(type, value) {
  if (value === null || value === undefined || value === '') return '';
  if (type !== 'datetime-local') return value;
  const d = new Date(value);
  return new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

function mediaPicker(input) {
  const grid = h('div', { class: 'picker' }, h('p', { class: 'muted' }, 'Loading the gallery'));
  api('gallery').then((rows) => {
    const chosen = input.value ? input.value.split(',').map((v) => Number(v)) : [];
    const usable = rows.filter((r) => chosen.includes(r.id) || (r.status !== 'archived' && !r.deleted_at));
    if (!usable.length) return grid.replaceChildren(h('p', { class: 'muted' }, 'The gallery is empty.'));
    grid.replaceChildren(...usable.map((r) => {
      const btn = h('button', {
        type: 'button', class: thumbClass(r), title: r.title, 'aria-label': r.title, 'aria-pressed': String(chosen.includes(r.id)),
        onclick: () => {
          const at = chosen.indexOf(r.id);
          if (at < 0) chosen.push(r.id);
          else chosen.splice(at, 1);
          btn.setAttribute('aria-pressed', String(at < 0));
          input.value = chosen.join(',');
        },
      }, thumbOf(r));
      return btn;
    }));
  }, (err) => grid.replaceChildren(h('p', { class: 'error' }, err.message)));
  return grid;
}

function openEditor(key, record, only, draft = {}) {
  const list = LISTS[key];
  const isNew = !record;
  const start = record || { status: Object.keys(list.statuses)[0] };
  const error = h('p', { class: 'error', role: 'alert' });
  const inputs = {};

  const fields = (only ? only.map((name) => list.fields.find((f) => f[0] === name)) : list.fields).map(([name, label, type, opts = {}]) => {
    const id = 'f-' + name;
    let input;
    if (type === 'status') {
      input = h('select', { id }, Object.entries(list.statuses).map(([v, [text]]) => h('option', { value: v }, text)));
    } else if (type === 'choice') {
      input = h('select', { id }, Object.entries(opts.options).map(([v, text]) => h('option', { value: v }, text)));
    } else if (type === 'textarea') {
      input = h('textarea', { id, rows: opts.rows || 4 });
    } else if (type === 'media') {
      input = h('input', { id, type: 'hidden' });
    } else {
      input = h('input', {
        id, type, required: opts.required, step: type === 'number' && 'any', min: type === 'number' && '0',
        ...(type === 'last4' && { type: 'text', inputmode: 'numeric', maxlength: 4, pattern: '[0-9]{4}', title: 'Only the last 4 digits' }),
      });
    }
    const blank = type === 'choice' && !('' in opts.options);
    input.value = blank && !start[name] ? opts.start || Object.keys(opts.options)[0] : toInput(type, start[name]);
    inputs[name] = { input, type, was: input.value };
    if (name in draft) input.value = draft[name];
    return h('div', { class: opts.wide || type === 'textarea' ? 'wide' : null }, type === 'media' ? [h('p', { class: 'label' }, label), input, mediaPicker(input)] : [h('label', { for: id }, label), input]);
  });

  const heading = h('h2', { id: 'editor-title' }, isNew ? list.add : list.name(record));
  const named = !isNew && list.fields.find(([name]) => record[name] === list.name(record));
  const rename = () => {
    const [name, label] = named;
    if (!inputs[name]) {
      const input = h('input', { type: 'text', required: true, 'aria-label': label });
      input.value = name in draft ? draft[name] : record[name];
      inputs[name] = { input, type: 'text', was: record[name] };
      heading.replaceChildren(input);
    }
    inputs[name].input.focus();
    inputs[name].input.select();
  };
  if (named) heading.replaceChildren(h('button', { class: 'rename', type: 'button', title: 'Click to change', onclick: rename }, list.name(record)));

  const facts = !isNew && list.facts ? list.facts(record).filter(([, v]) => v) : [];
  const save = h('button', { class: 'btn btn--primary', type: 'submit' }, 'Save');
  const changes = () =>
    Object.fromEntries(
      Object.entries(inputs)
        .filter(([, f]) => isNew || f.input.value !== f.was)
        .map(([name, f]) => [name, f.type === 'datetime-local' && f.input.value ? new Date(f.input.value).toISOString() : f.input.value])
    );

  async function submit(ev) {
    ev.preventDefault();
    const body = changes();
    if (!Object.keys(body).length) return editor.close();
    save.disabled = true;
    error.textContent = '';
    try {
      await api(isNew ? key : `${key}/${record.id}`, isNew ? 'POST' : 'PATCH', body);
      editor.close();
      toast(isNew ? `${list.one[0].toUpperCase()}${list.one.slice(1)} added` : 'Saved');
      render();
    } catch (err) {
      error.textContent = err.message;
      save.disabled = false;
    }
  }

  const inBin = record && record.deleted_at;
  const waits = key === 'gallery';
  const del = !isNew && !only && !inBin && h('button', { class: 'btn btn--danger', type: 'button' }, 'Delete');
  if (del) {
    del.addEventListener('click', async () => {
      if (!del.dataset.sure) {
        del.dataset.sure = '1';
        del.textContent = waits ? 'Press again to delete' : 'Press again to delete permanently';
        return;
      }
      del.disabled = true;
      try {
        await api(`${key}/${record.id}`, 'DELETE');
        editor.close();
        toast(waits ? 'Deleted. It stays in Archived for 7 days.' : 'Deleted');
        render();
      } catch (err) {
        error.textContent = err.message;
        del.disabled = false;
      }
    });
  }

  const back = inBin && h('button', {
    class: 'btn', type: 'button',
    onclick: async () => {
      back.disabled = true;
      try {
        await api(`${key}/${record.id}/restore`, 'POST', {});
        editor.close();
        toast('Restored');
        render();
      } catch (err) {
        error.textContent = err.message;
        back.disabled = false;
      }
    },
  }, 'Restore');

  const more = only && h('button', {
    class: 'btn', type: 'button',
    onclick: () => {
      const typed = Object.fromEntries(Object.entries(inputs).filter(([, f]) => f.input.value !== f.was).map(([name, f]) => [name, f.input.value]));
      editor.close();
      openEditor(key, record, null, typed);
    },
  }, 'All details');

  editor.classList.toggle('popup', Boolean(only));
  editor.replaceChildren(
    h('form', { class: 'editor', onsubmit: submit },
      h('div', { class: 'editor__head' },
        heading,
        h('button', { class: 'btn', type: 'button', onclick: () => editor.close() }, 'Close')),
      h('div', { class: 'editor__body' },
        !isNew && list.preview && list.preview(record) && h('div', { class: 'wide preview' }, list.preview(record)),
        fields,
        facts.length > 0 && h('dl', { class: 'facts' }, facts.map(([k, v]) => h('div', {}, h('dt', {}, k), h('dd', {}, v))))),
      h('div', { class: 'editor__foot' }, save, error, more, back, del))
  );
  editor.showModal();
  if (only && !(record && list.preview && list.preview(record))) inputs[only[0]].input.focus();
}

function askText({ title, label, value = '', rows = 3, max, button = 'Save', placeholder, save }) {
  const box = h('textarea', { rows, maxlength: max, required: true, placeholder, 'aria-label': label || title });
  box.value = value;
  const error = h('p', { class: 'error', role: 'alert' });
  const ok = h('button', { class: 'btn btn--primary', type: 'submit' }, button);
  editor.classList.add('popup');
  editor.replaceChildren(h('form', {
    class: 'editor',
    onsubmit: async (ev) => {
      ev.preventDefault();
      ok.disabled = true;
      try {
        await save(box.value);
        editor.close();
        render();
      } catch (err) {
        error.textContent = err.message;
        ok.disabled = false;
      }
    },
  },
  h('div', { class: 'editor__head' }, h('h2', { id: 'editor-title' }, title), h('button', { class: 'btn', type: 'button', onclick: () => editor.close() }, 'Close')),
  h('div', { class: 'editor__body' }, h('div', { class: 'wide' }, box)),
  h('div', { class: 'editor__foot' }, ok, error)));
  editor.showModal();
  box.focus();
}

/* Overview */

function head(title, intro, action) {
  return h('div', { class: 'head' }, h('div', {}, h('h1', {}, title), intro && h('p', {}, intro)), action);
}

function tile(label, value, note, href) {
  return h(href ? 'a' : 'div', { class: 'tile', href },
    h('p', { class: 'tile__label' }, label), h('p', { class: 'tile__value' }, value), h('p', { class: 'tile__note' }, note));
}

function costCard(title, link, costs, others, empty) {
  const parts = costs.parts.slice(0, 4);
  const rest = costs.parts.slice(4);
  if (rest.length) parts.push(rest.length === 1 ? rest[0] : { name: `${rest.length} other ${others}`, monthly: rest.reduce((sum, r) => sum + r.monthly, 0) });
  return h('section', { class: 'card' },
    h('div', { class: 'card__head' }, h('h2', {}, title), link),
    parts.length
      ? h('div', { class: 'split' },
          ringChart(parts.map((p) => ({ name: p.name, value: p.monthly })), money(Math.round(costs.total)), 'a month'),
          h('ul', { class: 'rows split__list' }, parts.map((p, i) =>
            h('li', { class: 'part-row' }, h('i', { class: `swatch part--${i + 1}` }), h('span', {}, p.name), h('span', { class: 'num' }, money(Math.round(p.monthly)))))))
      : h('p', { class: 'empty' }, empty));
}

function dueRow(item, open) {
  const isTask = item.entity === 'task';
  const late = !item.done && item.due_at && isLate(item.due_at);
  const li = h('li', { class: item.done ? 'done' : null },
    isTask && h('input', {
      type: 'checkbox', checked: item.done, 'aria-label': `Done: ${item.label}`,
      onchange: async (ev) => {
        const box = ev.target;
        box.disabled = true;
        try {
          await api('tasks/' + item.id, 'PATCH', { status: box.checked ? 'done' : 'todo' });
          li.classList.toggle('done', box.checked);
          toast(box.checked ? 'Done' : 'Back on the list');
        } catch (err) {
          box.checked = !box.checked;
          toast(err.message, true);
        }
        box.disabled = false;
      },
    }),
    h('button', { class: 'row', type: 'button', onclick: () => open(item) },
      h('span', {}, h('strong', {}, item.says)),
      h('span', { class: 'when' + (late ? ' late' : '') }, (late ? 'Late: ' : '') + (item.due_on ? niceDate(item.due_on) : item.due_at ? niceTime(item.due_at) : 'No date'))));
  return li;
}

function greeting(now) {
  const first = (me.name || brand.ownerName || 'Builder').trim().split(/\s+/)[0];
  const hour = now.getHours();
  if (hour < 12) return `Good morning, ${first}`;
  if (hour < 17) return `Good afternoon, ${first}`;
  return `Good evening, ${first}`;
}

function overviewNote(d) {
  const parts = [];
  if (Number(d.leads.new)) parts.push(`${count(d.leads.new, 'new lead')}`);
  if (Number(d.tasks.open)) parts.push(`${count(d.tasks.open, 'open task')}`);
  if (Number(d.expiring_keys)) parts.push(`${count(d.expiring_keys, 'key')} expiring soon`);
  return parts.length ? parts.join(', ') + '.' : 'Everything is quiet right now.';
}

async function overviewPage() {
  const d = await api('overview');
  const openDue = async (item) => {
    const key = { lead: 'leads', tool: 'tools', post: 'posts', task: 'tasks', subscription: 'subscriptions' }[item.entity] || (item.kind === 'job' ? 'jobs' : 'outreach');
    try {
      const record = (await api(key)).find((r) => r.id === item.id);
      if (record) openEditor(key, record);
      else toast('That record no longer exists', true);
    } catch (err) {
      toast(err.message, true);
    }
  };
  const now = new Date();
  return [
    head(greeting(now), overviewNote(d), h('p', {}, now.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' }))),
    h('div', { class: 'tiles' },
      tile('New leads', String(d.leads.new), `${d.leads.open} in progress, ${d.leads.total} total`, '#leads'),
      tile('Live jobs', String(d.jobs.live), `${d.jobs.interviews} at interview stage`, '#jobs'),
      tile('Live outreach', String(d.outreach.live), `${d.outreach.replies} replied`, '#outreach'),
      tile('Open tasks', String(d.tasks.open), d.tasks.done_today ? `${d.tasks.done_today} done today` : `${d.tasks.doing} in progress`, '#tasks')),
    h('div', { class: 'cols cols--2' },
      costCard('Tool costs', h('a', { class: 'link link--inline', href: '#tools' }, 'All tools'), d.money.tools, 'tools', 'Add a price to a tool and it shows here.'),
      costCard('Personal subscriptions', h('a', { class: 'link link--inline', href: '#subscriptions' }, 'All subscriptions'), d.money.subscriptions, 'subscriptions', 'Add a price to a subscription and it shows here.')),
    h('div', { class: 'cols cols--2 cols--lists' },
      h('section', { class: 'card' }, h('h2', {}, 'Latest changes'),
        d.activity.length
          ? h('ul', { class: 'rows', tabindex: '0' }, d.activity.map((a) =>
              h('li', {}, h('div', { class: 'row line' }, h('span', {}, a.label && h('strong', {}, a.label), a.label ? ' ' + a.detail : a.detail), h('span', { class: 'when' }, ago(a.at))))))
          : h('p', { class: 'empty' }, 'Changes you make will be listed here.')),
      h('section', { class: 'card' },
        h('div', { class: 'card__head' }, h('h2', {}, 'Coming up'), h('button', { class: 'link link--inline', type: 'button', onclick: () => openEditor('tasks') }, 'Add task')),
        d.due.length
          ? h('ul', { class: 'rows' + (d.due.some((item) => item.entity === 'task') ? ' ticks' : ''), tabindex: '0' }, d.due.map((item) => dueRow(item, openDue)))
          : h('p', { class: 'empty' }, 'Nothing is coming up. Add a task and it shows here.'))),
  ];
}

/* List pages */

const filters = { leads: 'open', jobs: 'open', outreach: 'open', tasks: 'open', tools: 'open', posts: 'ideas', subscriptions: 'open', builds: 'open', gallery: 'uploads' };

function ideaBox() {
  const text = h('textarea', { 'aria-label': 'New post idea', placeholder: 'Type an idea, as rough as you like', rows: 2, maxlength: 10000, required: true });
  const save = h('button', { class: 'btn btn--primary', type: 'submit' }, 'Save idea');
  return h('form', {
    class: 'idea',
    onsubmit: async (ev) => {
      ev.preventDefault();
      const idea = text.value.trim();
      if (!idea) return text.focus();
      const line = idea.replace(/\s+/g, ' ');
      const long = line.length > 100;
      save.disabled = true;
      try {
        await api('posts', 'POST', { title: long ? line.slice(0, 100).replace(/ \S*$/, '') + '...' : line, status: 'idea', ...(long && { notes: idea }) });
        toast('Idea saved');
        render();
      } catch (err) {
        toast(err.message, true);
        save.disabled = false;
      }
    },
  }, text, save);
}

async function listPage(key) {
  const list = LISTS[key];
  const raw = await api(key);
  const records = list.exclude ? raw.filter((r) => !list.exclude(r)) : raw;
  const hasSample = records.some((r) => r.is_sample);
  const add = h('button', { class: 'btn btn--primary', type: 'button', onclick: () => openEditor(key, null, null, list.draft) }, list.add);
  const top = head(list.title, list.introFor ? list.introFor(raw) : list.intro, add);
  const due = list.due || { label: 'Due', value: (r) => r.due_at && niceTime(r.due_at), late: (r) => isLate(r.due_at) };
  const onIdeas = filters[key] === 'ideas';
  const isIdea = (r) => Boolean(list.ideas) && r.status === 'idea';
  const tables = onIdeas ? [list.ideas] : list.tables || [{ edit: list.edit, columns: list.columns || [{ ...list.about, text: true }, list.date, due] }];
  const groups = list.tabs ? list.tabs(records) : {
    ...(list.ideas && { ideas: ['Ideas', records.filter(isIdea)] }),
    open: [list.groups ? list.groups[0] : list.closed ? 'In use' : 'Open', records.filter((r) => !isClosed(list, r) && !isIdea(r))],
    closed: [list.groups ? list.groups[1] : list.closed ? 'Off' : 'Closed', records.filter((r) => isClosed(list, r) && !isIdea(r))],
    all: ['All', records],
  };
  if (!Object.hasOwn(groups, filters[key])) filters[key] = Object.keys(groups)[0];
  const [, shown, groupEmpty] = groups[filters[key]];

  const statusPicker = (r) => {
    const paint = (el) => { el.dataset.tone = list.statuses[el.value][1]; };
    const el = h('select', { class: 'status', 'aria-label': `Status of ${list.name(r)}` },
      Object.entries(list.statuses).map(([v, [text]]) => h('option', { value: v }, text)));
    el.value = r.status;
    paint(el);
    el.addEventListener('change', async () => {
      el.disabled = true;
      try {
        await api(`${key}/${r.id}`, 'PATCH', { status: el.value });
        toast(`Moved to ${list.statuses[el.value][0]}`);
        render();
      } catch (err) {
        toast(err.message, true);
        el.value = r.status;
        paint(el);
        el.disabled = false;
      }
    });
    return el;
  };

  const recordTable = ({ columns, sort, only, noStatus, empty, edit }) => {
    const rows = only ? shown.filter(only) : [...shown];
    if (sort) rows.sort((a, b) => (a[sort] || '9999').localeCompare(b[sort] || '9999'));
    return h('div', { class: 'grid-table' }, h('table', { class: 'table records' },
      h('thead', {}, h('tr', {}, [{ label: 'Name' }, ...columns, !noStatus && { label: 'Status' }].filter(Boolean).map((c) => h('th', { scope: 'col', class: c.num && 'num' }, c.label)))),
      h('tbody', {}, rows.length
        ? rows.map((r) => {
            const nameContent = [
              h('button', { class: 'open', type: 'button' }, list.name(r)),
              r.is_sample && h('span', { class: 'sample-tag' }, 'Sample'),
            ];
            const nameCell = list.checkbox
              ? h('div', { class: 'task-cell' },
                  h('input', {
                    type: 'checkbox', checked: r.status === 'done', 'aria-label': `Done: ${r.title}`,
                    onchange: async (ev) => {
                      ev.target.disabled = true;
                      try {
                        await api(`tasks/${r.id}`, 'PATCH', { status: ev.target.checked ? 'done' : 'todo' });
                        render();
                      } catch (err) {
                        toast(err.message, true);
                        ev.target.checked = !ev.target.checked;
                        ev.target.disabled = false;
                      }
                    },
                  }),
                  h('div', {}, ...nameContent, list.sub && list.sub(r) && h('span', { class: 'sub' }, list.sub(r))))
              : [...nameContent, list.sub && list.sub(r) && h('span', { class: 'sub' }, list.sub(r))];
            return h('tr', {
              class: 'editable' + (list.checkbox && r.status === 'done' ? ' done' : ''),
              onclick: (ev) => { if (!ev.target.closest('select,input[type=checkbox]') && !getSelection().toString()) openEditor(key, r, edit); },
            },
            h('td', { class: 'name' }, nameCell),
            columns.map((c) => {
              const value = c.value(r) || null;
              const look = [c.text ? 'text' : 'fit', c.num && 'num', value && c.late && c.late(r) && !isClosed(list, r) && 'late'].filter(Boolean).join(' ');
              return h('td', { class: look, 'data-label': value && c.label }, value && (c.text ? h('span', { class: 'clamp' }, value) : value));
            }),
            !noStatus && h('td', { class: 'fit' }, statusPicker(r)));
          })
        : h('tr', {}, h('td', { class: 'none', colspan: columns.length + 2 }, records.length || onIdeas || filters[key] !== 'open' ? empty || groupEmpty || `No ${groups[filters[key]][0].toLowerCase()} ${list.one}s.` : list.empty)))));
  };

  return [
    top,
    hasSample && h('p', { class: 'sample-banner' }, 'Showing sample data marked with Sample. Remove it anytime with npm run sample:clear.'),
    h('div', { class: 'tabs', role: 'group', 'aria-label': 'Filter' }, Object.entries(groups).map(([id, [label, rows]]) =>
      h('button', { class: 'tab', type: 'button', 'aria-pressed': String(filters[key] === id), onclick: () => { filters[key] = id; render(); } }, `${label} (${rows.length})`))),
    onIdeas && ideaBox(),
    ...tables.flatMap((t) => (t.title ? [h('h2', { class: 'table-title' }, t.title), recordTable(t)] : [recordTable(t)])),
  ].filter(Boolean);
}

/* Tools & Connections */

function disconnectButton(app) {
  const btn = h('button', {
    class: 'btn btn--danger', type: 'button',
    onclick: async () => {
      if (!btn.dataset.sure) {
        btn.dataset.sure = '1';
        btn.textContent = 'Press again';
        return;
      }
      btn.disabled = true;
      try {
        await api('apps/' + app.id, 'DELETE');
        toast(`${app.app} disconnected`);
        render();
      } catch (err) {
        toast(err.message, true);
        btn.disabled = false;
      }
    },
  }, 'Disconnect');
  return btn;
}

async function copyConnectionsKey() {
  try {
    const { key } = await api('connections/key', 'POST');
    if (!key) throw new Error('CONNECTIONS_KEY is not set in .env yet.');
    await navigator.clipboard.writeText(key);
    toast('Key copied');
  } catch (err) {
    toast(err.message, true);
  }
}

function serviceWritesToggle(enabled) {
  const toggle = h('input', {
    id: 'allow-service-writes', type: 'checkbox', class: 'switch', role: 'switch', checked: enabled,
    onchange: async () => {
      toggle.disabled = true;
      try {
        const next = await api('settings/allow_service_writes', 'PATCH', { value: toggle.checked });
        me = next;
        toast(next.allow_service_writes ? 'Outside service changes switched on' : 'Outside service changes switched off');
      } catch (err) {
        toggle.checked = !toggle.checked;
        toast(err.message, true);
      }
      toggle.disabled = false;
    },
  });
  return h('div', { class: 'toggle-box' },
    h('div', { class: 'toggle-box__row' },
      h('div', {},
        h('label', { for: 'allow-service-writes' }, 'Allow changes and deletes in outside services'),
        h('p', { class: 'muted' }, 'Off by default. When off, connected AI apps can only read from your n8n services.')),
      toggle));
}

async function toolsPage() {
  const [{ tools }, list, apps, currentSettings] = await Promise.all([api('money'), listPage('tools'), api('apps'), api('settings')]);
  showMe(currentSettings);
  const biggest = tools.parts[0];
  const [top, ...rest] = list;
  const results = h('div', { 'aria-live': 'polite' }, h('p', { class: 'empty' }, 'Test whether your n8n connections workflow responds.'));
  const check = h('button', {
    class: 'btn', type: 'button',
    onclick: async () => {
      check.disabled = true;
      check.textContent = 'Checking';
      try {
        const found = await api('connections', 'POST');
        results.replaceChildren(h('ul', { class: 'rows' }, found.map((s) => h('li', {}, h('div', { class: 'row' },
          h('strong', {}, s.name), h('span', { class: s.ok ? 'ok' : 'late' }, s.detail))))));
      } catch (err) {
        results.replaceChildren(h('p', { class: 'error' }, err.message));
      }
      check.disabled = false;
      check.textContent = 'Check now';
    },
  }, 'Check now');

  return [
    top,
    h('div', { class: 'tiles tiles--3' },
      tile('Cost per month', money(Math.round(tools.total)), tools.missing.length ? `${count(tools.missing.length, 'cost')} not filled in yet` : 'Yearly plans are spread over 12 months'),
      tile('Cost per year', money(Math.round(tools.total * 12)), 'At current prices'),
      tile('Biggest cost', biggest ? biggest.name : 'None', biggest ? `${money(Math.round(biggest.monthly))} a month` : '')),
    ...rest,
    h('div', { class: 'cols cols--2' },
      h('section', { class: 'card' },
        h('div', { class: 'card__head' }, h('h2', {}, 'Connections (n8n)'), check),
        results,
        serviceWritesToggle(Boolean(currentSettings.allow_service_writes)),
        h('p', { class: 'muted' }, 'Service keys stay in your own n8n. ', h('button', { class: 'link link--inline', type: 'button', onclick: copyConnectionsKey }, 'Copy CONNECTIONS_KEY'))),
      h('section', { class: 'card' }, h('h2', {}, 'Apps with access'),
        apps.length
          ? h('ul', { class: 'rows' }, apps.map((a) => h('li', {}, h('div', { class: 'row' },
              h('span', {}, h('strong', {}, a.app), `Added ${niceDate(a.created_at)}, last used ${ago(a.last_used_at)}`), disconnectButton(a)))))
          : h('p', { class: 'empty' }, `None yet. In Claude or another MCP app, add ${location.origin}/mcp`))),
  ];
}

async function subscriptionsPage() {
  const d = await api('money');
  const [top, ...rest] = await listPage('subscriptions');
  if (!d.subscriptions.active) return [top, ...rest];
  return [
    top,
    h('div', { class: 'tiles tiles--3' },
      tile('Per month', money(Math.round(d.subscriptions.total)), d.subscriptions.missing.length ? `${count(d.subscriptions.missing.length, 'price')} not filled in yet` : 'Yearly plans are spread over 12 months'),
      tile('Per year', money(Math.round(d.subscriptions.total * 12)), 'At current prices'),
      tile('Active', String(d.subscriptions.active), 'Work tools are on the Tools page')),
    ...rest,
  ];
}

/* Gallery */

const isVideo = (r) => r.mime.startsWith('video/');
const isAudio = (r) => r.mime.startsWith('audio/');
const thumbClass = (r) => (isBrand(r) ? 'thumb on-gray' : 'thumb');
const thumbOf = (r) => (isAudio(r)
  ? [h('span', { class: 'thumb__audio' }, 'Audio'), h('span', { class: 'thumb__tag' }, ({ 'audio/mp4': 'M4A', 'audio/mpeg': 'MP3', 'audio/wav': 'WAV' }[r.mime] || 'Audio'))]
  : [
    isVideo(r) && !r.has_thumb ? h('video', { src: `/api/gallery/${r.id}/file#t=0.5`, muted: true, preload: 'metadata', tabindex: '-1' }) : h('img', { src: `/api/gallery/${r.id}/thumb`, alt: '', loading: 'lazy' }),
    isVideo(r) && h('span', { class: 'thumb__tag' }, 'Video'),
  ]);

async function makeThumb(file) {
  const url = URL.createObjectURL(file);
  try {
    const video = file.type.startsWith('video/');
    const el = document.createElement(video ? 'video' : 'img');
    await new Promise((resolve, reject) => {
      setTimeout(() => reject(new Error('too slow')), 15000);
      el.addEventListener('error', () => reject(new Error('cannot be drawn')));
      el.addEventListener(video ? 'seeked' : 'load', resolve);
      if (video) {
        el.muted = true;
        el.preload = 'auto';
        el.addEventListener('loadeddata', () => { el.currentTime = Math.min(1, el.duration / 2 || 0); });
      }
      el.src = url;
    });
    const w = el.videoWidth || el.naturalWidth;
    const t = el.videoHeight || el.naturalHeight;
    const scale = Math.min(1, 1024 / Math.max(w, t));
    const canvas = h('canvas', { width: Math.round(w * scale), height: Math.round(t * scale) });
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(el, 0, 0, canvas.width, canvas.height);
    return await new Promise((resolve) => { canvas.toBlob(resolve, 'image/jpeg', 0.8); });
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function put(path, body) {
  const res = await fetch('/api/gallery/' + path, { method: 'PUT', body });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error);
  return data;
}

const PIECE = 2 * 1024 * 1024;
async function uploadFile(file, useFor, onProgress) {
  const isLogo = useFor === 'brand';
  const title = file.name.replace(/\.[^.]+$/, '').slice(0, 300) || 'Untitled';
  const { upload } = await api('gallery/upload', 'POST', { size: file.size, title, ...(useFor && { use_for: useFor }) });
  let row;
  for (let at = 0; at < file.size; at += PIECE) {
    row = await put(`upload/${upload}?offset=${at}`, file.slice(at, at + PIECE));
    onProgress(Math.min(1, (at + PIECE) / file.size));
  }
  const small = !(isLogo && file.type.startsWith('image/')) && !file.type.startsWith('audio/') && !/\.(m4a|mp3|wav)$/i.test(file.name) && await makeThumb(file);
  if (small) await put(`${row.id}/thumb`, small);
}

let uploading = false;
async function uploadAll(files, status) {
  if (uploading || !files.length) return;
  uploading = true;
  const useFor = ['brand', 'website'].includes(filters.gallery) && filters.gallery;
  const failed = [];
  for (const [i, file] of files.entries()) {
    const say = (part) => { status.textContent = `Uploading ${i + 1} of ${files.length}: ${file.name}, ${Math.round(part * 100)}%`; };
    say(0);
    try {
      await uploadFile(file, useFor, say);
    } catch (err) {
      failed.push(`${file.name}: ${err.message}`);
    }
  }
  uploading = false;
  if (failed.length) toast(failed.join(' '), true);
  else toast(`${count(files.length, 'file')} added`);
  if (location.hash === '#gallery') render();
}

async function galleryPage() {
  const rows = await api('gallery');
  const status = h('p', { class: 'muted', role: 'status' });
  const input = h('input', { type: 'file', multiple: true, accept: 'image/jpeg,image/png,image/webp,image/gif,video/mp4,video/quicktime,video/webm,audio/mp4,audio/mpeg,audio/wav,.m4a,.mp3,.wav', hidden: true, onchange: () => uploadAll([...input.files], status) });
  const drop = h('div', {
    class: 'drop',
    ondragover: (ev) => { ev.preventDefault(); drop.classList.add('over'); },
    ondragleave: () => drop.classList.remove('over'),
    ondrop: (ev) => { ev.preventDefault(); drop.classList.remove('over'); uploadAll([...ev.dataTransfer.files], status); },
  },
  h('p', {}, `Drop ${{ brand: 'logos and brand files', website: 'pictures and videos for your website' }[filters.gallery] || 'photos, videos or audio clips'} here, or use Upload. JPG, PNG, WebP, GIF, MP4, MOV, WebM, M4A, MP3 and WAV, up to 500 MB each.`), status);

  const live = rows.filter((r) => r.status !== 'archived' && !r.deleted_at);
  const archived = rows.filter((r) => r.status === 'archived' && !r.deleted_at);
  const deleted = rows.filter((r) => r.deleted_at);
  const groups = {
    uploads: ['Uploads', live.filter((r) => r.origin === 'upload' && !isVideo(r) && !isAudio(r) && !hasOwnTab(r))],
    generated: ['Generated', live.filter((r) => r.origin === 'generated' && !isVideo(r) && !isAudio(r) && !hasOwnTab(r))],
    videos: ['Videos', live.filter((r) => isVideo(r) && !hasOwnTab(r))],
    audio: ['Audio', live.filter((r) => isAudio(r) && !hasOwnTab(r))],
    brand: ['Brand assets', live.filter(isBrand)],
    website: ['Website', live.filter((r) => r.use_for === 'website')],
    archived: ['Archived', [...archived, ...deleted]],
    all: ['All', live],
  };
  const shown = groups[filters.gallery][1];
  const grid = (files) => h('div', { class: 'grid-files' }, files.map((r) => h('button', { class: 'tilefile', type: 'button', onclick: () => openEditor('gallery', r) },
    h('span', { class: thumbClass(r) }, thumbOf(r)),
    h('strong', {}, r.title, r.is_sample && h('span', { class: 'sample-tag' }, 'Sample')),
    h('span', { class: 'muted' }, r.deleted_at ? `Deletes permanently on ${niceDate(goneOn(r))}` : [hasOwnTab(r) ? r.notes : USES[r.use_for || ''], r.status === 'used' && 'used'].filter(Boolean).join(', ')))));

  return [
    head('Gallery', 'Photos, videos, brand assets and audio clips.', h('button', { class: 'btn btn--primary', type: 'button', onclick: () => input.click() }, 'Upload')),
    input, drop,
    h('div', { class: 'tabs', role: 'group', 'aria-label': 'Filter' }, Object.entries(groups).map(([id, [label, list]]) =>
      h('button', { class: 'tab', type: 'button', 'aria-pressed': String(filters.gallery === id), onclick: () => { filters.gallery = id; render(); } }, `${label} (${list.length})`))),
    !shown.length ? h('p', { class: 'empty' }, 'Nothing here yet.')
      : filters.gallery !== 'archived' ? grid(shown)
        : [['Archived', 'These stay until you delete them.', archived], ['Deleted', 'Each one stays 7 days, then it is deleted permanently. Open it to restore it.', deleted]]
          .filter(([, , files]) => files.length)
          .map(([title, note, files]) => h('section', { class: 'filegroup' }, h('h2', {}, title), h('p', { class: 'muted' }, note), grid(files))),
  ].flat().filter(Boolean);
}

/* Settings */

const myFace = ({ name, photo }) => (photo ? h('img', { src: '/api/settings/photo?' + photo, alt: '' }) : (name || 'B').trim()[0].toUpperCase());
let me = { name: 'Builder', photo: null, allow_service_writes: false };
function showMe(mine) {
  me = mine;
  $('me').querySelector('.me').replaceChildren(myFace(mine));
  $('me').querySelector('.side__name').textContent = mine.name;
}

async function squareOf(file) {
  const picture = await createImageBitmap(file).catch(() => { throw new Error('That picture could not be read. Try a JPG or PNG.'); });
  const side = Math.min(picture.width, picture.height);
  const canvas = h('canvas', { width: 320, height: 320 });
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, 320, 320);
  ctx.drawImage(picture, (picture.width - side) / 2, (picture.height - side) / 3, side, side, 0, 0, 320, 320);
  return canvas.toDataURL('image/jpeg', 0.88);
}

async function settingsPage() {
  const mine = await api('settings');
  showMe(mine);
  const save = (key, value) => api('settings/' + key, 'PATCH', { value });
  const file = h('input', {
    type: 'file', accept: 'image/*', hidden: true,
    onchange: async () => {
      if (!file.files[0]) return;
      try {
        await save('photo', await squareOf(file.files[0]));
        toast('Picture updated');
        render();
      } catch (err) {
        toast(err.message, true);
      }
    },
  });
  const dark = h('input', {
    id: 'dark', type: 'checkbox', class: 'switch', role: 'switch', checked: document.documentElement.dataset.theme === 'dark',
    onchange: () => {
      const theme = dark.checked ? 'dark' : 'light';
      document.documentElement.dataset.theme = theme;
      localStorage.setItem('theme', theme);
    },
  });
  const line = (name, value, ...can) => h('li', { class: 'setting' }, h('span', {}, h('strong', {}, name), value && h('span', { class: 'clamp' }, value)), can);
  const edit = (label, open) => h('button', { class: 'btn', type: 'button', onclick: open }, label);

  return [
    head('Settings', 'Personal preferences and safety controls. Change name, logo, colour, currency and time zone in settings.json.'),
    h('div', { class: 'settings' },
      h('section', { class: 'card' },
        h('div', { class: 'profile' }, h('span', { class: 'me me--big' }, myFace(mine)), h('div', {}, h('h2', {}, mine.name), edit(mine.photo ? 'Change picture' : 'Add a picture', () => file.click()), file)),
        h('ul', { class: 'rows' },
          line('Display name', mine.name, edit('Change', () => askText({ title: 'Display name', value: mine.name, rows: 1, max: 60, save: (name) => save('name', name) }))),
          line(h('label', { for: 'dark' }, 'Dark mode'), null, dark),
          line('Sign out', null, edit('Sign out', async () => {
            try {
              await api('logout', 'POST');
              location.reload();
            } catch (err) {
              toast(err.message, true);
            }
          })))),
      h('section', { class: 'card' },
        h('h2', {}, 'Workspace and safety'),
        serviceWritesToggle(Boolean(mine.allow_service_writes)),
        h('ul', { class: 'rows' },
          line('Dashboard name', brand.name),
          line('Currency', `${brand.currency.code} (${brand.currency.symbol})`),
          line('Time zone', brand.timezone),
          line('MCP endpoint', `${location.origin}/mcp`)))),
  ];
}

/* Routing */

const PAGES = {
  overview: overviewPage,
  leads: () => listPage('leads'),
  jobs: () => listPage('jobs'),
  outreach: () => listPage('outreach'),
  tasks: () => listPage('tasks'),
  posts: () => listPage('posts'),
  gallery: galleryPage,
  tools: toolsPage,
  subscriptions: subscriptionsPage,
  builds: () => listPage('builds'),
  settings: settingsPage,
};
const TITLES = { builds: 'Build log' };
let turn = 0;
let shownPage = '';

async function render() {
  const [first] = location.hash.slice(1).split('/');
  const page = Object.hasOwn(PAGES, first) ? first : 'overview';
  const mine = ++turn;
  for (const a of document.querySelectorAll('.side nav a, #me')) {
    if (a.hash === '#' + page) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  }
  const here = document.querySelector('.side nav [aria-current]');
  if (here && matchMedia('(max-width:900px)').matches) here.parentElement.scrollLeft = here.offsetLeft - here.parentElement.offsetLeft - 16;
  view.classList.add('loading');
  let content;
  try {
    await initReady;
    content = await PAGES[page]();
  } catch (err) {
    content = [h('div', { class: 'empty empty--page' }, h('h2', {}, 'This page did not load'), h('p', {}, err.message), h('p', {}, h('button', { class: 'link', type: 'button', onclick: render }, 'Try again')))];
  }
  if (mine !== turn) return;
  view.classList.remove('loading');
  view.replaceChildren(...content);
  document.title = `${TITLES[page] || page[0].toUpperCase() + page.slice(1)} | ${brand.name}`;
  if (shownPage && shownPage !== page) {
    scrollTo(0, 0);
    view.focus({ preventScroll: true });
  }
  shownPage = page;
}

const initReady = Promise.all([
  fetch('/brand.json').then((r) => r.json()).then((b) => {
    brand = b;
    const logo = $('brand-logo');
    const nameEl = $('brand-name');
    if (logo && b.logo) logo.src = b.logo;
    if (nameEl && b.name) nameEl.textContent = b.name;
  }).catch(() => {}),
  api('settings').then(showMe).catch(() => {}),
]);

addEventListener('hashchange', render);
render();
