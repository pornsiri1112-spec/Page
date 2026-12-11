// Seeds clearly-flagged mock data (facebook_pages.is_demo = true) so the UI can be tried
// before Meta is connected. The dashboard shows a "Mock" badge while any demo page exists.
//   npm run seed:demo           add demo data
//   npm run seed:demo:remove    delete all demo data (real data is untouched)
import crypto from 'node:crypto';
import { db, encrypt, env } from '../server/core.js';

const sql = db();
const remove = async () => {
  const r = await sql`delete from facebook_pages where is_demo returning id`; // cascades the demo pages' assignments
  await sql`delete from meta_connections where meta_user_id like 'demo_%'`;
  // Demo employees may also have been assigned to real pages by hand: those assignment rows go too.
  await sql`delete from page_assignments where employee_id in (select id from employees where is_demo)`;
  const e = await sql`delete from employees where is_demo returning id`;
  console.log(`ลบเพจตัวอย่าง ${r.length} เพจ และพนักงานตัวอย่าง ${e.length} คนแล้ว`);
};
if (process.argv.includes('--remove')) { await remove(); await sql.end(); process.exit(0); }
await remove();

let s = 11;
// R2 drives only the report metrics, so adding them left the rest of the demo data unchanged
let s2 = 7; const R2 = () => (s2 = s2 * 16807 % 2147483647) / 2147483647;
const R = () => (s = s * 16807 % 2147483647) / 2147483647, ri = (a, b) => Math.floor(a + R() * (b - a + 1)), pick = a => a[Math.floor(R() * a.length)];
const DAYS = 120, today = new Date(); today.setHours(0, 0, 0, 0);
const dayDate = i => { const d = new Date(today); d.setDate(d.getDate() - (DAYS - 1 - i)); return d; };
const iso = d => d.toISOString().slice(0, 10);

const conns = await sql`insert into meta_connections (meta_user_id, account_name, owner_label, status, granted_scopes, last_verified_at) values
  ('demo_1', 'Marketing Central (ตัวอย่าง)', 'ทีมการตลาด', 'CONNECTED', ${['pages_show_list', 'pages_read_engagement', 'read_insights']}, now()),
  ('demo_2', 'บัญชีพนักงาน (ตัวอย่าง)', 'พนักงาน', 'CONNECTED', ${['pages_show_list', 'pages_read_engagement', 'read_insights']}, now() - interval '3 hours')
  returning id`;

const PAGES = [
  ['ครัวบ้านสวน', 'AUTHORIZED', 'CONNECTED', 0, 182400, 42000, .62, ['ต้มยำกุ้งน้ำข้นสูตรร้าน', 'ผัดกะเพราหมูกรอบ', 'ขนมไทยทำง่ายขายดี', 'แกงเขียวหวานไก่', 'น้ำพริกกะปิ 5 นาที', 'ข้าวผัดปู']],
  ['เที่ยวไทยไปกับเรา', 'AUTHORIZED', 'CONNECTED', 0, 96300, 24000, .5, ['ทะเลหมอกน่าน', 'คาเฟ่ลับเชียงใหม่', 'เกาะกูด 3 วัน 2 คืน', 'ตลาดน้ำอัมพวา', 'ขับรถเที่ยวเขาใหญ่', 'ภูชี้ฟ้าหน้าหนาว']],
  ['น้องหมาแสนรู้', 'AUTHORIZED', 'TOKEN_EXPIRING', 1, 231000, 51000, .75, ['สอนนั่งใน 3 วัน', 'น้องหมาเจอหิมะครั้งแรก', 'รีวิวอาหารสุนัข', 'อาบน้ำให้น้องหมา', 'น้องหมากับลูกแมว', 'ของเล่นทำเอง']],
  ['สมาร์ทโฮมไทย', 'AUTHORIZED', 'SYNC_FAILED', 1, 38200, 9000, .4, ['รีวิวกล้องวงจรปิด', 'ตั้งค่าไฟอัจฉริยะ', 'ประตูดิจิทัลรุ่นใหม่', 'เซนเซอร์ประหยัดไฟ', 'ปลั๊กอัจฉริยะ']],
  ...['ทีมขายภาคเหนือ', 'ทีมขายภาคอีสาน', 'ทีมขายภาคใต้', 'ทีมขายกรุงเทพฯ', 'ทีมขายภาคตะวันออก', 'ทีมขายภาคกลาง', 'ทีมขายออนไลน์'].map((n, k) =>
    [n + ' (พนักงาน)', 'PUBLIC', 'PUBLIC', null, ri(8000, 90000), 0, .45, ['รีวิวสินค้าใหม่', 'โปรโมชันประจำสัปดาห์', 'ไลฟ์ขายของคืนนี้', 'ลูกค้ารีวิว', 'เปิดตัวสินค้า', 'ถาม-ตอบสินค้า']]),
  ['เรื่องเล่ายามดึก', 'AUTHORIZED', 'CONNECTED', 0, 85, 0, 0, []], // new page: no clips yet
];

let nPosts = 0;
for (const [name, src, status, conn, fol, base, vid, topics] of PAGES) {
  const failCut = status === 'SYNC_FAILED' ? DAYS - 2 : DAYS;
  const [p] = await sql`insert into facebook_pages (meta_page_id, name, followers_count, status, is_demo, last_synced_at, last_sync_error, added_at, page_url)
    values (${'demo' + ri(1e9, 9e9)}, ${name}, ${fol}, ${status}, true, ${status === 'SYNC_FAILED' ? new Date(Date.now() - 52 * 36e5) : new Date(Date.now() - R() * 50 * 6e4)},
      ${status === 'SYNC_FAILED' ? 'OAuthException #190: Page access token ถูกเพิกถอน' : null}, ${new Date(Date.now() - ri(20, 200) * 864e5)}, 'https://www.facebook.com/')
    returning id`;
  const connId = conn == null ? null : conns[conn].id;
  await sql`insert into page_sources (page_id, source_type, meta_connection_id, has_insights, can_publish) values (${p.id}, ${src}, ${connId}, ${src === 'AUTHORIZED'}, ${src === 'AUTHORIZED' && status !== 'SYNC_FAILED'})`;
  if (connId && env.TOKEN_ENC_KEY) await sql`insert into page_tokens (page_id, meta_connection_id, token_ciphertext, status, data_access_expires_at, last_checked_at)
    values (${p.id}, ${connId}, ${encrypt('DEMO-NOT-A-REAL-TOKEN')}, ${status === 'TOKEN_EXPIRING' ? 'EXPIRING' : status === 'SYNC_FAILED' ? 'REVOKED' : 'VALID'},
      ${status === 'TOKEN_EXPIRING' ? new Date(Date.now() + 5 * 864e5) : new Date(Date.now() + 80 * 864e5)}, now())`;

  const pm = [];
  let f = fol * .9;
  const fols = [];
  for (let i = 0; i < DAYS; i++) { f += fol * .1 / DAYS * (.4 + R() * 1.2); fols.push(f); }
  const k = fol / fols[DAYS - 1];
  for (let i = 0; i < failCut; i++) {
    const d = iso(dayDate(i)), wk = [.9, .85, .95, 1, 1.05, 1.25, 1.2][dayDate(i).getDay()];
    pm.push({ page_id: p.id, metric_date: d, source_type: src, metric_name: 'page_followers', metric_value: Math.round(fols[i] * k), metric_definition: 'จำนวนผู้ติดตามเพจ ณ วันที่ซิงก์', availability_status: 'AVAILABLE' });
    const v = src === 'AUTHORIZED' ? Math.round(base * (1 + i / DAYS * .5) * wk * (.75 + R() * .5)) : null;
    pm.push({ page_id: p.id, metric_date: d, source_type: src, metric_name: 'page_views', metric_value: v,
      metric_definition: 'ยอดวิวรวมของเพจรายวัน', availability_status: src === 'AUTHORIZED' ? 'AVAILABLE' : 'NOT_SUPPORTED' });
    // Report metrics. The SYNC_FAILED demo page gets none, so the report shows its estimated (≈) figures.
    if (src === 'AUTHORIZED' && status !== 'SYNC_FAILED') {
      const v3 = Math.round(v * vid * (.55 + R2() * .2)), grow = (fols[i] - (i ? fols[i - 1] : fols[0] - fol * .1 / DAYS)) * k;
      for (const [metric_name, metric_value, metric_definition] of [
        ['page_follows_new', Math.max(0, Math.round(grow * (1.15 + R2() * .3))), 'ผู้ติดตามใหม่รายวัน'],
        ['page_engagement', Math.round(v * (.012 + R2() * .012)), 'Engagement รายวันของเพจ'],
        ['page_views_3s', v3, 'ยอดวิววิดีโอ 3 วินาทีรายวัน'],
        ['page_watch_ms', Math.round(v3 * (9 + R2() * 14) * 1000), 'เวลารับชมวิดีโอรายวัน (มิลลิวินาที)']])
        pm.push({ page_id: p.id, metric_date: d, source_type: src, metric_name, metric_value, metric_definition, availability_status: 'AVAILABLE' });
    }
  }
  for (let i = 0; i < pm.length; i += 1000) await sql`insert into page_metrics ${sql(pm.slice(i, i + 1000))}`;

  const posts = [], plan = [];
  for (let i = 0; i < failCut && topics.length; i++) {
    const n = R() < .3 ? 2 : R() < .85 ? 1 : 0;
    for (let j = 0; j < n; j++) {
      const r = R(), type = r < vid * .45 ? 'reel' : r < vid ? 'video' : r < vid + .12 ? 'link' : r < .92 ? 'image' : 'text';
      const d = dayDate(i); d.setHours(ri(8, 21), pick([0, 15, 30, 45]));
      const t = pick(topics);
      posts.push({ page_id: p.id, meta_post_id: `demo_${p.id.slice(0, 8)}_${posts.length}`, source_type: src, type,
        message: (type === 'reel' ? 'Reels: ' : type === 'video' ? 'คลิป: ' : '') + t + pick([' ใครเคยลองบ้าง?', ' ดูให้จบมีเคล็ดลับ', ' แชร์เก็บไว้เลย', ' ตอนใหม่มาแล้ว', '']),
        permalink_url: 'https://www.facebook.com/', published_at: d });
      plan.push({ i, type });
    }
  }
  const saved = posts.length ? await sql`insert into posts ${sql(posts)} returning id` : [];
  nPosts += saved.length;
  const mrows = [], vrows = [];
  saved.forEach((row, idx) => {
    const { i, type } = plan[idx], isV = type === 'video' || type === 'reel', age = DAYS - 1 - i;
    const scale = (base || fol * .12) * (isV ? .9 : .3) * (.25 + R() * 1.7) * Math.min(1, (age + 1) / 4);
    const final = { views: Math.round(scale), reactions: Math.round(scale * (.02 + R() * .04)), comments: Math.round(scale * (.002 + R() * .006)), shares: Math.round(scale * (.001 + R() * .006)) };
    const snaps = Math.min(7, age + 1, failCut - i);
    for (let h = 0; h < snaps; h++) {
      const fr = 1 - Math.exp(-(h + 1) / 2.2), d = iso(dayDate(i + h));
      for (const m of ['views', 'reactions', 'comments', 'shares']) {
        const pub = src === 'PUBLIC' && m === 'views';
        mrows.push({ post_id: row.id, snapshot_date: d, source_type: src, metric_name: m, metric_value: pub ? null : Math.round(final[m] * fr),
          metric_definition: m, availability_status: pub ? 'NOT_SUPPORTED' : 'AVAILABLE' });
      }
    }
    if (isV) vrows.push({ page_id: p.id, post_id: row.id, meta_video_id: 'demo_v_' + row.id, is_reel: type === 'reel', duration_sec: type === 'reel' ? ri(12, 59) : ri(90, 900) });
    if (isV && src === 'AUTHORIZED') { // clip lifetime metrics (Meta gives them only to the page's admins); reels under 60s have no 1-minute views
      const seen = final.views * (1 - Math.exp(-snaps / 2.2)), v3 = Math.round(seen * (.5 + R2() * .3)), dur = vrows[vrows.length - 1].duration_sec;
      for (const [m, val] of [['views_3s', v3], ['views_60s', type === 'reel' ? 0 : Math.round(seen * (.04 + R2() * .1))], ['watch_ms', Math.round(v3 * Math.min(dur, 6 + R2() * 30) * 1000)]])
        mrows.push({ post_id: row.id, snapshot_date: iso(dayDate(i + snaps - 1)), source_type: src, metric_name: m, metric_value: val, metric_definition: m, availability_status: 'AVAILABLE' });
    }
  });
  for (let i = 0; i < mrows.length; i += 2000) await sql`insert into post_metrics ${sql(mrows.slice(i, i + 2000))}`;
  if (vrows.length) await sql`insert into videos ${sql(vrows)}`;

  const jobs = [];
  for (let h = 0; h < 6; h++) {
    const failed = status === 'SYNC_FAILED' && h < 3;
    jobs.push({ page_id: p.id, job_type: h === 5 ? 'INITIAL_SYNC' : src === 'PUBLIC' ? 'PUBLIC_SYNC' : 'INCREMENTAL_SYNC', status: failed ? 'FAILED' : 'SUCCESS',
      started_at: new Date(Date.now() - (h * (failed ? 12 : 1) + .3 + (status === 'SYNC_FAILED' && !failed ? 52 : 0)) * 36e5),
      finished_at: new Date(), items_imported: h === 5 ? saved.length : ri(0, 4),
      message: failed ? 'OAuthException (#190): Page access token ถูกเพิกถอน' : h === 5 ? 'นำเข้าโพสต์ย้อนหลัง' : 'อัปเดตเมตริก', error_code: failed ? 'OAuthException #190' : null });
  }
  await sql`insert into sync_jobs ${sql(jobs)}`;
}

const pages = await sql`select id from facebook_pages where is_demo and status <> 'PUBLIC'`;
const cal = [];
for (let d = -30; d <= 45; d++) {
  const n = R() < .35 ? 0 : R() < .7 ? 1 : 2;
  for (let k = 0; k < n; k++) {
    const at = new Date(today); at.setDate(at.getDate() + d); at.setHours(pick([9, 12, 18, 20]));
    cal.push({ page_id: pick(pages).id, title: pick(['คลิปสูตรใหม่', 'รีวิวสินค้า', 'ไลฟ์ขายของ', 'โปรโมชันสิ้นเดือน', 'เบื้องหลังการถ่ายทำ', 'Reels เทรนด์ใหม่']),
      content_type: pick(['video', 'reel', 'reel', 'image', 'link', 'text']), scheduled_at: at,
      status: d < 0 ? (R() < .9 ? 'PUBLISHED' : 'MISSED') : R() < .7 ? 'SCHEDULED' : 'DRAFT' });
  }
}
await sql`insert into content_calendar ${sql(cal)}`;
const pubPages = await sql`select p.id from facebook_pages p join page_sources s on s.page_id=p.id where p.is_demo and s.can_publish`;
const sp = [];
const spec = [[-3, 'PUBLISHED', 'reel', 'Reels: เมนูใหม่ประจำสัปดาห์'], [-1, 'PUBLISHED', 'image', 'โปรโมชันวันศุกร์'], [-1, 'FAILED', 'video', 'คลิปรีวิวสินค้า'],
  [0.2, 'SCHEDULED', 'text', 'แจ้งเวลาเปิดร้านวันหยุด'], [1, 'SCHEDULED', 'multi_image', 'รวมภาพบรรยากาศงาน'], [2, 'SCHEDULED', 'reel', 'Reels: เบื้องหลังการถ่ายทำ'],
  [4, 'SCHEDULED', 'video', 'คลิปสอนทำอาหาร ตอนที่ 5'], [6, 'SCHEDULED', 'image', 'ภาพสินค้าใหม่']];
const [anyUser] = await sql`select id from users order by created_at limit 1`;
spec.forEach(([d, status, kind, message], i) => {
  const at = new Date(Date.now() + d * 864e5); at.setMinutes(0, 0, 0); at.setHours(d < 1 && d > 0 ? at.getHours() + 3 : pick([9, 12, 18, 20]));
  sp.push({ group_id: crypto.randomUUID(), page_id: pubPages[i % pubPages.length].id, kind, message, media: sql.json([]), scheduled_at: at, status,
    meta_object_id: 'demo_obj_' + i, permalink_url: status === 'PUBLISHED' ? 'https://www.facebook.com/' : null,
    error_message: status === 'FAILED' ? 'Meta ปฏิเสธโพสต์: วิดีโอสั้นเกินไปหรือรูปแบบไฟล์ไม่รองรับ (ตัวอย่าง)' : null, error_code: status === 'FAILED' ? 'OAuthException #100' : null,
    created_by: anyUser?.id || null, updated_by: anyUser?.id || null, submitted_at: new Date(Date.now() - 864e5 * 2), published_at: status === 'PUBLISHED' ? at : null });
});
if (pubPages.length) await sql`insert into scheduled_posts ${sql(sp)}`;

// Employees & page assignment. start_date is the first credited day, end_date the first day no longer credited.
const ago = n => iso(dayDate(DAYS - 1 - n)), first = iso(dayDate(0));
const emps = await sql`insert into employees ${sql([
  { code: 'DEMO-A', name: 'พนักงาน A', note: 'ข้อมูลตัวอย่าง', active: true, is_demo: true, created_by: anyUser?.id || null },
  { code: 'DEMO-B', name: 'พนักงาน B', note: 'ข้อมูลตัวอย่าง', active: true, is_demo: true, created_by: anyUser?.id || null },
  { code: 'DEMO-C', name: 'พนักงาน C', note: 'ข้อมูลตัวอย่าง', active: true, is_demo: true, created_by: anyUser?.id || null },
  { code: 'DEMO-D', name: 'พนักงาน D', note: 'ข้อมูลตัวอย่าง · ลาออกแล้ว', active: false, is_demo: true, created_by: anyUser?.id || null, deactivated_at: new Date(Date.now() - 40 * 864e5) },
])} returning id, code`;
const E = Object.fromEntries(emps.map(e => [String(e.code).slice(-1), e.id]));
const byName = Object.fromEntries((await sql`select id, name from facebook_pages where is_demo`).map(p => [p.name, p.id]));
const plan = [ // page, [employee, start, end]...   (a page missing here, or whose last row has an end, is unassigned)
  ['ครัวบ้านสวน', ['A', first]],
  ['เที่ยวไทยไปกับเรา', ['D', first, ago(40)], ['B', ago(40)]],
  ['น้องหมาแสนรู้', ['B', first, ago(75)], ['A', ago(75)]],
  ['สมาร์ทโฮมไทย', ['C', first]],
  ['ทีมขายภาคเหนือ (พนักงาน)', ['B', first]],
  ['ทีมขายภาคอีสาน (พนักงาน)', ['C', first]],
  ['ทีมขายภาคใต้ (พนักงาน)', ['A', first]],
  ['ทีมขายกรุงเทพฯ (พนักงาน)', ['C', ago(60)]],
  ['ทีมขายภาคกลาง (พนักงาน)', ['D', first, ago(40)]],
  ['ทีมขายออนไลน์ (พนักงาน)', ['B', ago(10)]],
];
const asg = plan.flatMap(([page, ...rows]) => rows.map(([e, start, end]) => ({ page_id: byName[page], employee_id: E[e], start_date: start, end_date: end || null,
  assigned_by: anyUser?.id || null, ended_by: end ? anyUser?.id || null : null, ended_at: end ? new Date(end + 'T09:00:00') : null })));
await sql`insert into page_assignments ${sql(asg)}`;
console.log(`เพิ่มข้อมูลตัวอย่าง: ${PAGES.length} เพจ, ${nPosts} โพสต์, ${cal.length} รายการปฏิทิน, ${sp.length} โพสต์ตั้งเวลา, ${emps.length} พนักงาน, ${asg.length} ช่วงการมอบหมาย`);
await sql.end();
