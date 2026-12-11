// Per-page statistics report (no DOM, unit-tested): the numbers people otherwise copy from Facebook's insights.
// Ranges end yesterday like Facebook's "Last 28 days", because today's numbers are still incomplete.
import { D, TODAY_I, dOf, chg } from './state.js';
import { isVid, TM } from './util.js';

export const RPERIODS = [['1', 'เมื่อวาน'], ['7', '7 วันล่าสุด'], ['28', '28 วันล่าสุด'], ['90', '90 วันล่าสุด'], ['m0', 'เดือนนี้'], ['m1', 'เดือนก่อน']];
const ix = dt => TODAY_I - Math.round((D.today - dt) / 864e5);
const thDay = (d, year) => `${d.getDate()} ${TM[d.getMonth()]}${year ? ' ' + (d.getFullYear() + 543) : ''}`;
export const thRange = (from, to) => {
  const a = dOf(from), b = dOf(to);
  return from === to ? thDay(b, true) : `${thDay(a, a.getFullYear() !== b.getFullYear())} – ${thDay(b, true)}`;
};

// { key, label, from, to, days, text, prev: { from, to, days } | null } — from/to are day indexes, both inclusive
export function rperiod(key) {
  const k = RPERIODS.some(r => r[0] === key) ? key : '28', y = TODAY_I - 1, t = dOf(TODAY_I);
  let from, to, prev;
  if (k === 'm0' || k === 'm1') {
    const first = new Date(t.getFullYear(), t.getMonth() - (k === 'm1' ? 1 : 0), 1);
    from = ix(first);
    to = k === 'm1' ? ix(new Date(t.getFullYear(), t.getMonth(), 0)) : Math.max(from, y); // on the 1st, "this month" is today so far
    const pf = new Date(first.getFullYear(), first.getMonth() - 1, 1), pEnd = ix(new Date(first.getFullYear(), first.getMonth(), 0));
    prev = { from: ix(pf), to: k === 'm1' ? pEnd : Math.min(pEnd, ix(pf) + (to - from)) };
  } else {
    const n = +k;
    to = y; from = y - n + 1; prev = { from: from - n, to: from - 1 };
  }
  from = Math.max(0, from);
  prev = prev.to < 0 ? null : { from: Math.max(0, prev.from), to: prev.to, days: prev.to - Math.max(0, prev.from) + 1 };
  const label = RPERIODS.find(r => r[0] === k)[1];
  return { key: k, label, from, to, days: to - from + 1, text: `${label}: ${thRange(from, to)}`, prev };
}

const sumDaily = (p, key, from, to) => { let s = null; for (let i = from; i <= to; i++) { const v = p.daily[i]?.[key]; if (v != null) s = (s || 0) + v; } return s; };
const lastIdx = (arr, i) => { for (let k = Math.min(i, arr.length - 1); k >= 0; k--) if (arr[k] != null) return k; return -1; };
// Follower count at the end minus the count just before the range, from daily snapshots (used when Meta gives no daily follows).
export function netFollows(p, from, to) {
  const e = lastIdx(p.fols, to);
  if (e < from) return null;
  let b = lastIdx(p.fols, from - 1);
  if (b < 0) for (let k = from; k <= to; k++) if (p.fols[k] != null) { b = k; break; }
  return b < 0 ? null : p.fols[e] - p.fols[b];
}

export const pageUrl = p => p.url || `https://www.facebook.com/${p.ext}`;

// Daily page numbers come from Meta. When Meta sends none, follows/engagement/3-second views/watch time fall back to
// estimates (marked est), and 1-minute views always add up clips published in the range (Meta has no daily page figure).
export function pageStats(p, per) {
  const { from, to } = per, ps = D.posts.filter(x => x.page === p.id && x.day >= from && x.day <= to), clips = ps.filter(isVid);
  const clipSum = k => { const w = clips.filter(x => x[k] != null); return w.length ? w.reduce((a, x) => a + x[k], 0) : null; };
  const api = k => sumDaily(p, k, from, to);
  const r = { p, views: api('v'), posts: ps.length, clips: clips.length, everClips: D.posts.some(x => x.page === p.id && isVid(x)) };
  r.follows = api('fn'); r.folEst = false;
  if (r.follows == null) { r.follows = netFollows(p, from, to); r.folEst = r.follows != null; }
  r.eng = api('pe'); r.engEst = false;
  if (r.eng == null && !p.permMissing) { r.eng = ps.reduce((a, x) => a + x.eng, 0); r.engEst = true; }
  r.v3 = api('v3'); r.v3Est = false;
  if (r.v3 == null) { r.v3 = clipSum('v3'); r.v3Est = r.v3 != null; }
  r.v60 = clipSum('v60');
  r.wt = api('wt'); r.wtEst = false;
  if (r.wt == null) { r.wt = clipSum('wt'); r.wtEst = r.wt != null; }
  r.active = r.everClips || r.posts > 0 || (r.views || 0) > 0; // otherwise: a new page with no clips yet
  return r;
}

// Only Authorized pages: Meta gives Public pages no insights at all.
export const reportRows = per => D.pages.filter(p => p.src === 'AUTHORIZED').map(p => pageStats(p, per));

export function rtotals(rows) {
  const t = { active: rows.filter(r => r.active).length, fresh: rows.filter(r => !r.active).length, clips: rows.reduce((a, r) => a + r.clips, 0) };
  for (const k of ['views', 'follows', 'eng', 'v3', 'v60', 'wt']) {
    const w = rows.filter(r => r[k] != null);
    t[k] = w.length ? w.reduce((a, r) => a + r[k], 0) : null;
  }
  t.folEst = rows.some(r => r.folEst); t.engEst = rows.some(r => r.engEst); t.v3Est = rows.some(r => r.v3Est); t.wtEst = rows.some(r => r.wtEst);
  return t;
}
export const rchange = (t, p) => (p ? { views: chg(t.views, p.views), follows: chg(t.follows, p.follows), eng: chg(t.eng, p.eng), v3: chg(t.v3, p.v3), v60: chg(t.v60, p.v60), wt: chg(t.wt, p.wt) } : {});

// "1154 วัน 9 ชั่วโมง" · "3 ชั่วโมง 5 นาที" · "28 นาที 12 วิ" — the way the team writes watch time
export function watchText(ms) {
  if (ms == null) return null;
  const s = Math.round(ms / 1000), d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  if (d) return `${d} วัน ${h} ชั่วโมง`;
  if (h) return `${h} ชั่วโมง ${m} นาที`;
  return m ? `${m} นาที ${sec} วิ` : `${sec} วิ`;
}
// 1-minute views only count clips published in the range, so a page that posted none has nothing to add up (not 0).
export const NO_CLIPS = 'ไม่มีคลิปใหม่ในช่วงนี้';
const fmt = (v, est, unit = '') => (v == null ? 'ไม่มีข้อมูล' : `${est ? 'ประมาณ ' : ''}${Math.round(v).toLocaleString('en-US')}${unit}`);
const fmtWatch = (v, est) => (v == null ? 'ไม่มีข้อมูล' : `${est ? 'ประมาณ ' : ''}${watchText(v)}`);

// Plain text in the team's report format, for pasting into LINE/Messenger. rows are already in display order.
export function reportText(rows, per) {
  const act = rows.filter(r => r.active), t = rtotals(rows);
  const out = ['📊 รายงานสถิติแยกตามเพจ', per.text, ''];
  act.forEach((r, k) => out.push(`เพจที่ ${k + 1} ${r.p.name}`, pageUrl(r.p),
    `- ยอดวิว: ${fmt(r.views)}`, `- ผู้ติดตามเพิ่ม: ${fmt(r.follows, r.folEst, ' คน')}`, `- Engagement: ${fmt(r.eng, r.engEst)}`,
    `- 3-second views: ${fmt(r.v3, r.v3Est)}`, `- 1-minute views: ${r.v60 == null && !r.clips ? NO_CLIPS : fmt(r.v60)}`, `- Watch time: ${fmtWatch(r.wt, r.wtEst)}`, ''));
  out.push('————————————', '', `เพจที่ใช้งานตอนนี้ ${t.active} เพจ`);
  if (t.fresh) out.push(`เพจใหม่พึ่งสร้างยังไม่ลงคลิป ${t.fresh} เพจ`);
  out.push(`- ยอดวิวรวม: ${fmt(t.views, false, ' Views')}`, `- ผู้ติดตามเพิ่มรวม: ${fmt(t.follows, t.folEst, ' คน')}`, `- Engagement รวม: ${fmt(t.eng, t.engEst)}`);
  return out.join('\n');
}
