// Publishing and scheduling posts on Facebook Pages.
// Meta holds scheduled posts and publishes them itself at scheduled_at, so a missed cron run never
// delays a post. Our sync only checks back afterwards to record PUBLISHED / FAILED.
import { db, decrypt, env, HttpError } from './core.js';
import { graph, graphWrite, ruploadFromUrl, MetaError } from './meta.js';

export const MIN_MINUTES = 10;
export const maxDays = () => +(process.env.SCHEDULE_MAX_DAYS || 29);
export const KINDS = ['text', 'image', 'multi_image', 'video', 'reel'];
export const mediaMode = () => (process.env.BLOB_READ_WRITE_TOKEN ? 'blob' : process.env.VERCEL ? 'none' : 'local');

export async function logAction(id, userId, action, detail) {
  await db()`insert into scheduled_post_logs (scheduled_post_id, user_id, action, detail) values (${id}, ${userId || null}, ${action}, ${detail || null})`;
}

/* ---------- validation ---------- */
export function allowedMediaUrl(url) {
  try {
    const u = new URL(url);
    if (mediaMode() === 'local') return url.startsWith(env.APP_URL + '/uploads/');
    return u.protocol === 'https:' && u.hostname.endsWith('.blob.vercel-storage.com');
  } catch { return false; }
}
export function validatePost(b) {
  let kind = b.kind;
  const media = Array.isArray(b.media) ? b.media.map(m => ({ url: String(m.url || ''), type: String(m.type || ''), name: String(m.name || '').slice(0, 200), size: +m.size || null })) : [];
  if (kind === 'image' && media.length > 1) kind = 'multi_image';
  if (kind === 'multi_image' && media.length === 1) kind = 'image';
  if (!KINDS.includes(kind)) throw new HttpError(400, 'ประเภทโพสต์ไม่ถูกต้อง');
  const message = String(b.message || '').trim(), link = String(b.link_url || '').trim(), title = String(b.title || '').trim();
  if (message.length > 63206) throw new HttpError(400, 'ข้อความยาวเกินที่ Facebook รับได้');
  if (link && !/^https?:\/\/\S+$/i.test(link)) throw new HttpError(400, 'ลิงก์ต้องขึ้นต้นด้วย http:// หรือ https://');
  if (kind === 'text' && !message && !link) throw new HttpError(400, 'กรุณาใส่ข้อความหรือลิงก์');
  const imgs = media.filter(m => m.type.startsWith('image/')), vids = media.filter(m => m.type.startsWith('video/'));
  if ((kind === 'image' || kind === 'multi_image') && (imgs.length !== media.length || !media.length || media.length > 10)) throw new HttpError(400, 'โพสต์รูปภาพต้องมีรูป 1–10 รูป');
  if ((kind === 'video' || kind === 'reel') && (vids.length !== 1 || media.length !== 1)) throw new HttpError(400, 'โพสต์วิดีโอ/Reels ต้องมีไฟล์วิดีโอ 1 ไฟล์');
  if (kind === 'text' && media.length) throw new HttpError(400, 'โพสต์ข้อความแนบไฟล์ไม่ได้ เลือกประเภทรูปภาพหรือวิดีโอแทน');
  for (const m of media) if (!allowedMediaUrl(m.url)) throw new HttpError(400, 'ไฟล์ต้องอัปโหลดผ่านระบบนี้เท่านั้น');
  let scheduled_at = null;
  if (b.scheduled_at) {
    scheduled_at = new Date(b.scheduled_at);
    if (isNaN(scheduled_at)) throw new HttpError(400, 'วันเวลาไม่ถูกต้อง');
    if (scheduled_at - Date.now() < MIN_MINUTES * 60e3) throw new HttpError(400, `ต้องตั้งเวลาล่วงหน้าอย่างน้อย ${MIN_MINUTES} นาที`);
    if (scheduled_at - Date.now() > maxDays() * 864e5) throw new HttpError(400, `ตั้งเวลาล่วงหน้าได้ไม่เกิน ${maxDays()} วัน`);
  }
  return { kind, message: message || null, link_url: kind === 'text' ? link || null : null, title: kind === 'video' ? title || null : null, media, scheduled_at };
}

/* ---------- Meta calls ---------- */
const friendly = e => {
  if (e instanceof HttpError) return { msg: e.message, code: e.code || 'INVALID' };
  if (e instanceof MetaError) {
    if (e.isAuth) return { msg: 'Token ของเพจใช้งานไม่ได้แล้ว กรุณา Reconnect', code: e.label };
    if (e.isPermission) return { msg: 'ไม่มีสิทธิ์โพสต์ในเพจนี้ กรุณา Reconnect แล้วอนุญาตสิทธิ์โพสต์ (pages_manage_posts)', code: e.label };
    return { msg: `Meta ปฏิเสธโพสต์: ${e.message}`, code: e.label };
  }
  return { msg: 'เกิดข้อผิดพลาด: ' + (e.message || e), code: 'ERROR' };
};
async function pageAccess(pageId) {
  const [p] = await db()`select p.meta_page_id, p.status, p.is_demo, s.can_publish, t.token_ciphertext
    from facebook_pages p join page_sources s on s.page_id=p.id and s.source_type='AUTHORIZED'
    left join page_tokens t on t.page_id=p.id and t.status <> 'REVOKED' where p.id=${pageId}`;
  if (!p) throw new HttpError(400, 'เพจนี้ไม่ได้เชื่อมแบบ Authorized จึงโพสต์ไม่ได้', 'NOT_AUTHORIZED');
  if (p.is_demo) return { demo: true };
  if (p.status === 'DISCONNECTED' || !p.token_ciphertext) throw new HttpError(400, 'ไม่มี Token ของเพจ กรุณา Reconnect', 'NO_TOKEN');
  if (!p.can_publish) throw new HttpError(400, 'เพจนี้ยังไม่ได้ให้สิทธิ์โพสต์ กรุณา Reconnect แล้วอนุญาตสิทธิ์โพสต์ (pages_manage_posts)', 'NO_PUBLISH_PERMISSION');
  return { page: p.meta_page_id, token: decrypt(p.token_ciphertext) };
}
const fullLink = l => (!l ? null : l.startsWith('http') ? l : 'https://www.facebook.com' + l);

/** Send one scheduled_posts row to Meta. Never throws; records the outcome on the row. */
export async function submit(sp, userId) {
  const sql = db();
  try {
    const when = sp.scheduled_at ? Math.floor(new Date(sp.scheduled_at).getTime() / 1000) : null;
    if (when && when * 1000 - Date.now() < (MIN_MINUTES - 1) * 60e3) throw new HttpError(400, 'เวลาที่ตั้งใกล้เกินไปหรือผ่านไปแล้ว กรุณาแก้ไขเวลา', 'TIME_PASSED');
    const acc = await pageAccess(sp.page_id);
    let objectId, postId = null, permalink = null, status = when ? 'SCHEDULED' : 'PUBLISHED';
    if (acc.demo) { objectId = 'demo_' + sp.id.slice(0, 8); }
    else {
      const { page, token } = acc, media = sp.media || [];
      const sched = when ? { published: 'false', scheduled_publish_time: when } : { published: 'true' };
      if (sp.kind === 'text') {
        const r = await graphWrite('POST', `/${page}/feed`, { message: sp.message, link: sp.link_url, ...sched }, token);
        objectId = postId = r.id;
      } else if (sp.kind === 'image') {
        const r = await graphWrite('POST', `/${page}/photos`, { url: media[0].url, caption: sp.message, ...sched }, token);
        objectId = r.id; postId = r.post_id || null;
      } else if (sp.kind === 'multi_image') {
        const ids = [];
        for (const m of media) ids.push((await graphWrite('POST', `/${page}/photos`, { url: m.url, published: 'false', temporary: when ? 'true' : undefined }, token)).id);
        const params = { message: sp.message, ...sched };
        ids.forEach((id, i) => { params[`attached_media[${i}]`] = JSON.stringify({ media_fbid: id }); });
        const r = await graphWrite('POST', `/${page}/feed`, params, token);
        objectId = postId = r.id;
      } else if (sp.kind === 'video') {
        const r = await graphWrite('POST', `/${page}/videos`, { file_url: media[0].url, description: sp.message, title: sp.title, ...sched }, token, { video: true });
        objectId = r.id; if (!when) status = 'PROCESSING';
      } else if (sp.kind === 'reel') {
        const s = await graphWrite('POST', `/${page}/video_reels`, { upload_phase: 'start' }, token);
        objectId = s.video_id;
        await ruploadFromUrl(s.video_id, media[0].url, token, s.upload_url);
        const f = await graphWrite('POST', `/${page}/video_reels`, { upload_phase: 'finish', video_id: s.video_id, video_state: when ? 'SCHEDULED' : 'PUBLISHED', description: sp.message, scheduled_publish_time: when || undefined }, token);
        if (f.success === false) throw new MetaError({ message: 'Meta ไม่รับ Reels นี้' }, 400);
        if (!when) status = 'PROCESSING';
      }
      if (status === 'PUBLISHED' && postId) permalink = await graph(`/${postId}`, { fields: 'permalink_url' }, token).then(r => r.permalink_url).catch(() => null);
    }
    await sql`update scheduled_posts set status=${status}, meta_object_id=${objectId}, meta_post_id=${postId}, permalink_url=${fullLink(permalink)},
      error_code=null, error_message=null, submitted_at=now(), published_at=${status === 'PUBLISHED' ? new Date() : null}, updated_at=now() where id=${sp.id}`;
    await logAction(sp.id, userId, 'SUBMIT', when ? 'Meta รับโพสต์ตั้งเวลาแล้ว' : status === 'PUBLISHED' ? 'เผยแพร่ทันทีแล้ว' : 'ส่งแล้ว Meta กำลังประมวลผลวิดีโอ');
    return { ok: true, status };
  } catch (e) {
    const { msg, code } = friendly(e);
    await sql`update scheduled_posts set status='FAILED', error_code=${code}, error_message=${msg}, updated_at=now() where id=${sp.id}`;
    await logAction(sp.id, userId, 'FAILED', msg);
    return { ok: false, status: 'FAILED', message: msg };
  }
}

/** Remove a not-yet-published post from Meta (used by cancel and edit). Missing objects are fine. */
export async function removeFromMeta(sp) {
  if (!sp.meta_object_id || sp.status !== 'SCHEDULED') return;
  const acc = await pageAccess(sp.page_id);
  if (acc.demo) return;
  try { await graphWrite('DELETE', `/${sp.meta_object_id}`, {}, acc.token); }
  catch (e) { if (!(e instanceof MetaError && (e.code === 100 || e.status === 404))) throw e; }
}

/* ---------- status check after publish time ---------- */
async function checkOne(sp) {
  const sql = db();
  const acc = await pageAccess(sp.page_id).catch(e => ({ err: e }));
  if (acc.err) return;
  const done = async (permalink, postId) => {
    await sql`update scheduled_posts set status='PUBLISHED', published_at=coalesce(published_at, now()), permalink_url=coalesce(${fullLink(permalink)}, permalink_url),
      meta_post_id=coalesce(${postId || null}, meta_post_id), updated_at=now() where id=${sp.id}`;
    await logAction(sp.id, null, 'PUBLISHED', 'Meta เผยแพร่โพสต์แล้ว');
  };
  const failed = async msg => {
    await sql`update scheduled_posts set status='FAILED', error_code='META_PUBLISH', error_message=${msg}, updated_at=now() where id=${sp.id}`;
    await logAction(sp.id, null, 'FAILED', msg);
  };
  if (acc.demo) return done(null);
  try {
    if (sp.kind === 'video' || sp.kind === 'reel') {
      const v = await graph(`/${sp.meta_object_id}`, { fields: 'status,permalink_url,published' }, acc.token);
      const st = v.status || {}, phases = [st.uploading_phase, st.processing_phase, st.publishing_phase].filter(Boolean);
      const err = phases.find(p => p.status === 'error') || (st.video_status === 'error' ? { errors: [{ message: 'Meta ประมวลผลวิดีโอไม่สำเร็จ' }] } : null);
      if (err) return failed(err.errors?.[0]?.message || 'Meta ประมวลผลวิดีโอไม่สำเร็จ');
      if (v.published === true || st.publishing_phase?.status === 'complete') return done(v.permalink_url);
      return;
    }
    let postId = sp.meta_post_id;
    if (!postId) postId = (await graph(`/${sp.meta_object_id}`, { fields: 'page_story_id' }, acc.token)).page_story_id;
    if (!postId) return;
    const p = await graph(`/${postId}`, { fields: 'is_published,permalink_url' }, acc.token);
    if (p.is_published) return done(p.permalink_url, postId);
  } catch (e) {
    if (e instanceof MetaError && (e.code === 100 || e.status === 404)) return failed('ไม่พบโพสต์บน Facebook (อาจถูกลบในหน้าเพจหรือ Meta Business Suite)');
    throw e;
  }
}

async function cleanupMedia() {
  if (mediaMode() !== 'blob') return;
  const rows = await db()`select id, media from scheduled_posts where not media_cleaned and jsonb_array_length(media) > 0
    and (status='CANCELLED' or (status='PUBLISHED' and published_at < now() - interval '2 days')) limit 20`;
  if (!rows.length) return;
  const { del } = await import('@vercel/blob');
  for (const r of rows) {
    try { await del(r.media.map(m => m.url)); await db()`update scheduled_posts set media_cleaned=true where id=${r.id}`; } catch { /* retry next run */ }
  }
}

/** Check posts whose publish time has passed. Returns counts. */
export async function checkScheduled(limit = 40) {
  const rows = await db()`select * from scheduled_posts where status in ('SCHEDULED','PROCESSING')
    and coalesce(scheduled_at, submitted_at) < now() + interval '1 minute' order by coalesce(scheduled_at, submitted_at) limit ${limit}`;
  let checked = 0;
  for (const sp of rows) { try { await checkOne(sp); checked++; } catch (e) { console.error('check scheduled', sp.id, e.message); } }
  await cleanupMedia().catch(() => {});
  return { checked };
}
