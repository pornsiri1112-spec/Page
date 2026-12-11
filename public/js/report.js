// Per-page statistics report screen: the figures the team used to copy by hand from each page's Facebook insights,
// plus a copy-ready text in the team's own format. The numbers come from stats.js (unit-tested).
import { I, esc, n0 } from './util.js';
import { S, D, dOf, chg } from './state.js';
import { PageName, KPIStatCard, MV, Chg, EmptyState, DataTable, FilterBar, FilterDropdown, SearchInput, fv, tst, sortRows } from './components.js';
import { AssigneeCell, UNASSIGNED } from './employees.js';
import { assigneeOf } from './perf.js';
import { RPERIODS, rperiod, thRange, reportRows, pageStats, rtotals, rchange, reportText, watchText, pageUrl, NO_CLIPS } from './stats.js';

const RP_DEF = { sort: 'views', size: 50 };
const TIP = {
  folEst: 'ประมาณจากจำนวนผู้ติดตามท้ายช่วง − ต้นช่วง (Meta ไม่ส่งยอดผู้ติดตามใหม่รายวันของเพจนี้)',
  engEst: 'ประมาณจาก รีแอคชัน + คอมเมนต์ + แชร์ ของโพสต์ที่ลงในช่วงนี้ (Meta ไม่ส่ง Engagement รายวันของเพจนี้)',
  v3Est: 'ประมาณจากผลรวมของคลิปที่ลงในช่วงนี้ (Meta ไม่ส่งยอดวิว 3 วินาทีรายวันของเพจนี้)',
  wtEst: 'ประมาณจากผลรวมของคลิปที่ลงในช่วงนี้ (Meta ไม่ส่ง Watch time รายวันของเพจนี้)',
  v60: 'ยอดดูอย่างน้อย 1 นาที รวมของคลิปที่ลงในช่วงนี้ (ยอดสะสมของแต่ละคลิป)',
};
const ymd = i => { const d = dOf(i); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const est = tip => `<span class="est" title="${esc(tip)}">≈</span>`;
const na = r => MV(null, r.p.permMissing ? 'PERMISSION_REQUIRED' : 'UNAVAILABLE');
const noClips = `<span class="na" title="${esc(NO_CLIPS)}: 1-minute views นับจากคลิปที่ลงในช่วงนี้เท่านั้น">—<small>ไม่มีคลิปใหม่</small></span>`;
const cell = (r, v, isEst, tip, f = n0) => (v == null ? na(r) : `${isEst ? est(tip) : ''}<span style="white-space:nowrap">${f(v)}</span>`);

export const rpPer = () => rperiod(S.f['rp.per'] || '28');
// The assignee and search filters also apply to the totals and to the copied text.
export function rpRows(per) {
  const q = (S.f['rp.q'] || '').trim().toLowerCase(), emp = fv('rp.emp');
  return reportRows(per).filter(r => (!q || r.p.name.toLowerCase().includes(q))
    && (emp === 'all' || (emp === 'none' ? !assigneeOf(r.p.id) : assigneeOf(r.p.id)?.id === emp)));
}
export const rpCols = () => [
  { l: 'เพจ', k: 'name', v: r => r.p.name, h: r => PageName(r.p, r.active ? `${n0(r.clips)} คลิป · ${n0(r.posts)} โพสต์` : '<span class="badge b-mute">เพจใหม่ ยังไม่ลงคลิป</span>') },
  { l: 'ผู้รับผิดชอบ', k: 'emp', v: r => assigneeOf(r.p.id)?.name ?? null, h: r => AssigneeCell(r.p) },
  { l: 'ยอดวิว', k: 'views', r: 1, v: r => r.views, h: r => cell(r, r.views) },
  { l: 'ผู้ติดตามเพิ่ม', k: 'follows', r: 1, v: r => r.follows, h: r => cell(r, r.follows, r.folEst, TIP.folEst) },
  { l: 'Engagement', k: 'eng', r: 1, v: r => r.eng, h: r => cell(r, r.eng, r.engEst, TIP.engEst) },
  { l: '3-second views', k: 'v3', r: 1, v: r => r.v3, h: r => cell(r, r.v3, r.v3Est, TIP.v3Est) },
  { l: '1-minute views', k: 'v60', r: 1, v: r => r.v60, h: r => (r.v60 == null && !r.clips ? noClips : cell(r, r.v60)) },
  { l: 'Watch time', k: 'wt', r: 1, v: r => r.wt, h: r => cell(r, r.wt, r.wtEst, TIP.wtEst, watchText) }];
// Rows in the order the table shows them, so the copied text matches what people see.
export const rpSorted = per => sortRows(rpRows(per), rpCols(), tst('rp', RP_DEF));
// Pages whose last sync was before the end of the range: their last days may still be missing.
export const rpStale = per => rpRows(per).filter(r => !r.p.lastSync || r.p.lastSync < dOf(per.to + 1)).map(r => r.p);
export const rpText = () => { const per = rpPer(); return reportText(rpSorted(per), per); };

const PerSelect = per => `<span class="fdd"><select id="f-rp-per" data-f="rp.per" aria-label="ช่วงเวลา">${RPERIODS.map(([v, l]) => `<option value="${v}" ${v === per.key ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></span>`;
const kv = (v, isEst) => (v == null ? '—' : `${isEst ? '≈ ' : ''}${n0(v)}`);

/* ================= REPORT SCREEN ================= */
export function scrReport() {
  if (!D.pages.some(p => p.src === 'AUTHORIZED')) return `<section class="card">${EmptyState({ t: 'ยังไม่มีเพจที่เชื่อมต่อแบบ Authorized', icon: 'lock',
    d: 'รายงานนี้ใช้ตัวเลข Insights ที่ Meta ให้เฉพาะเพจที่แอดมินเชื่อมต่อแล้ว เพจ Public ไม่มีตัวเลขเหล่านี้',
    cta: `<button class="btn" data-act="nav" data-a="connection">${I('link', 16)}ไปหน้าการเชื่อมต่อ</button>` })}</section>`;
  const per = rpPer(), rows = rpSorted(per), T = rtotals(rows), TP = per.prev ? rtotals(rows.map(r => pageStats(r.p, per.prev))) : null, C = rchange(T, TP);
  const cmp = per.prev ? `เทียบ ${thRange(per.prev.from, per.prev.to)}` : 'ไม่มีข้อมูลช่วงก่อนหน้าให้เทียบ';
  const perm = rows.filter(r => r.p.permMissing).length, stale = rpStale(per);
  const kp = `<div class="g k4">${[
    KPIStatCard({ icon: 'pages', label: 'เพจที่ใช้งานตอนนี้', value: n0(T.active), cmp: T.fresh ? `เพจใหม่ยังไม่ลงคลิป ${T.fresh} เพจ` : `จากเพจ Authorized ${rows.length} เพจ` }),
    KPIStatCard({ icon: 'eye', label: 'ยอดวิวรวม', value: kv(T.views), change: C.views, cmp }),
    KPIStatCard({ icon: 'users', label: 'ผู้ติดตามเพิ่มรวม', value: kv(T.follows, T.folEst), change: C.follows, cmp, tip: T.folEst ? TIP.folEst : '' }),
    KPIStatCard({ icon: 'heart', label: 'Engagement รวม', value: kv(T.eng, T.engEst), change: C.eng, cmp, tip: T.engEst ? TIP.engEst : '' }),
    KPIStatCard({ icon: 'play', label: '3-second views', value: kv(T.v3, T.v3Est), change: C.v3, cmp, tip: T.v3Est ? TIP.v3Est : '' }),
    KPIStatCard({ icon: 'video', label: '1-minute views', value: kv(T.v60), change: C.v60, cmp, tip: TIP.v60 }),
    KPIStatCard({ icon: 'clock', label: 'Watch time รวม', value: T.wt == null ? '—' : `<span class="sm">${T.wtEst ? '≈ ' : ''}${esc(watchText(T.wt))}</span>`, change: C.wt, cmp, tip: T.wtEst ? TIP.wtEst : '' }),
    KPIStatCard({ icon: 'posts', label: 'คลิปที่ลงในช่วงนี้', value: n0(T.clips), change: TP ? chg(T.clips, TP.clips) : undefined, cmp })].join('')}</div>`;
  const emps = D.emps.filter(e => e.active);
  const filters = FilterBar(SearchInput('rp.q', 'ค้นหาชื่อเพจ') + (emps.length ? FilterDropdown('rp.emp', 'ผู้รับผิดชอบ', [['all', 'ผู้รับผิดชอบ: ทุกคน'], ...emps.map(e => [e.id, e.name]), ['none', UNASSIGNED]]) : ''));
  const banners = (perm ? `<div class="banner warn" style="margin-bottom:12px">${I('lock')}<span><b>${perm} เพจยังไม่ได้ให้สิทธิ์ดู Insights</b><br>ตัวเลขของเพจเหล่านี้แสดงเป็น — (ไม่ใช่ 0) ให้แอดมินของเพจกด Reconnect แล้วอนุญาตสิทธิ์ read_insights</span></div>` : '')
    + (stale.length ? `<div class="banner warn" style="margin-bottom:12px">${I('alert')}<span><b>ข้อมูลยังไม่ถึงวันที่ ${esc(thRange(per.to, per.to))}: ${esc(stale.slice(0, 3).map(p => p.name).join(', '))}${stale.length > 3 ? ` และอีก ${stale.length - 3} เพจ` : ''}</b><br>เพจเหล่านี้ซิงก์ล่าสุดก่อนวันนั้น ตัวเลขช่วงท้ายจึงอาจยังไม่ครบ ระบบจะซิงก์ให้อัตโนมัติตามรอบ หรือกดซิงก์ตอนนี้</span><span class="sp"></span><button class="btn2" data-act="rpSync">${I('refresh', 16)}ซิงก์ตอนนี้</button></div>` : '');
  return `<section class="card"><div class="ch" style="margin:0"><div><h2>สถิติแยกตามเพจ</h2><span class="cap">${esc(per.text)} · ${esc(cmp)}</span></div><span class="sp"></span>${PerSelect(per)}<button class="btn2" data-act="export" data-a="report">${I('down', 16)}Export CSV</button><button class="btn" data-act="rpCopy">${I('copy', 16)}คัดลอกรายงาน</button></div></section>
    ${kp}
    <section class="card"><div class="ch"><div><h2>รายเพจ <span class="cap" style="font-size:14px">${rows.length} เพจ</span></h2><span class="cap">กดหัวตารางเพื่อเรียงลำดับ · ข้อความรายงานด้านล่างเรียงตามตารางนี้ · กดแถวเพื่อดูรายละเอียดเพจ</span></div></div>
    <div style="margin:4px 0 14px">${filters}</div>${banners}
    ${DataTable('rp', { cols: rpCols(), rows, def: RP_DEF, row: ['openPage', r => r.p.id], empty: { t: 'ไม่พบเพจที่ตรงกับตัวกรอง', d: 'ลองล้างคำค้นหาหรือเลือกผู้รับผิดชอบเป็น "ทุกคน"' } })}
    <div class="note">${I('alert', 14)}<span>≈ = ประมาณ: Meta ไม่ส่งตัวเลขรายวันของเพจนั้น ระบบจึงคำนวณจากข้อมูลที่มี (ชี้ที่ ≈ เพื่อดูวิธีคำนวณ) · — = Meta ไม่ส่งตัวเลขนี้ (ไม่ใช่ 0) · ผู้รับผิดชอบ = คนที่ดูแลเพจตอนนี้</span></div></section>
    <section class="card"><div class="ch"><div><h2>ข้อความรายงาน</h2><span class="cap">รูปแบบเดียวกับที่ทีมใช้ วางใน LINE หรือ Messenger ได้ทันที${T.fresh ? ` · ไม่รวมเพจใหม่ที่ยังไม่ลงคลิป ${T.fresh} เพจ (นับไว้ท้ายรายงาน)` : ''}</span></div><span class="sp"></span><button class="btn" data-act="rpCopy">${I('copy', 16)}คัดลอก</button></div>
    <textarea id="rp-text" class="rp-text" readonly rows="18" aria-label="ข้อความรายงาน">${esc(reportText(rows, per))}</textarea></section>
    <section class="card"><h2>ตัวเลขแต่ละช่องมาจากไหน</h2><ul class="rp-notes">
      <li><b>ช่วงเวลา</b> สิ้นสุดที่ "เมื่อวาน" เหมือนหน้า Insights ของ Facebook เพราะตัวเลขของวันนี้ยังไม่ครบ</li>
      <li><b>ยอดวิว · ผู้ติดตามเพิ่ม · Engagement · 3-second views · Watch time</b> ใช้ตัวเลขรายวันของเพจที่ Meta ส่งมา (ชุดเดียวกับหน้า Insights) ถ้า Meta ไม่ส่งตัวไหน จะแสดง ≈ และคำนวณจากโพสต์/คลิปแทน</li>
      <li><b>1-minute views</b> Meta ไม่มีตัวเลขนี้แบบรายวันของทั้งเพจ จึงรวมยอดดูอย่างน้อย 1 นาทีของคลิปที่ลงในช่วงนี้ (ยอดสะสมของคลิปถึงวันที่ซิงก์ คลิปที่เก่ากว่า 30 วันจะไม่อัปเดตยอดแล้ว)</li>
      <li><b>เพจใหม่ยังไม่ลงคลิป</b> = เพจที่ยังไม่เคยมีคลิป ไม่มีโพสต์ในช่วงนี้ และไม่มียอดวิว ไม่อยู่ในรายการของข้อความรายงาน แต่นับจำนวนไว้ท้ายรายงาน</li>
      <li><b>เพจ Public</b> ไม่อยู่ในรายงานนี้ เพราะ Meta ไม่ให้ตัวเลข Insights แก่ผู้ที่ไม่ใช่แอดมินของเพจ</li></ul></section>`;
}

/* CSV with the same rows and order as the table; *_source says whether a figure is Meta's own or an estimate */
export function rpCsv() {
  const per = rpPer(), rows = rpSorted(per), r0 = v => (v == null ? '' : Math.round(v)), src = (v, e) => (v == null ? '' : e ? 'ESTIMATED' : 'META');
  return [`page-report-${per.key}-${ymd(per.to)}.csv`,
    ['page', 'page_url', 'assignee_id', 'assignee', 'period', 'from', 'to', 'status', 'views', 'new_follows', 'new_follows_source', 'engagement', 'engagement_source',
      'views_3s', 'views_3s_source', 'views_60s', 'watch_time_seconds', 'watch_time', 'watch_time_source', 'posts', 'clips'],
    rows.map(r => { const e = assigneeOf(r.p.id); return [r.p.name, pageUrl(r.p), e?.code || '', e?.name || UNASSIGNED, per.label, ymd(per.from), ymd(per.to), r.active ? 'ACTIVE' : 'NEW_NO_CLIPS',
      r0(r.views), r0(r.follows), src(r.follows, r.folEst), r0(r.eng), src(r.eng, r.engEst), r0(r.v3), src(r.v3, r.v3Est), r0(r.v60),
      r.wt == null ? '' : Math.round(r.wt / 1000), watchText(r.wt) || '', src(r.wt, r.wtEst), r.posts, r.clips]; })];
}

/* Page detail: the last 28 days at a glance, like the Insights card of Facebook's dashboard */
export function PageStatsCard(p) {
  if (p.src !== 'AUTHORIZED') return '';
  const per = rperiod('28'), r = pageStats(p, per), C = rchange(r, per.prev && pageStats(p, per.prev));
  const m = (label, v, isEst, tip, c, f = n0) => `<div class="rp-m" title="${esc(isEst ? tip : '')}"><span class="cap">${label}</span><b class="num${f === watchText ? ' sm' : ''}">${v == null ? '—' : `${isEst ? '≈ ' : ''}${esc(f(v))}`}</b>${per.prev ? Chg(c) : ''}</div>`;
  return `<section class="card"><div class="ch"><div><h2>สถิติ 28 วันล่าสุด</h2><span class="cap">${esc(thRange(per.from, per.to))}${per.prev ? ' · เทียบ 28 วันก่อนหน้า' : ''}${p.permMissing ? ' · ยังไม่ได้ให้สิทธิ์ดู Insights' : ''}</span></div><span class="sp"></span><button class="btn2" data-act="nav" data-a="report">${I('list', 16)}รายงานทุกเพจ</button></div>
    <div class="rp-grid">${m('ยอดวิว', r.views, false, '', C.views)}${m('Engagement', r.eng, r.engEst, TIP.engEst, C.eng)}${m('ผู้ติดตามเพิ่ม', r.follows, r.folEst, TIP.folEst, C.follows)}${m('3-second views', r.v3, r.v3Est, TIP.v3Est, C.v3)}${r.v60 == null && !r.clips ? `<div class="rp-m"><span class="cap">1-minute views</span><b class="num">—</b><span class="cap">${NO_CLIPS}</span></div>` : m('1-minute views', r.v60, false, '', C.v60)}${m('Watch time', r.wt, r.wtEst, TIP.wtEst, C.wt, watchText)}</div></section>`;
}
