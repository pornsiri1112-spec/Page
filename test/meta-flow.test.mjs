// End-to-end test of the Meta connection and sync flow against a fake Graph API server.
// Needs a throwaway PostgreSQL database:  TEST_DATABASE_URL=postgres://... npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';

const DBURL = process.env.TEST_DATABASE_URL;
const SECRET = 'test-app-secret';
let revoked = false;
const writes = []; let seq = 0;

/* ---------- fake Graph API ---------- */
const proofOk = (u) => { const t = u.searchParams.get('access_token'); return !t || t.includes('|') || u.searchParams.get('appsecret_proof') === crypto.createHmac('sha256', SECRET).update(t).digest('hex'); };
const day = n => new Date(Date.now() - n * 864e5).toISOString().replace(/\.\d+Z$/, '+0000');
function graphGet(path, q) {
  const tok = q.get('access_token') || '';
  if (path === '/oauth/access_token') return { access_token: q.get('code') ? 'short-user' : 'long-user' };
  if (path === '/me') return { id: 'u-100', name: 'Test Admin' };
  if (path === '/debug_token') return { data: { is_valid: !(revoked && q.get('input_token').startsWith('ptoken')), scopes: ['pages_show_list', 'pages_read_engagement', 'read_insights', 'pages_read_user_content', 'pages_manage_posts', 'business_management'], expires_at: 0, data_access_expires_at: Math.floor(Date.now() / 1000) + 80 * 86400 } };
  if (path === '/me/accounts') return { data: [
    { id: 'p-1', name: 'เพจทดสอบหนึ่ง', access_token: 'ptoken-1', tasks: ['ANALYZE', 'CREATE_CONTENT', 'MODERATE'], followers_count: 1500 },
    { id: 'p-2', name: 'เพจทดสอบสอง', access_token: 'ptoken-2', tasks: ['ANALYZE'], followers_count: 300 }] };
  if (revoked && tok.startsWith('ptoken')) return { error: { message: 'Error validating access token', type: 'OAuthException', code: 190 } };
  let m;
  if ((m = path.match(/^\/(p-\d)$/))) return { id: m[1], name: m[1] === 'p-1' ? 'เพจทดสอบหนึ่ง' : 'เพจทดสอบสอง', followers_count: m[1] === 'p-1' ? 1550 : 310, link: 'https://www.facebook.com/' + m[1], category: 'Brand', picture: { data: { url: 'https://example.com/a.png' } } };
  if ((m = path.match(/^\/(p-\d)\/insights$/))) {
    // page_daily_follows_unique is "unknown" so the next name is used; page_video_view_time has no working name at all.
    if (['page_media_view', 'page_daily_follows_unique', 'page_video_view_time'].includes(q.get('metric'))) return { error: { message: '(#100) The value must be a valid insights metric', type: 'OAuthException', code: 100 } };
    return { data: [{ name: q.get('metric'), period: 'day', values: [{ value: 100, end_time: day(2) }, { value: 150, end_time: day(1) }, { value: 175, end_time: day(0) }] }] };
  }
  if ((m = path.match(/^\/(p-\d)\/published_posts$/))) {
    if (q.get('after') === 'page2') return { data: [{ id: `${m[1]}_4`, message: 'โพสต์หน้าสอง', created_time: day(5), permalink_url: 'https://www.facebook.com/x/4', reactions: { summary: { total_count: 4 } }, comments: { summary: { total_count: 1 } } }] };
    return { data: [
      { id: `${m[1]}_1`, message: 'คลิปทดสอบ', created_time: day(1), permalink_url: 'https://www.facebook.com/x/videos/1', full_picture: 'https://example.com/t.jpg', attachments: { data: [{ media_type: 'video', type: 'video_inline', target: { id: 'vid-' + m[1] } }] }, shares: { count: 7 }, reactions: { summary: { total_count: 50 } }, comments: { summary: { total_count: 5 } } },
      { id: `${m[1]}_2`, message: 'รูปทดสอบ', created_time: day(2), permalink_url: 'https://www.facebook.com/x/2', attachments: { data: [{ media_type: 'photo', type: 'photo' }] }, reactions: { summary: { total_count: 20 } }, comments: { summary: { total_count: 2 } } },
      { id: `${m[1]}_3`, created_time: day(3), permalink_url: 'https://www.facebook.com/x/reel/3', attachments: { data: [{ media_type: 'video', type: 'video_inline', target: { id: 'reel-' + m[1] } }] }, reactions: { summary: { total_count: 9 } }, comments: { summary: { total_count: 0 } } }],
      paging: { next: `${process.env.META_GRAPH_BASE}/v23.0/${m[1]}/published_posts?after=page2&access_token=${encodeURIComponent(tok)}&appsecret_proof=${q.get('appsecret_proof')}` } };
  }
  if ((m = path.match(/^\/(p-\d_\d)\/insights$/))) {
    if (q.get('metric') !== 'post_media_view') return { error: { message: 'bad metric', code: 100 } };
    return m[1].endsWith('_3') ? { data: [] } : { data: [{ values: [{ value: 1000 + +m[1].slice(-1) }] }] };
  }
  if ((m = path.match(/^\/(p-1_(?:feed|ps)\d+)$/))) return { is_published: true, permalink_url: 'https://www.facebook.com/p-1/posts/' + m[1] };
  if ((m = path.match(/^\/(photo\d+)$/))) return { page_story_id: 'p-1_ps' + m[1].slice(5) };
  if ((m = path.match(/^\/((?:video|reelv)\d+)$/))) return { published: true, status: { video_status: 'ready', publishing_phase: { status: 'complete' } }, permalink_url: '/p-1/videos/' + m[1] + '/' };
  if ((m = path.match(/^\/((?:vid|reel)-p-\d)$/))) return { length: 125.4, title: 'วิดีโอ', permalink_url: 'https://www.facebook.com/v/' + m[1], created_time: day(1) };
  if ((m = path.match(/^\/((?:vid|reel)-p-\d)\/video_insights$/))) {
    if (q.get('metric')) return { data: [{ name: q.get('metric'), period: 'lifetime', values: [{ value: 777 }] }] };
    const lt = (name, value) => ({ name, period: 'lifetime', values: [{ value }] }); // no metric → Meta's default lifetime set
    return { data: m[1].startsWith('vid') ? [lt('total_video_impressions', 5000), lt('total_video_views', 900), lt('total_video_60s_excludes_shorter_views', 120), lt('total_video_view_total_time', 5400000)]
      : [lt('blue_reels_play_count', 700), lt('total_video_views', 640)] };
  }
  return { error: { message: 'Unknown path ' + path, code: 803 } };
}
const graphServer = http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://g');
  res.setHeader('Content-Type', 'application/json');
  if (req.method === 'POST' && u.pathname === '/') {
    let body = ''; for await (const c of req) body += c;
    const f = new URLSearchParams(body), token = f.get('access_token');
    const proof = crypto.createHmac('sha256', SECRET).update(token).digest('hex');
    if (f.get('appsecret_proof') !== proof) return res.end(JSON.stringify({ error: { message: 'bad proof', code: 100 } }));
    const out = JSON.parse(f.get('batch')).map(b => {
      const ru = new URL('http://g/' + b.relative_url); ru.searchParams.set('access_token', token);
      const r = graphGet(ru.pathname.replace(/^\/v23\.0/, ''), ru.searchParams);
      return { code: r.error ? 400 : 200, body: JSON.stringify(r) };
    });
    return res.end(JSON.stringify(out));
  }
  if (req.method === 'POST' && u.pathname.startsWith('/video-upload/')) {
    writes.push({ method: 'RUPLOAD', path: u.pathname, auth: req.headers.authorization, file_url: req.headers.file_url });
    return res.end(JSON.stringify({ success: true }));
  }
  if (req.method === 'POST' || req.method === 'DELETE') {
    let body = ''; for await (const c of req) body += c;
    const f = { ...Object.fromEntries(u.searchParams), ...Object.fromEntries(new URLSearchParams(body)) }, p = u.pathname.replace(/^\/v23\.0/, '');
    if (f.appsecret_proof !== crypto.createHmac('sha256', SECRET).update(f.access_token).digest('hex')) return res.end(JSON.stringify({ error: { message: 'bad proof', code: 100 } }));
    writes.push({ method: req.method, path: p, params: f });
    let r;
    if (req.method === 'DELETE') r = { success: true };
    else if (p === '/me/permissions') r = { success: true };
    else if (p === '/123/roles') r = { success: true };
    else if (/\/feed$/.test(p)) r = { id: 'p-1_feed' + (++seq) };
    else if (/\/photos$/.test(p)) { const id = 'photo' + (++seq); r = f.published === 'true' ? { id, post_id: 'p-1_ps' + seq } : { id }; }
    else if (/\/videos$/.test(p)) r = { id: 'video' + (++seq) };
    else if (/\/video_reels$/.test(p)) r = f.upload_phase === 'start' ? { video_id: 'reelv' + (++seq), upload_url: `https://rupload.facebook.com/video-upload/v23.0/reelv${seq}` } : { success: true };
    else r = { error: { message: 'unknown write ' + p, code: 803 } };
    res.statusCode = r.error ? 400 : 200;
    return res.end(JSON.stringify(r));
  }
  if (!proofOk(u)) return res.end(JSON.stringify({ error: { message: 'appsecret_proof missing/invalid', code: 100 } }));
  const r = graphGet(u.pathname.replace(/^\/v23\.0/, ''), u.searchParams);
  res.statusCode = r.error ? 400 : 200;
  res.end(JSON.stringify(r));
});

/* ---------- app under test ---------- */
let app, A, G, sql, cookie = '';
async function call(path, { method = 'GET', body, jar = true, headers = {} } = {}) {
  const r = await fetch(A + path, { method, redirect: 'manual', headers: { ...(jar && cookie ? { cookie } : {}), ...(body ? { 'content-type': 'application/json' } : {}), ...headers }, body: body ? JSON.stringify(body) : undefined });
  const set = r.headers.getSetCookie?.() || [];
  return { r, set, json: r.headers.get('content-type')?.includes('json') ? await r.json() : null };
}
const cookieOf = (set, name) => set.map(s => s.split(';')[0]).find(s => s.startsWith(name + '='));

test('Meta connect → select → sync → invite → revoke → disconnect', { skip: !DBURL && 'TEST_DATABASE_URL not set' }, async t => {
  await new Promise(r => graphServer.listen(0, r));
  G = `http://127.0.0.1:${graphServer.address().port}`;
  Object.assign(process.env, { DATABASE_URL: DBURL, META_APP_ID: '123', META_APP_SECRET: SECRET, META_GRAPH_BASE: G, META_GRAPH_VIDEO_BASE: G, META_RUPLOAD_BASE: G, META_DIALOG_BASE: 'https://dialog.test',
    SESSION_SECRET: 'x'.repeat(40), TOKEN_ENC_KEY: crypto.randomBytes(32).toString('base64'), CRON_SECRET: 'cron-secret' });
  const { handle } = await import('../server/routes.js');
  const { db } = await import('../server/core.js');
  app = http.createServer(handle);
  await new Promise(r => app.listen(0, r));
  A = `http://127.0.0.1:${app.address().port}`;
  process.env.APP_URL = A;
  sql = db();
  await sql.unsafe('drop schema public cascade; create schema public;');
  await sql.unsafe(await fs.readFile(new URL('../db/schema.sql', import.meta.url), 'utf8'));
  const bcrypt = (await import('bcryptjs')).default;
  await sql`insert into users (email, password_hash, display_name) values ('t@example.com', ${await bcrypt.hash('password123', 4)}, 'Tester')`;

  t.after(async () => { await sql.end(); app.close(); graphServer.close(); });

  const login = await call('/api/auth/login', { method: 'POST', body: { email: 't@example.com', password: 'password123' } });
  assert.equal(login.r.status, 200);
  cookie = cookieOf(login.set, 'pm_session');

  // 1. Connect redirects to the Meta dialog with state, and sets the state cookie
  const c = await call('/api/meta/connect');
  assert.equal(c.r.status, 302);
  const dialog = new URL(c.r.headers.get('location'));
  assert.equal(dialog.origin, 'https://dialog.test');
  assert.equal(dialog.searchParams.get('redirect_uri'), `${A}/api/meta/callback`);
  const state = dialog.searchParams.get('state');
  const oauthCookie = cookieOf(c.set, 'pm_oauth');

  // 2. A callback with the wrong state is rejected
  const bad = await call(`/api/meta/callback?code=abc&state=wrong`, { headers: { cookie: `${cookie}; ${oauthCookie}` }, jar: false });
  assert.match(decodeURIComponent(bad.r.headers.get('location')), /error=/);

  // 3. Correct callback → pending list
  const cb = await call(`/api/meta/callback?code=abc&state=${state}`, { headers: { cookie: `${cookie}; ${oauthCookie}` }, jar: false });
  const loc = cb.r.headers.get('location');
  assert.match(loc, /^\/#connection\?pending=/);
  const pending = new URLSearchParams(loc.split('?')[1]).get('pending');
  const pl = await call(`/api/meta/pending/${pending}`);
  assert.equal(pl.json.pages.length, 2);
  assert.equal(pl.json.pages[0].token, undefined, 'tokens must never reach the browser');
  assert.ok(pl.json.pages.every(p => p.checks.insights));

  // 4. Select one page, then sync it
  const sel = await call('/api/meta/select-pages', { method: 'POST', body: { pending, pageIds: ['p-1'] } });
  assert.equal(sel.json.pages.length, 1);
  const pageId = sel.json.pages[0].id;
  const [tok] = await sql`select token_ciphertext from page_tokens where page_id=${pageId}`;
  assert.ok(!tok.token_ciphertext.toString('utf8').includes('ptoken'), 'token stored encrypted');
  const sync = await call('/api/sync/run', { method: 'POST', body: { pageId } });
  assert.equal(sync.json.ok, true, JSON.stringify(sync.json));
  assert.equal(sync.json.items, 4, 'paginates published_posts');

  const posts = await sql`select meta_post_id, type from posts order by meta_post_id`;
  assert.deepEqual(posts.map(p => p.type), ['video', 'image', 'reel', 'text']);
  const views = Object.fromEntries((await sql`select p.meta_post_id, m.metric_value::int as v, m.availability_status as av from post_metrics m join posts p on p.id=m.post_id where metric_name='views'`).map(r => [r.meta_post_id, r]));
  assert.equal(views['p-1_1'].v, 1001);
  assert.equal(views['p-1_3'].v, 777, 'reel falls back to video_insights views');
  assert.equal(views['p-1_4'].v, 1004);
  const [shares] = await sql`select metric_value::int as v from post_metrics m join posts p on p.id=m.post_id where p.meta_post_id='p-1_2' and metric_name='shares'`;
  assert.equal(shares.v, 0, 'missing shares field means zero shares');
  const [vid] = await sql`select duration_sec, is_reel from videos where meta_video_id='reel-p-1'`;
  assert.deepEqual(vid, { duration_sec: 125, is_reel: true });
  const pv = await sql`select metric_value::int as v from page_metrics where page_id=${pageId} and metric_name='page_views' order by metric_date`;
  assert.deepEqual(pv.map(r => r.v), [100, 150, 175], 'page views fall back to the second metric name');
  const pm = {};
  for (const r of await sql`select metric_name, metric_value::float8 as v, availability_status as av from page_metrics where page_id=${pageId} order by metric_date`) (pm[r.metric_name] ||= []).push(r);
  assert.deepEqual(pm.page_follows_new.map(r => r.v), [100, 150, 175], 'new follows fall back to page_daily_follows');
  assert.deepEqual(pm.page_engagement.map(r => r.v), [100, 150, 175]);
  assert.deepEqual(pm.page_views_3s.map(r => r.v), [100, 150, 175]);
  assert.deepEqual(pm.page_watch_ms.map(r => [r.v, r.av]), [[null, 'UNAVAILABLE']], 'a metric Meta refuses is stored as unavailable, never 0');
  const clip = Object.fromEntries((await sql`select p.meta_post_id || ':' || m.metric_name as k, m.metric_value::float8 as v from post_metrics m join posts p on p.id=m.post_id where m.metric_name in ('views_60s', 'views_3s', 'watch_ms')`).map(r => [r.k, r.v]));
  assert.deepEqual(clip, { 'p-1_1:views_60s': 120, 'p-1_1:views_3s': 900, 'p-1_1:watch_ms': 5400000, 'p-1_3:views_3s': 640 }, 'clip metrics are picked by name; missing ones are not stored');
  const [pg] = await sql`select status, followers_count::int as f from facebook_pages where id=${pageId}`;
  assert.deepEqual(pg, { status: 'CONNECTED', f: 1550 });

  // 5. Bootstrap returns the data and no secrets
  const boot = await call('/api/bootstrap');
  assert.equal(boot.json.posts.length, 4);
  const bclip = boot.json.posts.find(p => p.meta_post_id === 'p-1_1') || boot.json.posts.find(p => +p.views_60s === 120);
  assert.deepEqual([+bclip.views_60s, +bclip.views_3s, +bclip.watch_ms], [120, 900, 5400000], 'bootstrap carries clip metrics');
  assert.ok(!JSON.stringify(boot.json).includes('ptoken'));

  // 6. Invite link: connect without a login
  const inv = await call('/api/meta/invites', { method: 'POST', body: {} });
  const it = new URL(inv.json.url).searchParams.get('i');
  const ic = await call(`/api/meta/connect?invite=${it}`, { jar: false });
  assert.equal(ic.r.status, 302);
  const st2 = new URL(ic.r.headers.get('location')).searchParams.get('state');
  const cb2 = await call(`/api/meta/callback?code=x&state=${st2}`, { headers: { cookie: cookieOf(ic.set, 'pm_oauth') }, jar: false });
  const l2 = cb2.r.headers.get('location');
  assert.match(l2, /^\/connect\.html\?pending=.*&i=/);
  const p2 = new URLSearchParams(l2.split('?')[1]).get('pending');
  assert.equal((await call(`/api/meta/pending/${p2}`, { jar: false })).r.status, 403, 'pending needs the invite token');
  const sel2 = await call('/api/meta/select-pages', { method: 'POST', jar: false, body: { pending: p2, invite: it, pageIds: ['p-2'] } });
  assert.equal(sel2.json.pages[0].name, 'เพจทดสอบสอง');

  // 6b. Access request: owner submits profile → admin adds Tester + approves → owner connects with the issued link
  const badReq = await call('/api/access-requests', { method: 'POST', jar: false, body: { name: 'ก', profile_url: 'https://example.com/x', pages: 'เพจ' } });
  assert.equal(badReq.r.status, 400, 'profile must be a facebook.com link');
  const hp = await call('/api/access-requests', { method: 'POST', jar: false, body: { name: 'bot', profile_url: 'https://www.facebook.com/x', pages: 'x', website: 'spam' } });
  assert.equal(hp.json.status_url, undefined, 'honeypot submissions are dropped');
  const ar = await call('/api/access-requests', { method: 'POST', jar: false, body: { name: 'น้องเอ', profile_url: 'https://www.facebook.com/profile.php?id=100055', pages: 'เพจทดสอบสอง', contact: 'line: a' } });
  assert.equal(ar.r.status, 201);
  const stTok = new URL(ar.json.status_url).searchParams.get('t');
  assert.equal((await call(`/api/access-requests/status?t=${stTok}`, { jar: false })).json.status, 'PENDING');
  assert.equal((await call('/api/access-requests', { jar: false })).r.status, 401, 'list needs login');
  const [areq] = (await call('/api/access-requests')).json.items;
  const at = await call(`/api/access-requests/${areq.id}/add-tester`, { method: 'POST' });
  assert.equal(at.json.ok, true, JSON.stringify(at.json));
  const rw = [...writes].reverse().find(w => w.path === '/123/roles');
  assert.deepEqual([rw.params.user, rw.params.role], ['100055', 'testers']);
  const ap = await call(`/api/access-requests/${areq.id}/approve`, { method: 'POST' });
  const s2 = (await call(`/api/access-requests/status?t=${stTok}`, { jar: false })).json;
  assert.equal(s2.status, 'APPROVED');
  assert.equal(s2.invite_url, ap.json.invite_url, 'owner sees the same link on the status page');
  const it3 = new URL(s2.invite_url).searchParams.get('i');
  const ic3 = await call(`/api/meta/connect?invite=${it3}`, { jar: false });
  const st3 = new URL(ic3.r.headers.get('location')).searchParams.get('state');
  const cb3 = await call(`/api/meta/callback?code=y&state=${st3}`, { headers: { cookie: cookieOf(ic3.set, 'pm_oauth') }, jar: false });
  const p3 = new URLSearchParams(cb3.r.headers.get('location').split('?')[1]).get('pending');
  await call('/api/meta/select-pages', { method: 'POST', jar: false, body: { pending: p3, invite: it3, pageIds: ['p-2'] } });
  assert.equal((await call(`/api/access-requests/status?t=${stTok}`, { jar: false })).json.status, 'CONNECTED');

  // 7. Cron endpoint syncs due pages; requires the secret
  assert.equal((await call('/api/cron/sync', { jar: false })).r.status, 401);
  const cron = await call('/api/cron/sync', { jar: false, headers: { authorization: 'Bearer cron-secret' } });
  assert.equal(cron.json.synced.length, 1);

  // 8. Scheduled publishing
  const [p2row] = await sql`select id from facebook_pages where meta_page_id='p-2'`;
  const inHour = new Date(Date.now() + 3600e3).toISOString(), media = n => Array.from({ length: n }, (_, i) => ({ url: `${A}/uploads/f${i}.jpg`, type: 'image/jpeg', name: `f${i}.jpg` }));
  const post = body => call('/api/scheduled', { method: 'POST', body });
  const lastWrite = re => [...writes].reverse().find(w => re.test(w.path));

  const txt = await post({ pageIds: [pageId, p2row.id], kind: 'text', message: 'สวัสดี', link_url: 'https://example.com', scheduled_at: inHour });
  assert.equal(txt.json.results[0].status, 'SCHEDULED', JSON.stringify(txt.json));
  assert.equal(txt.json.results[1].status, 'FAILED', 'page without CREATE_CONTENT task cannot publish');
  assert.match(txt.json.results[1].message, /สิทธิ์โพสต์/);
  const fw = lastWrite(/\/p-1\/feed$/);
  assert.equal(fw.params.published, 'false');
  assert.equal(+fw.params.scheduled_publish_time, Math.floor(new Date(inHour) / 1000));
  assert.equal(fw.params.link, 'https://example.com');

  const img = await post({ pageIds: [pageId], kind: 'image', message: 'รูปเดียว', media: media(1) });
  assert.equal(img.json.results[0].status, 'PUBLISHED');
  const [imgRow] = await sql`select permalink_url, meta_post_id from scheduled_posts where id=${img.json.results[0].id}`;
  assert.match(imgRow.permalink_url, /^https:\/\/www\.facebook\.com\//);

  const multi = await post({ pageIds: [pageId], kind: 'image', message: 'หลายรูป', media: media(3), scheduled_at: inHour });
  assert.equal(multi.json.results[0].status, 'SCHEDULED');
  const photoWrites = writes.filter(w => /\/photos$/.test(w.path)).slice(-3);
  assert.ok(photoWrites.every(w => w.params.published === 'false' && w.params.temporary === 'true'));
  const mf = lastWrite(/\/feed$/);
  assert.ok(mf.params['attached_media[2]'] && !mf.params['attached_media[3]']);
  const [mk] = await sql`select kind from scheduled_posts where id=${multi.json.results[0].id}`;
  assert.equal(mk.kind, 'multi_image');

  const vpost = await post({ pageIds: [pageId], kind: 'video', title: 'คลิป', message: 'วิดีโอ', media: [{ url: `${A}/uploads/v.mp4`, type: 'video/mp4' }], scheduled_at: inHour });
  assert.equal(vpost.json.results[0].status, 'SCHEDULED');
  assert.equal(lastWrite(/\/videos$/).params.file_url, `${A}/uploads/v.mp4`);

  const reel = await post({ pageIds: [pageId], kind: 'reel', message: 'รีล', media: [{ url: `${A}/uploads/r.mp4`, type: 'video/mp4' }] });
  assert.equal(reel.json.results[0].status, 'PROCESSING');
  const ru = lastWrite(/^\/video-upload\//);
  assert.equal(ru.auth, 'OAuth ptoken-1');
  assert.equal(ru.file_url, `${A}/uploads/r.mp4`);
  assert.equal(lastWrite(/\/video_reels$/).params.video_state, 'PUBLISHED');

  // validation
  assert.equal((await post({ pageIds: [pageId], kind: 'text', message: 'x', scheduled_at: new Date(Date.now() + 5 * 60e3).toISOString() })).r.status, 400);
  assert.equal((await post({ pageIds: [pageId], kind: 'image', media: [{ url: 'https://evil.example/x.jpg', type: 'image/jpeg' }] })).r.status, 400);
  assert.equal((await post({ pageIds: [pageId], kind: 'reel', media: media(1) })).r.status, 400);

  // edit = remove old scheduled post on Meta, submit the new version
  const tid = txt.json.results[0].id, [old] = await sql`select meta_object_id from scheduled_posts where id=${tid}`;
  const ed = await call(`/api/scheduled/${tid}`, { method: 'PUT', body: { kind: 'text', message: 'แก้ไขแล้ว', scheduled_at: new Date(Date.now() + 7200e3).toISOString() } });
  assert.equal(ed.json.status, 'SCHEDULED');
  assert.ok(writes.some(w => w.method === 'DELETE' && w.path === '/' + old.meta_object_id));
  // cancel
  const mid = multi.json.results[0].id, [mo] = await sql`select meta_object_id from scheduled_posts where id=${mid}`;
  assert.equal((await call(`/api/scheduled/${mid}/cancel`, { method: 'POST' })).r.status, 200);
  assert.ok(writes.some(w => w.method === 'DELETE' && w.path === '/' + mo.meta_object_id));
  assert.equal((await call(`/api/scheduled/${img.json.results[0].id}/cancel`, { method: 'POST' })).r.status, 409, 'published posts cannot be cancelled');
  // status check after publish time
  await sql`update scheduled_posts set scheduled_at=now() - interval '5 minutes' where id=${vpost.json.results[0].id}`;
  const chk = await call('/api/scheduled/check', { method: 'POST' });
  assert.equal(chk.json.checked, 2);
  const st = Object.fromEntries((await sql`select id, status, permalink_url from scheduled_posts`).map(r => [r.id, r]));
  assert.equal(st[vpost.json.results[0].id].status, 'PUBLISHED');
  assert.match(st[vpost.json.results[0].id].permalink_url, /^https:\/\/www\.facebook\.com\/p-1\/videos\//);
  assert.equal(st[reel.json.results[0].id].status, 'PUBLISHED');
  assert.equal(st[mid].status, 'CANCELLED');
  const logs = await call(`/api/scheduled/${tid}/logs`);
  assert.deepEqual(logs.json.logs.map(l => l.action), ['CREATE', 'SUBMIT', 'UPDATE', 'SUBMIT']);
  const bs = await call('/api/bootstrap');
  assert.equal(bs.json.scheduled.length, 6, 'rejected requests are never stored');
  assert.equal(bs.json.pages.find(p => p.meta_page_id === 'p-1').can_publish, true);

  // 9. Revoked token → SYNC_FAILED, data kept
  revoked = true;
  const fail = await call(`/api/pages/${pageId}/sync`, { method: 'POST' });
  assert.equal(fail.json.ok, false);
  const [pf] = await sql`select status from facebook_pages where id=${pageId}`;
  assert.equal(pf.status, 'SYNC_FAILED');
  assert.equal((await sql`select count(*)::int as n from posts where page_id=${pageId}`)[0].n, 4);

  // 10. Disconnect removes tokens
  revoked = false;
  const [conn] = await sql`select id from meta_connections`;
  await call(`/api/meta/connections/${conn.id}/disconnect`, { method: 'POST' });
  assert.equal((await sql`select count(*)::int as n from page_tokens`)[0].n, 0);
  assert.equal((await sql`select count(*)::int as n from facebook_pages where status='DISCONNECTED'`)[0].n, 2);

  // 11. Employees & page assignment: a change keeps the earlier period with the earlier person
  const { localDate } = await import('../server/core.js');
  const ago = n => localDate(new Date(Date.now() - n * 864e5));
  const [pg1, pg2] = (await sql`select id from facebook_pages order by meta_page_id`).map(r => r.id);
  const ea = await call('/api/employees', { method: 'POST', body: { name: 'พนักงาน A' } });
  assert.equal(ea.r.status, 201);
  assert.equal(ea.json.employee.code, 'EMP-001', 'Employee ID is generated when left blank');
  const eb = await call('/api/employees', { method: 'POST', body: { name: 'พนักงาน B', code: 'B-01' } });
  assert.equal(eb.json.employee.code, 'B-01');
  assert.equal((await call('/api/employees', { method: 'POST', body: { name: 'ซ้ำ', code: 'b-01' } })).r.status, 409, 'codes are unique, ignoring case');
  assert.equal((await call('/api/employees', { method: 'POST', body: { name: '  ' } })).r.status, 400);
  const A1 = ea.json.employee.id, B1 = eb.json.employee.id;
  let as = await call('/api/assignments', { method: 'POST', body: { page_ids: [pg1, pg2], employee_id: A1, start_date: ago(10) } });
  assert.equal(as.r.status, 200);
  assert.deepEqual(as.json.results.map(r => r.changed), [true, true]);
  as = await call('/api/assignments', { method: 'POST', body: { page_ids: [pg1], employee_id: A1 } });
  assert.equal(as.json.results[0].changed, false, 'same person again changes nothing');
  as = await call('/api/assignments', { method: 'POST', body: { page_ids: [pg1], employee_id: B1, start_date: ago(3) } });
  assert.equal(as.r.status, 200);
  const ov = await call('/api/assignments', { method: 'POST', body: { page_ids: [pg2, pg1], new_employee: { name: 'พนักงาน C' }, start_date: ago(5) } });
  assert.equal(ov.r.status, 400);
  assert.equal(ov.json.error.code, 'DATE_OVERLAP', 'a start inside a recorded period is refused');
  assert.equal((await sql`select count(*)::int as n from employees where name='พนักงาน C'`)[0].n, 0, 'all or nothing: the new employee is rolled back too');
  assert.equal((await sql`select count(*)::int as n from page_assignments where page_id=${pg2}`)[0].n, 1);
  assert.equal((await call('/api/assignments', { method: 'POST', body: { page_ids: [pg1], employee_id: A1, start_date: ago(-1) } })).r.status, 400, 'no future start dates');
  const hist = async id => (await call('/api/assignments?page=' + id)).json.items.map(a => [a.employee_name, a.start_date, a.end_date]);
  assert.deepEqual(await hist(pg1), [['พนักงาน A', ago(10), ago(3)], ['พนักงาน B', ago(3), null]]);
  const plist = (await call('/api/pages')).json.pages;
  assert.equal(plist.find(p => p.id === pg1).assignee_name, 'พนักงาน B');
  assert.equal(plist.find(p => p.id === pg2).assignee_code, 'EMP-001');
  const de = await call(`/api/employees/${B1}/deactivate`, { method: 'POST' });
  assert.equal(de.json.unassigned, 1, 'deactivating leaves the page unassigned from today');
  assert.deepEqual(await hist(pg1), [['พนักงาน A', ago(10), ago(3)], ['พนักงาน B', ago(3), ago(0)]]);
  assert.equal((await call('/api/assignments', { method: 'POST', body: { page_ids: [pg1], employee_id: B1 } })).r.status, 409, 'inactive employees cannot take pages');
  assert.equal((await call(`/api/employees/${A1}`, { method: 'DELETE' })).r.status, 409, 'people with history are kept');
  const typo = await call('/api/employees', { method: 'POST', body: { name: 'พิมพ์ผิด' } });
  assert.equal(typo.json.employee.code, 'EMP-002');
  assert.equal((await call(`/api/employees/${typo.json.employee.id}`, { method: 'DELETE' })).r.status, 200);
  as = await call('/api/assignments', { method: 'POST', body: { page_ids: [pg2], employee_id: null } });
  assert.equal(as.json.results[0].changed, true, 'employee_id null clears the assignee');
  const bs2 = (await call('/api/bootstrap')).json;
  assert.equal(bs2.employees.length, 2);
  assert.equal(bs2.assignments.length, 3);
  assert.ok(bs2.assignments.every(a => a.end_date), 'no page has a current assignee now');
});
