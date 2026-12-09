// Employee workload & performance. Each day's result is credited to whoever was responsible for the
// page on that day (assignment history), so after a change from A to B, A keeps the results of A's days.
// Pure functions over the data store (no DOM), unit-tested in test/perf.test.mjs.
import { D, DAYS, TODAY_I, idxOf, chg } from './state.js';
import { TMF } from './util.js';

export const empOf = id => D.emps.find(e => e.id === id);
export const pageAsgs = pageId => D.asg.filter(a => a.page === pageId).sort((x, y) => x.start.localeCompare(y.start) || x.created - y.created);
export const curAsg = pageId => D.asg.find(a => a.page === pageId && !a.end);
export const assigneeOf = pageId => { const a = curAsg(pageId); return a ? empOf(a.emp) : null; };
export const empPages = empId => D.pages.filter(p => curAsg(p.id)?.emp === empId);
export const asgDays = a => (a.end ? Math.round((new Date(a.end) - new Date(a.start)) / 864e5) : null);

const ymd = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const todayYmd = () => ymd(D.today);
export const ymdOfIdx = i => { const d = new Date(D.today); d.setDate(d.getDate() - (TODAY_I - i)); return ymd(d); };

/* ---- periods: calendar months inside the loaded window ---- */
// The current month runs to today and is compared with the same days of the previous month,
// so an unfinished month is never compared with a full one.
export function period(key) {
  const [y, m] = key.split('-').map(Number);
  const cur = y === D.today.getFullYear() && m === D.today.getMonth() + 1;
  const first = new Date(y, m - 1, 1), last = cur ? new Date(D.today) : new Date(y, m, 0);
  const from = idxOf(ymd(first)), to = idxOf(ymd(last)), n = to - from;
  const pFirst = new Date(y, m - 2, 1), pLast = new Date(y, m - 1, 0);
  const pEnd = cur ? new Date(Math.min(+new Date(y, m - 2, 1 + n), +pLast)) : pLast;
  const prev = { from: idxOf(ymd(pFirst)), to: idxOf(ymd(pEnd)) };
  return { key, cur, from, to, label: `${TMF[m - 1]} ${y + 543}`, clipped: from < 0, prev: prev.to < 0 ? null : { ...prev, clipped: prev.from < 0, label: `${TMF[pFirst.getMonth()]} ${pFirst.getFullYear() + 543}`, days: prev.to - prev.from + 1 }, days: n + 1 };
}
export function months() {
  const out = [], d = new Date(D.today.getFullYear(), D.today.getMonth(), 1), oldest = new Date(D.today); oldest.setDate(oldest.getDate() - (DAYS - 1));
  while (d >= new Date(oldest.getFullYear(), oldest.getMonth(), 1)) { out.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`); d.setMonth(d.getMonth() - 1); }
  return out;
}

/* ---- credit ranges ---- */
// Inclusive day-index ranges [a, b] within [from, to] credited to empId on the page (empId null = nobody responsible).
export function ranges(pageId, empId, from, to) {
  const segs = pageAsgs(pageId).map(a => [Math.max(a.si, from), Math.min(a.ei - 1, to), a.emp]).filter(([a, b]) => a <= b);
  if (empId !== null) return segs.filter(s => s[2] === empId).map(([a, b]) => [a, b]);
  const out = [];
  let c = from;
  for (const [a, b] of segs.sort((x, y) => x[0] - y[0])) { if (a > c) out.push([c, a - 1]); c = Math.max(c, b + 1); }
  if (c <= to) out.push([c, to]);
  return out;
}
const lastFol = (p, a, b) => { for (let i = Math.min(b, DAYS - 1); i >= Math.max(a, 0); i--) if (p.fols[i] != null) return p.fols[i]; return null; };
const firstFol = (p, a, b) => { for (let i = Math.max(a, 0); i <= Math.min(b, DAYS - 1); i++) if (p.fols[i] != null) return p.fols[i]; return null; };

/* ---- performance of one employee (or the unassigned bucket) in a period ---- */
// views: page views on credited days (null when none of the pages has view data, never 0 for "no access")
// posts: posts published on credited days · followers: at the period end, pages credited on that day
// folChange: follower change over the credited days (from the day before each range to its last day)
export function perf(empId, per, pages = D.pages, posts = D.posts) {
  const r = { pages: 0, ids: [], views: null, viewPages: 0, posts: 0, postViews: 0, postsWithViews: 0, eng: 0, followers: null, folChange: null, avgPage: null, avgPost: null };
  if (!per) return r;
  const from = Math.max(0, per.from), to = Math.min(TODAY_I, per.to);
  if (from > to) return r;
  const byPage = new Map();
  for (const p of pages) {
    const rs = ranges(p.id, empId, from, to);
    if (!rs.length) continue;
    byPage.set(p.id, rs);
    r.pages++; r.ids.push(p.id);
    let pv = null;
    for (const [a, b] of rs) {
      for (let i = a; i <= b; i++) if (p.daily[i].v != null) pv = (pv || 0) + p.daily[i].v;
      const base = lastFol(p, 0, a - 1) ?? firstFol(p, a, b), end = lastFol(p, a, b);
      if (base != null && end != null) r.folChange = (r.folChange || 0) + end - base;
    }
    if (pv != null) { r.views = (r.views || 0) + pv; r.viewPages++; }
    if (rs.some(([, b]) => b === to)) {
      const f = lastFol(p, 0, to) ?? (to === TODAY_I ? p.fol : null);
      if (f != null) r.followers = (r.followers || 0) + f;
    }
  }
  for (const x of posts) {
    const rs = byPage.get(x.page);
    if (!rs || !rs.some(([a, b]) => x.day >= a && x.day <= b)) continue;
    r.posts++; r.eng += x.eng || 0;
    if (x.views != null) { r.postViews += x.views; r.postsWithViews++; }
  }
  r.avgPage = r.views != null && r.viewPages ? r.views / r.viewPages : null;
  r.avgPost = r.postsWithViews ? r.postViews / r.postsWithViews : null;
  return r;
}
// Current and previous period side by side, with growth of total views.
export function perfCmp(empId, per) {
  const c = perf(empId, per), p = per?.prev ? perf(empId, per.prev) : null;
  return { ...c, prev: p, growth: p ? chg(c.views, p.views) : null, current: empId ? empPages(empId).length : D.pages.filter(x => !curAsg(x.id)).length };
}

/* ---- helpers for screens ---- */
// All pages together (no attribution): totals for KPI cards.
export function totals(per, pages = D.pages, posts = D.posts) {
  const r = { views: null, posts: 0 };
  if (!per) return r;
  const from = Math.max(0, per.from), to = Math.min(TODAY_I, per.to);
  for (const p of pages) for (let i = from; i <= to; i++) if (p.daily[i].v != null) r.views = (r.views || 0) + p.daily[i].v;
  r.posts = posts.filter(x => x.day >= from && x.day <= to).length;
  return r;
}
// Results during one assignment (inside the loaded window). partial: it started before the window.
export function asgPerf(a) {
  const p = D.pages.find(x => x.id === a.page);
  const from = Math.max(0, a.si), to = Math.min(TODAY_I, a.ei - 1);
  const r = { views: null, posts: 0, partial: a.si < 0 };
  if (!p || from > to) return r;
  for (let i = from; i <= to; i++) if (p.daily[i].v != null) r.views = (r.views || 0) + p.daily[i].v;
  r.posts = D.posts.filter(x => x.page === p.id && x.day >= from && x.day <= to).length;
  return r;
}
// Earliest start date allowed for a change on these pages: not before the current or previous person's period.
export const minStartFor = ids => ids.map(id => {
  const as = pageAsgs(id), cur = as.find(a => !a.end);
  return cur ? cur.start : as.reduce((m, a) => (a.end > m ? a.end : m), '');
}).reduce((m, x) => (x > m ? x : m), '');
// First day with any data for these pages (views, followers or posts) inside the loaded window.
export function earliestData(ids) {
  let first = TODAY_I;
  for (const id of ids) {
    const p = D.pages.find(x => x.id === id);
    if (!p) continue;
    for (let i = 0; i < first; i++) if (p.daily[i].v != null || p.fols[i] != null || p.daily[i].n) { first = i; break; }
  }
  return ymdOfIdx(first);
}
export const nextCode = () => 'EMP-' + String(D.emps.reduce((m, e) => { const x = /^EMP-(\d+)$/.exec(e.code); return x ? Math.max(m, +x[1]) : m; }, 0) + 1).padStart(3, '0');
