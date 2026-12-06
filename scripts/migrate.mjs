// Applies db/schema.sql (idempotent).
import fs from 'node:fs/promises';
import { db, sha256 } from '../server/core.js';

const sql = db();
const text = await fs.readFile(new URL('../db/schema.sql', import.meta.url), 'utf8');
await sql.unsafe(text);
await sql`create table if not exists app_meta (key text primary key, value text not null, updated_at timestamptz not null default now())`;
await sql`insert into app_meta (key, value) values ('schema_hash', ${sha256(text)}) on conflict (key) do update set value=excluded.value, updated_at=now()`;
const tables = await sql`select count(*)::int as n from information_schema.tables where table_schema='public'`;
console.log(`Schema applied. ${tables[0].n} tables in database.`);
await sql.end();
