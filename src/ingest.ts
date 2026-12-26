// Optional lead intake for n8n or a website contact form.
// Each row carries a ref so sending the same row twice never creates a duplicate.
import * as db from './db';
import { HttpError } from './http';

const MAX_ROWS = 500;

function rowsOf(body: unknown): Array<Record<string, unknown>> {
  const rows = Array.isArray(body) ? body : [body];
  if (!rows.length || rows.length > MAX_ROWS) throw new HttpError(400, `Send between 1 and ${MAX_ROWS} rows`);
  rows.forEach((row, i) => {
    if (!row || typeof row !== 'object' || Array.isArray(row)) throw new HttpError(400, `Row ${i + 1} is not an object`);
    const rec = row as Record<string, unknown>;
    if (rec.ref === undefined || rec.ref === null || rec.ref === '') throw new HttpError(400, `Row ${i + 1} has no ref`);
  });
  return rows as Array<Record<string, unknown>>;
}

function str(value: unknown, max: number): string | null {
  if (value === undefined || value === null) return null;
  return String(value).trim().slice(0, max) || null;
}

function need(value: string | null, name: string, i: number): string {
  if (value === null) throw new HttpError(400, `Row ${i + 1} has no ${name}`);
  return value;
}

function time(value: unknown, i: number): Date {
  if (value === undefined || value === null || value === '') return new Date();
  const d = new Date(String(value));
  if (Number.isNaN(d.getTime())) throw new HttpError(400, `Row ${i + 1} has a bad time`);
  return d;
}

export async function leads(body: unknown): Promise<{ received: number; added: number }> {
  const rows = rowsOf(body);
  return db.transaction(async (client) => {
    let added = 0;
    for (const [i, r] of rows.entries()) {
      const { rows: saved } = await client.query<{ id: number; name: string; is_new: boolean }>(
        `INSERT INTO leads (source, source_ref, name, email, company, problem, cost, timing, page, email_status, autoreply_status, received_at)
         VALUES ('website',$1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
         ON CONFLICT (source, source_ref) DO UPDATE SET
           email_status = COALESCE(EXCLUDED.email_status, leads.email_status),
           autoreply_status = COALESCE(EXCLUDED.autoreply_status, leads.autoreply_status)
         RETURNING id, name, (xmax = 0) AS is_new`,
        [
          str(r.ref, 100),
          need(str(r.name, 200), 'name', i),
          str(r.email, 320),
          str(r.company, 200),
          str(r.problem, 5000),
          str(r.cost, 500),
          str(r.when, 500),
          str(r.page, 500),
          str(r.email_status, 50),
          str(r.autoreply_status, 50),
          time(r.at, i),
        ],
      );
      if (saved[0].is_new) {
        added += 1;
        await client.query(
          "INSERT INTO activity (entity, entity_id, label, detail) VALUES ('lead',$1,$2,'came in from the website')",
          [saved[0].id, saved[0].name],
        );
      }
    }
    return { received: rows.length, added };
  });
}
