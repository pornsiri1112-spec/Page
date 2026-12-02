// Manage login accounts (there is no public sign-up page).
//   npm run user:create -- email@company.com "รหัสผ่าน" "ชื่อที่แสดง"
//   npm run user:password -- email@company.com "รหัสผ่านใหม่"
//   npm run user:list
//   npm run user:delete -- email@company.com
import bcrypt from 'bcryptjs';
import { db } from '../server/core.js';

const [cmd, email, a, b] = process.argv.slice(2);
const sql = db();
const fail = m => { console.error(m); process.exit(1); };
const checkPw = pw => { if (!pw || pw.length < 8) fail('รหัสผ่านต้องยาวอย่างน้อย 8 ตัวอักษร'); };
try {
  if (cmd === 'create') {
    if (!email || !email.includes('@')) fail('ใช้: npm run user:create -- email password "ชื่อ"');
    checkPw(a);
    await sql`insert into users (email, password_hash, display_name) values (${email}, ${await bcrypt.hash(a, 12)}, ${b || email.split('@')[0]})`;
    console.log(`สร้างบัญชี ${email} แล้ว`);
  } else if (cmd === 'password') {
    checkPw(a);
    const r = await sql`update users set password_hash=${await bcrypt.hash(a, 12)}, failed_logins=0, locked_until=null, updated_at=now() where email=${email} returning id`;
    console.log(r.length ? `เปลี่ยนรหัสผ่าน ${email} แล้ว` : `ไม่พบ ${email}`);
  } else if (cmd === 'list') {
    console.table(await sql`select email, display_name, last_login_at, created_at from users order by created_at`);
  } else if (cmd === 'delete') {
    const r = await sql`delete from users where email=${email} returning id`;
    console.log(r.length ? `ลบ ${email} แล้ว` : `ไม่พบ ${email}`);
  } else fail('คำสั่ง: create | password | list | delete');
} catch (e) {
  fail(e.code === '23505' ? 'อีเมลนี้มีบัญชีอยู่แล้ว' : e.message);
} finally { await sql.end(); }
