// Loads or removes clearly marked, made-up sample data.
// Usage:
//   npm run sample:load
//   npm run sample:clear
import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import config from '../src/config';
import * as db from '../src/db';
import { errorMessage } from '../src/http';

function dayOffset(days: number): string {
  return new Date(Date.now() + days * 86400000).toISOString().slice(0, 10);
}

function isoOffset(days: number, hour = 10): string {
  const d = new Date(Date.now() + days * 86400000);
  d.setUTCHours(hour, 0, 0, 0);
  return d.toISOString();
}

// Pure-Node PNG generator for sample gallery cards (no real photos).
function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const head = Buffer.from(type, 'ascii');
  const body = Buffer.concat([head, data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body), 0);
  return Buffer.concat([len, body, crc]);
}

function makeSamplePng(
  width: number,
  height: number,
  topColor: [number, number, number],
  bottomColor: [number, number, number],
): Buffer {
  const rows: Buffer[] = [];
  for (let y = 0; y < height; y++) {
    const row = Buffer.alloc(1 + width * 3);
    row[0] = 0;
    const t = y / Math.max(1, height - 1);
    const r = Math.round(topColor[0] + (bottomColor[0] - topColor[0]) * t);
    const g = Math.round(topColor[1] + (bottomColor[1] - topColor[1]) * t);
    const b = Math.round(topColor[2] + (bottomColor[2] - topColor[2]) * t);
    for (let x = 0; x < width; x++) {
      const box = x > 32 && x < width - 32 && y > 32 && y < height - 32;
      const border = box && (x < 36 || x > width - 36 || y < 36 || y > height - 36);
      row[1 + x * 3] = border ? 255 : r;
      row[2 + x * 3] = border ? 255 : g;
      row[3 + x * 3] = border ? 255 : b;
    }
    rows.push(row);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // RGB
  const idat = zlib.deflateSync(Buffer.concat(rows));
  return Buffer.concat([
    Buffer.from('\x89PNG\r\n\x1a\n', 'latin1'),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

export async function clearSampleData(): Promise<{ removed: number; galleryRemoved: number }> {
  if (!db.pool) throw new Error('DATABASE_URL is not set.');
  await db.migrate();
  const galleryIds = (await db.query<{ id: number }>('SELECT id FROM gallery WHERE is_sample = true')).rows.map((r) => r.id);
  let removed = 0;
  await db.transaction(async (client) => {
    for (const table of ['leads', 'opportunities', 'tools', 'gallery', 'posts', 'tasks', 'subscriptions', 'builds', 'activity']) {
      const res = await client.query(`DELETE FROM ${table} WHERE is_sample = true`);
      removed += res.rowCount || 0;
    }
  });
  if (config.dataDir) {
    const dir = path.join(config.dataDir, 'gallery');
    for (const id of galleryIds) {
      fs.rmSync(path.join(dir, String(id)), { force: true });
      fs.rmSync(path.join(dir, String(id) + '.thumb'), { force: true });
    }
  }
  return { removed, galleryRemoved: galleryIds.length };
}

export async function loadSampleData(): Promise<{ added: number; galleryFiles: number }> {
  if (!db.pool) throw new Error('DATABASE_URL is not set.');
  await db.migrate();
  await clearSampleData();

  let added = 0;
  const galleryFiles: Array<{ id: number; data: Buffer }> = [];

  await db.transaction(async (client) => {
    const leads: Array<Array<string | null>> = [
      ['Maya Lin', 'maya@northwind.example', 'Northwind Studio', 'Needs a weekly client status dashboard connected to their project tracker', '$3,000 budget', 'Next month', 'new', 'Send short scope note', isoOffset(1, 14), 'Sample lead for walkthroughs.'],
      ['Samir Patel', 'samir@pineconebakery.example', 'Pinecone Bakery', 'Manual wholesale orders coming in by email every morning', '10 hours a week', 'This quarter', 'call', 'Prepare demo before call', isoOffset(2, 16), 'Sample lead for walkthroughs.'],
      ['Elena Rostova', 'elena@harborlogistics.example', 'Harbor Logistics', 'CSV imports failing between warehouse app and billing sheet', 'Delayed invoices', 'Soon', 'proposal', 'Follow up on proposal', isoOffset(4, 11), 'Sample lead for walkthroughs.'],
    ];
    for (const r of leads) {
      await client.query(
        `INSERT INTO leads (name, email, company, problem, cost, timing, status, next_step, due_at, notes, is_sample)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,true)`,
        r,
      );
      added++;
    }

    const jobs: Array<Array<string | null>> = [
      ['job', 'Oakridge Labs', 'Full Stack Engineer', 'Jordan Lee', 'jobs@oakridge.example', 'https://oakridge.example/careers', 'Company site', 'interview', '$130k - $150k', 'Remote', dayOffset(-8), 'Technical screen scheduled', dayOffset(-5), 'Prep system design notes', isoOffset(3, 15), 'Sample job application.'],
      ['job', 'Cedar Ridge Software', 'Automation Engineer', 'Taylor Brooks', 'hiring@cedarridge.example', 'https://cedarridge.example/jobs', 'Referral', 'applied', '$120k - $135k', 'Remote', dayOffset(-4), 'Strong fit with Node and Postgres stack', dayOffset(-2), 'Send follow-up if no reply', isoOffset(6, 10), 'Sample job application.'],
    ];
    const outreach: Array<Array<string | null>> = [
      ['outreach', 'Brightleaf Roasters', 'Order automation workflow', 'Chris Morgan', 'chris@brightleaf.example', 'https://brightleaf.example', 'Email', 'replied', null, null, null, 'Growing wholesale accounts', dayOffset(-3), 'Reply with two time slots', isoOffset(1, 11), 'Sample outreach contact.'],
      ['outreach', 'Summit Fitness Club', 'Member onboarding dashboard', 'Priya Nair', 'priya@summitclub.example', 'https://summitclub.example', 'LinkedIn', 'sent', null, null, null, 'Opened a second studio', dayOffset(-2), 'Check back next week', isoOffset(5, 9), 'Sample outreach contact.'],
    ];
    for (const r of [...jobs, ...outreach]) {
      await client.query(
        `INSERT INTO opportunities (kind, company, title, contact, email, url, source, status, pay, place, posted_on, reason, sent_on, next_step, due_at, notes, is_sample)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,true)`,
        r,
      );
      added++;
    }

    const tools: Array<Array<string | number | null>> = [
      ['Cloud Host VPS', 'Runs Docker Compose, Postgres and n8n', 'in_use', 'paid', 18, 'monthly', null, 'VPS API token', dayOffset(9), dayOffset(12), 'https://cloud.example', 'Sample tool with a key expiring soon.'],
      ['GitHub', 'Source code hosting and Actions CI', 'connected', 'free', 0, 'monthly', 'Free tier', 'Personal access token', dayOffset(45), null, 'https://github.com/settings/tokens', 'Sample connected tool.'],
      ['n8n', 'Workflow automation and service proxy', 'connected', 'free', 0, 'monthly', 'Self-hosted', 'Webhook connections key', dayOffset(60), null, 'https://n8n.io', 'Sample self-hosted automation tool.'],
      ['Email Provider', 'Transactional alerts and inbox API', 'in_use', 'paid', 12, 'monthly', null, 'SMTP relay key', dayOffset(25), dayOffset(19), 'https://mail.example', 'Sample paid tool.'],
      ['Domain Registrar', 'Primary domain and DNS records', 'in_use', 'paid', 24, 'yearly', null, null, null, dayOffset(90), 'https://domains.example', 'Sample yearly tool.'],
    ];
    for (const r of tools) {
      await client.query(
        `INSERT INTO tools (name, purpose, status, plan, cost_amount, billing, cost_note, key_name, key_expires_on, renews_on, url, notes, is_sample)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,true)`,
        r,
      );
      added++;
    }

    const tasks: Array<Array<string | null>> = [
      ['Review open pull requests', 'work', 'doing', dayOffset(0), 'daily', 'Sample repeating daily task.'],
      ['Rotate expiring VPS API token', 'work', 'todo', dayOffset(2), null, 'Sample task linked to key expiry.'],
      ['Send weekly project update', 'work', 'todo', dayOffset(4), 'weekly', 'Sample repeating weekly task.'],
      ['Update portfolio case study', 'side_project', 'todo', dayOffset(7), null, 'Sample side project task.'],
    ];
    for (const r of tasks) {
      await client.query(
        `INSERT INTO tasks (title, area, status, due_on, repeats, notes, is_sample)
         VALUES ($1,$2,$3,$4,$5,$6,true)`,
        r,
      );
      added++;
    }

    const posts: Array<Array<string | number | null>> = [
      ['Why I keep all my tools and key expiry dates in one place', 'Short breakdown of how a single table prevents expired API keys from breaking automations.', 'linkedin', 'work', 'draft', isoOffset(2, 13), null, null, null, null, null, 'Sample draft post.'],
      ['Self-hosting a personal dashboard with Node and Postgres', 'Walkthrough of keeping dependencies small so upgrades stay painless.', 'x', 'work', 'posted', isoOffset(-4, 15), 'https://posts.example/self-hosting', 1240, 48, 9, 6, 'Sample published post with made-up numbers.'],
      ['Lesson from wiring MCP OAuth with PKCE', null, 'newsletter', 'work', 'idea', null, null, null, null, null, null, 'Sample rough idea.'],
    ];
    for (const r of posts) {
      await client.query(
        `INSERT INTO posts (title, body, platform, topic, status, post_at, url, impressions, likes, comments, shares, notes, is_sample)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,true)`,
        r,
      );
      added++;
    }

    const subscriptions: Array<Array<string | number | null>> = [
      ['Music Streaming', 'active', 11, 'monthly', dayOffset(5), '0000', 3, 'https://music.example', 'Sample monthly subscription.'],
      ['Cloud Backup', 'active', 72, 'yearly', dayOffset(28), '1111', 7, 'https://backup.example', 'Sample yearly subscription.'],
      ['Reading App', 'ending', 8, 'monthly', dayOffset(6), '0000', 3, 'https://reading.example', 'Sample subscription set to end.'],
    ];
    for (const r of subscriptions) {
      await client.query(
        `INSERT INTO subscriptions (name, status, amount, billing, renews_on, card_last4, remind_days, url, notes, is_sample)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,true)`,
        r,
      );
      added++;
    }

    const builds: Array<Array<string | null>> = [
      ['Read first: project brief', 'human', 'Workspace', 'doing', 'Sample project brief.\n\nKeep stack notes, release rules, and key decisions here so every builder and AI assistant reads the same context before making changes.', null, 'Update when project goals change.', null, null],
      ['Add CSV export to Leads page', 'claude', 'Control Room', 'review', 'Added a clean export endpoint and unit test.', null, 'Review the pull request before merging.', 'https://github.com/example/repo/pull/12', null],
      ['Set up Docker Compose stack', 'human', 'Control Room', 'done', 'Verified local Postgres startup and health check.', 'Clean compose file and no default secrets.', 'Nothing left.', 'https://github.com/example/repo/pull/9', isoOffset(-2, 12)],
    ];
    for (const r of builds) {
      await client.query(
        `INSERT INTO builds (title, builder, project, status, summary, review, next_step, url, done_at, is_sample)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,true)`,
        r,
      );
      added++;
    }

    if (config.dataDir) {
      const sampleImages = [
        { title: 'Sample launch banner', origin: 'generated', use_for: 'work', notes: 'Generated placeholder graphic.', bytes: makeSamplePng(480, 320, [62, 106, 225], [32, 56, 130]) },
        { title: 'Sample UI card', origin: 'upload', use_for: 'website', notes: 'Generated placeholder graphic.', bytes: makeSamplePng(480, 320, [29, 122, 70], [18, 74, 44]) },
      ];
      for (const img of sampleImages) {
        const { rows } = await client.query<{ id: number }>(
          `INSERT INTO gallery (title, origin, use_for, status, notes, mime, bytes, has_thumb, is_sample)
           VALUES ($1,$2,$3,'ready',$4,'image/png',$5,false,true) RETURNING id`,
          [img.title, img.origin, img.use_for, img.notes, img.bytes.length],
        );
        galleryFiles.push({ id: rows[0].id, data: img.bytes });
        added++;
      }
    }

    const activities: Array<[string, string, string]> = [
      ['lead', 'Maya Lin', 'added (sample)'],
      ['tool', 'Cloud Host VPS', 'updated (sample)'],
      ['build', 'Add CSV export to Leads page', 'moved to review (sample)'],
      ['task', 'Review open pull requests', 'moved to doing (sample)'],
    ];
    for (const [entity, label, detail] of activities) {
      await client.query('INSERT INTO activity (entity, label, detail, is_sample) VALUES ($1,$2,$3,true)', [entity, label, detail]);
    }
  });

  if (config.dataDir && galleryFiles.length) {
    const dir = path.join(config.dataDir, 'gallery');
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    for (const f of galleryFiles) {
      fs.writeFileSync(path.join(dir, String(f.id)), f.data, { mode: 0o600 });
    }
  }

  return { added, galleryFiles: galleryFiles.length };
}

async function main(): Promise<void> {
  const cmd = process.argv[2];
  if (cmd === 'load') {
    const out = await loadSampleData();
    console.log(`Loaded ${out.added} sample records (${out.galleryFiles} gallery previews). Run "npm run sample:clear" to remove them.`);
  } else if (cmd === 'clear') {
    const out = await clearSampleData();
    console.log(`Removed ${out.removed} sample rows (${out.galleryRemoved} sample gallery files). Real records were not touched.`);
  } else {
    console.error('Usage: node dist/scripts/sample-data.js <load|clear>');
    process.exitCode = 1;
  }
  if (db.pool) await db.pool.end();
}

if (require.main === module) {
  main().catch((err: unknown) => {
    console.error('sample-data failed:', errorMessage(err));
    process.exit(1);
  });
}
