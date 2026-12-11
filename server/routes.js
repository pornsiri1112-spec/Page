// Internal backend API (spec Part 6). These are this site's endpoints, not Meta Graph endpoints.
import bcrypt from 'bcryptjs';
import { db, env, json, redirect, readBody, cookies, setCookie, HttpError, requireUser, getUser, signJwt, verifyJwt,
  encrypt, decrypt, sha256, randomToken, localDate, requireEnv } from './core.js';
import { authUrl, exchangeCode, debugToken, graph, graphAll, graphWrite, publicToken, appsecretProof, MetaError, SCOPES, PUBLISH_TASKS } from './meta.js';
import { syncPage, runDue } from './sync.js';
import { ensureSchema } from './migrate.js';
import { validatePost, submit, removeFromMeta, checkScheduled, logAction, mediaMode, maxDays, MIN_MINUTES } from './publish.js';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const canPublish = (scopes, tasks) => scopes.includes('pages_manage_posts') && (tasks || []).some(t => PUBLISH_TASKS.includes(t));

const routes = [];
const on = (method, path, fn) => routes.push({ method, re: new RegExp('^' + path.replace(/:(\w+)/g, '(?<$1>[^/]+)') + '$'), fn });
const uuid = s => /^[0-9a-f-]{36}$/i.test(s || '') ? s : (() => { throw new HttpError(400, 'รหัสไม่ถูกต้อง'); })();

export async function handle(req, res) {
  try {
    await ensureSchema();
    const url = new URL(req.url, 'http://local');
    let path = url.pathname;
    if (path === '/api' || path === '/api/index') path = '/api/' + (url.searchParams.get('path') || '');
    path = path.replace(/\/+$/, '') || '/';
    for (const r of routes) {
      const m = r.method === req.method && path.match(r.re);
      if (m) return await r.fn(req, res, { params: m.groups || {}, query: Object.fromEntries(url.searchParams) });
    }
    throw new HttpError(404, 'ไม่พบ API นี้', 'NOT_FOUND');
  } catch (e) {
    const status = e instanceof HttpError ? e.status : 500;
    if (status === 500) console.error(e);
    json(res, status, { error: { message: status === 500 && !(e instanceof HttpError) ? 'เกิดข้อผิดพลาดภายในระบบ' : e.message, code: e.code || 'ERROR' } });
  }
}

/* ===================== Authentication ===================== */
let _dummy;
const DUMMY_HASH = () => _dummy || (_dummy = bcrypt.hashSync('not-a-real-password', 10));
on('POST', '/api/auth/login', async (req, res) => {
  const { email = '', password = '', remember = false } = await readBody(req);
  const sql = db();
  const [u] = await sql`select * from users where email=${String(email).trim()}`;
  const fail = () => { throw new HttpError(401, 'อีเมลหรือรหัสผ่านไม่ถูกต้อง', 'INVALID_CREDENTIALS'); };
  if (!u) { await bcrypt.compare(String(password), DUMMY_HASH()); fail(); } // same timing as a real check
  if (u.locked_until && new Date(u.locked_until) > new Date()) throw new HttpError(429, 'ล็อกอินผิดหลายครั้ง กรุณารอ 15 นาทีแล้วลองใหม่', 'LOCKED');
  if (!(await bcrypt.compare(String(password), u.password_hash))) {
    await sql`update users set failed_logins=failed_logins+1, locked_until=case when failed_logins+1>=5 then now()+interval '15 minutes' else null end where id=${u.id}`;
    fail();
  }
  await sql`update users set failed_logins=0, locked_until=null, last_login_at=now() where id=${u.id}`;
  const seconds = remember ? 30 * 86400 : 12 * 3600;
  setCookie(res, 'pm_session', await signJwt({ typ: 'session', sub: u.id, email: u.email, name: u.display_name }, seconds), { maxAge: remember ? seconds : undefined });
  json(res, 200, { user: { id: u.id, email: u.email, name: u.display_name } });
});
on('POST', '/api/auth/logout', async (req, res) => { setCookie(res, 'pm_session', '', { maxAge: 0 }); json(res, 200, { ok: true }); });
on('GET', '/api/auth/session', async (req, res) => {
  const u = await getUser(req);
  if (!u) throw new HttpError(401, 'ยังไม่ได้เข้าสู่ระบบ', 'UNAUTHENTICATED');
  json(res, 200, { user: u });
});

/* ===================== Bootstrap (everything the dashboard needs, one request) ===================== */
on('GET', '/api/bootstrap', async (req, res) => {
  const user = await requireUser(req);
  const sql = db();
  const [pages, metrics, posts, jobs, conns, cal, sched, areqs, emps, asg] = await Promise.all([
    sql`select p.id, p.meta_page_id, p.name, p.page_url, p.avatar_url, p.category, p.followers_count::float8 as followers_count, p.status, p.last_synced_at, p.last_sync_error,
          p.is_demo, p.added_at, s.source_type, s.meta_connection_id, s.has_insights, s.can_publish, t.status as token_status, t.data_access_expires_at, t.expires_at as token_expires_at
        from facebook_pages p
        left join lateral (select * from page_sources where page_id=p.id order by (source_type='AUTHORIZED') desc limit 1) s on true
        left join page_tokens t on t.page_id=p.id
        order by p.added_at`,
    sql`select page_id, metric_date::text as d, metric_name, metric_value::float8 as v, availability_status as av
        from page_metrics where metric_date > current_date - 181`,
    sql`select po.id, po.page_id, po.meta_post_id, po.type, po.message, po.permalink_url, po.thumbnail_url, po.published_at, po.collected_at,
          v.duration_sec, m.*
        from posts po
        left join videos v on v.post_id=po.id
        left join lateral (
          select max(metric_value) filter (where metric_name='views')::float8 as views,
                 max(availability_status::text) filter (where metric_name='views') as views_av,
                 max(metric_value) filter (where metric_name='reactions')::float8 as reactions,
                 max(metric_value) filter (where metric_name='comments')::float8 as comments,
                 max(metric_value) filter (where metric_name='shares')::float8 as shares,
                 max(metric_value) filter (where metric_name='views_60s')::float8 as views_60s,
                 max(metric_value) filter (where metric_name='views_3s')::float8 as views_3s,
                 max(metric_value) filter (where metric_name='watch_ms')::float8 as watch_ms,
                 max(last_synced_at) as metrics_at
          from (select distinct on (metric_name) metric_name, metric_value, availability_status, last_synced_at
                from post_metrics where post_id=po.id order by metric_name, snapshot_date desc) x) m on true
        where po.published_at > now() - interval '181 days'
        order by po.published_at`,
    sql`select page_id, started_at, job_type, status, message, items_imported, error_code from (
          select *, row_number() over (partition by page_id order by started_at desc) rn from sync_jobs) j where rn <= 10`,
    sql`select c.id, c.account_name, c.owner_label, c.status, c.connected_at, c.last_verified_at, c.granted_scopes,
          min(t.data_access_expires_at) as data_access_expires_at, bool_or(t.status='EXPIRING') as expiring, bool_or(t.status='REVOKED') as revoked
        from meta_connections c left join page_tokens t on t.meta_connection_id=c.id group by c.id order by c.connected_at`,
    sql`select id, page_id, title, content_type, scheduled_at, status, notes from content_calendar
        where scheduled_at > now() - interval '180 days' order by scheduled_at`,
    sql`select sp.id, sp.group_id, sp.page_id, sp.kind, sp.message, sp.link_url, sp.title, sp.media, sp.scheduled_at, sp.status, sp.permalink_url,
          sp.error_message, sp.created_at, sp.submitted_at, sp.published_at, u.display_name as created_by_name, u2.display_name as updated_by_name
        from scheduled_posts sp left join users u on u.id=sp.created_by left join users u2 on u2.id=sp.updated_by
        where coalesce(sp.scheduled_at, sp.created_at) > now() - interval '180 days' order by coalesce(sp.scheduled_at, sp.created_at)`,
    sql`select a.*, u.display_name as reviewed_by_name, i.expires_at as invite_expires_at from access_requests a
        left join users u on u.id=a.reviewed_by left join connect_invites i on i.id=a.invite_id order by (a.status='PENDING') desc, a.created_at desc limit 200`,
    sql`select * from employees order by code`,
    asgRows(sql, sql``),
  ]);
  json(res, 200, { user, today: localDate(), now: new Date(), demo: pages.some(p => p.is_demo), pages, metrics, posts, jobs, connections: conns, calendar: cal, scheduled: sched, accessRequests: areqs.map(r => reqView(r, true)),
    employees: emps.map(empView), assignments: asg, requestFormUrl: `${env.APP_URL || ''}/request.html`, metaAppId: env.META_APP_ID || null,
    media: mediaMode(), schedule: { minMinutes: MIN_MINUTES, maxDays: maxDays() },
    metaConfigured: !!(env.META_APP_ID && env.META_APP_SECRET && env.APP_URL),
    metaMissing: ['META_APP_ID', 'META_APP_SECRET', 'APP_URL'].filter(k => !env[k]), redirectUri: env.APP_URL ? `${env.APP_URL}/api/meta/callback` : null });
});

/* ===================== Meta connection ===================== */
async function inviteFromToken(token) {
  if (!token) return null;
  const [i] = await db()`select * from connect_invites where token_hash=${sha256(token)} and expires_at > now()`;
  if (!i) throw new HttpError(403, 'ลิงก์เชิญหมดอายุหรือไม่ถูกต้อง', 'INVITE_INVALID');
  return i;
}
on('GET', '/api/meta/connect', async (req, res, { query }) => {
  const invite = await inviteFromToken(query.invite);
  const user = invite ? null : await requireUser(req);
  requireEnv('META_APP_ID', 'META_APP_SECRET', 'APP_URL');
  const state = randomToken(18);
  setCookie(res, 'pm_oauth', await signJwt({ typ: 'oauth', state, invite: query.invite || null, uid: user?.id || null }, 600), { maxAge: 600 });
  redirect(res, authUrl(state));
});
on('GET', '/api/meta/callback', async (req, res, { query }) => {
  const st = await verifyJwt(cookies(req).pm_oauth || '');
  setCookie(res, 'pm_oauth', '', { maxAge: 0 });
  const back = (params, invite) => redirect(res, invite ? `/connect.html?${new URLSearchParams({ ...params, i: invite })}` : `/#connection?${new URLSearchParams(params)}`);
  if (!st || st.typ !== 'oauth' || st.state !== query.state) return back({ error: 'การยืนยัน OAuth state ไม่ผ่าน กรุณาลองใหม่' }, st?.invite);
  if (query.error) return back({ error: query.error_description || 'ยกเลิกการอนุญาต' }, st.invite);
  const invite = await inviteFromToken(st.invite).catch(() => null);
  if (st.invite && !invite) return back({ error: 'ลิงก์เชิญหมดอายุ' }, st.invite);
  try {
    const userToken = await exchangeCode(query.code);
    const [me, dbg] = await Promise.all([graph('/me', { fields: 'id,name' }, userToken), debugToken(userToken)]);
    const accounts = await graphAll('/me/accounts', { fields: 'id,name,access_token,tasks,category,picture{url},followers_count,fan_count,link', limit: 100 }, userToken, 500);
    const sql = db();
    const [conn] = await sql`
      insert into meta_connections (meta_user_id, account_name, status, granted_scopes, user_token_ciphertext, connected_by, last_verified_at)
      values (${me.id}, ${me.name}, 'CONNECTED', ${dbg.scopes}, ${encrypt(userToken)}, ${st.uid}, now())
      on conflict (meta_user_id) do update set account_name=excluded.account_name, status='CONNECTED', granted_scopes=excluded.granted_scopes,
        user_token_ciphertext=excluded.user_token_ciphertext, last_verified_at=now(), disconnected_at=null
      returning id`;
    // Reconnect: refresh tokens of pages that are already in the system.
    const existing = await sql`select id, meta_page_id from facebook_pages where meta_page_id = any(${accounts.map(a => a.id)})`;
    for (const p of existing) {
      const a = accounts.find(x => x.id === p.meta_page_id);
      const [hasAuth] = await sql`select 1 from page_sources where page_id=${p.id} and source_type='AUTHORIZED'`;
      if (!hasAuth) continue;
      await saveToken(p.id, conn.id, a.access_token);
      await sql`update page_sources set meta_connection_id=${conn.id}, page_tasks=${a.tasks || []}, has_insights=${dbg.scopes.includes('read_insights')}, can_publish=${canPublish(dbg.scopes, a.tasks)} where page_id=${p.id} and source_type='AUTHORIZED'`;
      await sql`update facebook_pages set status='CONNECTED', last_sync_error=null where id=${p.id}`;
      await sql`insert into sync_jobs (page_id, job_type, status, finished_at, message) values (${p.id}, 'RECONNECT', 'SUCCESS', now(), ${'เชื่อมต่อใหม่โดย ' + me.name})`;
    }
    const payload = { scopes: dbg.scopes, pages: accounts.map(a => ({ id: a.id, name: a.name, token: a.access_token, tasks: a.tasks || [], category: a.category,
      picture: a.picture?.data?.url, followers: a.followers_count ?? a.fan_count ?? null, link: a.link })) };
    const [pend] = await sql`insert into pending_connections (meta_connection_id, invite_id, user_id, payload_ciphertext, expires_at)
      values (${conn.id}, ${invite?.id || null}, ${st.uid}, ${encrypt(JSON.stringify(payload))}, now() + interval '30 minutes') returning id`;
    return back({ pending: pend.id, refreshed: existing.length }, st.invite);
  } catch (e) {
    console.error('Meta callback failed', e);
    return back({ error: e instanceof MetaError ? `Meta ตอบกลับว่า: ${e.message}` : 'เชื่อมต่อไม่สำเร็จ กรุณาลองใหม่' }, st.invite);
  }
});
async function saveToken(pageId, connId, token) {
  let dbg = {};
  try { dbg = await debugToken(token); } catch { /* keep going */ }
  await db()`insert into page_tokens (page_id, meta_connection_id, token_ciphertext, status, expires_at, data_access_expires_at, last_checked_at)
    values (${pageId}, ${connId}, ${encrypt(token)}, 'VALID', ${dbg.expiresAt || null}, ${dbg.dataAccessExpiresAt || null}, now())
    on conflict (page_id) do update set meta_connection_id=excluded.meta_connection_id, token_ciphertext=excluded.token_ciphertext, status='VALID',
      expires_at=excluded.expires_at, data_access_expires_at=excluded.data_access_expires_at, last_checked_at=now()`;
}
async function loadPending(req, id, inviteToken) {
  const sql = db();
  const [p] = await sql`select * from pending_connections where id=${uuid(id)} and expires_at > now()`;
  if (!p) throw new HttpError(404, 'รายการรอเลือกเพจหมดอายุแล้ว กรุณากด Connect Facebook ใหม่', 'PENDING_EXPIRED');
  if (p.invite_id) { const i = await inviteFromToken(inviteToken); if (!i || i.id !== p.invite_id) throw new HttpError(403, 'ไม่มีสิทธิ์เข้าถึงรายการนี้', 'FORBIDDEN'); }
  else await requireUser(req);
  return { row: p, data: JSON.parse(decrypt(p.payload_ciphertext)) };
}
on('GET', '/api/meta/pending/:id', async (req, res, { params, query }) => {
  const { data } = await loadPending(req, params.id, query.invite);
  const have = new Set((await db()`select meta_page_id from facebook_pages p join page_sources s on s.page_id=p.id and s.source_type='AUTHORIZED'`).map(r => r.meta_page_id));
  const insights = data.scopes.includes('read_insights');
  json(res, 200, { scopes: data.scopes, missingScopes: SCOPES.filter(s => !data.scopes.includes(s)), pages: data.pages.map(p => ({
    id: p.id, name: p.name, picture: p.picture, followers: p.followers, category: p.category, exists: have.has(p.id),
    checks: { access: !!p.token, tasks: p.tasks.some(t => ['ANALYZE', 'MANAGE', 'MODERATE', 'CREATE_CONTENT'].includes(t)), insights, publish: canPublish(data.scopes, p.tasks) }, tasks: p.tasks })) });
});
on('POST', '/api/meta/select-pages', async (req, res) => {
  const body = await readBody(req);
  const { row, data } = await loadPending(req, body.pending, body.invite);
  const ids = new Set(body.pageIds || []);
  if (!ids.size) throw new HttpError(400, 'กรุณาเลือกอย่างน้อย 1 เพจ');
  const sql = db(), user = await getUser(req), created = [];
  for (const a of data.pages.filter(p => ids.has(p.id))) {
    const [pg] = await sql`insert into facebook_pages (meta_page_id, name, page_url, avatar_url, category, followers_count, status, added_by)
      values (${a.id}, ${a.name}, ${a.link || null}, ${a.picture || null}, ${a.category || null}, ${a.followers}, 'CONNECTED', ${user?.id || null})
      on conflict (meta_page_id) do update set name=excluded.name, status='CONNECTED', last_sync_error=null returning id, name`;
    await sql`insert into page_sources (page_id, source_type, meta_connection_id, page_tasks, has_insights, can_publish)
      values (${pg.id}, 'AUTHORIZED', ${row.meta_connection_id}, ${a.tasks}, ${data.scopes.includes('read_insights')}, ${canPublish(data.scopes, a.tasks)})
      on conflict (page_id, source_type) do update set meta_connection_id=excluded.meta_connection_id, page_tasks=excluded.page_tasks,
        has_insights=excluded.has_insights, can_publish=excluded.can_publish`;
    await saveToken(pg.id, row.meta_connection_id, a.token);
    created.push(pg);
  }
  await sql`delete from pending_connections where id=${row.id}`;
  if (row.invite_id) {
    await sql`update connect_invites set used_count=used_count+1 where id=${row.invite_id}`;
    await sql`update access_requests set status='CONNECTED', connected_at=now() where invite_id=${row.invite_id} and status='APPROVED'`;
  }
  json(res, 200, { pages: created });
});
on('GET', '/api/meta/connections', async (req, res) => {
  await requireUser(req);
  const sql = db();
  const conns = await sql`select id, account_name, owner_label, status, connected_at, last_verified_at, granted_scopes from meta_connections order by connected_at`;
  const pages = await sql`select p.id, p.name, p.status, p.last_synced_at, s.meta_connection_id from facebook_pages p join page_sources s on s.page_id=p.id and s.source_type='AUTHORIZED'`;
  json(res, 200, { connections: conns.map(c => ({ ...c, pages: pages.filter(p => p.meta_connection_id === c.id) })) });
});
on('POST', '/api/meta/reconnect', async (req, res) => { await requireUser(req); json(res, 200, { url: '/api/meta/connect' }); });
on('POST', '/api/meta/connections/:id/disconnect', async (req, res, { params }) => {
  const user = await requireUser(req);
  const sql = db(), id = uuid(params.id);
  const [c] = await sql`select * from meta_connections where id=${id}`;
  if (!c) throw new HttpError(404, 'ไม่พบการเชื่อมต่อ');
  if (c.user_token_ciphertext) {
    // Best effort: revoke the app's permissions on Meta's side too.
    try {
      const t = decrypt(c.user_token_ciphertext);
      await fetch(`${process.env.META_GRAPH_BASE || 'https://graph.facebook.com'}/${env.META_GRAPH_VERSION}/me/permissions?${new URLSearchParams({ access_token: t, appsecret_proof: appsecretProof(t) })}`, { method: 'DELETE', signal: AbortSignal.timeout(10000) });
    } catch { /* ignore */ }
  }
  const pages = await sql`select page_id from page_tokens where meta_connection_id=${id}`;
  await sql`delete from page_tokens where meta_connection_id=${id}`;
  await sql`update meta_connections set status='DISCONNECTED', user_token_ciphertext=null, disconnected_at=now() where id=${id}`;
  for (const p of pages) {
    await sql`update facebook_pages set status='DISCONNECTED' where id=${p.page_id}`;
    await sql`insert into sync_jobs (page_id, job_type, status, finished_at, message, requested_by) values (${p.page_id}, 'DISCONNECT', 'WARNING', now(), 'ตัดการเชื่อมต่อ ลบ Token แล้ว', ${user.id})`;
  }
  json(res, 200, { ok: true, pages: pages.length });
});
async function createInvite(userId, label, days = 7) {
  const token = randomToken(24);
  const [i] = await db()`insert into connect_invites (token_hash, label, created_by, expires_at)
    values (${sha256(token)}, ${label}, ${userId}, now() + make_interval(days => ${Math.min(30, Math.max(1, +days || 7))})) returning id, expires_at`;
  return { id: i.id, token, expires_at: i.expires_at, url: `${env.APP_URL || ''}/connect.html?i=${token}` };
}
on('POST', '/api/meta/invites', async (req, res) => {
  const user = await requireUser(req);
  const { label = null, days = 7 } = await readBody(req);
  const inv = await createInvite(user.id, label, days);
  json(res, 200, { url: inv.url, expires_at: inv.expires_at });
});
on('GET', '/api/meta/invite-check', async (req, res, { query }) => {
  const i = await inviteFromToken(query.i);
  json(res, 200, { ok: true, label: i.label, expires_at: i.expires_at });
});

/* ===================== Access requests (owner submits profile → admin approves → invite link) ===================== */
const profileId = url => {
  const m = String(url).match(/facebook\.com\/(?:profile\.php\?id=(\d+)|people\/[^/]+\/(\d+)|([A-Za-z0-9.]{5,}))(?:[/?#]|$)/i);
  if (!m) return null;
  const id = m[1] || m[2] || m[3];
  return ['profile.php', 'share', 'people', 'groups', 'pages', 'watch', 'reel', 'story.php'].includes(id) ? null : id;
};
const reqView = (r, withInvite) => ({ id: r.id, name: r.name, profile_url: r.profile_url, pages: r.pages, contact: r.contact, status: r.status, tester_added: r.tester_added,
  note: r.note, created_at: r.created_at, reviewed_at: r.reviewed_at, connected_at: r.connected_at, reviewed_by_name: r.reviewed_by_name,
  invite_url: withInvite && r.invite_token_ciphertext && r.status === 'APPROVED' ? `${env.APP_URL || ''}/connect.html?i=${decrypt(r.invite_token_ciphertext)}` : null,
  invite_expires_at: r.invite_expires_at || null });
// Public: submit a request (no login). Basic abuse limits: honeypot field, size limits, cap on open requests.
on('POST', '/api/access-requests', async (req, res) => {
  const b = await readBody(req);
  if (b.website) return json(res, 200, { ok: true });   // honeypot: bots fill hidden fields
  const name = String(b.name || '').trim().slice(0, 120), profile = String(b.profile_url || '').trim().slice(0, 300);
  const pages = String(b.pages || '').trim().slice(0, 1000), contact = String(b.contact || '').trim().slice(0, 200);
  if (!name) throw new HttpError(400, 'กรุณาใส่ชื่อ');
  if (!/^https?:\/\/(www\.|m\.|web\.)?facebook\.com\/\S+/i.test(profile)) throw new HttpError(400, 'ลิงก์โปรไฟล์ต้องเป็นลิงก์ facebook.com (เปิด facebook.com/me แล้วคัดลอกที่อยู่เว็บ)');
  if (!pages) throw new HttpError(400, 'กรุณาใส่ชื่อหรือลิงก์เพจที่ต้องการเชื่อม');
  const sql = db();
  const [{ n }] = await sql`select count(*)::int as n from access_requests where status='PENDING'`;
  if (n >= 200) throw new HttpError(429, 'มีคำขอค้างอยู่มากเกินไป กรุณาติดต่อผู้ดูแลระบบ');
  const [dup] = await sql`select id from access_requests where profile_url=${profile} and status in ('PENDING','APPROVED') and created_at > now() - interval '1 day'`;
  if (dup) throw new HttpError(409, 'ส่งคำขอนี้ไปแล้ว ใช้ลิงก์ติดตามสถานะที่ได้รับตอนส่งครั้งแรก หรือติดต่อผู้ดูแลระบบ');
  const token = randomToken(24);
  await sql`insert into access_requests (status_token_hash, name, profile_url, pages, contact) values (${sha256(token)}, ${name}, ${profile}, ${pages}, ${contact || null})`;
  json(res, 201, { ok: true, status_url: `${env.APP_URL || ''}/request.html?t=${token}` });
});
// Public: the owner's private status page
on('GET', '/api/access-requests/status', async (req, res, { query }) => {
  const [r] = await db()`select a.*, i.expires_at as invite_expires_at from access_requests a left join connect_invites i on i.id=a.invite_id where status_token_hash=${sha256(String(query.t || ''))}`;
  if (!r) throw new HttpError(404, 'ไม่พบคำขอ ลิงก์อาจไม่ถูกต้อง');
  const v = reqView(r, true);
  json(res, 200, { name: v.name, status: v.status, tester_added: v.tester_added, pages: v.pages, note: v.note, created_at: v.created_at, invite_url: v.invite_url, invite_expires_at: v.invite_expires_at });
});
on('GET', '/api/access-requests', async (req, res) => {
  await requireUser(req);
  const rows = await db()`select a.*, u.display_name as reviewed_by_name, i.expires_at as invite_expires_at from access_requests a
    left join users u on u.id=a.reviewed_by left join connect_invites i on i.id=a.invite_id order by (a.status='PENDING') desc, a.created_at desc limit 200`;
  json(res, 200, { items: rows.map(r => reqView(r, true)) });
});
const loadReq = async id => { const [r] = await db()`select * from access_requests where id=${uuid(id)}`; if (!r) throw new HttpError(404, 'ไม่พบคำขอ'); return r; };
// Try to add the owner as a Tester through the Graph API. Meta may refuse (e.g. usernames / privacy); the UI then falls back to the Meta dashboard.
on('POST', '/api/access-requests/:id/add-tester', async (req, res, { params }) => {
  await requireUser(req);
  const r = await loadReq(params.id);
  requireEnv('META_APP_ID', 'META_APP_SECRET');
  const who = profileId(r.profile_url);
  const manual = `https://developers.facebook.com/apps/${env.META_APP_ID}/roles/roles/`;
  if (!who) return json(res, 200, { ok: false, manual_url: manual, message: 'อ่าน ID จากลิงก์โปรไฟล์นี้ไม่ได้ กรุณาเพิ่มในหน้า Meta เอง' });
  try {
    await graphWrite('POST', `/${env.META_APP_ID}/roles`, { user: who, role: 'testers' }, publicToken());
    await db()`update access_requests set tester_added=true where id=${r.id}`;
    json(res, 200, { ok: true });
  } catch (e) {
    json(res, 200, { ok: false, manual_url: manual, message: `Meta ไม่ยอมให้เพิ่มอัตโนมัติ (${e.message}) กรุณาเพิ่มในหน้า Meta เอง แล้วกด "เพิ่มแล้ว"` });
  }
});
on('POST', '/api/access-requests/:id/tester-done', async (req, res, { params }) => {
  await requireUser(req);
  await db()`update access_requests set tester_added=true where id=${(await loadReq(params.id)).id}`;
  json(res, 200, { ok: true });
});
on('POST', '/api/access-requests/:id/approve', async (req, res, { params }) => {
  const user = await requireUser(req), r = await loadReq(params.id);
  if (!['PENDING', 'APPROVED', 'REJECTED'].includes(r.status)) throw new HttpError(409, 'คำขอนี้เชื่อมต่อเสร็จแล้ว');
  const inv = await createInvite(user.id, `คำขอของ ${r.name}`, 14);
  await db()`update access_requests set status='APPROVED', invite_id=${inv.id}, invite_token_ciphertext=${encrypt(inv.token)}, reviewed_by=${user.id}, reviewed_at=now(), note=null where id=${r.id}`;
  json(res, 200, { ok: true, invite_url: inv.url, expires_at: inv.expires_at });
});
on('POST', '/api/access-requests/:id/reject', async (req, res, { params }) => {
  const user = await requireUser(req), r = await loadReq(params.id), { note = null } = await readBody(req);
  await db()`update access_requests set status='REJECTED', note=${note ? String(note).slice(0, 300) : null}, reviewed_by=${user.id}, reviewed_at=now() where id=${r.id}`;
  json(res, 200, { ok: true });
});
on('DELETE', '/api/access-requests/:id', async (req, res, { params }) => {
  await requireUser(req);
  await db()`delete from access_requests where id=${(await loadReq(params.id)).id}`;
  json(res, 200, { ok: true });
});

/* ===================== Pages ===================== */
const parsePageInput = input => {
  const v = String(input || '').trim();
  if (/^\d{5,25}$/.test(v)) return v;
  const m = v.match(/facebook\.com\/(?:profile\.php\?id=(\d+)|(?:pg\/)?([^/?#]+))/i);
  return m ? (m[1] || decodeURIComponent(m[2])) : null;
};
on('GET', '/api/pages', async (req, res) => {
  await requireUser(req);
  json(res, 200, { pages: await db()`select p.*, s.source_type, e.id as assignee_id, e.code::text as assignee_code, e.name as assignee_name, a.start_date::text as assigned_since
    from facebook_pages p left join lateral (select source_type from page_sources where page_id=p.id order by (source_type='AUTHORIZED') desc limit 1) s on true
    left join page_assignments a on a.page_id=p.id and a.end_date is null left join employees e on e.id=a.employee_id order by p.name` });
});
on('POST', '/api/pages/public/validate', async (req, res) => {
  await requireUser(req);
  const { input } = await readBody(req);
  const slug = parsePageInput(input);
  if (!slug) throw new HttpError(400, 'รูปแบบไม่ถูกต้อง ใส่ลิงก์ facebook.com/ชื่อเพจ หรือ Page ID ที่เป็นตัวเลข', 'INVALID_INPUT');
  try {
    const p = await graph(`/${encodeURIComponent(slug)}`, { fields: 'id,name,followers_count,fan_count,category,link,picture{url}' }, publicToken());
    const [dup] = await db()`select name from facebook_pages where meta_page_id=${p.id}`;
    if (dup) throw new HttpError(409, 'เพจนี้มีอยู่ในระบบแล้ว', 'DUPLICATE');
    json(res, 200, { ok: true, preview: { meta_page_id: p.id, name: p.name, followers: p.followers_count ?? p.fan_count ?? null, category: p.category, link: p.link, picture: p.picture?.data?.url } });
  } catch (e) {
    if (e instanceof HttpError && e.code !== 'CONFIG_MISSING') throw e;
    // Without Page Public Content Access (or before Meta is configured) lookups fail. Allow adding with a manual name.
    json(res, 200, { ok: false, manual: true, slug, message: e.code === 'CONFIG_MISSING' ? 'ยังไม่ได้ตั้งค่า Meta App จึงตรวจสอบเพจกับ Facebook ไม่ได้ สามารถเพิ่มโดยตั้งชื่อเองได้' : e instanceof MetaError ? `Meta ไม่อนุญาตให้ดึงข้อมูลเพจนี้ (${e.message}) สามารถเพิ่มโดยตั้งชื่อเองได้ แต่จะยังซิงก์โพสต์ไม่ได้จนกว่าแอปจะได้รับอนุมัติ Page Public Content Access` : e.message });
  }
});
on('POST', '/api/pages/public', async (req, res) => {
  const user = await requireUser(req);
  const { meta_page_id, name, followers = null, category = null, link = null, picture = null } = await readBody(req);
  if (!meta_page_id || !String(name || '').trim()) throw new HttpError(400, 'ต้องระบุ Page ID และชื่อเพจ');
  const sql = db();
  const [dup] = await sql`select 1 from facebook_pages where meta_page_id=${String(meta_page_id)}`;
  if (dup) throw new HttpError(409, 'เพจนี้มีอยู่ในระบบแล้ว', 'DUPLICATE');
  const [p] = await sql`insert into facebook_pages (meta_page_id, name, followers_count, category, page_url, avatar_url, status, added_by)
    values (${String(meta_page_id)}, ${String(name).trim()}, ${followers}, ${category}, ${link || `https://www.facebook.com/${meta_page_id}`}, ${picture}, 'PUBLIC', ${user.id}) returning *`;
  await sql`insert into page_sources (page_id, source_type) values (${p.id}, 'PUBLIC')`;
  json(res, 201, { page: p });
});
on('GET', '/api/pages/:id', async (req, res, { params }) => {
  await requireUser(req);
  const sql = db(), id = uuid(params.id);
  const [p] = await sql`select * from facebook_pages where id=${id}`;
  if (!p) throw new HttpError(404, 'ไม่พบเพจ');
  const [sources, metrics, jobs] = await Promise.all([
    sql`select source_type, meta_connection_id, page_tasks, has_insights, can_publish from page_sources where page_id=${id}`,
    sql`select metric_date, metric_name, metric_value, availability_status, last_synced_at from page_metrics where page_id=${id} order by metric_date`,
    sql`select * from sync_jobs where page_id=${id} order by started_at desc limit 20`]);
  json(res, 200, { page: p, sources, metrics, jobs });
});
on('DELETE', '/api/pages/:id', async (req, res, { params }) => {
  await requireUser(req);
  const r = await db()`delete from facebook_pages where id=${uuid(params.id)} returning name`;
  if (!r.length) throw new HttpError(404, 'ไม่พบเพจ');
  json(res, 200, { ok: true });
});
on('POST', '/api/pages/:id/sync', async (req, res, { params }) => {
  const user = await requireUser(req);
  json(res, 200, await syncPage(uuid(params.id), { jobType: 'MANUAL_SYNC', userId: user.id }));
});

/* ===================== Employees & page assignment ===================== */
// Employees are names the company manages itself (no Facebook account). A page has one main person
// responsible at a time. A change closes the current assignment and opens a new one from start_date,
// so results before that date stay credited to the previous person.
const TM_SHORT = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
const thDate = s => { const [y, m, d] = s.split('-').map(Number); return `${d} ${TM_SHORT[m - 1]} ${y + 543}`; };
const ymd = s => {
  const v = String(s || '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v) || new Date(v + 'T00:00:00Z').toISOString().slice(0, 10) !== v) throw new HttpError(400, 'วันที่ไม่ถูกต้อง');
  return v;
};
const empView = e => ({ id: e.id, code: String(e.code), name: e.name, note: e.note, active: e.active, is_demo: e.is_demo, created_at: e.created_at, deactivated_at: e.deactivated_at });
function empInput(b) {
  const name = String(b.name || '').trim().slice(0, 120), code = String(b.code || '').trim().slice(0, 40);
  if (!name) throw new HttpError(400, 'กรุณาใส่ชื่อพนักงาน');
  if (code && !/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(code)) throw new HttpError(400, 'รหัสพนักงานใช้ได้เฉพาะตัวอักษรภาษาอังกฤษ ตัวเลข และ - _ .');
  return { name, code, note: String(b.note || '').trim().slice(0, 300) || null };
}
// Works inside a transaction: a taken code returns no row instead of raising.
async function createEmployee(sql, b, userId) {
  const v = empInput(b);
  for (let i = 0; i < 5; i++) {
    const code = v.code || 'EMP-' + String((await sql`select coalesce(max(substring(code::text from '^EMP-(\\d+)$')::int), 0) + 1 as n from employees where code::text ~ '^EMP-\\d+$'`)[0].n + i).padStart(3, '0');
    const [e] = await sql`insert into employees (code, name, note, created_by) values (${code}, ${v.name}, ${v.note}, ${userId}) on conflict (code) do nothing returning *`;
    if (e) return e;
    if (v.code) throw new HttpError(409, `รหัสพนักงาน ${v.code} มีอยู่แล้ว`, 'DUPLICATE');
  }
  throw new HttpError(409, 'สร้างรหัสพนักงานอัตโนมัติไม่สำเร็จ กรุณาใส่รหัสเอง');
}
const loadEmp = async (sql, id) => { const [e] = await sql`select * from employees where id=${uuid(id)}`; if (!e) throw new HttpError(404, 'ไม่พบพนักงาน'); return e; };
const asgRows = (sql, where) => sql`select a.id, a.page_id, p.name as page_name, a.employee_id, e.code::text as employee_code, e.name as employee_name,
    a.start_date::text as start_date, a.end_date::text as end_date, a.note, a.created_at, a.ended_at,
    u.display_name as assigned_by_name, u2.display_name as ended_by_name
  from page_assignments a join facebook_pages p on p.id=a.page_id join employees e on e.id=a.employee_id
    left join users u on u.id=a.assigned_by left join users u2 on u2.id=a.ended_by
  ${where} order by a.page_id, a.start_date, a.created_at`;

on('GET', '/api/employees', async (req, res) => {
  await requireUser(req);
  const rows = await db()`select e.*, (select count(*)::int from page_assignments a where a.employee_id=e.id and a.end_date is null) as current_pages
    from employees e order by e.active desc, e.code`;
  json(res, 200, { employees: rows.map(e => ({ ...empView(e), current_pages: e.current_pages })) });
});
on('POST', '/api/employees', async (req, res) => {
  const user = await requireUser(req);
  json(res, 201, { employee: empView(await createEmployee(db(), await readBody(req), user.id)) });
});
on('PUT', '/api/employees/:id', async (req, res, { params }) => {
  await requireUser(req);
  const v = empInput(await readBody(req)), sql = db(), e = await loadEmp(sql, params.id);
  if (!v.code) throw new HttpError(400, 'กรุณาใส่รหัสพนักงาน');
  const [dup] = await sql`select 1 from employees where code=${v.code} and id<>${e.id}`;
  if (dup) throw new HttpError(409, `รหัสพนักงาน ${v.code} มีอยู่แล้ว`, 'DUPLICATE');
  const [u] = await sql`update employees set code=${v.code}, name=${v.name}, note=${v.note}, updated_at=now() where id=${e.id} returning *`;
  json(res, 200, { employee: empView(u) });
});
// Pages the employee still looks after become Unassigned from today; their past results stay with them.
on('POST', '/api/employees/:id/deactivate', async (req, res, { params }) => {
  const user = await requireUser(req), today = localDate();
  const out = await db().begin(async sql => {
    const e = await loadEmp(sql, params.id);
    const ended = await sql`update page_assignments set end_date=greatest(start_date, ${today}::date), ended_by=${user.id}, ended_at=now()
      where employee_id=${e.id} and end_date is null returning page_id`;
    await sql`update employees set active=false, deactivated_at=now(), updated_at=now() where id=${e.id}`;
    return { unassigned: ended.length };
  });
  json(res, 200, { ok: true, ...out });
});
on('POST', '/api/employees/:id/activate', async (req, res, { params }) => {
  await requireUser(req);
  const sql = db(), e = await loadEmp(sql, params.id);
  await sql`update employees set active=true, deactivated_at=null, updated_at=now() where id=${e.id}`;
  json(res, 200, { ok: true });
});
// Only for names added by mistake: anyone with assignment history is kept (deactivate instead).
on('DELETE', '/api/employees/:id', async (req, res, { params }) => {
  await requireUser(req);
  const sql = db(), e = await loadEmp(sql, params.id);
  const [used] = await sql`select 1 from page_assignments where employee_id=${e.id} limit 1`;
  if (used) throw new HttpError(409, `${e.name} มีประวัติการดูแลเพจแล้ว ลบไม่ได้ ใช้ "ปิดใช้งาน" แทนเพื่อเก็บผลงานย้อนหลัง`, 'HAS_HISTORY');
  await sql`delete from employees where id=${e.id}`;
  json(res, 200, { ok: true });
});
on('GET', '/api/assignments', async (req, res, { query }) => {
  await requireUser(req);
  const sql = db();
  const where = query.page ? sql`where a.page_id=${uuid(query.page)}` : query.employee ? sql`where a.employee_id=${uuid(query.employee)}` : sql``;
  json(res, 200, { items: await asgRows(sql, where) });
});
// Set, change or clear (employee_id null) the person responsible for pages from start_date (default today).
// new_employee {name, code?} creates the employee in the same step. All pages succeed or none do.
on('POST', '/api/assignments', async (req, res) => {
  const user = await requireUser(req), b = await readBody(req), today = localDate();
  const pageIds = [...new Set(Array.isArray(b.page_ids) ? b.page_ids : [])].map(uuid);
  if (!pageIds.length) throw new HttpError(400, 'กรุณาเลือกอย่างน้อย 1 เพจ');
  if (pageIds.length > 500) throw new HttpError(400, 'เลือกได้ครั้งละไม่เกิน 500 เพจ');
  const start = b.start_date ? ymd(b.start_date) : today;
  if (start > today) throw new HttpError(400, 'วันที่เริ่มดูแลต้องไม่เกินวันนี้');
  const note = String(b.note || '').trim().slice(0, 300) || null;
  const out = await db().begin(async sql => {
    let emp = null;
    if (b.new_employee) emp = await createEmployee(sql, b.new_employee, user.id);
    else if (b.employee_id) {
      emp = await loadEmp(sql, b.employee_id);
      if (!emp.active) throw new HttpError(409, `${emp.name} ถูกปิดใช้งานอยู่ เปิดใช้งานก่อนจึงจะกำหนดเพจได้`, 'INACTIVE');
    }
    const pages = await sql`select id, name from facebook_pages where id = any(${pageIds}) order by name for update`;
    if (pages.length !== pageIds.length) throw new HttpError(404, 'ไม่พบบางเพจ อาจถูกลบไปแล้ว');
    const results = [];
    for (const p of pages) {
      const [cur] = await sql`select id, employee_id, start_date::text as start_date from page_assignments where page_id=${p.id} and end_date is null`;
      if ((cur && emp && cur.employee_id === emp.id) || (!cur && !emp)) { results.push({ page_id: p.id, changed: false }); continue; }
      const [{ last }] = await sql`select max(end_date)::text as last from page_assignments where page_id=${p.id} and end_date is not null`;
      const min = cur ? cur.start_date : last;
      if (min && start < min) throw new HttpError(400, `${p.name}: วันที่เริ่มต้องไม่ก่อน ${thDate(min)} เพราะช่วงก่อนหน้านั้นมีผู้รับผิดชอบบันทึกไว้แล้ว`, 'DATE_OVERLAP');
      if (cur) await sql`update page_assignments set end_date=${start}, ended_by=${user.id}, ended_at=now() where id=${cur.id}`;
      if (emp) await sql`insert into page_assignments (page_id, employee_id, start_date, note, assigned_by) values (${p.id}, ${emp.id}, ${start}, ${note}, ${user.id})`;
      results.push({ page_id: p.id, changed: true });
    }
    return { employee: emp && empView(emp), start_date: start, results };
  });
  json(res, 200, out);
});

/* ===================== Posts & videos ===================== */
async function listPosts(query, videosOnly) {
  const sql = db();
  const size = Math.min(100, Math.max(1, +query.size || 20)), pageNo = Math.max(1, +query.page_no || 1);
  const days = Math.min(365, +query.days || 30);
  const sorts = { views: 'views', date: 'published_at', reactions: 'reactions', comments: 'comments', shares: 'shares' };
  const sort = sorts[query.sort] || 'views', dir = query.dir === 'asc' ? sql`asc` : sql`desc`;
  const rows = await sql`
    with latest as (
      select po.*, p.name as page_name, s.source_type as page_source,
        (select metric_value from post_metrics where post_id=po.id and metric_name='views' order by snapshot_date desc limit 1)::float8 as views,
        (select availability_status::text from post_metrics where post_id=po.id and metric_name='views' order by snapshot_date desc limit 1) as views_av,
        (select metric_value from post_metrics where post_id=po.id and metric_name='reactions' order by snapshot_date desc limit 1)::float8 as reactions,
        (select metric_value from post_metrics where post_id=po.id and metric_name='comments' order by snapshot_date desc limit 1)::float8 as comments,
        (select metric_value from post_metrics where post_id=po.id and metric_name='shares' order by snapshot_date desc limit 1)::float8 as shares
      from posts po join facebook_pages p on p.id=po.page_id
      left join lateral (select source_type from page_sources where page_id=p.id order by (source_type='AUTHORIZED') desc limit 1) s on true
      where po.published_at > now() - make_interval(days => ${days}::int)
        ${videosOnly ? sql`and po.type in ('video','reel')` : sql``}
        ${query.page ? sql`and po.page_id=${uuid(query.page)}` : sql``}
        ${query.type ? sql`and po.type=${query.type}` : sql``}
        ${query.source ? sql`and s.source_type=${query.source}` : sql``}
        ${query.q ? sql`and po.message ilike ${'%' + query.q + '%'}` : sql``})
    select *, count(*) over() as total from latest order by ${sql(sort)} ${dir} nulls last limit ${size} offset ${(pageNo - 1) * size}`;
  return { total: +(rows[0]?.total || 0), page_no: pageNo, size, items: rows.map(({ total, ...r }) => r) };
}
on('GET', '/api/posts', async (req, res, { query }) => { await requireUser(req); json(res, 200, await listPosts(query, false)); });
on('GET', '/api/videos', async (req, res, { query }) => { await requireUser(req); json(res, 200, await listPosts(query, true)); });
const getPost = async id => {
  const [p] = await db()`select po.*, v.duration_sec, v.meta_video_id from posts po left join videos v on v.post_id=po.id where po.id=${uuid(id)}`;
  if (!p) throw new HttpError(404, 'ไม่พบโพสต์');
  return p;
};
on('GET', '/api/posts/:id', async (req, res, { params }) => { await requireUser(req); json(res, 200, { post: await getPost(params.id) }); });
on('GET', '/api/videos/:id', async (req, res, { params }) => { await requireUser(req); json(res, 200, { video: await getPost(params.id) }); });
on('GET', '/api/posts/:id/metrics', async (req, res, { params }) => {
  await requireUser(req);
  json(res, 200, { metrics: await db()`select snapshot_date::text as date, metric_name, metric_value::float8 as value, availability_status, metric_definition, last_synced_at
    from post_metrics where post_id=${uuid(params.id)} order by snapshot_date` });
});

/* ===================== Analytics ===================== */
const pageAgg = days => db()`
  select p.id, p.name, s.source_type, p.followers_count::float8 as followers_count,
    count(po.id)::int as posts, count(po.id) filter (where po.type in ('video','reel'))::int as videos,
    (select sum(metric_value) from page_metrics where page_id=p.id and metric_name='page_views' and metric_date > current_date - ${days}::int)::float8 as views,
    sum(e.eng)::float8 as engagement
  from facebook_pages p
  left join lateral (select source_type from page_sources where page_id=p.id order by (source_type='AUTHORIZED') desc limit 1) s on true
  left join posts po on po.page_id=p.id and po.published_at > now() - make_interval(days => ${days}::int)
  left join lateral (select sum(v) as eng from (select distinct on (metric_name) metric_value as v from post_metrics
     where post_id=po.id and metric_name in ('reactions','comments','shares') order by metric_name, snapshot_date desc) z) e on true
  group by p.id, s.source_type order by p.name`;
on('GET', '/api/analytics/overview', async (req, res, { query }) => {
  await requireUser(req);
  const rows = await pageAgg(Math.min(365, +query.days || 30));
  const auth = rows.filter(r => r.source_type === 'AUTHORIZED' && r.views != null);
  json(res, 200, { pages: rows.length, posts: rows.reduce((a, r) => a + r.posts, 0), videos: rows.reduce((a, r) => a + r.videos, 0),
    views: auth.length ? auth.reduce((a, r) => a + r.views, 0) : null, views_note: 'รวมเฉพาะเพจ Authorized ที่มีข้อมูลยอดวิว',
    engagement: rows.reduce((a, r) => a + (r.engagement || 0), 0) });
});
on('GET', '/api/analytics/pages', async (req, res, { query }) => { await requireUser(req); json(res, 200, { pages: await pageAgg(Math.min(365, +query.days || 30)) }); });
on('GET', '/api/analytics/posts', async (req, res, { query }) => { await requireUser(req); json(res, 200, await listPosts({ ...query, size: 10, sort: query.sort || 'views' }, false)); });
on('GET', '/api/analytics/videos', async (req, res, { query }) => { await requireUser(req); json(res, 200, await listPosts({ ...query, size: 10, sort: query.sort || 'views' }, true)); });

/* ===================== Calendar ===================== */
const TYPES = ['video', 'reel', 'image', 'link', 'text'], CSTATUS = ['DRAFT', 'SCHEDULED', 'PUBLISHED', 'MISSED'];
function calInput(b) {
  const title = String(b.title || '').trim();
  if (!title) throw new HttpError(400, 'กรุณาใส่หัวข้อคอนเทนต์');
  if (!TYPES.includes(b.content_type)) throw new HttpError(400, 'ประเภทคอนเทนต์ไม่ถูกต้อง');
  if (!CSTATUS.includes(b.status)) throw new HttpError(400, 'สถานะไม่ถูกต้อง');
  const at = new Date(b.scheduled_at);
  if (isNaN(at)) throw new HttpError(400, 'วันที่ไม่ถูกต้อง');
  return { page_id: uuid(b.page_id), title, content_type: b.content_type, status: b.status, scheduled_at: at, notes: b.notes || null };
}
on('GET', '/api/calendar', async (req, res, { query }) => {
  await requireUser(req);
  const from = query.from ? new Date(query.from) : new Date(Date.now() - 60 * 864e5), to = query.to ? new Date(query.to) : new Date(Date.now() + 365 * 864e5);
  json(res, 200, { items: await db()`select * from content_calendar where scheduled_at between ${from} and ${to} order by scheduled_at` });
});
on('POST', '/api/calendar', async (req, res) => {
  const user = await requireUser(req), v = calInput(await readBody(req));
  const [r] = await db()`insert into content_calendar ${db()({ ...v, created_by: user.id })} returning *`;
  json(res, 201, { item: r });
});
on('PUT', '/api/calendar/:id', async (req, res, { params }) => {
  await requireUser(req);
  const v = calInput(await readBody(req));
  const [r] = await db()`update content_calendar set ${db()(v)}, updated_at=now() where id=${uuid(params.id)} returning *`;
  if (!r) throw new HttpError(404, 'ไม่พบรายการ');
  json(res, 200, { item: r });
});
on('DELETE', '/api/calendar/:id', async (req, res, { params }) => {
  await requireUser(req);
  await db()`delete from content_calendar where id=${uuid(params.id)}`;
  json(res, 200, { ok: true });
});

/* ===================== Scheduled publishing ===================== */
const EDITABLE = ['PENDING', 'SCHEDULED', 'FAILED'];
const loadSp = async id => { const [r] = await db()`select * from scheduled_posts where id=${uuid(id)}`; if (!r) throw new HttpError(404, 'ไม่พบโพสต์ตั้งเวลา'); return r; };
const spCols = ['kind', 'message', 'link_url', 'title', 'media', 'scheduled_at'];
on('GET', '/api/scheduled', async (req, res, { query }) => {
  await requireUser(req);
  json(res, 200, { items: await db()`select sp.*, p.name as page_name, u.display_name as created_by_name from scheduled_posts sp
    join facebook_pages p on p.id=sp.page_id left join users u on u.id=sp.created_by
    where true ${query.page ? db()`and sp.page_id=${uuid(query.page)}` : db()``} ${query.status ? db()`and sp.status=${query.status}` : db()``}
    order by coalesce(sp.scheduled_at, sp.created_at) desc limit 200` });
});
on('POST', '/api/scheduled', async (req, res) => {
  const user = await requireUser(req), body = await readBody(req), v = validatePost(body);
  const pageIds = [...new Set(body.pageIds || [])].map(uuid);
  if (!pageIds.length) throw new HttpError(400, 'กรุณาเลือกอย่างน้อย 1 เพจ');
  if (pageIds.length > 20) throw new HttpError(400, 'เลือกได้ครั้งละไม่เกิน 20 เพจ');
  const sql = db(), group = crypto.randomUUID(), results = [];
  const pages = await sql`select id, name from facebook_pages where id = any(${pageIds})`;
  for (const pid of pageIds) {
    const pg = pages.find(p => p.id === pid);
    if (!pg) { results.push({ page_id: pid, ok: false, message: 'ไม่พบเพจ' }); continue; }
    const [sp] = await sql`insert into scheduled_posts ${sql({ ...v, media: sql.json(v.media), group_id: group, page_id: pid, created_by: user.id, updated_by: user.id })} returning *`;
    await logAction(sp.id, user.id, 'CREATE', v.scheduled_at ? `ตั้งเวลา ${v.scheduled_at.toISOString()}` : 'โพสต์ทันที');
    results.push({ id: sp.id, page_id: pid, name: pg.name, ...(await submit(sp, user.id)) });
  }
  json(res, 200, { group_id: group, results });
});
on('PUT', '/api/scheduled/:id', async (req, res, { params }) => {
  const user = await requireUser(req), sp = await loadSp(params.id);
  if (!EDITABLE.includes(sp.status)) throw new HttpError(409, 'โพสต์นี้เผยแพร่ ยกเลิก หรือกำลังประมวลผลแล้ว แก้ไขไม่ได้', 'NOT_EDITABLE');
  const v = validatePost(await readBody(req));
  await removeFromMeta(sp);   // Meta cannot change media of a scheduled post: remove it, then submit the new version
  const [upd] = await db()`update scheduled_posts set ${db()({ ...v, media: db().json(v.media) }, ...spCols)}, status='PENDING', meta_object_id=null, meta_post_id=null,
    error_code=null, error_message=null, updated_by=${user.id}, updated_at=now() where id=${sp.id} returning *`;
  await logAction(sp.id, user.id, 'UPDATE', v.scheduled_at ? `แก้ไข เวลาใหม่ ${v.scheduled_at.toISOString()}` : 'แก้ไข และโพสต์ทันที');
  json(res, 200, { id: sp.id, ...(await submit(upd, user.id)) });
});
on('POST', '/api/scheduled/:id/cancel', async (req, res, { params }) => {
  const user = await requireUser(req), sp = await loadSp(params.id);
  if (!EDITABLE.includes(sp.status)) throw new HttpError(409, sp.status === 'PUBLISHED' ? 'โพสต์เผยแพร่ไปแล้ว ลบได้จากหน้าเพจบน Facebook' : 'ยกเลิกโพสต์นี้ไม่ได้', 'NOT_CANCELLABLE');
  try { await removeFromMeta(sp); }
  catch (e) { throw new HttpError(502, 'ลบโพสต์ออกจาก Meta ไม่สำเร็จ: ' + e.message, 'META_ERROR'); }
  await db()`update scheduled_posts set status='CANCELLED', updated_by=${user.id}, updated_at=now() where id=${sp.id}`;
  await logAction(sp.id, user.id, 'CANCEL', 'ยกเลิกโพสต์');
  json(res, 200, { ok: true });
});
on('POST', '/api/scheduled/:id/retry', async (req, res, { params }) => {
  const user = await requireUser(req), sp = await loadSp(params.id);
  if (sp.status !== 'FAILED') throw new HttpError(409, 'ลองใหม่ได้เฉพาะโพสต์ที่ล้มเหลว');
  await logAction(sp.id, user.id, 'RETRY', 'ส่งใหม่อีกครั้ง');
  json(res, 200, { id: sp.id, ...(await submit(sp, user.id)) });
});
on('POST', '/api/scheduled/check', async (req, res) => { await requireUser(req); json(res, 200, await checkScheduled()); });
on('GET', '/api/scheduled/:id/logs', async (req, res, { params }) => {
  await requireUser(req);
  json(res, 200, { logs: await db()`select l.action, l.detail, l.created_at, u.display_name as user_name from scheduled_post_logs l
    left join users u on u.id=l.user_id where scheduled_post_id=${uuid(params.id)} order by l.created_at` });
});

/* ===================== Media upload (images/videos for posts) ===================== */
const MEDIA_TYPES = ['image/jpeg', 'image/png', 'image/gif', 'image/webp', 'video/mp4', 'video/quicktime', 'video/webm'];
// Vercel Blob: the browser uploads straight to Blob storage with a short-lived token from here.
on('POST', '/api/media/blob-token', async (req, res) => {
  if (mediaMode() !== 'blob') throw new HttpError(400, 'ยังไม่ได้เปิด Vercel Blob (BLOB_READ_WRITE_TOKEN)', 'CONFIG_MISSING');
  const { handleUpload } = await import('@vercel/blob/client');
  const body = await readBody(req);
  const result = await handleUpload({ request: req, body,
    onBeforeGenerateToken: async () => { await requireUser(req); return { allowedContentTypes: MEDIA_TYPES, maximumSizeInBytes: 1024 * 1024 * 1024, addRandomSuffix: true }; },
    onUploadCompleted: async () => {} });
  json(res, 200, result);
});
// Local development only: files are saved to ./uploads and served by scripts/dev-server.mjs.
on('POST', '/api/media/upload', async (req, res, { query }) => {
  if (mediaMode() !== 'local') throw new HttpError(404, 'ไม่พบ API นี้');
  await requireUser(req);
  const type = String(req.headers['content-type'] || '').split(';')[0];
  if (!MEDIA_TYPES.includes(type)) throw new HttpError(400, 'รองรับเฉพาะไฟล์ JPG, PNG, GIF, WEBP, MP4, MOV, WEBM');
  const ext = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/gif': 'gif', 'image/webp': 'webp', 'video/mp4': 'mp4', 'video/quicktime': 'mov', 'video/webm': 'webm' }[type];
  const name = `${Date.now()}-${crypto.randomBytes(4).toString('hex')}.${ext}`, dir = path.resolve('uploads');
  fs.mkdirSync(dir, { recursive: true });
  let size = 0;
  await new Promise((ok, fail) => {
    const out = fs.createWriteStream(path.join(dir, name));
    req.on('data', c => { size += c.length; if (size > 500 * 1024 * 1024) { req.destroy(); out.destroy(); fail(new HttpError(413, 'ไฟล์ใหญ่เกิน 500MB')); } });
    req.pipe(out).on('finish', ok).on('error', fail);
  });
  json(res, 200, { url: `${env.APP_URL}/uploads/${name}`, size, type, name: String(query.name || name).slice(0, 200) });
});

/* ===================== Sync ===================== */
const isCron = req => env.CRON_SECRET && (req.headers.authorization === `Bearer ${env.CRON_SECRET}` || req.headers['x-cron-secret'] === env.CRON_SECRET);
on('GET', '/api/sync/status', async (req, res) => {
  await requireUser(req);
  json(res, 200, { jobs: await db()`select j.*, p.name as page_name from sync_jobs j left join facebook_pages p on p.id=j.page_id order by started_at desc limit 50` });
});
on('POST', '/api/sync/run', async (req, res) => {
  let user = null;
  if (!isCron(req)) user = await requireUser(req);
  const { pageId } = await readBody(req).catch(() => ({}));
  if (pageId) return json(res, 200, await syncPage(uuid(pageId), { jobType: user ? 'MANUAL_SYNC' : undefined, userId: user?.id }));
  json(res, 200, await runDue(45000));
});
// Vercel Cron calls GET with "Authorization: Bearer $CRON_SECRET"
on('GET', '/api/cron/sync', async (req, res) => {
  if (!isCron(req)) throw new HttpError(401, 'Unauthorized');
  json(res, 200, await runDue(45000));
});
on('GET', '/api/health', async (req, res) => {
  let dbOk = false;
  try { await db()`select 1`; dbOk = true; } catch { /* reported below */ }
  json(res, 200, { ok: true, db: dbOk, meta: !!(env.META_APP_ID && env.META_APP_SECRET), appUrl: !!env.APP_URL });
});
