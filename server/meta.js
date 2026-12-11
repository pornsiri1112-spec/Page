// Meta Graph API client. All calls run on the server; tokens never reach the browser.
import crypto from 'node:crypto';
import { env, requireEnv } from './core.js';

export const SCOPES = ['pages_show_list', 'pages_read_engagement', 'read_insights', 'pages_read_user_content', 'pages_manage_posts', 'business_management'];
export const PUBLISH_TASKS = ['CREATE_CONTENT', 'MANAGE'];

export class MetaError extends Error {
  constructor(err, status) {
    super(err?.message || `Meta API error (HTTP ${status})`);
    this.code = err?.code; this.subcode = err?.error_subcode; this.type = err?.type; this.status = status;
  }
  get isAuth() { return [190, 102, 463, 467].includes(this.code); }
  get isPermission() { return this.code === 10 || this.code === 200 || (this.code >= 200 && this.code < 300); }
  get isInvalidMetric() { return this.code === 100; }
  get label() { return `${this.type || 'MetaError'} #${this.code ?? '?'}`; }
}

// META_GRAPH_BASE / META_DIALOG_BASE exist only so tests can point at a fake Graph server.
const host = () => process.env.META_GRAPH_BASE || 'https://graph.facebook.com';
const base = () => `${host()}/${env.META_GRAPH_VERSION}`;
const appToken = () => `${env.META_APP_ID}|${env.META_APP_SECRET}`;
export const appsecretProof = token => crypto.createHmac('sha256', env.META_APP_SECRET).update(token).digest('hex');

export async function graph(path, params = {}, token) {
  requireEnv('META_APP_ID', 'META_APP_SECRET');
  const url = new URL(path.startsWith('http') ? path : base() + path);
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null) url.searchParams.set(k, v);
  if (token) {
    url.searchParams.set('access_token', token);
    if (!token.includes('|')) url.searchParams.set('appsecret_proof', appsecretProof(token));
  }
  const r = await fetch(url, { signal: AbortSignal.timeout(25000) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.error) throw new MetaError(j.error, r.status);
  return j;
}

// POST / DELETE with form-encoded params (publishing). Videos use the graph-video host.
export async function graphWrite(method, path, params, token, { video } = {}) {
  requireEnv('META_APP_ID', 'META_APP_SECRET');
  const h = video ? (process.env.META_GRAPH_VIDEO_BASE || process.env.META_GRAPH_BASE || 'https://graph-video.facebook.com') : host();
  const body = new URLSearchParams();
  for (const [k, v] of Object.entries(params || {})) if (v !== undefined && v !== null && v !== '') body.set(k, String(v));
  body.set('access_token', token);
  body.set('appsecret_proof', appsecretProof(token));
  const r = await fetch(`${h}/${env.META_GRAPH_VERSION}${path}`, { method, body, signal: AbortSignal.timeout(50000) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.error) throw new MetaError(j.error, r.status);
  return j;
}
// Reels upload step: Meta fetches the file from a public URL.
export async function ruploadFromUrl(videoId, fileUrl, token, uploadUrl) {
  let target = uploadUrl || `https://rupload.facebook.com/video-upload/${env.META_GRAPH_VERSION}/${videoId}`;
  if (process.env.META_RUPLOAD_BASE) target = process.env.META_RUPLOAD_BASE + new URL(target).pathname;
  const r = await fetch(target, { method: 'POST', headers: { Authorization: `OAuth ${token}`, file_url: fileUrl }, signal: AbortSignal.timeout(50000) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.error || j.success === false) throw new MetaError(j.error || { message: j.debug_info?.message || 'อัปโหลด Reels ไม่สำเร็จ' }, r.status);
  return j;
}

// Follows paging.next (the next URL already carries the token and proof).
export async function graphAll(path, params, token, max = 2000) {
  const out = [];
  let j = await graph(path, params, token);
  for (;;) {
    out.push(...(j.data || []));
    if (out.length >= max || !j.paging?.next) return out.slice(0, max);
    j = await graph(j.paging.next);
  }
}

// Graph batch API: up to 50 GET requests in one HTTP call. Returns [{ok, body|error}] in order.
export async function graphBatch(relativeUrls, token) {
  const results = [];
  for (let i = 0; i < relativeUrls.length; i += 50) {
    const chunk = relativeUrls.slice(i, i + 50);
    const body = new URLSearchParams({
      access_token: token, appsecret_proof: appsecretProof(token), include_headers: 'false',
      batch: JSON.stringify(chunk.map(u => ({ method: 'GET', relative_url: `${env.META_GRAPH_VERSION}/${u.replace(/^\//, '')}` }))),
    });
    const r = await fetch(`${host()}/`, { method: 'POST', body, signal: AbortSignal.timeout(30000) });
    const j = await r.json().catch(() => null);
    if (!r.ok || !Array.isArray(j)) throw new MetaError(j?.error, r.status);
    for (const item of j) {
      let parsed = {};
      try { parsed = JSON.parse(item?.body || '{}'); } catch { /* keep empty */ }
      results.push(item && item.code === 200 && !parsed.error ? { ok: true, body: parsed } : { ok: false, error: new MetaError(parsed.error, item?.code) });
    }
  }
  return results;
}

/* ---------- OAuth ---------- */
export const redirectUri = () => `${env.APP_URL}/api/meta/callback`;
export function authUrl(state) {
  requireEnv('META_APP_ID', 'APP_URL');
  const u = new URL(`${process.env.META_DIALOG_BASE || 'https://www.facebook.com'}/${env.META_GRAPH_VERSION}/dialog/oauth`);
  u.search = new URLSearchParams({ client_id: env.META_APP_ID, redirect_uri: redirectUri(), state, scope: SCOPES.join(','), response_type: 'code' });
  return u.toString();
}
export async function exchangeCode(code) {
  const short = await graph('/oauth/access_token', { client_id: env.META_APP_ID, client_secret: env.META_APP_SECRET, redirect_uri: redirectUri(), code });
  const long = await graph('/oauth/access_token', { grant_type: 'fb_exchange_token', client_id: env.META_APP_ID, client_secret: env.META_APP_SECRET, fb_exchange_token: short.access_token });
  return long.access_token;
}
export async function debugToken(token) {
  const { data } = await graph('/debug_token', { input_token: token }, appToken());
  const ts = s => (s ? new Date(s * 1000) : null);
  return { valid: !!data.is_valid, scopes: data.scopes || [], expiresAt: ts(data.expires_at), dataAccessExpiresAt: ts(data.data_access_expires_at), userId: data.user_id };
}
export const publicToken = appToken;

/* ---------- metric names ----------
 Meta renames insight metrics between Graph versions. Each list is tried in order and the first
 metric Meta accepts is cached for the life of the process. Override with env vars if Meta changes them. */
const list = (envName, dflt) => (process.env[envName] || dflt).split(',').map(s => s.trim()).filter(Boolean);
export const METRICS = {
  pageViews: () => list('META_PAGE_VIEW_METRICS', 'page_media_view,page_impressions'),
  postViews: () => list('META_POST_VIEW_METRICS', 'post_media_view,post_impressions'),
  videoViews: () => list('META_VIDEO_VIEW_METRICS', 'total_video_views,blue_reels_play_count'),
  // daily Page metrics for the per-page report
  pageFollows: () => list('META_PAGE_FOLLOW_METRICS', 'page_daily_follows_unique,page_daily_follows'),
  pageEngagement: () => list('META_PAGE_ENGAGEMENT_METRICS', 'page_post_engagements'),
  pageVideoViews: () => list('META_PAGE_VIDEO_VIEW_METRICS', 'page_video_views'),
  pageWatchTime: () => list('META_PAGE_WATCH_TIME_METRICS', 'page_video_view_time'),
  // lifetime metrics picked by name from a clip's default /video_insights set
  clip60s: () => list('META_CLIP_60S_METRICS', 'total_video_60s_excludes_shorter_views'),
  clip3s: () => list('META_CLIP_3S_METRICS', 'total_video_views'),
  clipWatch: () => list('META_CLIP_WATCH_TIME_METRICS', 'total_video_view_total_time'),
};
const working = {};
export async function firstWorkingMetric(kind, tryFn) {
  const names = working[kind] ? [working[kind], ...METRICS[kind]().filter(n => n !== working[kind])] : METRICS[kind]();
  let lastErr;
  for (const name of names) {
    try { const r = await tryFn(name); working[kind] = name; return { name, result: r }; }
    catch (e) { lastErr = e; if (!(e instanceof MetaError && e.isInvalidMetric)) throw e; }
  }
  throw lastErr;
}
