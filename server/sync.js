// Background sync: pulls pages, posts, videos and metrics from Meta into our database.
// Each call handles one page and stays well inside a serverless time limit.
import { db, decrypt, env, localDate } from './core.js';
import { graph, graphAll, graphBatch, debugToken, firstWorkingMetric, publicToken, MetaError, METRICS } from './meta.js';
import { checkScheduled } from './publish.js';

const DEF = {
  views: 'จำนวนครั้งที่เนื้อหาถูกแสดง/เล่น (Meta views/impressions) เฉพาะเพจ Authorized',
  reactions: 'จำนวนรีแอคชันทั้งหมดของโพสต์',
  comments: 'จำนวนคอมเมนต์ทั้งหมดของโพสต์',
  shares: 'จำนวนการแชร์ของโพสต์',
  page_followers: 'จำนวนผู้ติดตามเพจ ณ วันที่ซิงก์',
  page_views: 'ยอดวิวรวมของเพจรายวัน (Meta page views/impressions)',
  page_follows_new: 'ผู้ติดตามใหม่รายวัน (Meta page_daily_follows_unique)',
  page_engagement: 'Engagement รายวันของเพจ (Meta page_post_engagements)',
  page_views_3s: 'ยอดดูวิดีโอ 3 วินาทีขึ้นไป รายวัน (Meta page_video_views)',
  page_watch_ms: 'เวลาดูวิดีโอรวมรายวัน หน่วยมิลลิวินาที (Meta page_video_view_time)',
  views_60s: 'ยอดดูคลิป 1 นาทีขึ้นไป สะสมตั้งแต่ลงคลิป (Meta total_video_60s_excludes_shorter_views)',
  views_3s: 'ยอดดูคลิป 3 วินาทีขึ้นไป สะสมตั้งแต่ลงคลิป (Meta total_video_views)',
  watch_ms: 'เวลาดูคลิปรวม หน่วยมิลลิวินาที สะสมตั้งแต่ลงคลิป (Meta total_video_view_total_time)',
};
// [metric kind in meta.js, our metric_name, label for the sync log]
const DAILY = [['pageViews', 'page_views', 'ยอดวิวรายวันของเพจ'], ['pageFollows', 'page_follows_new', 'ผู้ติดตามใหม่รายวัน'],
  ['pageEngagement', 'page_engagement', 'Engagement รายวัน'], ['pageVideoViews', 'page_views_3s', 'ยอดดูวิดีโอ 3 วินาที'], ['pageWatchTime', 'page_watch_ms', 'เวลาดูวิดีโอ']];
const CLIP = [['clip60s', 'views_60s'], ['clip3s', 'views_3s'], ['clipWatch', 'watch_ms']];
const POST_FIELDS = 'id,message,created_time,permalink_url,full_picture,status_type,attachments{media_type,type,target{id}},shares,reactions.summary(total_count).limit(0),comments.summary(total_count).limit(0)';
const INCREMENTAL_DAYS = 30;

export function postType(p) {
  const a = p.attachments?.data?.[0] || {};
  const mt = String(a.media_type || '').toLowerCase(), t = String(a.type || '').toLowerCase(), link = p.permalink_url || '';
  if (/\/reel\//.test(link) || t.includes('reel')) return 'reel';
  if (mt === 'video' || t.includes('video')) return 'video';
  if (mt === 'photo' || mt === 'album' || t.includes('photo') || t === 'album') return 'image';
  if (mt === 'link' || t === 'share' || t.includes('link')) return 'link';
  return 'text';
}
const insightValue = body => {
  const v = body?.data?.[0]?.values?.[0]?.value;
  return typeof v === 'number' ? v : null;
};
const dayOfEndTime = end => new Date(Date.parse(end) - 12 * 3600e3).toISOString().slice(0, 10);

async function pageToken(pageId) {
  const [t] = await db()`select token_ciphertext from page_tokens where page_id=${pageId} and status <> 'REVOKED'`;
  return t ? decrypt(t.token_ciphertext) : null;
}

async function startJob(pageId, type, userId) {
  const [j] = await db()`insert into sync_jobs (page_id, job_type, status, requested_by) values (${pageId}, ${type}, 'RUNNING', ${userId || null}) returning id`;
  return j.id;
}
async function finishJob(id, status, { items = 0, message = null, code = null } = {}) {
  await db()`update sync_jobs set status=${status}, finished_at=now(), items_imported=${items}, message=${message}, error_code=${code} where id=${id}`;
}
const log = (jobId, level, message, context) => db()`insert into sync_logs (job_id, level, message, context) values (${jobId}, ${level}, ${message}, ${context ? db().json(context) : null})`;

/* Fetch views for many objects in batches, trying each metric name until Meta accepts one. */
async function batchViews(kind, ids, pathFn, token) {
  if (!ids.length) return new Map();
  const { result } = await firstWorkingMetric(kind, async name => {
    const res = await graphBatch(ids.map(id => pathFn(id, name)), token);
    const bad = res.filter(r => !r.ok);
    if (res.length && bad.length === res.length && bad[0].error.isInvalidMetric) throw bad[0].error;
    return res;
  });
  const out = new Map();
  ids.forEach((id, i) => {
    const r = result[i];
    if (r.ok) { const v = insightValue(r.body); out.set(id, v == null ? { av: 'UNAVAILABLE', v: null } : { av: 'AVAILABLE', v }); }
    else out.set(id, { av: r.error.isPermission ? 'PERMISSION_REQUIRED' : 'UNAVAILABLE', v: null, err: r.error.message });
  });
  return out;
}

async function savePosts(page, source, items) {
  const sql = db();
  if (!items.length) return [];
  const rows = items.map(p => ({
    page_id: page.id, meta_post_id: p.id, source_type: source, type: postType(p),
    message: p.message || null, permalink_url: p.permalink_url || null, thumbnail_url: p.full_picture || null,
    published_at: new Date(p.created_time),
  }));
  return sql`
    insert into posts ${sql(rows, 'page_id', 'meta_post_id', 'source_type', 'type', 'message', 'permalink_url', 'thumbnail_url', 'published_at')}
    on conflict (meta_post_id) do update set message=excluded.message, permalink_url=excluded.permalink_url,
      thumbnail_url=excluded.thumbnail_url, type=excluded.type, updated_at=now()
    returning id, meta_post_id, type`;
}

async function saveMetrics(rows) {
  if (!rows.length) return;
  const sql = db();
  for (let i = 0; i < rows.length; i += 500) {
    const chunk = rows.slice(i, i + 500);
    await sql`
      insert into post_metrics ${sql(chunk, 'post_id', 'snapshot_date', 'source_type', 'metric_name', 'metric_value', 'metric_definition', 'availability_status')}
      on conflict (post_id, metric_name, snapshot_date) do update set metric_value=excluded.metric_value,
        availability_status=excluded.availability_status, last_synced_at=now()`;
  }
}
const metricRow = (postId, source, name, value, av) => ({
  post_id: postId, snapshot_date: localDate(), source_type: source, metric_name: name,
  metric_value: av === 'AVAILABLE' ? value : null, metric_definition: DEF[name], availability_status: av,
});

// One statement per metric: rows for the same day are collapsed first (Postgres refuses to update a row twice).
async function savePageMetricRows(page, source, name, values) {
  const byDay = new Map(values.map(([date, value, av]) => [date, { page_id: page.id, metric_date: date, source_type: source, metric_name: name,
    metric_value: av === 'AVAILABLE' ? value : null, metric_definition: DEF[name], availability_status: av }]));
  if (!byDay.size) return;
  const sql = db();
  await sql`insert into page_metrics ${sql([...byDay.values()], 'page_id', 'metric_date', 'source_type', 'metric_name', 'metric_value', 'metric_definition', 'availability_status')}
    on conflict (page_id, metric_date, metric_name) do update set metric_value=excluded.metric_value,
      availability_status=excluded.availability_status, last_synced_at=now()`;
}
async function savePageMetric(page, source, name, date, value, av) {
  await db()`
    insert into page_metrics (page_id, metric_date, source_type, metric_name, metric_value, metric_definition, availability_status)
    values (${page.id}, ${date}, ${source}, ${name}, ${av === 'AVAILABLE' ? value : null}, ${DEF[name]}, ${av})
    on conflict (page_id, metric_date, metric_name) do update set metric_value=excluded.metric_value,
      availability_status=excluded.availability_status, last_synced_at=now()`;
}

async function syncAuthorized(page, src, token, jobId, initial) {
  const sql = db();
  const sinceDays = initial ? env.INITIAL_SYNC_DAYS : INCREMENTAL_DAYS;
  const since = Math.floor(Date.now() / 1000) - sinceDays * 86400;

  // token health (data access expiry)
  try {
    const dbg = await debugToken(token);
    const soon = dbg.dataAccessExpiresAt && dbg.dataAccessExpiresAt - Date.now() < 7 * 864e5;
    await sql`update page_tokens set status=${!dbg.valid ? 'REVOKED' : soon ? 'EXPIRING' : 'VALID'}, expires_at=${dbg.expiresAt},
      data_access_expires_at=${dbg.dataAccessExpiresAt}, last_checked_at=now() where page_id=${page.id}`;
    if (!dbg.valid) throw new MetaError({ code: 190, type: 'OAuthException', message: 'Page access token ใช้งานไม่ได้แล้ว' }, 400);
  } catch (e) { if (e instanceof MetaError && e.isAuth) throw e; await log(jobId, 'WARN', 'ตรวจสอบ Token ไม่สำเร็จ: ' + e.message); }

  const info = await graph(`/${page.meta_page_id}`, { fields: 'name,followers_count,fan_count,link,category,picture{url}' }, token);
  const followers = info.followers_count ?? info.fan_count ?? null;
  await sql`update facebook_pages set name=${info.name}, followers_count=${followers}, page_url=${info.link || null},
    category=${info.category || null}, avatar_url=${info.picture?.data?.url || null} where id=${page.id}`;
  await savePageMetric(page, 'AUTHORIZED', 'page_followers', localDate(), followers, followers == null ? 'UNAVAILABLE' : 'AVAILABLE');

  // daily page metrics: views, new follows, engagement, 3-second video views, watch time.
  // One request per metric: Meta rejects a whole request if any metric in it is unknown.
  const insSince = Math.max(since, Math.floor(Date.now() / 1000) - 90 * 86400), insUntil = Math.floor(Date.now() / 1000);
  for (const [kind, name, label] of DAILY) {
    if (!src.has_insights) { await savePageMetric(page, 'AUTHORIZED', name, localDate(), null, 'PERMISSION_REQUIRED'); continue; }
    try {
      const { result } = await firstWorkingMetric(kind, m => graph(`/${page.meta_page_id}/insights`, { metric: m, period: 'day', since: insSince, until: insUntil }, token));
      await savePageMetricRows(page, 'AUTHORIZED', name, (result.data?.[0]?.values || []).map(v => [dayOfEndTime(v.end_time), v.value, typeof v.value === 'number' ? 'AVAILABLE' : 'UNAVAILABLE']));
    } catch (e) {
      await savePageMetric(page, 'AUTHORIZED', name, localDate(), null, e.isPermission ? 'PERMISSION_REQUIRED' : 'UNAVAILABLE');
      await log(jobId, 'WARN', `ดึง${label}ไม่ได้: ` + e.message);
    }
  }

  // posts
  const items = await graphAll(`/${page.meta_page_id}/published_posts`, { fields: POST_FIELDS, since, limit: 100 }, token, 1500);
  const saved = await savePosts(page, 'AUTHORIZED', items);
  const byMeta = new Map(saved.map(r => [r.meta_post_id, r]));

  // views per post, then video views for video posts that have no post-level views
  let views = new Map();
  const clip = new Map(); // meta post id → { views_60s, views_3s, watch_ms } (lifetime)
  if (src.has_insights) {
    try { views = await batchViews('postViews', items.map(p => p.id), (id, m) => `${id}/insights?metric=${m}`, token); }
    catch (e) { await log(jobId, 'WARN', 'ดึงยอดวิวโพสต์ไม่ได้: ' + e.message); }
    const videoPosts = items.filter(p => ['video', 'reel'].includes(postType(p)) && p.attachments?.data?.[0]?.target?.id);
    if (videoPosts.length) {
      const vids = videoPosts.map(p => p.attachments.data[0].target.id);
      try {
        const meta = await graphBatch(vids.map(v => `${v}?fields=length,title,permalink_url,created_time`), token);
        const vv = await batchViews('videoViews', vids, (id, m) => `${id}/video_insights?metric=${m}`, token).catch(() => new Map());
        const rows = [];
        videoPosts.forEach((p, i) => {
          const m = meta[i]?.ok ? meta[i].body : {};
          rows.push({ page_id: page.id, post_id: byMeta.get(p.id).id, meta_video_id: vids[i], is_reel: postType(p) === 'reel',
            title: m.title || null, duration_sec: m.length ? Math.round(m.length) : null, permalink_url: m.permalink_url || p.permalink_url || null,
            published_at: new Date(m.created_time || p.created_time) });
          const cur = views.get(p.id);
          if ((!cur || cur.v == null) && vv.get(vids[i])?.v != null) views.set(p.id, vv.get(vids[i]));
        });
        // Without a metric name Meta returns the clip's default set, so an unknown name can never fail the call.
        const all = await graphBatch(vids.map(v => `${v}/video_insights`), token).catch(() => []);
        videoPosts.forEach((p, i) => {
          if (!all[i]?.ok) return;
          const data = all[i].body.data || [];
          const pick = kind => { for (const n of METRICS[kind]()) { const x = data.find(d => d.name === n)?.values?.[0]?.value; if (typeof x === 'number') return x; } return null; };
          clip.set(p.id, Object.fromEntries(CLIP.map(([kind, name]) => [name, pick(kind)])));
        });
        await sql`insert into videos ${sql(rows, 'page_id', 'post_id', 'meta_video_id', 'is_reel', 'title', 'duration_sec', 'permalink_url', 'published_at')}
          on conflict (meta_video_id) do update set duration_sec=excluded.duration_sec, title=excluded.title, post_id=excluded.post_id`;
      } catch (e) { await log(jobId, 'WARN', 'ดึงข้อมูลวิดีโอไม่ได้: ' + e.message); }
    }
  }

  const mrows = [];
  for (const p of items) {
    const id = byMeta.get(p.id).id;
    const r = p.reactions?.summary?.total_count, c = p.comments?.summary?.total_count;
    mrows.push(metricRow(id, 'AUTHORIZED', 'reactions', r ?? null, r == null ? 'UNAVAILABLE' : 'AVAILABLE'));
    mrows.push(metricRow(id, 'AUTHORIZED', 'comments', c ?? null, c == null ? 'UNAVAILABLE' : 'AVAILABLE'));
    mrows.push(metricRow(id, 'AUTHORIZED', 'shares', p.shares?.count ?? 0, 'AVAILABLE')); // Meta omits "shares" when there are none
    const v = views.get(p.id);
    mrows.push(metricRow(id, 'AUTHORIZED', 'views', v?.v ?? null, src.has_insights ? (v?.av || 'UNAVAILABLE') : 'PERMISSION_REQUIRED'));
    for (const [name, x] of Object.entries(clip.get(p.id) || {})) if (x != null) mrows.push(metricRow(id, 'AUTHORIZED', name, x, 'AVAILABLE'));
  }
  await saveMetrics(mrows);
  return items.length;
}

async function syncPublic(page) {
  const sql = db();
  const token = publicToken();
  const info = await graph(`/${page.meta_page_id}`, { fields: 'name,followers_count,fan_count,link,category,picture{url}' }, token);
  const followers = info.followers_count ?? info.fan_count ?? null;
  await sql`update facebook_pages set name=${info.name}, followers_count=${followers}, page_url=${info.link || null}, avatar_url=${info.picture?.data?.url || null} where id=${page.id}`;
  await savePageMetric(page, 'PUBLIC', 'page_followers', localDate(), followers, followers == null ? 'UNAVAILABLE' : 'AVAILABLE');
  await savePageMetric(page, 'PUBLIC', 'page_views', localDate(), null, 'NOT_SUPPORTED');
  const since = Math.floor(Date.now() / 1000) - (page.last_synced_at ? INCREMENTAL_DAYS : env.INITIAL_SYNC_DAYS) * 86400;
  const items = await graphAll(`/${page.meta_page_id}/posts`, { fields: POST_FIELDS, since, limit: 100 }, token, 1000);
  const saved = await savePosts(page, 'PUBLIC', items);
  const byMeta = new Map(saved.map(r => [r.meta_post_id, r]));
  const rows = [];
  for (const p of items) {
    const id = byMeta.get(p.id).id, r = p.reactions?.summary?.total_count, c = p.comments?.summary?.total_count;
    rows.push(metricRow(id, 'PUBLIC', 'reactions', r ?? null, r == null ? 'UNAVAILABLE' : 'AVAILABLE'));
    rows.push(metricRow(id, 'PUBLIC', 'comments', c ?? null, c == null ? 'UNAVAILABLE' : 'AVAILABLE'));
    rows.push(metricRow(id, 'PUBLIC', 'shares', p.shares?.count ?? 0, 'AVAILABLE'));
    rows.push(metricRow(id, 'PUBLIC', 'views', null, 'NOT_SUPPORTED'));
  }
  await saveMetrics(rows);
  return items.length;
}

/** Sync one page. Never throws: failures are recorded on the job and the page. */
export async function syncPage(pageId, { jobType, userId } = {}) {
  const sql = db();
  const [page] = await sql`select * from facebook_pages where id=${pageId}`;
  if (!page) return { ok: false, message: 'ไม่พบเพจ' };
  if (page.is_demo) {
    await sql`update facebook_pages set last_synced_at=now() where id=${pageId}`;
    return { ok: true, items: 0, message: 'เพจตัวอย่าง (Mock) ไม่ได้ดึงข้อมูลจาก Meta' };
  }
  const [src] = await sql`select * from page_sources where page_id=${pageId} order by (source_type='AUTHORIZED') desc limit 1`;
  const authorized = src?.source_type === 'AUTHORIZED';
  const initial = !page.last_synced_at;
  const jobId = await startJob(pageId, jobType || (authorized ? (initial ? 'INITIAL_SYNC' : 'INCREMENTAL_SYNC') : 'PUBLIC_SYNC'), userId);
  try {
    if (page.status === 'DISCONNECTED') throw Object.assign(new Error('เพจนี้ถูกตัดการเชื่อมต่อ ต้อง Reconnect ก่อน'), { code: 'DISCONNECTED' });
    let n;
    if (authorized) {
      const token = await pageToken(pageId);
      if (!token) throw new MetaError({ code: 190, type: 'OAuthException', message: 'ไม่มี Page access token ที่ใช้งานได้ กรุณา Reconnect' }, 400);
      n = await syncAuthorized(page, src, token, jobId, initial);
      const [t] = await sql`select status from page_tokens where page_id=${pageId}`;
      await sql`update facebook_pages set status=${t?.status === 'EXPIRING' ? 'TOKEN_EXPIRING' : 'CONNECTED'}, last_synced_at=now(), last_sync_error=null where id=${pageId}`;
    } else {
      n = await syncPublic(page);
      await sql`update facebook_pages set last_synced_at=now(), last_sync_error=null where id=${pageId}`;
    }
    await finishJob(jobId, 'SUCCESS', { items: n, message: `อัปเดต ${n} โพสต์` });
    return { ok: true, items: n };
  } catch (e) {
    const meta = e instanceof MetaError;
    let msg = e.message;
    if (meta && !authorized && e.isPermission) msg = 'ดึงข้อมูลเพจสาธารณะไม่ได้: แอปต้องได้รับอนุมัติ Page Public Content Access จาก Meta ก่อน (' + e.message + ')';
    if (meta && e.isAuth) {
      await sql`update page_tokens set status='REVOKED', last_checked_at=now() where page_id=${pageId}`;
      await sql`update facebook_pages set status='SYNC_FAILED', last_sync_error=${msg} where id=${pageId}`;
    } else {
      await sql`update facebook_pages set last_sync_error=${msg} where id=${pageId}`;
    }
    await finishJob(jobId, 'FAILED', { message: msg, code: meta ? e.label : e.code || 'ERROR' });
    return { ok: false, message: msg, code: meta ? e.label : e.code };
  }
}

/** Sync pages that are due, oldest first, until the time budget runs out. */
export async function runDue(budgetMs = 45000) {
  const t0 = Date.now(), done = [];
  const scheduled = await checkScheduled().catch(e => ({ error: e.message })); // record published/failed scheduled posts first
  const pages = await db()`select id, name from facebook_pages where status <> 'DISCONNECTED' and not is_demo
    and (last_synced_at is null or last_synced_at < now() - interval '50 minutes') order by last_synced_at nulls first`;
  for (const p of pages) {
    if (Date.now() - t0 > budgetMs) break;
    done.push({ page: p.name, ...(await syncPage(p.id)) });
  }
  return { scheduled, synced: done, remaining: pages.length - done.length };
}
