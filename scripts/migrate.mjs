// Applies db/schema.sql (idempotent).
import fs from 'node:fs/promises';
import { db } from '../server/core.js';

const sql = db();
await sql.unsafe(await fs.readFile(new URL('../db/schema.sql', import.meta.url), 'utf8'));
const tables = await sql`select count(*)::int as n from information_schema.tables where table_schema='public'`;
console.log(`Schema applied. ${tables[0].n} tables in database.`);
await sql.end();
