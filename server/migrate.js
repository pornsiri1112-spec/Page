// Applies db/schema.sql automatically the first time a server instance handles a request,
// so a redeploy is enough to upgrade the database (no manual "npm run db:migrate").
// The schema is idempotent; a hash in app_meta skips the work when nothing changed,
// and a transaction-level advisory lock stops two instances migrating at once.
import fs from 'node:fs';
import { db, sha256, env } from './core.js';

const SCHEMA_URL = new URL('../db/schema.sql', import.meta.url);
let done = null;

export function ensureSchema() {
  if (done) return done;
  done = (async () => {
    if (!env.DATABASE_URL || process.env.AUTO_MIGRATE === 'false') return;
    const text = fs.readFileSync(SCHEMA_URL, 'utf8');
    const hash = sha256(text);
    const sql = db();
    await sql`create table if not exists app_meta (key text primary key, value text not null, updated_at timestamptz not null default now())`;
    const [cur] = await sql`select value from app_meta where key='schema_hash'`;
    if (cur?.value === hash) return;
    await sql.begin(async tx => {
      await tx`select pg_advisory_xact_lock(727201)`;
      const [again] = await tx`select value from app_meta where key='schema_hash'`;
      if (again?.value === hash) return;
      await tx.unsafe(text);
      await tx`insert into app_meta (key, value) values ('schema_hash', ${hash})
        on conflict (key) do update set value=excluded.value, updated_at=now()`;
    });
    console.log('Database schema updated');
  })().catch(e => {
    console.error('Automatic migration failed (run npm run db:migrate manually):', e.message);
    done = null; // retry on the next request
  });
  return done;
}
