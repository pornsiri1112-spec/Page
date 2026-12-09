// Employee Management & Page Assignment: employee list, workload & performance, the assignment modal
// and the "person responsible" pieces shown on other screens.
// Monitoring only: employees are names the company sets (not Facebook accounts); nothing here changes a page on Facebook.
import { I, esc, n0, kf, fDY, fDT, TM } from './util.js';
import { S, D, pg, chg } from './state.js';
import { PageName, PageAvatar, KPIStatCard, Chg, EmptyState, ChartCard, Tabs, DataTable, SearchInput, FilterDropdown, FilterBar, fv } from './components.js';
import { chart } from './charts.js';
import { empOf, pageAsgs, curAsg, assigneeOf, empPages, period, months, perf, perfCmp, totals, asgPerf, asgDays, minStartFor, earliestData, nextCode, todayYmd } from './perf.js';

export const UNASSIGNED = 'ยังไม่กำหนด';
const ECOL = ['#0EA5E9', '#22C55E', '#F59E0B', '#EC4899', '#8B5CF6', '#14B8A6', '#F97316', '#64748B'];
export const ecol = e => ECOL[[...e.code].reduce((h, c) => h + c.charCodeAt(0), 0) % ECOL.length];
// Initials: first letter of the first and last word ("พนักงาน A" → "พA", "สมชาย ใจดี" → "สจ"), skipping Thai leading vowels.
const ini = w => { const c = [...w]; return (/[เแโใไ]/.test(c[0]) && c[1] ? c[1] : c[0]).toUpperCase(); };
export const empInit = n => { const w = String(n || '').trim().split(/\s+/).filter(Boolean); return !w.length ? '?' : w.length === 1 ? ini(w[0]) : ini(w[0]) + ini(w[w.length - 1]); };
export const EmpAvatar = (e, s = 32) => `<span class="pav" style="width:${s}px;height:${s}px;background:${ecol(e)};font-size:${Math.round(s * 0.36)}px">${esc(empInit(e.name))}</span>`;
export const EmpName = (e, sub) => `<span class="pn">${EmpAvatar(e)}<span><b>${esc(e.name)}</b><small>${esc(e.code)}${sub ? ' · ' + sub : ''}</small></span></span>`;
const InactiveBadge = '<span class="badge b-mute">ปิดใช้งาน</span>';
export const thd = ymd => fDY(new Date(ymd + 'T00:00:00'));
const lastDay = a => { const d = new Date(a.end + 'T00:00:00'); d.setDate(d.getDate() - 1); return d; };
export const asgRange = a => (!a.end ? `${thd(a.start)} – ปัจจุบัน` : a.end === a.start ? 'เปลี่ยนในวันเดียวกัน (ไม่นับผลงาน)' : `${thd(a.start)} – ${fDY(lastDay(a))}`);
const signed = v => (v == null ? '—' : `<span class="${v >= 0 ? 'up' : 'dn'}">${v > 0 ? '+' : v < 0 ? '−' : ''}${n0(Math.abs(v))}</span>`);
const pct = g => (g == null ? '—' : `<span class="${g >= 0 ? 'up' : 'dn'}">${g >= 0 ? '+' : '−'}${Math.abs(g * 100).toFixed(1)}%</span>`);
const vcell = v => (v == null ? '<span class="na" title="ไม่มีเพจที่มีข้อมูลยอดวิวในช่วงนี้ (เพจ Public หรือยังไม่มีสิทธิ์ Insights)">—</span>' : kf(v));

// Button used in tables and headers: the current person responsible, or "ยังไม่กำหนด". Opens the assignment modal.
export function AssigneeCell(p) {
  const e = assigneeOf(p.id);
  return `<button class="asg ${e ? '' : 'none'}" data-act="assignOpen" data-a="${p.id}" title="${e ? `${esc(e.name)} (${esc(e.code)}) · กดเพื่อเปลี่ยน` : 'กดเพื่อกำหนดผู้รับผิดชอบ'}">${e ? `${EmpAvatar(e, 22)}<span>${esc(e.name)}</span>` : `${I('plus', 14)}<span>${UNASSIGNED}</span>`}</button>`;
}

/* ---- month picker shared by the employee screens ---- */
export const empMonth = () => { const ms = months(), k = S.f['emp.month']; return ms.includes(k) ? k : ms[0]; };
const MonthSelect = () => `<span class="fdd"><select id="f-emp-month" data-f="emp.month" aria-label="เลือกเดือน">${months().map(k => { const p = period(k); return `<option value="${k}" ${k === empMonth() ? 'selected' : ''}>${esc(p.label)}${p.cur ? ' (ถึงวันนี้)' : ''}</option>`; }).join('')}</select></span>`;
export const cmpNote = per => (!per.prev ? 'ไม่มีข้อมูลเดือนก่อนให้เทียบ' : per.cur ? `เทียบ 1–${per.prev.days} ${per.prev.label} (จำนวนวันเท่ากัน)` : `เทียบ ${per.prev.label}`);
const ClippedNote = per => (per.clipped ? `<div class="banner warn" style="margin-bottom:12px">${I('alert')}<span>ระบบแสดงข้อมูลย้อนหลัง 180 วัน ${esc(per.label)} จึงมีข้อมูลไม่ครบทั้งเดือน</span></div>` : '');

// Employees shown in reports: active ones, plus inactive ones who still have results in the period.
export const empRows = per => D.emps.map(e => ({ e, ...perfCmp(e.id, per) })).filter(r => r.e.active || r.pages || r.current);

/* ================= EMPLOYEES SCREEN ================= */
export function scrEmployees() {
  const tab = S.empTab || 'perf';
  return Tabs('empTab', tab, [['perf', 'ผลงานพนักงาน'], ['list', 'รายชื่อพนักงาน', D.emps.length]]) + (tab === 'list' ? EmpList() : EmpPerf());
}

export const perfCols = () => [
  { l: 'พนักงาน', k: 'name', v: r => r.e.name, h: r => EmpName(r.e, r.e.active ? '' : InactiveBadge) },
  { l: 'เพจที่รับผิดชอบ', k: 'pages', r: 1, v: r => r.pages, h: r => `${n0(r.pages)}${r.current !== r.pages ? `<small class="cap" style="display:block">ตอนนี้ ${n0(r.current)}</small>` : ''}` },
  { l: 'ยอดวิวรวม', k: 'views', r: 1, v: r => r.views, h: r => vcell(r.views) },
  { l: 'เฉลี่ย/เพจ', k: 'avgPage', r: 1, v: r => r.avgPage, h: r => vcell(r.avgPage) },
  { l: 'เฉลี่ย/โพสต์', k: 'avgPost', r: 1, v: r => r.avgPost, h: r => vcell(r.avgPost) },
  { l: 'โพสต์', k: 'posts', r: 1, v: r => r.posts, h: r => n0(r.posts) },
  { l: 'ผู้ติดตาม', k: 'fol', r: 1, v: r => r.followers, h: r => kf(r.followers) },
  { l: 'ผู้ติดตาม +/−', k: 'fc', r: 1, v: r => r.folChange, h: r => signed(r.folChange) },
  { l: 'เติบโต vs เดือนก่อน', k: 'g', r: 1, v: r => r.growth, h: r => pct(r.growth) }];

function EmpPerf() {
  const per = period(empMonth()), rows = empRows(per), none = perfCmp(null, per), T = totals(per), TP = per.prev && totals(per.prev);
  const assigned = D.pages.filter(p => curAsg(p.id)).length, unas = D.pages.length - assigned;
  const kp = `<div class="g k4">${[
    KPIStatCard({ icon: 'users', label: 'พนักงานที่ใช้งานอยู่', value: n0(D.emps.filter(e => e.active).length), cmp: `ปิดใช้งาน ${D.emps.filter(e => !e.active).length} คน`, act: 'empTab', arg: 'list' }),
    KPIStatCard({ icon: 'pages', label: 'เพจที่มีผู้รับผิดชอบ', value: `${n0(assigned)}/${n0(D.pages.length)}`, cmp: unas ? `ยังไม่กำหนด ${unas} เพจ` : 'ครบทุกเพจ', act: unas ? 'empUnassigned' : '' }),
    KPIStatCard({ icon: 'eye', label: 'ยอดวิวรวมทุกเพจ', value: kf(T.views), change: TP ? chg(T.views, TP.views) : undefined, cmp: per.prev ? 'เทียบเดือนก่อน' : '', tip: 'ยอดวิวรวมของทุกเพจในช่วงที่เลือก (เฉพาะเพจ Authorized ที่มีสิทธิ์ Insights)' }),
    KPIStatCard({ icon: 'posts', label: 'โพสต์ทั้งหมด', value: n0(T.posts), change: TP ? chg(T.posts, TP.posts) : undefined, cmp: per.prev ? 'เทียบเดือนก่อน' : '' })].join('')}</div>`;
  const noneBox = none.pages ? `<div class="banner warn" style="margin-top:14px">${I('alert')}<span><b>ช่วงที่ไม่มีผู้รับผิดชอบ: ${n0(none.pages)} เพจ</b><br>ยอดวิว ${kf(none.views)} · โพสต์ ${n0(none.posts)} · ผลงานส่วนนี้ไม่ถูกนับให้ใคร${unas ? ` · ตอนนี้ยังไม่กำหนด ${unas} เพจ` : ''}</span><span class="sp"></span>${unas ? `<button class="btn2" data-act="assignMulti" data-a="unassigned">กำหนดผู้รับผิดชอบ</button>` : ''}</div>` : '';
  const empty = D.emps.length ? { t: 'ไม่มีพนักงานที่มีผลงานในเดือนนี้', d: 'ลองเลือกเดือนอื่น', icon: 'users' }
    : { t: 'ยังไม่มีพนักงาน', d: 'เพิ่มชื่อพนักงาน แล้วกำหนดเพจที่แต่ละคนรับผิดชอบ', icon: 'users', cta: `<button class="btn" data-act="empAdd">${I('plus', 16)}เพิ่มพนักงาน</button>` };
  return `${ClippedNote(per)}${kp}<section class="card"><div class="ch"><div><h2>ผลงานรายบุคคล · ${esc(per.label)}</h2><span class="cap">${per.cur ? `1–${per.days} ${esc(per.label)} (ถึงวันนี้)` : 'ทั้งเดือน'} · ${esc(cmpNote(per))}</span></div><span class="sp"></span>${MonthSelect()}<button class="btn2" data-act="export" data-a="employees">${I('down', 16)}Export CSV</button></div>
    ${DataTable('emp', { cols: perfCols(), rows, def: { sort: 'views', size: 20 }, row: ['openEmp', r => r.e.id], empty })}${noneBox}
    <div class="note">${I('alert', 14)}<span>ผลงานแต่ละวันนับให้ผู้ที่รับผิดชอบเพจ ณ วันนั้น เมื่อเปลี่ยนผู้รับผิดชอบ ผลงานก่อนวันที่เปลี่ยนยังเป็นของคนเดิม · ยอดวิวนับเฉพาะเพจ Authorized ที่มีสิทธิ์ Insights (เพจ Public แสดง — ไม่ใช่ 0) · เฉลี่ย/เพจ คิดเฉพาะเพจที่มีข้อมูลยอดวิว · เฉลี่ย/โพสต์ ใช้ยอดวิวล่าสุดของโพสต์ที่เผยแพร่ในช่วงนี้ · ผู้ติดตามนับ ณ วันสุดท้ายของช่วง · การเติบโต = ยอดวิวรวมเทียบช่วงก่อนหน้า</span></div></section>`;
}

function EmpList() {
  const q = (S.f['emp.q'] || '').trim().toLowerCase(), st = fv('emp.st');
  const rows = D.emps.filter(e => (!q || e.name.toLowerCase().includes(q) || e.code.toLowerCase().includes(q)) && (st === 'all' || (st === 'active') === e.active))
    .map(e => ({ e, ps: empPages(e.id), used: D.asg.some(a => a.emp === e.id) }));
  const cols = [
    { l: 'รหัสพนักงาน', k: 'code', v: r => r.e.code, h: r => `<span class="num" style="white-space:nowrap">${esc(r.e.code)}</span>` },
    { l: 'ชื่อพนักงาน', k: 'name', v: r => r.e.name, h: r => `<span class="pn">${EmpAvatar(r.e)}<b>${esc(r.e.name)}</b></span>` },
    { l: 'สถานะ', k: 'active', v: r => (r.e.active ? 1 : 0), h: r => (r.e.active ? '<span class="badge b-ok"><i></i>ใช้งาน</span>' : '<span class="badge b-mute"><i></i>ปิดใช้งาน</span>') },
    { l: 'เพจที่ดูแลอยู่', k: 'n', r: 1, v: r => r.ps.length, h: r => n0(r.ps.length) },
    { l: 'รายชื่อเพจ', h: r => (r.ps.length ? `<span class="cap">${esc(r.ps.slice(0, 2).map(p => p.name).join(', '))}${r.ps.length > 2 ? ` และอีก ${r.ps.length - 2} เพจ` : ''}</span>` : '<span class="cap">—</span>') },
    { l: 'หมายเหตุ', h: r => `<span class="cap">${esc(r.e.note || '—')}</span>` },
    { l: '', h: r => `<span style="display:flex;gap:2px;justify-content:flex-end"><button class="ib" title="แก้ไข" data-act="empEdit" data-a="${r.e.id}">${I('edit', 16)}</button>${r.e.active ? `<button class="ib" title="กำหนดเพจที่ดูแล" data-act="assignForEmp" data-a="${r.e.id}">${I('pages', 16)}</button>` : ''}<button class="ib" title="${r.e.active ? 'ปิดใช้งาน' : 'เปิดใช้งาน'}" data-act="empToggle" data-a="${r.e.id}">${I(r.e.active ? 'lock' : 'check', 16)}</button>${r.used ? '' : `<button class="ib" title="ลบ (เฉพาะพนักงานที่ยังไม่เคยดูแลเพจ)" data-act="empDelete" data-a="${r.e.id}">${I('trash', 16)}</button>`}</span>` }];
  return `<section class="card"><div class="ch"><div><h2>รายชื่อพนักงาน <span class="cap" style="font-size:14px">${D.emps.length} คน</span></h2><span class="cap">ตั้งชื่อเองได้ (เช่น พนักงาน A หรือชื่อจริง) ใช้รหัสพนักงานอ้างอิงในระบบ ไม่ต้องเชื่อมกับบัญชี Facebook</span></div><span class="sp"></span><button class="btn" data-act="empAdd">${I('plus', 16)}เพิ่มพนักงาน</button></div>
    <div style="margin:4px 0 14px">${FilterBar(SearchInput('emp.q', 'ค้นหาชื่อหรือรหัสพนักงาน') + FilterDropdown('emp.st', 'สถานะ', [['all', 'ทุกสถานะ'], ['active', 'ใช้งาน'], ['inactive', 'ปิดใช้งาน']]))}</div>
    ${DataTable('emplist', { cols, rows, def: { sort: 'code', dir: 1, size: 20 }, row: ['openEmp', r => r.e.id], empty: D.emps.length ? { t: 'ไม่พบพนักงานที่ตรงกับตัวกรอง' } : { t: 'ยังไม่มีพนักงาน', d: 'กด "เพิ่มพนักงาน" เพื่อเริ่มต้น', icon: 'users', cta: `<button class="btn" data-act="empAdd">${I('plus', 16)}เพิ่มพนักงาน</button>` } })}
    <div class="note">${I('alert', 14)}<span>"ปิดใช้งาน" ใช้เมื่อพนักงานไม่ได้ดูแลเพจแล้ว: เพจที่ดูแลอยู่จะกลายเป็น "ยังไม่กำหนด" แต่ผลงานย้อนหลังยังอยู่ครบ · ลบได้เฉพาะพนักงานที่ยังไม่เคยดูแลเพจ</span></div></section>`;
}

/* ================= EMPLOYEE DETAIL ================= */
export function scrEmployee(id) {
  const e = empOf(id);
  if (!e) return `<section class="card">${EmptyState({ t: 'ไม่พบพนักงานนี้', d: 'อาจถูกลบออกจากระบบแล้ว', icon: 'users', cta: '<button class="btn" data-act="nav" data-a="employees">กลับไปหน้าพนักงาน</button>' })}</section>`;
  const per = period(empMonth()), r = perfCmp(e.id, per), ps = empPages(e.id), P = r.prev;
  const hist = D.asg.filter(a => a.emp === e.id).sort((a, b) => b.start.localeCompare(a.start) || b.created - a.created);
  const head = `<section class="card"><div class="ch" style="margin:0">${EmpAvatar(e, 64)}<div style="min-width:0"><h2 style="font-size:22px">${esc(e.name)}</h2><div class="chips" style="margin-top:6px;align-items:center"><span class="badge b-info">${esc(e.code)}</span>${e.active ? '<span class="badge b-ok"><i></i>ใช้งาน</span>' : InactiveBadge}<span class="cap">ดูแลอยู่ ${ps.length} เพจ${e.note ? ' · ' + esc(e.note) : ''}</span></div></div><span class="sp"></span>
    <button class="btn2" data-act="empEdit" data-a="${e.id}">${I('edit', 16)}แก้ไข</button>${e.active ? `<button class="btn2" data-act="empToggle" data-a="${e.id}">${I('lock', 16)}ปิดใช้งาน</button><button class="btn" data-act="assignForEmp" data-a="${e.id}">${I('plus', 16)}เพิ่มเพจที่ดูแล</button>` : `<button class="btn" data-act="empToggle" data-a="${e.id}">${I('check', 16)}เปิดใช้งาน</button>`}</div></section>`;
  const bar = `<div class="ch" style="margin:0"><div><h2 class="sec">ผลงาน · ${esc(per.label)}</h2><span class="cap">${esc(cmpNote(per))} · นับเฉพาะวันที่ ${esc(e.name)} รับผิดชอบเพจ</span></div><span class="sp"></span>${MonthSelect()}</div>`;
  const k = (icon, label, value, change, cmp, tip) => KPIStatCard({ icon, label, value, change, cmp, tip });
  const kp = `<div class="g k4">${[
    k('pages', 'จำนวนเพจที่รับผิดชอบ', n0(ps.length), undefined, `ในเดือนที่เลือก ${r.pages} เพจ`),
    k('eye', 'ยอดวิวรวม', vcell(r.views), r.growth, 'เทียบเดือนก่อน', 'ยอดวิวของเพจในวันที่พนักงานคนนี้รับผิดชอบ'),
    k('chart', 'ยอดวิวเฉลี่ยต่อเพจ', vcell(r.avgPage), P ? chg(r.avgPage, P.avgPage) : undefined, `จาก ${r.viewPages} เพจที่มีข้อมูลยอดวิว`),
    k('play', 'ยอดวิวเฉลี่ยต่อโพสต์', vcell(r.avgPost), P ? chg(r.avgPost, P.avgPost) : undefined, `จาก ${r.postsWithViews} โพสต์ที่มียอดวิว`),
    k('posts', 'จำนวนโพสต์', n0(r.posts), P ? chg(r.posts, P.posts) : undefined, 'เทียบเดือนก่อน'),
    k('users', 'จำนวนผู้ติดตาม', kf(r.followers), undefined, `ณ ${per.cur ? 'วันนี้' : 'สิ้นเดือน'} (เพจที่ดูแลในวันนั้น)`),
    k('heart', 'ผู้ติดตามเพิ่ม/ลด', signed(r.folChange), undefined, P?.folChange != null ? `เดือนก่อน ${P.folChange >= 0 ? '+' : '−'}${n0(Math.abs(P.folChange))}` : 'ในช่วงที่รับผิดชอบ'),
    k('refresh', 'การเติบโตเทียบเดือนก่อน', pct(r.growth), undefined, P ? `ยอดวิว ${kf(P.views)} → ${kf(r.views)}` : 'ไม่มีข้อมูลเทียบ', 'การเปลี่ยนแปลงของยอดวิวรวมเทียบช่วงเดียวกันของเดือนก่อน')].join('')}</div>`;
  const ms = months().slice(0, 6).reverse();
  const trend = ChartCard('ยอดวิวรายเดือน', chart('empm', { type: 'bar', labels: ms.map(x => TM[+x.slice(5) - 1] + ' ' + String(+x.slice(0, 4) + 543).slice(2)), tipLabels: ms.map(x => period(x).label + (period(x).cur ? ' (ถึงวันนี้)' : '')),
    series: [{ name: 'ยอดวิว', color: ecol(e), values: ms.map(x => perf(e.id, period(x)).views) }], emptyMsg: 'ยังไม่มีข้อมูลยอดวิวในช่วงที่รับผิดชอบ' }, 230), { sub: 'นับเฉพาะวันที่รับผิดชอบ · เดือนนี้นับถึงวันนี้' });
  const curList = ChartCard(`เพจที่ดูแลอยู่ (${ps.length})`, ps.length ? `<div class="rank">${ps.map(p => { const a = curAsg(p.id), x = perf(e.id, per, [p]); return `<div class="row" data-act="openPage" data-a="${p.id}">${PageName(p, `ตั้งแต่ ${thd(a.start)}`)}<span class="vals"><span class="num">${vcell(x.views)}</span> views<small>${n0(x.posts)} โพสต์ในเดือนที่เลือก</small></span><button class="ib" title="เปลี่ยนผู้รับผิดชอบ" data-act="assignOpen" data-a="${p.id}">${I('edit', 16)}</button></div>`; }).join('')}</div>`
    : EmptyState({ t: 'ยังไม่ได้ดูแลเพจใด', d: e.active ? 'กด "เพิ่มเพจที่ดูแล" เพื่อกำหนดเพจ' : 'พนักงานถูกปิดใช้งาน', icon: 'pages' }), { actions: e.active ? `<button class="btn2" data-act="assignForEmp" data-a="${e.id}">${I('plus', 16)}เพิ่มเพจ</button>` : '' });
  const histTbl = `<section class="card"><div class="ch"><div><h2>ประวัติการดูแลเพจ</h2><span class="cap">ทุกครั้งที่กำหนดหรือเปลี่ยนผู้รับผิดชอบ ผลงานแต่ละช่วงนับให้ผู้ที่ดูแลในช่วงนั้น</span></div></div>${HistoryTable(hist, { showPage: true })}</section>`;
  return head + bar + kp + `<div class="g g11">${trend}${curList}</div>` + histTbl;
}

// Assignment history table (page detail and employee detail).
export function HistoryTable(list, { showPage, showEmp } = {}) {
  if (!list.length) return EmptyState({ t: 'ยังไม่มีประวัติ', d: 'จะเริ่มบันทึกเมื่อกำหนดผู้รับผิดชอบครั้งแรก', icon: 'clock' });
  return `<div class="tbl-wrap"><table class="dt"><thead><tr>${showPage ? '<th>เพจ</th>' : ''}${showEmp ? '<th>ผู้รับผิดชอบ</th>' : ''}<th>ช่วงที่รับผิดชอบ</th><th class="r">จำนวนวัน</th><th class="r">ยอดวิวช่วงนี้</th><th class="r">โพสต์</th><th>บันทึกโดย</th><th>หมายเหตุ</th></tr></thead><tbody>${list.map(a => {
    const p = pg(a.page), e = empOf(a.emp), x = asgPerf(a), days = a.end ? asgDays(a) : Math.round((new Date(todayYmd() + 'T00:00:00') - new Date(a.start + 'T00:00:00')) / 864e5) + 1;
    return `<tr>${showPage ? `<td>${p ? `<button class="link" data-act="openPage" data-a="${p.id}">${esc(p.name)}</button>` : '—'}</td>` : ''}${showEmp ? `<td>${e ? `<button class="link" data-act="openEmp" data-a="${e.id}">${esc(e.name)}</button> <span class="cap">${esc(e.code)}</span>${e.active ? '' : ' ' + InactiveBadge}` : '—'}</td>` : ''}
      <td style="white-space:nowrap">${a.end ? asgRange(a) : `${thd(a.start)} – <span class="badge b-ok">ปัจจุบัน</span>`}</td><td class="r num">${n0(days)}</td><td class="r num">${vcell(x.views)}${x.partial && x.views != null ? '<small class="cap" style="display:block">เฉพาะ 180 วันล่าสุด</small>' : ''}</td><td class="r num">${n0(x.posts)}</td>
      <td><span class="cap" style="white-space:nowrap">${esc(a.by || '—')} · ${fDT(a.created)}${a.ended ? `<br>สิ้นสุดโดย ${esc(a.endBy || '—')} · ${fDT(a.ended)}` : ''}</span></td><td><span class="cap">${esc(a.note || '—')}</span></td></tr>`;
  }).join('')}</tbody></table></div>`;
}

// Page detail tab: the person responsible now, and every change.
export function PageOwnerTab(p) {
  const a = curAsg(p.id), e = a && empOf(a.emp), hist = pageAsgs(p.id).reverse();
  const cur = `<section class="card"><div class="ch"><h2>ผู้รับผิดชอบปัจจุบัน</h2></div>${e ? `<div class="ch" style="margin:0">${EmpName(e, `รับผิดชอบตั้งแต่ ${thd(a.start)}`)}<span class="sp"></span><button class="btn2" data-act="openEmp" data-a="${e.id}">${I('chart', 16)}ดูผลงานพนักงาน</button><button class="btn" data-act="assignOpen" data-a="${p.id}">${I('users', 16)}เปลี่ยนผู้รับผิดชอบ</button></div>`
    : EmptyState({ t: 'ยังไม่กำหนดผู้รับผิดชอบ', d: 'ผลงานของเพจนี้จะยังไม่ถูกนับให้พนักงานคนใด', icon: 'users', cta: `<button class="btn" data-act="assignOpen" data-a="${p.id}">${I('plus', 16)}กำหนดผู้รับผิดชอบ</button>` })}</section>`;
  return `${cur}<section class="card"><div class="ch"><div><h2>ประวัติผู้รับผิดชอบ</h2><span class="cap">รายงานย้อนหลังนับผลงานแต่ละวันให้ผู้รับผิดชอบ ณ วันนั้น</span></div></div>${HistoryTable(hist, { showEmp: true })}</section>`;
}

/* ================= DASHBOARD CARDS ================= */
export function EmpDashCards() {
  const per = period(months()[0]);
  const rows = empRows(per).sort((a, b) => (b.views ?? -1) - (a.views ?? -1) || b.posts - a.posts).slice(0, 5);
  const top = ChartCard('ผลงานพนักงาน', rows.length ? `<div class="rank">${rows.map((r, i) => `<div class="row" data-act="openEmp" data-a="${r.e.id}"><span class="no">${i + 1}</span>${EmpName(r.e, `ดูแล ${r.current} เพจ`)}<span class="vals"><span class="num">${vcell(r.views)}</span> views<small>${r.growth == null ? 'ไม่มีข้อมูลเทียบ' : Chg(r.growth)}</small></span></div>`).join('')}</div>`
    : EmptyState({ t: 'ยังไม่มีพนักงาน', d: 'เพิ่มพนักงานและกำหนดผู้รับผิดชอบเพจ เพื่อดูผลงานรายบุคคล', icon: 'users', cta: '<button class="btn" data-act="nav" data-a="employees">ไปหน้าพนักงาน</button>' }),
    { sub: `${esc(per.label)} · ${esc(cmpNote(per))}`, actions: '<button class="btn2" data-act="nav" data-a="employees">ดูทั้งหมด</button>' });
  const unas = D.pages.filter(p => !curAsg(p.id)), assigned = D.pages.length - unas.length;
  const own = ChartCard('ผู้รับผิดชอบเพจ', `<div class="mgrid"><div class="mbox"><span class="cap">มีผู้รับผิดชอบ</span><b class="num">${n0(assigned)}/${n0(D.pages.length)}</b></div><div class="mbox"><span class="cap">ยังไม่กำหนด</span><b class="num" style="color:${unas.length ? 'var(--warn)' : 'inherit'}">${n0(unas.length)}</b></div></div>
    ${unas.length ? `<div class="grp">เพจที่ยังไม่กำหนดผู้รับผิดชอบ</div><div class="rank">${unas.slice(0, 4).map(p => `<div class="row" data-act="assignOpen" data-a="${p.id}">${PageName(p, `${kf(p.fol)} ผู้ติดตาม`)}<span class="vals"><span class="asg none">${I('plus', 14)}กำหนด</span></span></div>`).join('')}</div>${unas.length > 4 ? `<div class="note">และอีก ${unas.length - 4} เพจ</div>` : ''}` : `<div class="note">${I('check', 14)}ทุกเพจมีผู้รับผิดชอบแล้ว</div>`}`,
    { sub: 'หนึ่งเพจมีผู้รับผิดชอบหลักหนึ่งคน', actions: unas.length ? '<button class="btn2" data-act="assignMulti" data-a="unassigned">กำหนดหลายเพจ</button>' : '' });
  return `<div class="g g11">${top}${own}</div>`;
}

/* ================= MODALS ================= */
export function EmpModal(m) {
  return `<h2>${m.id ? 'แก้ไขพนักงาน' : 'เพิ่มพนักงาน'}</h2><p class="cap" style="font-size:14px;margin:0">ตั้งชื่อเองได้ เช่น พนักงาน A หรือชื่อจริง ไม่ต้องเชื่อมกับบัญชี Facebook</p>
    <div class="fld"><label for="em-name">ชื่อพนักงาน</label><input id="em-name" data-m="name" value="${esc(m.name)}" placeholder="เช่น พนักงาน A" maxlength="120"></div>
    <div class="fld"><label for="em-code">รหัสพนักงาน (Employee ID)${m.id ? '' : ' · ไม่บังคับ'}</label><input id="em-code" data-m="code" value="${esc(m.code)}" placeholder="${m.id ? '' : 'เว้นว่างให้ระบบสร้าง เช่น ' + nextCode()}" maxlength="40"></div>
    <div class="fld"><label for="em-note">หมายเหตุ (ไม่บังคับ)</label><input id="em-note" data-m="note" value="${esc(m.note)}" placeholder="เช่น ทีมภาคเหนือ" maxlength="300"></div>
    ${m.err ? `<div class="err">${I('alert', 16)}${esc(m.err)}</div>` : ''}<div class="mact"><button class="btn2" data-act="closeModal">ยกเลิก</button><button class="btn" data-act="empSave" ${m.busy ? 'disabled' : ''}>${m.busy ? '<span class="spin"></span>' : ''}บันทึก</button></div>`;
}

export const QUICK = [['today', 'วันนี้'], ['month', 'ต้นเดือนนี้'], ['all', 'ย้อนหลังทั้งหมด']];
export function quickDate(kind, ids) {
  const min = minStartFor(ids), t = todayYmd();
  const d = kind === 'month' ? t.slice(0, 8) + '01' : kind === 'all' ? earliestData(ids) : t;
  return min && d < min ? min : d;
}
export function AssignModal(m) {
  const ids = [...m.pages], single = !m.multi && ids.length === 1 ? pg(ids[0]) : null;
  const active = D.emps.filter(e => e.active).sort((a, b) => a.name.localeCompare(b.name, 'th'));
  const anyCur = ids.some(id => curAsg(id)), min = minStartFor(ids), today = todayYmd();
  let top;
  if (single) {
    const a = curAsg(single.id), e = a && empOf(a.emp);
    top = `<div class="pick" style="cursor:default">${PageAvatar(single, 36)}<span style="min-width:0"><b style="font-weight:500">${esc(single.name)}</b><br><span class="cap">Page ID ${esc(single.ext)} · ${e ? `ผู้รับผิดชอบปัจจุบัน: ${esc(e.name)} (ตั้งแต่ ${thd(a.start)})` : 'ยังไม่กำหนดผู้รับผิดชอบ'}</span></span></div>`;
  } else {
    const q = (m.q || '').trim().toLowerCase(), list = D.pages.filter(p => !q || p.name.toLowerCase().includes(q) || p.ext.includes(q))
      .sort((a, b) => !!curAsg(a.id) - !!curAsg(b.id) || a.name.localeCompare(b.name, 'th')); // unassigned first
    top = `<div class="ch" style="margin:14px 0 0;gap:8px"><b>เลือกเพจ <span class="cap">(${ids.length} เพจ)</span></b><span class="sp"></span><label class="srch" style="max-width:220px;height:36px">${I('search', 16)}<input id="asg-q" data-m="q" type="search" placeholder="ค้นหาเพจ" value="${esc(m.q || '')}"></label><button class="btn2" style="height:36px" data-act="asgUnassigned">เลือกเพจที่ยังไม่กำหนด</button></div>
      <div class="asg-list">${list.map(p => { const e = assigneeOf(p.id), on = m.pages.has(p.id); return `<button class="pick" data-act="asgToggle" data-a="${p.id}" aria-pressed="${on}"><span class="cb">${on ? I('check', 14) : ''}</span>${PageAvatar(p, 30)}<span style="min-width:0"><b style="font-weight:500">${esc(p.name)}</b><br><span class="cap">${e ? `ผู้รับผิดชอบ: ${esc(e.name)}` : UNASSIGNED + 'ผู้รับผิดชอบ'}</span></span></button>`; }).join('') || EmptyState({ t: 'ไม่พบเพจ' })}</div>`;
  }
  const opts = [['', '— เลือกพนักงาน —'], ...active.map(e => [e.id, `${e.name} (${e.code}) · ดูแล ${empPages(e.id).length} เพจ`]), ['__new', '+ เพิ่มพนักงานใหม่'], ...(anyCur ? [['__none', 'ไม่มีผู้รับผิดชอบ (ยังไม่กำหนด)']] : [])];
  const who = m.emp === '__none' ? null : m.emp === '__new' ? (m.newName || '').trim() || 'พนักงานใหม่' : empOf(m.emp)?.name;
  const hint = !m.date ? '' : m.emp === '__none' ? `ตั้งแต่ ${thd(m.date)} เพจจะเป็น "ยังไม่กำหนด" ผลงานก่อนหน้านั้นยังเป็นของผู้รับผิดชอบเดิม`
    : who ? `ผลงานตั้งแต่ ${thd(m.date)} จะนับให้ ${esc(who)}${anyCur ? ' ผลงานก่อนหน้านั้นยังเป็นของผู้รับผิดชอบเดิม' : ''}` : '';
  return `<h2>${single ? 'กำหนดผู้รับผิดชอบเพจ' : 'กำหนดผู้รับผิดชอบหลายเพจ'}</h2><p class="cap" style="font-size:14px;margin:0">หนึ่งเพจมีผู้รับผิดชอบหลักหนึ่งคน · หนึ่งคนดูแลได้หลายเพจ</p>${top}
    <div class="fld"><label for="asg-emp">ผู้รับผิดชอบ</label><select id="asg-emp" data-m="emp">${opts.map(([v, l]) => `<option value="${esc(v)}" ${m.emp === v ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></div>
    ${m.emp === '__new' ? `<div class="g g11" style="gap:12px"><div class="fld"><label for="asg-nn">ชื่อพนักงานใหม่</label><input id="asg-nn" data-m="newName" value="${esc(m.newName || '')}" placeholder="เช่น พนักงาน A หรือชื่อจริง" maxlength="120"></div><div class="fld"><label for="asg-nc">รหัสพนักงาน (ไม่บังคับ)</label><input id="asg-nc" data-m="newCode" value="${esc(m.newCode || '')}" placeholder="เว้นว่างได้ เช่น ${nextCode()}" maxlength="40"></div></div>` : ''}
    <div class="fld"><label for="asg-date">${m.emp === '__none' ? 'ยกเลิกผู้รับผิดชอบตั้งแต่วันที่' : 'เริ่มรับผิดชอบตั้งแต่วันที่'}</label><div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center"><input id="asg-date" type="date" data-m="date" value="${esc(m.date)}" min="${min || ''}" max="${today}" style="max-width:190px">${QUICK.map(([k, l]) => `<button class="chip" data-act="asgQuick" data-a="${k}" aria-pressed="${quickDate(k, ids) === m.date}">${l}</button>`).join('')}</div>
      <span class="cap">${hint}${min ? `${hint ? ' · ' : ''}เลือกได้ตั้งแต่ ${thd(min)} (ก่อนหน้านั้นมีผู้รับผิดชอบบันทึกไว้แล้ว)` : ''}</span></div>
    <div class="fld"><label for="asg-note">หมายเหตุ (ไม่บังคับ)</label><input id="asg-note" data-m="note" value="${esc(m.note || '')}" placeholder="เช่น รับช่วงต่อจากพนักงาน A" maxlength="300"></div>
    ${m.err ? `<div class="err">${I('alert', 16)}${esc(m.err)}</div>` : ''}<div class="mact"><button class="btn2" data-act="closeModal">ยกเลิก</button><button class="btn" data-act="assignSave" ${m.busy ? 'disabled' : ''}>${m.busy ? '<span class="spin"></span>' : ''}บันทึก</button></div>`;
}
