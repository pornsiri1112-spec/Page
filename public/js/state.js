// UI state (S) and the data store (D) built from /api/bootstrap.
import { COLORS, isVid, sum } from './util.js';

export const DAYS = 180, TODAY_I = DAYS - 1;
export const S = {
  auth: null, route: 'dashboard', query: {}, range: 30, f: {}, t: {}, modal: null, drawer: null, navOpen: false, pop: null, loading: false, sheet: false,
  dashMetric: 'views', dashPage: 'all', pmTab: 'all', vMode: 'grid', anTab: 'overview', anSel: null, anMetric: 'engagement', anChart: 'bar',
  calView: 'month', calCur: new Date(), calPage: 'all', pdTab: 'overview', wiz: { step: 1 }, loginErr: '', loginBusy: false, loadErr: null,
};
export const D = { user: null, pages: [], posts: [], conns: [], cal: [], sched: [], emps: [], asg: [], demo: false, metaConfigured: false, media: 'none', schedule: { minMinutes: 10, maxDays: 29 }, today: new Date() };

export const dOf = i => { const d = new Date(D.today); d.setDate(d.getDate() - (TODAY_I - i)); return d; };
const dayIdx = dt => { const x = new Date(dt); x.setHours(0, 0, 0, 0); return TODAY_I - Math.round((D.today - x) / 864e5); };
export const idxOf = ymd => dayIdx(ymd + 'T00:00:00');   // 'YYYY-MM-DD' → day index (may fall outside 0..DAYS-1)

const DAILY_KEY = { page_views: 'v', page_follows_new: 'fn', page_engagement: 'pe', page_views_3s: 'v3', page_watch_ms: 'wt' };
export function ingest(b) {
  const [y, m, d] = b.today.split('-').map(Number);
  D.today = new Date(y, m - 1, d);
  D.user = b.user; D.demo = b.demo; D.metaConfigured = b.metaConfigured; D.areqs = (b.accessRequests || []).map(r => ({ ...r, created: new Date(r.created_at) })); D.requestFormUrl = b.requestFormUrl; D.metaAppId = b.metaAppId; D.metaMissing = b.metaMissing || []; D.redirectUri = b.redirectUri; D.media = b.media || 'none'; D.schedule = b.schedule || D.schedule;
  const byId = new Map();
  D.pages = b.pages.map((r, k) => {
    const src = r.source_type || 'PUBLIC';
    let status = r.status;
    if (status === 'CONNECTED' && r.token_status === 'EXPIRING') status = 'TOKEN_EXPIRING';
    const p = {
      id: r.id, name: r.name, ext: r.meta_page_id, src, status, conn: r.meta_connection_id, fol: r.followers_count, color: COLORS[k % COLORS.length],
      init: (r.name || '?').replace(/^(เพจ|by )/, '').trim().charAt(0) || '?', avatar: r.avatar_url, url: r.page_url, category: r.category,
      added: new Date(r.added_at), lastSync: r.last_synced_at ? new Date(r.last_synced_at) : null, error: r.last_sync_error, demo: r.is_demo,
      permMissing: src === 'AUTHORIZED' && !r.has_insights, canPublish: src === 'AUTHORIZED' && !!r.can_publish && r.status !== 'DISCONNECTED', tokenStatus: r.token_status, tokenExp: r.data_access_expires_at ? new Date(r.data_access_expires_at) : null,
      // daily: v views, e engagement of posts published that day, n posts, fn new follows, pe page engagement, v3 3-second video views, wt watch time (ms)
      syncing: false, daily: Array.from({ length: DAYS }, () => ({ v: null, e: 0, n: 0, fn: null, pe: null, v3: null, wt: null })), fols: Array(DAYS).fill(null), logs: [], failCut: DAYS,
    };
    if (status === 'SYNC_FAILED' && p.lastSync) p.failCut = Math.min(DAYS, dayIdx(p.lastSync) + 1);
    byId.set(p.id, p);
    return p;
  });
  for (const mt of b.metrics) {
    const p = byId.get(mt.page_id), i = dayIdx(mt.d + 'T00:00:00');
    if (!p || i < 0 || i >= DAYS) continue;
    if (mt.av !== 'AVAILABLE') continue;
    if (mt.metric_name === 'page_followers') p.fols[i] = mt.v;
    else if (DAILY_KEY[mt.metric_name]) p.daily[i][DAILY_KEY[mt.metric_name]] = mt.v;
  }
  D.posts = [];
  for (const r of b.posts) {
    const p = byId.get(r.page_id), day = dayIdx(r.published_at);
    if (!p || day < 0 || day >= DAYS) continue;
    const eng = (r.reactions || 0) + (r.comments || 0) + (r.shares || 0);
    const msg = (r.message || '').trim();
    const x = {
      id: r.id, ext: r.meta_post_id, page: r.page_id, day, date: new Date(r.published_at), type: r.type,
      title: msg ? msg.split('\n')[0].slice(0, 80) : `(${r.type === 'image' ? 'รูปภาพ' : 'โพสต์'}ไม่มีข้อความ)`, msg: msg || '(ไม่มีข้อความ)',
      views: r.views, viewsAv: r.views_av || 'UNAVAILABLE', reactions: r.reactions, comments: r.comments, shares: r.shares, eng,
      v60: r.views_60s ?? null, v3: r.views_3s ?? null, wt: r.watch_ms ?? null, // clip lifetime: 1-minute views, 3-second views, watch time (ms)
      er: r.views ? eng / r.views : null, duration: r.duration_sec, thumb: r.thumbnail_url, link: r.permalink_url,
      collected: r.metrics_at ? new Date(r.metrics_at) : new Date(r.collected_at), hue: 220 + (parseInt(r.id.slice(0, 4), 16) % 110),
    };
    D.posts.push(x);
    p.daily[day].e += eng; p.daily[day].n++;
  }
  for (const j of b.jobs) { const p = byId.get(j.page_id); if (p) p.logs.push({ t: new Date(j.started_at), job: j.job_type, status: j.status, msg: j.message || '', n: j.items_imported, code: j.error_code }); }
  D.conns = b.connections.map(c => ({
    id: c.id, name: c.account_name, owner: c.owner_label || '', status: c.status, connected: new Date(c.connected_at), scopes: c.granted_scopes || [],
    token: c.status === 'DISCONNECTED' || c.revoked ? 'REVOKED' : c.expiring ? 'EXPIRING' : 'VALID',
    tokenExp: c.data_access_expires_at ? new Date(c.data_access_expires_at) : null, verified: c.last_verified_at ? new Date(c.last_verified_at) : null,
  }));
  D.cal = b.calendar.map(e => ({ id: e.id, page: e.page_id, title: e.title, type: e.content_type, date: new Date(e.scheduled_at), status: e.status, note: e.notes || '' }));
  D.sched = (b.scheduled || []).filter(x => byId.has(x.page_id)).map(x => ({
    id: x.id, group: x.group_id, page: x.page_id, kind: x.kind, message: x.message || '', link: x.link_url || '', title: x.title || '', media: x.media || [],
    at: x.scheduled_at ? new Date(x.scheduled_at) : null, status: x.status, permalink: x.permalink_url, error: x.error_message,
    created: new Date(x.created_at), submitted: x.submitted_at ? new Date(x.submitted_at) : null, published: x.published_at ? new Date(x.published_at) : null,
    by: x.created_by_name, editedBy: x.updated_by_name,
  }));
  D.sched.forEach(x => { x.date = x.at || x.published || x.created; });
  D.emps = (b.employees || []).map(e => ({ id: e.id, code: e.code, name: e.name, note: e.note || '', active: e.active, demo: e.is_demo,
    created: new Date(e.created_at), deactivated: e.deactivated_at ? new Date(e.deactivated_at) : null }));
  // start is the first credited day, end the first day no longer credited (null = current); si/ei are day indexes
  D.asg = (b.assignments || []).filter(a => byId.has(a.page_id)).map(a => ({ id: a.id, page: a.page_id, emp: a.employee_id, start: a.start_date, end: a.end_date,
    si: idxOf(a.start_date), ei: a.end_date ? idxOf(a.end_date) : Infinity, note: a.note || '', by: a.assigned_by_name, endBy: a.ended_by_name,
    created: new Date(a.created_at), ended: a.ended_at ? new Date(a.ended_at) : null }));
  if (!S.anSel) S.anSel = new Set(D.pages.map(p => p.id));
  else S.anSel = new Set([...S.anSel].filter(id => byId.has(id)));
}

/* ---- data helpers ---- */
export const pg = id => D.pages.find(p => p.id === id);
export const connOf = p => D.conns.find(c => c.id === p.conn);
export const viewsAv = p => (p.src === 'PUBLIC' ? 'NOT_SUPPORTED' : p.permMissing ? 'PERMISSION_REQUIRED' : 'AVAILABLE');
export const postViewsAv = x => (x.views != null ? 'AVAILABLE' : (viewsAv(pg(x.page)) !== 'AVAILABLE' ? viewsAv(pg(x.page)) : x.viewsAv));
export const inR = (i, off = 0) => i >= DAYS - S.range * (1 + off) && i < DAYS - S.range * off;
export function agg(pages, off = 0) {
  const ids = new Set(pages.map(p => p.id)), ps = D.posts.filter(x => ids.has(x.page) && inR(x.day, off));
  let views = null;
  pages.forEach(p => { for (let i = 0; i < DAYS; i++) if (inR(i, off) && p.daily[i].v != null) views = (views || 0) + p.daily[i].v; });
  const wv = ps.filter(x => x.views != null);
  return { ps, posts: ps.length, videos: ps.filter(isVid).length, reels: ps.filter(x => x.type === 'reel').length, eng: sum(ps, x => x.eng), views,
    er: wv.length && sum(wv, x => x.views) ? sum(wv, x => x.eng) / sum(wv, x => x.views) : null, postViews: wv.length ? sum(wv, x => x.views) : null, wv: wv.length };
}
export const growth = p => {
  const first = p.fols.slice(DAYS - S.range).find(v => v != null), last = [...p.fols].reverse().find(v => v != null);
  return first && last != null ? (last - first) / first : null;
};
export const chg = (a, b) => (a == null || !b ? null : (a - b) / b);
export const rangeDates = () => [dOf(DAYS - S.range), dOf(TODAY_I)];
export const series = (pages, fn) => {
  const out = [];
  for (let i = DAYS - S.range; i < DAYS; i++) { let v = null; pages.forEach(p => { const x = fn(p, i); if (x != null) v = (v || 0) + x; }); out.push(v); }
  return out;
};
export const ISSUE = ['TOKEN_EXPIRING', 'SYNC_FAILED', 'DISCONNECTED'];
