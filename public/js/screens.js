// Screens 00–08 (spec Part 3), plus the shared layout, modals and the post drawer.
import { I, esc, n0, kf, pc, sum, fD, fDY, fDT, hm, rel, TYPE, KIND, isVid, AV, ST, DEF, TMF, WD, sameDay } from './util.js';
import { S, D, DAYS, TODAY_I, dOf, pg, connOf, viewsAv, postViewsAv, inR, agg, growth, chg, rangeDates, series, ISSUE } from './state.js';
import { StatusBadge, AvailBadge, PageSourceBadge, PageAvatar, PageName, Thumb, VideoThumb, MV, KPIStatCard, cmpTxt, SearchInput, FilterDropdown, FilterBar, fv,
  EmptyState, ErrorState, LoadingSkeleton, ChartCard, Seg, Tabs, ConnectionStatusCard, tst, sortRows, DataTable, Pagination } from './components.js';
import { chart, dayLabels, dayTips } from './charts.js';
import { Composer, SchedDetail, SchedTable, schedEvent, EDITABLE } from './publishing.js';
import { AssigneeCell, PageOwnerTab, EmpDashCards, AssignModal, EmpModal, UNASSIGNED } from './employees.js';
import { assigneeOf, curAsg, empOf } from './perf.js';
import { PageStatsCard } from './report.js';

const RANGE_OPTS = [[7, '7 วันล่าสุด'], [30, '30 วันล่าสุด'], [90, '90 วันล่าสุด']];
const pageOpts = () => [['all', 'ทุกเพจ'], ...D.pages.map(p => [p.id, p.name])];
const fbLink = (url, label, cls = 'btn2') => (url ? `<a class="${cls}" href="${esc(url)}" target="_blank" rel="noopener" style="text-decoration:none">${I('ext', 16)}${label}</a>` : '');

/* ================= LAYOUT ================= */
export const ROUTES = { dashboard: ['Dashboard', 'dash'], report: ['รายงานสถิติ', 'list'], pages: ['จัดการเพจ', 'pages'], employees: ['พนักงาน', 'users'], posts: ['โพสต์ทั้งหมด', 'posts'], videos: ['วิดีโอ / Reels', 'video'], analytics: ['Analytics', 'chart'], calendar: ['Content Calendar', 'cal'] };
export function AppSidebar() {
  const cur = S.route.startsWith('page-') || S.route === 'connection' ? 'pages' : S.route.startsWith('emp-') ? 'employees' : S.route;
  return `<aside class="side" aria-label="เมนูหลัก"><div class="logo"><b>PM</b><span>Page Management<small>Social Media Control Center</small></span></div><nav class="nav">${Object.entries(ROUTES).map(([k, [l, ic]]) => `<button data-act="nav" data-a="${k}" aria-current="${cur === k}" title="${esc(l)}">${I(ic, 20)}<span class="lbl">${esc(l)}</span></button>`).join('')}</nav><div class="grow"></div>${ConnectionStatusCard()}</aside>`;
}
export function notifs() {
  const a = [];
  D.pages.forEach(p => {
    if (p.status === 'TOKEN_EXPIRING') a.push({ ic: 'clock', c: 'var(--warn)', t: `${p.name}: Token ใกล้หมดอายุ`, d: p.tokenExp ? `หมดอายุ ${fDY(p.tokenExp)} กด Reconnect เพื่อต่ออายุ` : 'กด Reconnect เพื่อต่ออายุ', go: 'page-' + p.id });
    if (p.status === 'SYNC_FAILED') a.push({ ic: 'alert', c: 'var(--bad)', t: `${p.name}: ซิงก์ล้มเหลว`, d: p.error || 'ต้องเชื่อมต่อใหม่', go: 'page-' + p.id });
    if (p.status === 'DISCONNECTED') a.push({ ic: 'alert', c: 'var(--bad)', t: `${p.name}: ถูกตัดการเชื่อมต่อ`, d: 'ไม่มีการอัปเดตข้อมูลจนกว่าจะเชื่อมใหม่', go: 'page-' + p.id });
  });
  { const n = (D.areqs || []).filter(r => r.status === 'PENDING').length; if (n) a.unshift({ ic: 'users', c: 'var(--pri)', t: `คำขอเชื่อมต่อเพจใหม่ ${n} รายการ`, d: 'กดเพื่อตรวจสอบและอนุมัติ', go: 'connection' }); }
  D.sched.filter(x => x.status === 'FAILED' && Date.now() - x.created < 7 * 864e5).forEach(x => a.push({ ic: 'alert', c: 'var(--bad)', t: `โพสต์ตั้งเวลาไม่สำเร็จ: ${pg(x.page)?.name || ''}`, d: x.error || '', sched: x.id }));
  const top = D.posts.filter(x => x.views != null && x.day >= TODAY_I - 2).sort((a, b) => b.views - a.views)[0];
  if (top) a.push({ ic: 'eye', c: 'var(--pri)', t: `โพสต์มาแรง: ${top.title}`, d: `${pg(top.page).name} · ${kf(top.views)} views`, post: top.id });
  return a;
}
export function AppHeader() {
  const r = S.route, pd = r.startsWith('page-') ? pg(r.slice(5)) : null, em = r.startsWith('emp-') ? empOf(r.slice(4)) : null;
  const [title, crumb] = pd ? [pd.name, ['หน้าหลัก', 'จัดการเพจ']] : em ? [em.name, ['หน้าหลัก', 'พนักงาน']] : r === 'connection' ? ['การเชื่อมต่อ Facebook', ['หน้าหลัก', 'จัดการเพจ']] : [ROUTES[r]?.[0] || 'Dashboard', ['หน้าหลัก']];
  const links = { 'หน้าหลัก': 'dashboard', 'จัดการเพจ': 'pages', 'พนักงาน': 'employees' }, [a, b] = rangeDates(), N = notifs(), u = D.user || {};
  return `<header class="hdr"><button class="hbtn menu-btn" data-act="toggleNav" aria-label="เปิดเมนู">${I('menu')}</button>
  <div class="ttl"><nav class="crumb" aria-label="Breadcrumb">${crumb.map(c => `<button data-act="nav" data-a="${links[c]}">${esc(c)}</button><span>/</span>`).join('')}<span>${esc(title)}</span></nav><h1>${esc(title)}</h1></div>
  ${D.demo ? '<span class="mock" title="มีเพจตัวอย่าง (Mock) อยู่ในระบบ ลบได้ด้วย npm run seed:demo:remove">มีข้อมูลตัวอย่าง (Mock)</span>' : ''}
  ${r === 'calendar' || r === 'employees' || r === 'report' || r.startsWith('emp-') ? '' : `<label class="drp">${I('cal', 16)}<select id="f-range" data-f="range" aria-label="ช่วงวันที่">${RANGE_OPTS.map(([v, l]) => `<option value="${v}" ${S.range == v ? 'selected' : ''}>${l}</option>`).join('')}</select><span>${fD(a)} – ${fDY(b)}</span></label>`}
  <button class="hbtn" data-act="refresh" title="รีเฟรชข้อมูล" aria-label="รีเฟรช">${S.loading ? '<span class="spin"></span>' : I('refresh')}</button>
  <div class="rel"><button class="hbtn" data-act="pop" data-a="notif" aria-label="การแจ้งเตือน">${I('bell')}${N.length ? `<span class="dotn">${N.length}</span>` : ''}</button>${S.pop === 'notif' ? `<div class="pop" style="width:min(340px,calc(100vw - 24px))"><div class="cap" style="padding:6px 10px">การแจ้งเตือน</div>${N.map(n => `<button class="it" data-act="${n.sched ? 'schedOpen' : n.post ? 'openPost' : 'nav'}" data-a="${n.sched || n.post || n.go}"><span style="color:${n.c}">${I(n.ic)}</span><span><b style="font-weight:500">${esc(n.t)}</b><br><span class="cap">${esc(n.d)}</span></span></button>`).join('') || '<div class="empty">ไม่มีการแจ้งเตือน</div>'}</div>` : ''}</div>
  <div class="rel"><button class="prof" data-act="pop" data-a="prof" aria-label="โปรไฟล์"><span class="av">${esc((u.name || u.email || '?').charAt(0))}</span><span class="nm" style="text-align:left;font-size:13px;line-height:1.3">${esc(u.name || '')}<br><span class="cap">${esc(u.email || '')}</span></span></button>${S.pop === 'prof' ? `<div class="pop" style="min-width:220px"><div style="padding:8px 10px"><b>${esc(u.name || '')}</b><br><span class="cap">ดูข้อมูลได้ทุกเพจ</span></div><button class="it" data-act="logout">${I('logout')}ออกจากระบบ</button></div>` : ''}</div></header>`;
}

/* ================= SCREEN 00 LOGIN ================= */
export function scrLogin() {
  return `<div class="login"><form class="lcard" id="loginForm" novalidate><div class="logo"><b style="color:#fff">PM</b><span>Page Management<small style="color:var(--t2)">Social Media Control Center</small></span></div>
  <h1 style="font-size:24px;margin:0 0 4px">เข้าสู่ระบบ</h1><p class="cap" style="margin:0">ใช้อีเมลและรหัสผ่านของระบบ ไม่ต้องใช้บัญชี Facebook</p>
  <div class="fld"><label for="lg-email">อีเมล</label><input id="lg-email" type="email" autocomplete="username" required></div>
  <div class="fld"><label for="lg-pass">รหัสผ่าน</label><input id="lg-pass" type="password" autocomplete="current-password" required></div>
  <div class="rowc"><label style="display:flex;gap:8px;align-items:center"><input type="checkbox" id="lg-rem" checked> จดจำฉันไว้ 30 วัน</label><button type="button" class="link" data-act="forgot">ลืมรหัสผ่าน?</button></div>
  ${S.loginErr ? `<div class="err" role="alert">${I('alert', 16)}${esc(S.loginErr)}</div>` : ''}
  <button class="btn" style="width:100%;margin-top:20px;height:46px" ${S.loginBusy ? 'disabled' : ''}>${S.loginBusy ? '<span class="spin"></span> กำลังตรวจสอบ…' : 'เข้าสู่ระบบ'}</button>
  <p class="cap" style="margin:16px 0 0">Facebook Login ใช้เฉพาะตอนเชื่อมต่อเพจกับ Meta เท่านั้น</p></form></div>`;
}

/* ================= SCREEN 01 DASHBOARD ================= */
function Onboarding() {
  return `<section class="card">${EmptyState({ t: 'ยังไม่มีเพจในระบบ', d: 'เริ่มจากเชื่อมต่อเพจที่คุณเป็นแอดมินผ่าน Facebook หรือเพิ่มเพจสาธารณะที่ต้องการติดตาม', icon: 'pages',
    cta: `<span style="display:flex;gap:8px;flex-wrap:wrap;justify-content:center"><button class="btn" data-act="nav" data-a="connection">${I('link', 16)}เชื่อมต่อ Facebook</button><button class="btn2" data-act="addPublic">${I('globe', 16)}เพิ่ม Public Page</button></span>` })}</section>`;
}
export function scrDashboard() {
  if (!D.pages.length) return Onboarding();
  const sel = S.dashPage === 'all' ? D.pages : [pg(S.dashPage)].filter(Boolean), c = agg(sel), p = agg(sel, 1), authSel = sel.filter(x => viewsAv(x) === 'AVAILABLE');
  const kpis = `<div class="g k5">${[
    KPIStatCard({ icon: 'pages', label: 'จำนวนเพจทั้งหมด', value: n0(D.pages.length), cmp: `Authorized ${D.pages.filter(x => x.src === 'AUTHORIZED').length} · Public ${D.pages.filter(x => x.src === 'PUBLIC').length}`, act: 'nav', arg: 'pages', tip: DEF.pages }),
    KPIStatCard({ icon: 'posts', label: 'จำนวนโพสต์', value: n0(c.posts), change: chg(c.posts, p.posts), cmp: cmpTxt(), act: 'nav', arg: 'posts', tip: DEF.posts }),
    KPIStatCard({ icon: 'video', label: 'วิดีโอ / Reels', value: n0(c.videos), change: chg(c.videos, p.videos), cmp: `Reels ${c.reels}`, act: 'nav', arg: 'videos', tip: DEF.videos }),
    KPIStatCard({ icon: 'eye', label: 'ยอดวิวรวม', value: c.views == null ? '—' : kf(c.views), change: chg(c.views, p.views), cmp: `เฉพาะ ${authSel.length} เพจที่มีสิทธิ์`, act: 'nav', arg: 'analytics', tip: DEF.views }),
    KPIStatCard({ icon: 'heart', label: 'Engagement รวม', value: kf(c.eng), change: chg(c.eng, p.eng), cmp: cmpTxt(), act: 'nav', arg: 'analytics', tip: DEF.engagement })].join('')}</div>`;
  const M = S.dashMetric, vals = M === 'views' ? series(authSel, (x, i) => x.daily[i].v) : M === 'engagement' ? series(sel, (x, i) => (i < x.failCut ? x.daily[i].e : null)) : series(sel, (x, i) => (i < x.failCut ? x.daily[i].n : null));
  const perf = ChartCard('Performance', chart('dash', { type: M === 'posts' ? 'bar' : 'line', labels: dayLabels(), tipLabels: dayTips(), series: [{ name: { views: 'ยอดวิว', engagement: 'Engagement', posts: 'จำนวนโพสต์' }[M], color: '#6C4DFF', values: vals }], emptyMsg: M === 'views' ? 'เพจที่เลือกไม่มีข้อมูลยอดวิว (Public หรือยังไม่มีสิทธิ์) ลองเลือก Engagement' : '' }, 300) +
    `<div class="chips" style="margin-top:12px"><button class="chip" data-act="dashPage" data-a="all" aria-pressed="${S.dashPage === 'all'}">ทุกเพจ</button>${D.pages.map(x => `<button class="chip" data-act="dashPage" data-a="${x.id}" aria-pressed="${S.dashPage === x.id}"><i style="background:${x.color}"></i>${esc(x.name)}</button>`).join('')}</div>` +
    (M === 'views' ? `<div class="note">${I('alert', 14)}ยอดวิวรวมเฉพาะเพจ Authorized ที่มีสิทธิ์ Insights · เพจ Public ไม่ถูกนับรวม (ไม่ใช่ศูนย์) · วันที่ไม่มีข้อมูลแสดงเป็นช่องว่าง</div>` : ''),
    { sub: `${S.dashPage === 'all' ? 'ทุกเพจ' : esc(pg(S.dashPage).name)} · ${S.range} วันล่าสุด`, actions: Seg('dashMetric', M, [['views', 'View'], ['engagement', 'Engagement'], ['posts', 'Post Volume']]) });
  const groups = [['Video / Reels', c.ps.filter(isVid).length, '#6C4DFF'], ['Image', c.ps.filter(x => x.type === 'image').length, '#A78BFA'], ['Link', c.ps.filter(x => x.type === 'link').length, '#3B82F6'], ['Text', c.ps.filter(x => x.type === 'text').length, '#F59E0B']];
  const dist = ChartCard('Content Distribution', chart('donut', { type: 'donut', items: groups.map(([label, value, color]) => ({ label, value, color })) }, 200) + `<div style="margin-top:12px">${groups.map(([l, v, col]) => `<div style="display:flex;align-items:center;gap:8px;padding:6px 0;border-bottom:1px solid var(--line)"><i style="width:10px;height:10px;border-radius:3px;background:${col}"></i>${l}<span class="sp"></span><span class="num">${n0(v)}</span><span class="cap num" style="width:48px;text-align:right">${c.posts ? ((v / c.posts) * 100).toFixed(0) : 0}%</span></div>`).join('')}</div>`, { sub: 'สัดส่วนประเภทโพสต์ในช่วงที่เลือก' });
  const tp = D.pages.map(x => ({ p: x, a: agg([x]), g: growth(x) })).sort((a, b) => b.a.eng - a.a.eng).slice(0, 5);
  const topPages = ChartCard('Top Performing Pages', `<div class="rank">${tp.map((r, i) => `<div class="row" data-act="openPage" data-a="${r.p.id}"><span class="no">${i + 1}</span>${PageName(r.p, `${esc(assigneeOf(r.p.id)?.name || UNASSIGNED + 'ผู้รับผิดชอบ')} · ${kf(r.p.fol)} ผู้ติดตาม · ${r.p.src === 'PUBLIC' ? 'Public' : 'Authorized'}`)}<span class="vals"><span class="num">${MV(r.a.views, viewsAv(r.p), kf)}</span> views<small>Eng ${kf(r.a.eng)} · ${r.g == null ? '—' : `<span class="${r.g >= 0 ? 'up' : 'dn'}">${r.g >= 0 ? '+' : ''}${(r.g * 100).toFixed(1)}%</span>`}</small></span></div>`).join('')}</div><div class="note">${I('alert', 14)}จัดอันดับตาม Engagement เพราะนิยามตรงกันทั้งเพจ Authorized และ Public · Growth = การเติบโตของผู้ติดตาม</div>`);
  const tps = c.ps.filter(x => x.views != null).sort((a, b) => b.views - a.views).slice(0, 5);
  const topPosts = ChartCard('Top Performing Posts', tps.length ? `<div class="rank">${tps.map((x, i) => `<div class="row" data-act="openPost" data-a="${x.id}"><span class="no">${i + 1}</span>${Thumb(x, 44, 44)}<span style="min-width:0"><b style="font-weight:500;display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(x.title)}</b><span class="cap">${esc(pg(x.page).name)} · ${fD(x.date)}</span></span><span class="vals"><span class="num">${kf(x.views)}</span> views<small>Eng ${kf(x.eng)}</small></span></div>`).join('')}</div>` : EmptyState({ t: 'ไม่มีโพสต์ที่มียอดวิว', d: 'เพจที่เลือกเป็น Public หรือยังไม่มีสิทธิ์ Insights', icon: 'eye' }), { sub: 'เรียงตามยอดวิว (เฉพาะโพสต์ที่มีข้อมูลยอดวิว)' });
  const cnt = s => D.pages.filter(x => s.includes(x.status)).length;
  const cov = `<section class="card"><div class="ch"><h2>Connection Overview</h2><span class="sp"></span><button class="btn2" data-act="nav" data-a="connection">${I('link', 16)}จัดการการเชื่อมต่อ</button></div><div class="cov">${[
    ['Connected Pages', cnt(['CONNECTED']), 'link', 'var(--ok)', 'authorized'], ['Public Pages', cnt(['PUBLIC']), 'globe', 'var(--info)', 'public'], ['Token Expiring', cnt(['TOKEN_EXPIRING']), 'clock', 'var(--warn)', 'issues|TOKEN_EXPIRING'], ['Sync Failed', cnt(['SYNC_FAILED', 'DISCONNECTED']), 'alert', 'var(--bad)', 'issues|all']]
    .map(([l, v, ic, col, a]) => `<button data-act="covGo" data-a="${a}"><span class="ci" style="background:color-mix(in srgb,${col} 14%,transparent);color:${col}">${I(ic, 20)}</span><span><span class="cv num">${v}</span><br><span class="cap">${l}</span></span></button>`).join('')}</div></section>`;
  return kpis + `<div class="g g21">${perf}${dist}</div><div class="g g11">${topPages}${topPosts}</div>` + EmpDashCards() + cov;
}

/* ================= SCREEN 02 FACEBOOK CONNECTION ================= */
export function scrConnection() {
  const w = S.wiz, steps = ['Connect Facebook', 'Select Pages', 'Validate Permissions', 'Initial Sync'];
  const stepper = `<div class="steps">${steps.map((s, i) => `<div class="step ${w.step === i + 1 ? 'on' : w.step > i + 1 ? 'done' : ''}"><span class="n">${w.step > i + 1 ? I('check', 14) : i + 1}</span>${s}</div>`).join('')}</div>`;
  let body = '';
  const errBox = w.err ? `<div class="banner bad" style="margin-bottom:14px">${I('alert')}<span>${esc(w.err)}</span></div>` : '';
  if (w.step === 1) body = `${errBox}${D.metaConfigured ? '' : `<div class="banner warn" style="margin-bottom:14px">${I('alert')}<span><b>ยังไม่ได้ตั้งค่า Meta App</b><br>ยังขาด: <code>${esc((D.metaMissing.length ? D.metaMissing : ['META_APP_ID', 'META_APP_SECRET', 'APP_URL']).join(', '))}</code><br>ผู้ดูแลระบบต้องใส่ค่าเหล่านี้ใน Environment Variables ของที่ติดตั้งระบบ (เช่น Vercel หรือไฟล์ .env บนเซิร์ฟเวอร์) แล้ว Redeploy หรือรีสตาร์ตระบบ ปุ่มเชื่อมต่อจึงจะใช้งานได้ · ดูวิธีใน README ข้อ 2–3</span></div>`}
   <div class="g g11" style="align-items:start"><div><h3>เชื่อมต่อผ่าน Meta OAuth</h3><p class="cap" style="font-size:14px">แอดมินเพจล็อกอิน Facebook ครั้งเดียว เพื่ออนุญาตให้ระบบอ่านข้อมูลเพจ ผู้ใช้คนอื่นดูข้อมูลผ่านเว็บนี้ได้โดยไม่ต้องอยู่ในเพจ</p>
   <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn" data-act="wizConnect" ${D.metaConfigured ? '' : 'disabled'}>${I('link', 16)} Connect Facebook</button><button class="btn2" data-act="makeInvite" ${D.metaConfigured ? '' : 'disabled'}>${I('share', 16)}สร้างลิงก์ให้เจ้าของเพจกดเชื่อม</button></div>
   <p class="cap" style="margin-top:10px">ลิงก์เชิญเหมาะกับเพจของพนักงาน: ส่งลิงก์ให้เจ้าของเพจกดเชื่อมเองด้วยบัญชีของเขา โดยไม่ต้องมีบัญชีเข้าเว็บนี้</p></div>
   <div style="display:flex;flex-direction:column;gap:10px"><div class="secn">${I('shield', 18)}<span><b>ความปลอดภัย</b><br>Token เข้ารหัสและเก็บที่ Backend เท่านั้น ไม่ถูกส่งมาที่เบราว์เซอร์ · ตรวจสอบ OAuth state ทุกครั้ง</span></div><div class="secn">${I('lock', 18)}<span>${D.redirectUri ? `<b>Redirect URI สำหรับใส่ในแอป Meta</b><br><code style="overflow-wrap:anywhere">${esc(D.redirectUri)}</code><br><br>` : ''}<b>สิทธิ์ที่ขอ</b><br>อ่านข้อมูล: pages_show_list · pages_read_engagement · read_insights · pages_read_user_content · business_management<br>โพสต์/ตั้งเวลาโพสต์: pages_manage_posts</span></div></div></div>`;
  if (w.step === 2) {
    if (w.loading) body = LoadingSkeleton(5);
    else {
      const q = (w.q || '').trim(), list = (w.list || []).filter(a => !q || a.name.includes(q) || a.id.includes(q)), selectable = list.filter(a => !a.exists);
      body = `${errBox}<div class="ch"><h3>เลือกเพจจากบัญชี Meta ที่อนุญาต</h3><span class="sp"></span><label class="srch" style="max-width:260px">${I('search', 16)}<input id="wiz-q" data-w="q" type="search" placeholder="ค้นหาชื่อหรือ Page ID" value="${esc(w.q || '')}"></label><button class="btn2" data-act="wizAll">${selectable.length && selectable.every(a => w.sel.has(a.id)) ? 'ยกเลิกทั้งหมด' : 'เลือกทั้งหมด'}</button></div>
      ${w.refreshed ? `<div class="banner" style="margin-bottom:8px">${I('check')}<span>ต่ออายุ Token ของเพจที่มีในระบบแล้ว ${w.refreshed} เพจ</span></div>` : ''}
      ${list.map(a => `<button class="pick" data-act="wizToggle" data-a="${esc(a.id)}" aria-pressed="${w.sel.has(a.id)}" ${a.exists ? 'disabled' : ''}><span class="cb">${w.sel.has(a.id) ? I('check', 14) : ''}</span><span class="pav" style="width:36px;height:36px;background:var(--acc)">${esc(a.name.charAt(0))}${a.picture ? `<img src="${esc(a.picture)}" alt="" referrerpolicy="no-referrer" onerror="this.remove()">` : ''}</span><span><b style="font-weight:500">${esc(a.name)}</b><br><span class="cap">Page ID ${esc(a.id)}${a.followers != null ? ` · ${kf(a.followers)} ผู้ติดตาม` : ''}</span></span><span class="sp"></span>${a.exists ? '<span class="badge b-mute">มีในระบบแล้ว</span>' : ''}</button>`).join('') || EmptyState({ t: 'บัญชีนี้ไม่มีเพจที่เป็นแอดมิน', d: 'ตรวจสอบว่าบัญชี Facebook ที่ล็อกอินเป็นแอดมินของเพจ และเลือกเพจในหน้าขออนุญาตของ Meta แล้ว' })}
      <div class="mact"><button class="btn2" data-act="wizReset">เริ่มใหม่</button><button class="btn" data-act="wizNext" ${w.sel.size ? '' : 'disabled'}>ถัดไป (${w.sel.size} เพจ)</button></div>`;
    }
  }
  if (w.step === 3) {
    const sel = w.list.filter(a => w.sel.has(a.id));
    body = `${errBox}<h3>ตรวจสอบสิทธิ์ของแต่ละเพจ</h3>${w.missingScopes?.length ? `<div class="banner warn" style="margin:10px 0">${I('alert')}<span>สิทธิ์ที่ไม่ได้รับ: ${esc(w.missingScopes.join(', '))} · ข้อมูลที่เกี่ยวข้องจะแสดงเป็น PERMISSION_REQUIRED (ไม่ใช่ 0)</span></div>` : ''}
    ${sel.map(a => `<div class="chk"><span class="pav" style="width:32px;height:32px;background:var(--acc)">${esc(a.name.charAt(0))}</span><span style="flex:1"><b style="font-weight:500">${esc(a.name)}</b><br><span class="cap">${[['Page Access', a.checks.access], ['Page Tasks', a.checks.tasks], ['Insights (read_insights)', a.checks.insights], ['สิทธิ์โพสต์', a.checks.publish]].map(([l, ok]) => `<span style="color:${ok ? 'var(--ok)' : 'var(--warn)'}">${ok ? '✓' : '!'}</span> ${l}`).join(' &nbsp; ')}</span></span>${a.checks.access && a.checks.insights ? StatusBadge('SUCCESS') : StatusBadge('WARNING')}</div>`).join('')}
    <div class="mact"><button class="btn2" data-act="wizBack">ย้อนกลับ</button><button class="btn" data-act="wizSave" ${w.busy ? 'disabled' : ''}>${w.busy ? '<span class="spin"></span> กำลังบันทึก' : 'ยืนยันและเริ่มซิงก์'}</button></div>`;
  }
  if (w.step === 4) {
    const done = w.done >= w.total;
    body = `<h3>${done ? 'นำเข้าข้อมูลเสร็จแล้ว' : 'กำลังนำเข้าข้อมูลเริ่มต้น…'}</h3><div class="prog" style="margin:14px 0"><div style="width:${w.total ? Math.round((w.done / w.total) * 100) : 0}%"></div></div>
    <div class="g k4">${[['เพจ', `${w.done}/${w.total}`], ['โพสต์ที่นำเข้า', n0(w.items)], ['ผิดพลาด', n0(w.failed.length)], ['สถานะ', done ? 'เสร็จสิ้น' : 'กำลังซิงก์']].map(([l, v]) => `<div class="mbox"><span class="cap">${l}</span><b class="num">${v}</b></div>`).join('')}</div>
    ${w.failed.map(f => `<div class="err">${I('alert', 14)}${esc(f)}</div>`).join('')}
    ${done && w.ready && w.created?.length ? `<div class="banner" style="margin-top:14px">${I('users')}<span><b>กำหนดผู้รับผิดชอบให้เพจที่เพิ่งเชื่อม</b><br>เลือกพนักงานที่ดูแล ${w.created.length} เพจนี้ หรือเพิ่มชื่อพนักงานใหม่ (ทำภายหลังได้ในหน้าจัดการเพจ)</span><span class="sp"></span><button class="btn" data-act="assignMulti" data-a="${w.created.join(',')}">กำหนดผู้รับผิดชอบ</button></div>` : ''}
    <div class="mact">${done ? `<button class="btn2" data-act="wizReset">เชื่อมต่อบัญชีอื่น</button><button class="btn" data-act="nav" data-a="pages">ไปหน้าจัดการเพจ</button>` : ''}</div>`;
  }
  const mgmt = D.conns.map(c => {
    const ps = D.pages.filter(p => p.conn === c.id);
    return `<section class="card"><div class="ch"><span class="pav" style="width:44px;height:44px;background:var(--side)">${I('link', 20)}</span><div><h3>${esc(c.name)}</h3><span class="cap">${esc(c.owner || 'บัญชี Meta')}</span></div>${StatusBadge(c.status)}<span class="sp"></span>
    <button class="btn2" data-act="connSync" data-a="${c.id}" ${c.status === 'DISCONNECTED' ? 'disabled' : ''}>${I('refresh', 16)}Sync Now</button><button class="btn2" data-act="connReconnect" data-a="${c.id}">${I('link', 16)}Reconnect</button><button class="btn2" style="color:var(--bad);border-color:var(--bad)" data-act="connDisconnect" data-a="${c.id}" ${c.status === 'DISCONNECTED' ? 'disabled' : ''}>Disconnect</button></div>
    <dl class="kv"><dt>เชื่อมต่อเมื่อ</dt><dd>${fDY(c.connected)}</dd><dt>สถานะ Token</dt><dd>${StatusBadge(c.token)} ${c.tokenExp ? `<span class="cap">สิทธิ์เข้าถึงข้อมูลหมดอายุ ${fDY(c.tokenExp)}</span>` : ''}</dd><dt>ตรวจสอบล่าสุด</dt><dd>${rel(c.verified)}</dd></dl>
    <div class="grp">เพจภายใต้การเชื่อมต่อนี้ (${ps.length})</div>${ps.map(p => `<div class="rank"><div class="row" data-act="openPage" data-a="${p.id}">${PageName(p, 'Page ID ' + esc(p.ext))}<span class="vals">${StatusBadge(p.syncing ? 'SYNCING' : p.status)}<small>ซิงก์ ${rel(p.lastSync)}</small></span></div></div>`).join('') || EmptyState({ t: 'ไม่มีเพจ' })}</section>`;
  }).join('');
  return `<section class="card"><div class="ch"><h2>เชื่อมต่อบัญชี Meta</h2></div>${stepper}${body}</section>${RequestsCard()}<div class="ch" style="margin:8px 0 0"><h2 class="sec">บัญชี Meta ที่เชื่อมต่อแล้ว (${D.conns.length})</h2></div>${mgmt || `<section class="card">${EmptyState({ t: 'ยังไม่ได้เชื่อมต่อ Facebook', d: 'กด Connect Facebook ด้านบนเพื่อเริ่ม', icon: 'link' })}</section>`}`;
}

/* Access requests: owner submits profile → admin adds as Tester → approve → invite link */
const REQ_ST = { PENDING: ['รออนุมัติ', 'b-warn'], APPROVED: ['อนุมัติแล้ว รอเจ้าของเพจกดเชื่อม', 'b-info'], CONNECTED: ['เชื่อมแล้ว', 'b-ok'], REJECTED: ['ไม่อนุมัติ', 'b-mute'] };
function RequestsCard() {
  const list = D.areqs || [], open = list.filter(r => r.status !== 'CONNECTED' && r.status !== 'REJECTED'), done = list.filter(r => r.status === 'CONNECTED' || r.status === 'REJECTED');
  const row = r => `<div class="mtile" style="align-items:flex-start;flex-wrap:wrap">
    <span class="pav" style="width:40px;height:40px;background:var(--acc)">${esc(r.name.charAt(0))}</span>
    <div class="mt-info" style="min-width:200px"><span><b style="font-weight:600">${esc(r.name)}</b> <span class="badge ${REQ_ST[r.status][1]}">${REQ_ST[r.status][0]}</span></span>
      <span class="cap">เพจ: ${esc(r.pages || '—')}${r.contact ? ' · ติดต่อ: ' + esc(r.contact) : ''} · ส่งเมื่อ ${fDT(r.created)}</span>
      <a class="cap" href="${esc(r.profile_url)}" target="_blank" rel="noopener" style="overflow-wrap:anywhere">${I('ext', 12)} ${esc(r.profile_url)}</a>
      ${r.status === 'PENDING' || r.status === 'APPROVED' ? `<div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:8px">
        ${r.tester_added ? `<span class="badge b-ok">${I('check', 12)}เพิ่มเป็น Tester แล้ว</span>` : `<button class="btn2" style="height:34px" data-act="reqTester" data-a="${r.id}" ${D.metaConfigured ? '' : 'disabled'}>1. เพิ่มเป็น Tester</button><button class="btn2" style="height:34px" data-act="reqTesterDone" data-a="${r.id}">เพิ่มเองแล้ว</button>`}
        ${r.status === 'PENDING' ? `<button class="btn" style="height:34px" data-act="reqApprove" data-a="${r.id}">2. อนุมัติและออกลิงก์</button><button class="btn2" style="height:34px;color:var(--bad);border-color:var(--bad)" data-act="reqReject" data-a="${r.id}">ไม่อนุมัติ</button>` : ''}
      </div>` : ''}
      ${r.status === 'APPROVED' && r.invite_url ? `<div class="linkbox" style="margin-top:8px"><input id="req-url-${r.id}" readonly value="${esc(r.invite_url)}"><button class="btn" style="height:40px" data-act="reqCopy" data-a="${r.id}">${I('copy', 16)}คัดลอกลิงก์</button></div><span class="cap">ส่งลิงก์นี้ให้ ${esc(r.name)} หรือให้เขาเปิดหน้าติดตามสถานะของตัวเอง ลิงก์จะขึ้นให้ที่นั่นอัตโนมัติ${r.invite_expires_at ? ' · ใช้ได้ถึง ' + fDT(new Date(r.invite_expires_at)) : ''}</span>` : ''}
    </div>
    <button class="ib" title="ลบคำขอ" data-act="reqDelete" data-a="${r.id}">${I('trash', 16)}</button></div>`;
  const formUrl = D.requestFormUrl && D.requestFormUrl.startsWith('http') ? D.requestFormUrl : location.origin + '/request.html';
  return `<section class="card"><div class="ch"><div><h2>คำขอเชื่อมต่อจากเจ้าของเพจ ${open.length ? `<span class="badge b-warn">${open.length}</span>` : ''}</h2><span class="cap">เจ้าของเพจส่งโปรไฟล์ → คุณเพิ่มเป็น Tester และอนุมัติ → ระบบออกลิงก์ให้เขากดเชื่อม</span></div></div>
  <div class="secn" style="margin-bottom:14px;flex-wrap:wrap">${I('share', 18)}<span style="flex:1;min-width:220px"><b>ลิงก์ฟอร์มขอเชื่อมต่อ</b> (ส่งให้พนักงานทุกคนใช้ลิงก์เดียวกันได้)<div class="linkbox" style="margin-top:6px"><input id="req-form-url" readonly value="${esc(formUrl)}"><button class="btn2" style="height:40px" data-act="reqCopyForm">${I('copy', 16)}คัดลอก</button></div></span></div>
  ${D.metaConfigured ? '' : `<div class="banner warn" style="margin-bottom:12px">${I('alert')}<span>ปุ่ม "เพิ่มเป็น Tester" อัตโนมัติจะใช้ได้หลังตั้งค่า Meta App · ระหว่างนี้เพิ่มเองในหน้า Meta แล้วกด "เพิ่มเองแล้ว"</span></div>`}
  <div class="mtiles">${open.map(row).join('') || EmptyState({ t: 'ยังไม่มีคำขอใหม่', d: 'ส่งลิงก์ฟอร์มด้านบนให้เจ้าของเพจ', icon: 'users' })}</div>
  ${done.length ? `<details style="margin-top:12px"><summary class="cap" style="cursor:pointer">คำขอที่เสร็จแล้ว (${done.length})</summary><div class="mtiles" style="margin-top:8px">${done.map(row).join('')}</div></details>` : ''}</section>`;
}

/* ================= SCREEN 03 PAGE MANAGEMENT ================= */
export function scrPages() {
  const tab = S.pmTab, q = (S.f['pm.q'] || '').trim().toLowerCase(), qid = (S.f['pm.id'] || '').trim(), src = fv('pm.src'), stt = fv('pm.st'), add = fv('pm.add'), emp = fv('pm.emp');
  const empOk = p => emp === 'all' || (emp === 'none' ? !curAsg(p.id) : curAsg(p.id)?.emp === emp);
  const ageDays = p => (Date.now() - p.added) / 864e5;
  const inTab = p => tab === 'all' || (tab === 'authorized' && p.src === 'AUTHORIZED') || (tab === 'public' && p.src === 'PUBLIC') || (tab === 'issues' && ISSUE.includes(p.status));
  const rows = D.pages.filter(inTab).filter(p => (!q || p.name.toLowerCase().includes(q)) && (!qid || p.ext.includes(qid)) && (src === 'all' || p.src === src) && (stt === 'all' || p.status === stt) &&
    (add === 'all' || (add === '30' ? ageDays(p) <= 30 : add === '90' ? ageDays(p) <= 90 : ageDays(p) > 90)) && empOk(p)).map(p => ({ p, a: agg([p]), e: assigneeOf(p.id) }));
  const cols = [{ l: 'เพจ', k: 'name', v: r => r.p.name, h: r => PageName(r.p) }, { l: 'ผู้รับผิดชอบ', k: 'emp', v: r => r.e?.name ?? null, h: r => AssigneeCell(r.p) }, { l: 'Page ID', k: 'ext', v: r => r.p.ext, h: r => `<span class="cap num">${esc(r.p.ext)}</span>` }, { l: 'ประเภท', h: r => PageSourceBadge(r.p.src) },
    { l: 'ผู้ติดตาม', k: 'fol', r: 1, v: r => r.p.fol, h: r => kf(r.p.fol) }, { l: 'โพสต์', k: 'posts', r: 1, v: r => r.a.posts, h: r => n0(r.a.posts) }, { l: 'วิดีโอ', k: 'videos', r: 1, v: r => r.a.videos, h: r => n0(r.a.videos) },
    { l: 'ยอดวิว', k: 'views', r: 1, v: r => r.a.views, h: r => MV(r.a.views, viewsAv(r.p), kf) }, { l: 'สถานะการเชื่อมต่อ', k: 'status', v: r => r.p.status, h: r => StatusBadge(r.p.syncing ? 'SYNCING' : r.p.status) },
    { l: 'ซิงก์ล่าสุด', k: 'sync', v: r => (r.p.lastSync ? +r.p.lastSync : null), h: r => `<span class="cap" style="white-space:nowrap">${rel(r.p.lastSync)}</span>` },
    { l: '', h: r => `<span style="display:flex;gap:2px;justify-content:flex-end"><button class="ib" title="ดูรายละเอียด" data-act="openPage" data-a="${r.p.id}">${I('eye', 16)}</button><button class="ib" title="Sync Now" data-act="syncPage" data-a="${r.p.id}" ${r.p.syncing || r.p.status === 'DISCONNECTED' ? 'disabled' : ''}>${r.p.syncing ? '<span class="spin"></span>' : I('refresh', 16)}</button>${r.p.src === 'AUTHORIZED' ? `<button class="ib" title="${r.p.canPublish ? 'สร้างโพสต์/ตั้งเวลาโพสต์' : 'ยังไม่ได้ให้สิทธิ์โพสต์ (Reconnect)'}" data-act="compose" data-a="${r.p.id}" ${r.p.canPublish ? '' : 'disabled'}>${I('edit', 16)}</button><button class="ib" title="Reconnect" data-act="reconnectPage" data-a="${r.p.id}">${I('link', 16)}</button>` : ''}<button class="ib" title="ลบเพจ" data-act="removePage" data-a="${r.p.id}">${I('trash', 16)}</button></span>` }];
  const c = s => D.pages.filter(s).length, nUnas = c(p => !curAsg(p.id));
  const unasBanner = nUnas && emp !== 'none' ? `<div class="banner warn" style="margin-bottom:12px">${I('users')}<span><b>มี ${nUnas} เพจที่ยังไม่กำหนดผู้รับผิดชอบ</b><br>ผลงานของเพจเหล่านี้จะยังไม่ถูกนับให้พนักงานคนใด</span><span class="sp"></span><button class="btn2" data-act="pmUnassigned">แสดงเฉพาะเพจเหล่านี้</button><button class="btn" data-act="assignMulti" data-a="unassigned">กำหนดผู้รับผิดชอบ</button></div>` : '';
  return `<section class="card"><div class="ch"><div><h2>เพจทั้งหมด <span class="cap" style="font-size:14px">${D.pages.length} เพจ</span></h2><span class="cap">ยอดโพสต์/วิดีโอ/วิว ตามช่วง ${S.range} วันที่เลือก</span></div><span class="sp"></span>
    <button class="btn2" data-act="refresh">${I('refresh', 16)}รีเฟรช</button>
    <div class="rel"><button class="btn" data-act="pop" data-a="add">${I('plus', 16)}เพิ่มเพจ</button>${S.pop === 'add' ? `<div class="pop"><button class="it" data-act="addPublic">${I('globe')}<span><b style="font-weight:500">Add Public Page</b><br><span class="cap">ใส่ URL หรือ Page ID ดูข้อมูลสาธารณะ</span></span></button><button class="it" data-act="addAuth">${I('lock')}<span><b style="font-weight:500">Connect Authorized Page</b><br><span class="cap">เชื่อมผ่าน Meta OAuth ได้ยอดวิวและ Insights</span></span></button></div>` : ''}</div></div>
    ${Tabs('pmTab', tab, [['all', 'ทั้งหมด', D.pages.length], ['authorized', 'Authorized', c(p => p.src === 'AUTHORIZED')], ['public', 'Public', c(p => p.src === 'PUBLIC')], ['issues', 'Connection Issues', c(p => ISSUE.includes(p.status))]])}
    <div style="margin:14px 0">${FilterBar(SearchInput('pm.q', 'ค้นหาชื่อเพจ') + SearchInput('pm.id', 'ค้นหา Page ID') + FilterDropdown('pm.src', 'ประเภท', [['all', 'ทุกประเภท'], ['AUTHORIZED', 'Authorized'], ['PUBLIC', 'Public']]) + FilterDropdown('pm.st', 'สถานะ', [['all', 'ทุกสถานะ'], ['CONNECTED', 'เชื่อมต่อแล้ว'], ['TOKEN_EXPIRING', 'Token ใกล้หมดอายุ'], ['SYNC_FAILED', 'ซิงก์ล้มเหลว'], ['DISCONNECTED', 'ตัดการเชื่อมต่อ'], ['PUBLIC', 'ข้อมูลสาธารณะ']]) + FilterDropdown('pm.add', 'วันที่เพิ่ม', [['all', 'เพิ่มเมื่อใดก็ได้'], ['30', '30 วันล่าสุด'], ['90', '90 วันล่าสุด'], ['old', 'มากกว่า 90 วัน']]) + FilterDropdown('pm.emp', 'ผู้รับผิดชอบ', [['all', 'ผู้รับผิดชอบทุกคน'], ['none', UNASSIGNED + 'ผู้รับผิดชอบ'], ...D.emps.filter(e => e.active || D.pages.some(p => curAsg(p.id)?.emp === e.id)).map(e => [e.id, `${e.name} (${e.code})`])]))}</div>
    ${unasBanner}
    ${DataTable('pages', { cols, rows, def: { sort: 'fol' }, row: ['openPage', r => r.p.id], empty: D.pages.length ? { t: 'ไม่พบเพจที่ตรงกับตัวกรอง', d: 'ลองล้างตัวกรองหรือเปลี่ยนแท็บ' } : { t: 'ยังไม่มีเพจ', d: 'เพิ่มเพจสาธารณะ หรือเชื่อมต่อ Facebook เพื่อเริ่มต้น', icon: 'pages', cta: '<button class="btn" data-act="addPublic">เพิ่มเพจ</button>' } })}</section>`;
}

/* ================= SCREEN 04 POSTS ================= */
export function postFilter(pref, videoOnly) {
  const q = (S.f[pref + '.q'] || '').trim().toLowerCase(), page = fv(pref + '.page'), src = fv(pref + '.src'), type = fv(pref + '.type');
  return D.posts.filter(x => inR(x.day) && (!videoOnly || isVid(x)) && (page === 'all' || x.page === page) && (src === 'all' || pg(x.page).src === src) && (type === 'all' || x.type === type) && (!q || x.msg.toLowerCase().includes(q)));
}
export const postCols = () => [{ l: '', h: x => Thumb(x, 44, 44) }, { l: 'ข้อความโพสต์', h: x => `<div class="msg">${esc(x.title)}</div>` }, { l: 'เพจ', k: 'page', v: x => pg(x.page).name, h: x => `<span style="white-space:nowrap">${esc(pg(x.page).name)}</span>` },
  { l: 'ประเภท', k: 'type', h: x => `<span class="badge ${isVid(x) ? 'b-pri' : 'b-mute'}">${TYPE[x.type]}</span>` }, { l: 'วันที่เผยแพร่', k: 'date', v: x => +x.date, h: x => `<span style="white-space:nowrap">${fDT(x.date)}</span>` },
  { l: 'Views', k: 'views', r: 1, h: x => MV(x.views, postViewsAv(x)) }, { l: 'Reactions', k: 'reactions', r: 1, h: x => n0(x.reactions) }, { l: 'Comments', k: 'comments', r: 1, h: x => n0(x.comments) }, { l: 'Shares', k: 'shares', r: 1, h: x => n0(x.shares) },
  { l: 'Eng. Rate', k: 'er', r: 1, h: x => MV(x.er, postViewsAv(x), pc) }];
const sortSelect = (id, opts) => { const st = tst(id, { sort: 'views' }); return `<span class="fdd"><select id="f-${id}-sort" data-sort="${id}" aria-label="เรียงตาม">${opts.map(([v, l]) => `<option value="${v}" ${st.sort === v ? 'selected' : ''}>${l}</option>`).join('')}</select></span>`; };
export function scrPosts() {
  const L = postFilter('po'), wv = L.filter(x => x.views != null), views = wv.length ? sum(wv, x => x.views) : null;
  return `<div class="g k4">${KPIStatCard({ icon: 'posts', label: 'Total Posts', value: n0(L.length), cmp: 'ตามตัวกรองปัจจุบัน', tip: DEF.posts })}${KPIStatCard({ icon: 'eye', label: 'Total Views', value: views == null ? '—' : kf(views), cmp: `จาก ${n0(wv.length)} โพสต์ที่มียอดวิว`, tip: DEF.views })}${KPIStatCard({ icon: 'heart', label: 'Total Engagement', value: kf(sum(L, x => x.eng)), cmp: 'Reactions + Comments + Shares', tip: DEF.engagement })}${KPIStatCard({ icon: 'chart', label: 'Avg. Engagement Rate', value: views ? pc(sum(wv, x => x.eng) / views) : '—', cmp: 'เฉพาะโพสต์ที่มียอดวิว', tip: DEF.er })}</div>
  <section class="card"><div class="ch"><h2>ตรวจสอบโพสต์</h2><span class="cap">${n0(L.length)} โพสต์</span><span class="sp"></span><button class="btn2" data-act="export" data-a="posts">${I('down', 16)}Export CSV</button></div>
  <div style="margin-bottom:14px">${FilterBar(SearchInput('po.q', 'ค้นหาข้อความโพสต์') + FilterDropdown('po.page', 'เพจ', pageOpts()) + FilterDropdown('po.src', 'ประเภทเพจ', [['all', 'Authorized + Public'], ['AUTHORIZED', 'Authorized'], ['PUBLIC', 'Public']]) + FilterDropdown('po.type', 'ประเภทโพสต์', [['all', 'ทุกประเภทโพสต์'], ...Object.entries(TYPE)]) + FilterDropdown('range', 'ช่วงวันที่', RANGE_OPTS) + sortSelect('posts', [['views', 'ยอดวิวมากสุด'], ['date', 'ล่าสุด'], ['reactions', 'Reactions มากสุด'], ['er', 'Engagement Rate สูงสุด']]))}</div>
  ${DataTable('posts', { cols: postCols(), rows: L, def: { sort: 'views' }, row: ['openPost', x => x.id], empty: { t: D.posts.length ? 'ไม่พบโพสต์' : 'ยังไม่มีโพสต์', d: D.posts.length ? 'ลองเปลี่ยนเพจ ประเภท หรือช่วงวันที่' : 'ระบบจะดึงโพสต์หลังเชื่อมต่อเพจและซิงก์ครั้งแรก', icon: 'posts' } })}</section>`;
}

/* ================= SCREEN 05 VIDEOS ================= */
const VideoCard = x => `<article class="vc" data-act="openPost" data-a="${x.id}">${VideoThumb(x)}<div class="bd"><b>${esc(x.title)}</b><span class="cap"><button class="link" data-act="openPage" data-a="${x.page}">${esc(pg(x.page).name)}</button> · ${fD(x.date)} · <span class="badge b-pri" style="padding:0 6px">${TYPE[x.type]}</span></span><div class="ms"><span>Views<strong>${x.views == null ? '—' : kf(x.views)}</strong></span><span>Reacts<strong>${kf(x.reactions)}</strong></span><span>Cmts<strong>${kf(x.comments)}</strong></span><span>Shares<strong>${kf(x.shares)}</strong></span></div></div></article>`;
export function scrVideos() {
  const L = postFilter('vi', true), wv = L.filter(x => x.views != null), views = wv.length ? sum(wv, x => x.views) : null, st = tst('videos', { sort: 'views', size: 12 });
  const cols = [{ l: '', h: x => Thumb(x, 72, 46, 1) }, { l: 'วิดีโอ', h: x => `<div class="msg">${esc(x.title)}</div>` }, { l: 'เพจ', k: 'page', v: x => pg(x.page).name, h: x => `<button class="link" data-act="openPage" data-a="${x.page}">${esc(pg(x.page).name)}</button>` }, { l: 'ประเภท', k: 'type', h: x => `<span class="badge b-pri">${TYPE[x.type]}</span>` },
    { l: 'ความยาว', k: 'duration', r: 1, h: x => (x.duration ? `${Math.floor(x.duration / 60)}:${String(x.duration % 60).padStart(2, '0')}` : '—') }, { l: 'วันที่', k: 'date', v: x => +x.date, h: x => `<span style="white-space:nowrap">${fD(x.date)}</span>` }, { l: 'Views', k: 'views', r: 1, h: x => MV(x.views, postViewsAv(x)) },
    { l: 'Reactions', k: 'reactions', r: 1, h: x => n0(x.reactions) }, { l: 'Comments', k: 'comments', r: 1, h: x => n0(x.comments) }, { l: 'Shares', k: 'shares', r: 1, h: x => n0(x.shares) }];
  let content;
  if (S.vMode === 'table') content = DataTable('videos', { cols, rows: L, def: { sort: 'views', size: 12 }, row: ['openPost', x => x.id], empty: { t: 'ไม่พบวิดีโอ', icon: 'video' } });
  else {
    const r = sortRows(L, cols, st), pages = Math.max(1, Math.ceil(r.length / st.size));
    if (st.page > pages) st.page = pages;
    const sl = r.slice((st.page - 1) * st.size, st.page * st.size);
    content = S.loading ? LoadingSkeleton(8) : sl.length ? `<div class="vgrid">${sl.map(VideoCard).join('')}</div>${Pagination('videos', r.length, st.page, st.size)}` : EmptyState({ t: 'ไม่พบวิดีโอ', d: 'ลองปรับตัวกรองหรือช่วงวันที่', icon: 'video' });
  }
  return `<div class="g k4">${KPIStatCard({ icon: 'video', label: 'Total Videos', value: n0(L.filter(x => x.type === 'video').length), cmp: 'วิดีโอ', tip: DEF.videos })}${KPIStatCard({ icon: 'play', label: 'Total Reels', value: n0(L.filter(x => x.type === 'reel').length), cmp: 'Reels' })}${KPIStatCard({ icon: 'eye', label: 'Total Views', value: views == null ? '—' : kf(views), cmp: `จาก ${wv.length} คลิปที่มียอดวิว`, tip: DEF.views })}${KPIStatCard({ icon: 'chart', label: 'Average Views', value: wv.length ? kf(views / wv.length) : '—', cmp: 'ต่อคลิป (เฉพาะที่มีข้อมูล)' })}</div>
  <section class="card"><div class="ch"><h2>วิดีโอ / Reels</h2><span class="cap">${n0(L.length)} คลิป</span><span class="sp"></span>${Seg('vMode', S.vMode, [['grid', 'Grid', 'grid'], ['table', 'Table', 'list']])}<button class="btn2" data-act="export" data-a="videos">${I('down', 16)}Export</button></div>
  <div style="margin-bottom:14px">${FilterBar(SearchInput('vi.q', 'ค้นหาวิดีโอ') + FilterDropdown('vi.page', 'เพจ', pageOpts()) + FilterDropdown('vi.type', 'ประเภทวิดีโอ', [['all', 'วิดีโอ + Reels'], ['video', 'วิดีโอ'], ['reel', 'Reels']]) + FilterDropdown('range', 'ช่วงวันที่', RANGE_OPTS) + sortSelect('videos', [['views', 'ยอดวิวมากสุด'], ['date', 'ล่าสุด'], ['reactions', 'Reactions มากสุด']]))}</div>${content}</section>`;
}

/* ================= SCREEN 06 ANALYTICS ================= */
export function scrAnalytics() {
  if (!D.pages.length) return Onboarding();
  const sel = D.pages.filter(p => S.anSel.has(p.id)), a = agg(sel), prev = agg(sel, 1), authSel = sel.filter(p => viewsAv(p) === 'AVAILABLE');
  const chips = `<div class="chips">${D.pages.map(p => `<button class="chip" data-act="anToggle" data-a="${p.id}" aria-pressed="${S.anSel.has(p.id)}"><i style="background:${p.color}"></i>${esc(p.name)}</button>`).join('')}<button class="chip" data-act="anAll">${S.anSel.size === D.pages.length ? 'ล้างการเลือก' : 'เลือกทั้งหมด'}</button></div>`;
  const kp = `<div class="g k4">${KPIStatCard({ icon: 'eye', label: 'Total Views', value: a.views == null ? '—' : kf(a.views), change: chg(a.views, prev.views), cmp: `${authSel.length} เพจ Authorized`, tip: DEF.views })}${KPIStatCard({ icon: 'heart', label: 'Engagement', value: kf(a.eng), change: chg(a.eng, prev.eng), cmp: cmpTxt(), tip: DEF.engagement })}${KPIStatCard({ icon: 'chart', label: 'Engagement Rate', value: pc(a.er), cmp: 'เฉพาะโพสต์ที่มียอดวิว', tip: DEF.er })}${KPIStatCard({ icon: 'users', label: 'Total Followers', value: kf(sum(sel, p => p.fol)), cmp: `${sel.length} เพจที่เลือก`, tip: DEF.followers })}</div>`;
  let body = '';
  const leg = ps => ps.map(p => `<span><i style="background:${p.color}"></i>${esc(p.name)}</span>`).join('');
  if (!sel.length) body = `<section class="card">${EmptyState({ t: 'ยังไม่ได้เลือกเพจ', d: 'เลือกอย่างน้อย 1 เพจเพื่อดูการวิเคราะห์', icon: 'chart' })}</section>`;
  else if (S.anTab === 'overview') body = `<div class="g g11">${ChartCard('Views Trend', chart('anv', { type: 'line', labels: dayLabels(), tipLabels: dayTips(), series: authSel.map(p => ({ name: p.name, color: p.color, values: series([p], (x, i) => x.daily[i].v) })), emptyMsg: 'เพจที่เลือกไม่มีข้อมูลยอดวิว (Public หรือขาดสิทธิ์)' }, 260), { sub: 'เฉพาะเพจ Authorized · Public ไม่แสดง (ไม่ใช่ศูนย์)', legend: leg(authSel) })}${ChartCard('Engagement Trend', chart('ane', { type: 'line', labels: dayLabels(), tipLabels: dayTips(), series: sel.map(p => ({ name: p.name, color: p.color, values: series([p], (x, i) => (i < x.failCut ? x.daily[i].e : null)) })) }, 260), { sub: 'นิยามเดียวกันทั้ง Authorized และ Public', legend: leg(sel) })}</div>`;
  else if (S.anTab === 'compare') {
    const M = S.anMetric, mv = p => { const x = agg([p]); return { engagement: x.eng, followers: p.fol, posts: x.posts, videos: x.videos, views: x.views }[M]; };
    const ML = { engagement: 'Engagement', followers: 'ผู้ติดตาม', posts: 'จำนวนโพสต์', videos: 'วิดีโอ / Reels', views: 'ยอดวิว' };
    const grpBars = src => {
      const ps = sel.filter(p => p.src === src);
      if (!ps.length) return '';
      const mx = Math.max(1, ...ps.map(p => mv(p) || 0));
      return `<div class="grp">${PageSourceBadge(src)}${src === 'PUBLIC' && M === 'views' ? '<span class="cap">ไม่รองรับยอดวิว</span>' : ''}</div>${ps.sort((a, b) => (mv(b) ?? -1) - (mv(a) ?? -1)).map(p => { const v = mv(p); return `<div class="hbar"><span class="pn">${PageAvatar(p, 22)}<b>${esc(p.name)}</b></span><span class="tr">${v == null ? '' : `<span class="fl" style="display:block;width:${(v / mx) * 100}%;background:${p.color}"></span>`}</span><span class="num">${MV(v, v == null ? (M === 'views' ? viewsAv(p) : 'UNAVAILABLE') : 'AVAILABLE', kf)}</span></div>`; }).join('')}`;
    };
    const lineSel = sel.filter(p => M !== 'views' || viewsAv(p) === 'AVAILABLE');
    const lineSeries = lineSel.map(p => ({ name: p.name, color: p.color, values: series([p], (x, i) => M === 'followers' ? x.fols[i] : M === 'views' ? x.daily[i].v : i >= x.failCut ? null : M === 'engagement' ? x.daily[i].e : M === 'posts' ? x.daily[i].n : D.posts.filter(q => q.page === x.id && q.day === i && isVid(q)).length) }));
    const cmpRows = src => sel.filter(p => p.src === src).map(p => ({ p, a: agg([p]), g: growth(p) }));
    const ccols = [{ l: 'เพจ', k: 'n', v: r => r.p.name, h: r => PageName(r.p) }, { l: 'ผู้รับผิดชอบ', k: 'emp', v: r => assigneeOf(r.p.id)?.name ?? null, h: r => AssigneeCell(r.p) }, { l: 'ประเภท', h: r => PageSourceBadge(r.p.src) }, { l: 'ผู้ติดตาม', k: 'f', r: 1, v: r => r.p.fol, h: r => n0(r.p.fol) }, { l: 'โพสต์', k: 'po', r: 1, v: r => r.a.posts, h: r => n0(r.a.posts) }, { l: 'วิดีโอ', k: 'vi', r: 1, v: r => r.a.videos, h: r => n0(r.a.videos) },
      { l: 'Views', k: 'vw', r: 1, v: r => r.a.views, h: r => MV(r.a.views, viewsAv(r.p)) }, { l: 'Engagement', k: 'en', r: 1, v: r => r.a.eng, h: r => n0(r.a.eng) }, { l: 'Growth', k: 'g', r: 1, v: r => r.g, h: r => (r.g == null ? '—' : `<span class="${r.g >= 0 ? 'up' : 'dn'}">${r.g >= 0 ? '+' : ''}${(r.g * 100).toFixed(1)}%</span>`) }];
    body = ChartCard('Page Comparison', S.anChart === 'bar' ? grpBars('AUTHORIZED') + grpBars('PUBLIC') : chart('anc', { type: 'line', labels: dayLabels(), tipLabels: dayTips(), series: lineSeries, zero: M !== 'followers' }, 300), { sub: `เปรียบเทียบ ${ML[M]} · แยกกลุ่ม Authorized และ Public`, legend: S.anChart === 'line' ? leg(lineSel) : '', actions: FilterDropdown('anMetric', 'Metric', Object.entries(ML)) + Seg('anChart', S.anChart, [['bar', 'Bar', 'chart'], ['line', 'Line', 'chart']]) }) +
      `<section class="card"><div class="ch"><h2>Comparison Table</h2><span class="sp"></span><button class="btn2" data-act="export" data-a="compare">${I('down', 16)}Export CSV</button></div>${['AUTHORIZED', 'PUBLIC'].map(s => (cmpRows(s).length ? `<div class="grp">${PageSourceBadge(s)}</div>` + DataTable('cmp' + s, { cols: ccols, rows: cmpRows(s), def: { sort: 'en' }, row: ['openPage', r => r.p.id] }) : '')).join('')}</section>`;
  } else {
    const vid = S.anTab === 'videos', ps = a.ps.filter(x => !vid || isVid(x)), byV = ps.filter(x => x.views != null).sort((x, y) => y.views - x.views).slice(0, 10), byE = ps.slice().sort((x, y) => y.eng - x.eng).slice(0, 10);
    const mx = Math.max(1, ...byV.map(x => x.views)), me = Math.max(1, ...byE.map(x => x.eng));
    const rk = (l, f, m, col) => (l.length ? l.map((x, i) => `<div class="hbar" style="cursor:pointer" data-act="openPost" data-a="${x.id}"><span class="pn"><span class="cap" style="width:18px">${i + 1}</span>${Thumb(x, 28, 28)}<b>${esc(x.title)}</b></span><span class="tr"><span class="fl" style="display:block;width:${(f(x) / m) * 100}%;background:${col}"></span></span><span class="num">${kf(f(x))}</span></div>`).join('') : EmptyState({ t: 'ไม่มีข้อมูล', icon: 'chart' }));
    body = `<div class="g g11">${ChartCard(vid ? 'Video Ranking: ยอดวิว' : 'Post Ranking: ยอดวิว', rk(byV, x => x.views, mx, '#6C4DFF'), { sub: 'เฉพาะเพจ Authorized ที่มีสิทธิ์ Insights' })}${ChartCard(vid ? 'Video Ranking: Engagement' : 'Post Ranking: Engagement', rk(byE, x => x.eng, me, '#A78BFA'), { sub: 'ทุกเพจที่เลือก (Authorized + Public)' })}</div>`;
  }
  return `${Tabs('anTab', S.anTab, [['overview', 'Overview'], ['compare', 'Page Comparison'], ['posts', 'Post Performance'], ['videos', 'Video Performance']])}<section class="card" style="padding:14px 16px"><div class="ch" style="margin-bottom:8px"><b>เลือกเพจที่จะวิเคราะห์</b><span class="cap">${sel.length}/${D.pages.length} เพจ</span></div>${chips}</section>${kp}${body}`;
}

/* ================= SCREEN 07 CALENDAR ================= */
export function scrCalendar() {
  const cur = S.calCur, evs = D.cal.filter(e => S.calPage === 'all' || e.page === S.calPage);
  const ev = e => `<button class="ev st-${e.status}" style="--c:${pg(e.page)?.color || '#999'}" data-act="calEdit" data-a="${e.id}" title="${esc((pg(e.page)?.name || '') + ' · ' + e.title + ' · ' + ST[e.status][0])}">${hm(e.date)} ${esc(e.title)}</button>`;
  const sps = D.sched.filter(x => (S.calPage === 'all' || x.page === S.calPage) && x.status !== 'CANCELLED');
  const evAny = e => (e.kind ? schedEvent(e) : ev(e));
  const dayEvs = d => [...evs, ...sps].filter(e => sameDay(e.date, d)).sort((a, b) => a.date - b.date);
  const today = new Date();
  let grid = '', label = '';
  if (S.calView === 'month') {
    label = TMF[cur.getMonth()] + ' ' + (cur.getFullYear() + 543);
    const first = new Date(cur.getFullYear(), cur.getMonth(), 1), start = new Date(first);
    start.setDate(1 - first.getDay());
    grid = `<div class="cal">${WD.map(w => `<div class="dh">${w}</div>`).join('')}${Array.from({ length: 42 }, (_, i) => { const d = new Date(start); d.setDate(start.getDate() + i); const E = dayEvs(d); return `<div class="dc ${d.getMonth() !== cur.getMonth() ? 'out' : ''} ${sameDay(d, today) ? 'today' : ''}"><span class="dnum">${d.getDate()}</span>${E.slice(0, 3).map(evAny).join('')}${E.length > 3 ? `<button class="more" data-act="calDay" data-a="${+d}">+${E.length - 3} รายการ</button>` : ''}</div>`; }).join('')}</div>`;
  } else if (S.calView === 'week') {
    const start = new Date(cur); start.setDate(cur.getDate() - cur.getDay());
    const end = new Date(start); end.setDate(start.getDate() + 6);
    label = `${fD(start)} – ${fDY(end)}`;
    const days = Array.from({ length: 7 }, (_, i) => { const d = new Date(start); d.setDate(start.getDate() + i); return d; });
    grid = `<div class="cal wk">${days.map((d, i) => `<div class="dh">${WD[i]} ${d.getDate()}</div>`).join('')}${days.map(d => `<div class="dc ${sameDay(d, today) ? 'today' : ''}">${dayEvs(d).map(evAny).join('')}</div>`).join('')}</div>`;
  } else {
    label = TMF[cur.getMonth()] + ' ' + (cur.getFullYear() + 543);
    const L = [...evs, ...sps].filter(e => e.date.getMonth() === cur.getMonth() && e.date.getFullYear() === cur.getFullYear()).sort((a, b) => a.date - b.date);
    grid = L.length ? `<div class="tbl-wrap"><table class="dt"><thead><tr><th>วันที่</th><th>เพจ</th><th>คอนเทนต์</th><th>ประเภท</th><th>สถานะ</th></tr></thead><tbody>${L.map(e => `<tr class="click" data-act="${e.kind ? 'schedOpen' : 'calEdit'}" data-a="${e.id}"><td style="white-space:nowrap">${WD[e.date.getDay()]} ${fD(e.date)} ${hm(e.date)}</td><td>${pg(e.page) ? PageName(pg(e.page)) : '—'}</td><td>${e.kind ? `${I('clock', 12)} ${esc(e.message || e.title || '—')}` : esc(e.title)}</td><td>${e.kind ? `<span class="badge b-pri">โพสต์ · ${KIND[e.kind]}</span>` : 'แผน · ' + TYPE[e.type]}</td><td>${StatusBadge(e.status)}</td></tr>`).join('')}</tbody></table></div>` : EmptyState({ t: 'ยังไม่มีคอนเทนต์ในเดือนนี้', icon: 'cal', cta: D.pages.length ? '<button class="btn" data-act="calAdd">เพิ่มคอนเทนต์</button>' : '' });
  }
  const inMonth = e => e.date.getMonth() === cur.getMonth() && e.date.getFullYear() === cur.getFullYear();
  const mE = [...evs.filter(inMonth), ...sps.filter(x => inMonth(x) && x.status !== 'FAILED')].map(e => (e.kind ? { ...e, type: e.kind === 'multi_image' ? 'image' : e.kind } : e));
  const up = [...evs, ...sps].filter(e => e.date >= new Date() && !['PUBLISHED', 'CANCELLED', 'FAILED'].includes(e.status)).sort((a, b) => a.date - b.date).slice(0, 6);
  const byPage = D.pages.map(p => [p, mE.filter(e => e.page === p.id).length]).filter(x => x[1]).sort((a, b) => b[1] - a[1]);
  const side = `<aside style="display:flex;flex-direction:column;gap:16px"><section class="card"><h3>สรุปเดือน${TMF[cur.getMonth()]}</h3><div class="mgrid" style="margin-top:12px"><div class="mbox"><span class="cap">โพสต์ทั้งหมด</span><b class="num">${mE.length}</b></div><div class="mbox"><span class="cap">วิดีโอ / Reels</span><b class="num">${mE.filter(isVid).length}</b></div></div><div class="grp">แยกตามเพจ</div>${byPage.map(([p, n]) => `<div class="hbar" style="grid-template-columns:minmax(0,1fr) auto"><span class="pn">${PageAvatar(p, 22)}<b>${esc(p.name)}</b></span><span class="num">${n}</span></div>`).join('') || '<span class="cap">ไม่มีข้อมูล</span>'}</section>
   <section class="card"><h3>กำหนดการใกล้ถึง</h3><div class="rank" style="margin-top:6px">${up.map(e => `<div class="row" data-act="${e.kind ? 'schedOpen' : 'calEdit'}" data-a="${e.id}">${pg(e.page) ? PageAvatar(pg(e.page), 28) : ''}<span style="min-width:0"><b style="font-weight:500;display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${e.kind ? I('clock', 12) + ' ' : ''}${esc(e.kind ? e.message || e.title || KIND[e.kind] : e.title)}</b><span class="cap">${WD[e.date.getDay()]} ${fD(e.date)} ${hm(e.date)} · ${e.kind ? 'โพสต์ ' + KIND[e.kind] : TYPE[e.type]}</span></span><span class="vals">${StatusBadge(e.status)}</span></div>`).join('') || '<span class="cap">ไม่มีกำหนดการ</span>'}</div></section></aside>`;
  return `<section class="card"><div class="ch"><button class="ib" data-act="calMove" data-a="-1" aria-label="ก่อนหน้า">${I('chevl')}</button><button class="ib" data-act="calMove" data-a="1" aria-label="ถัดไป">${I('chev')}</button><button class="btn2" data-act="calToday" style="height:34px">วันนี้</button><h2 style="margin-left:6px">${label}</h2><span class="sp"></span>${Seg('calView', S.calView, [['month', 'Month'], ['week', 'Week'], ['list', 'List']])}
   <span class="fdd"><select id="f-calpage" data-cal="page" aria-label="เลือกเพจ">${pageOpts().map(([v, l]) => `<option value="${esc(v)}" ${S.calPage === v ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></span><button class="btn2" data-act="calAdd" ${D.pages.length ? '' : 'disabled title="เพิ่มเพจก่อน"'}>${I('plus', 16)}เพิ่มแผนคอนเทนต์</button><button class="btn" data-act="compose">${I('edit', 16)}สร้างโพสต์</button></div>
   <div class="lg" style="margin-bottom:10px">${['PUBLISHED', 'SCHEDULED', 'DRAFT', 'MISSED'].map(s => StatusBadge(s)).join('')}<span class="cap">· แถบสีด้านซ้ายคือสีของเพจ · ${I('clock', 12)} = โพสต์ที่ส่งให้ Meta แล้ว · ไม่มีไอคอน = แผนคอนเทนต์</span></div>
   <div class="calw"><div>${grid}<div class="note">${I('alert', 14)}"เพิ่มแผนคอนเทนต์" เป็นการวางแผนเท่านั้น ไม่ได้โพสต์จริง · "สร้างโพสต์" จะส่งโพสต์ไปที่ Facebook ทันทีหรือตามเวลาที่ตั้ง</div></div>${side}</div></section>`;
}

/* ================= SCREEN 08 PAGE DETAIL ================= */
export function scrDetail(id) {
  const p = pg(id);
  if (!p) return `<section class="card">${EmptyState({ t: 'ไม่พบเพจนี้', d: 'เพจอาจถูกลบออกจากระบบแล้ว', icon: 'pages', cta: '<button class="btn" data-act="nav" data-a="pages">กลับไปหน้าจัดการเพจ</button>' })}</section>`;
  const a = agg([p]), pr = agg([p], 1), c = connOf(p), va = viewsAv(p);
  const head = `<section class="card"><div class="ch" style="margin:0">${PageAvatar(p, 64)}<div style="min-width:0"><h2 style="font-size:22px">${esc(p.name)}</h2><div class="chips" style="margin-top:6px;align-items:center">${PageSourceBadge(p.src)}${StatusBadge(p.syncing ? 'SYNCING' : p.status)}${p.demo ? '<span class="mock">Mock</span>' : ''}<span class="cap">Page ID ${esc(p.ext)} · ซิงก์ล่าสุด ${rel(p.lastSync)}</span></div><div class="chips" style="margin-top:8px;align-items:center"><span class="cap">ผู้รับผิดชอบ:</span>${AssigneeCell(p)}${curAsg(p.id) ? `<span class="cap">ตั้งแต่ ${fDY(new Date(curAsg(p.id).start + 'T00:00:00'))}</span>` : ''}</div></div><span class="sp"></span>
   ${fbLink(p.url || `https://www.facebook.com/${p.ext}`, 'เปิดเพจ Facebook')}<button class="btn2" data-act="refresh">${I('refresh', 16)}Refresh</button>${p.src === 'AUTHORIZED' ? `<button class="btn2" data-act="reconnectPage" data-a="${p.id}">${I('link', 16)}Reconnect</button><button class="btn2" data-act="compose" data-a="${p.id}" ${p.canPublish ? '' : 'disabled title="ยังไม่ได้ให้สิทธิ์โพสต์ กด Reconnect"'}>${I('edit', 16)}สร้างโพสต์</button>` : ''}<button class="btn" data-act="syncPage" data-a="${p.id}" ${p.syncing || p.status === 'DISCONNECTED' ? 'disabled' : ''}>${p.syncing ? '<span class="spin"></span> กำลังซิงก์' : I('refresh', 16) + ' Sync Now'}</button></div></section>`;
  const err = p.status === 'SYNC_FAILED' ? `<section class="card" style="border-color:var(--bad)">${ErrorState({ t: 'ซิงก์ข้อมูลไม่สำเร็จ', d: (p.error || 'Meta ปฏิเสธ Page Access Token') + ' · ข้อมูลหลังจากนั้นแสดงเป็นช่องว่าง ไม่ใช่ศูนย์', code: p.logs.find(l => l.code)?.code, retry: ['syncPage', p.id], reconnect: p.src === 'AUTHORIZED' ? p.id : null })}</section>`
    : p.status === 'DISCONNECTED' ? `<section class="card" style="border-color:var(--bad)">${ErrorState({ t: 'การเชื่อมต่อถูกตัด', d: 'ระบบหยุดดึงข้อมูลเพจนี้ ข้อมูลเดิมยังเก็บไว้', reconnect: p.id })}</section>`
    : p.error ? `<div class="banner warn">${I('alert')}<span><b>ซิงก์ล่าสุดมีปัญหา</b><br>${esc(p.error)}</span></div>` : '';
  const kp = `<div class="g k5">${KPIStatCard({ icon: 'users', label: 'Followers', value: kf(p.fol), change: growth(p), cmp: cmpTxt(), tip: DEF.followers })}${KPIStatCard({ icon: 'posts', label: 'Total Posts', value: n0(a.posts), change: chg(a.posts, pr.posts), cmp: cmpTxt() })}${KPIStatCard({ icon: 'video', label: 'Total Videos', value: n0(a.videos), change: chg(a.videos, pr.videos), cmp: `Reels ${a.reels}` })}${KPIStatCard({ icon: 'eye', label: 'Total Views', value: va === 'AVAILABLE' ? kf(a.views) : '—', change: va === 'AVAILABLE' ? chg(a.views, pr.views) : undefined, cmp: va === 'AVAILABLE' ? cmpTxt() : AV[va][0], tip: va === 'AVAILABLE' ? DEF.views : AV[va][2] })}${KPIStatCard({ icon: 'heart', label: 'Engagement', value: kf(a.eng), change: chg(a.eng, pr.eng), cmp: cmpTxt(), tip: DEF.engagement })}</div>`;
  const pSched = D.sched.filter(x => x.page === p.id).sort((a, b) => b.date - a.date);
  const tabs = Tabs('pdTab', S.pdTab, [['overview', 'Overview'], ['posts', 'Posts'], ['videos', 'Videos'], ...(p.src === 'AUTHORIZED' ? [['scheduled', 'โพสต์ตั้งเวลา', pSched.filter(x => ['SCHEDULED', 'PENDING', 'PROCESSING'].includes(x.status)).length || null]] : []), ['owner', 'ผู้รับผิดชอบ'], ['insights', 'Insights'], ['history', 'Connection History']]);
  let body = '';
  if (S.pdTab === 'overview') {
    const types = ['video', 'reel', 'image', 'link', 'text'].map(t => { const ps = a.ps.filter(x => x.type === t); return { t, n: ps.length, e: ps.length ? sum(ps, x => x.eng) / ps.length : 0 }; }), me = Math.max(1, ...types.map(x => x.e));
    body = `${PageStatsCard(p)}<div class="g g11">${ChartCard('Views Trend', va === 'AVAILABLE' ? chart('pdv', { type: 'line', labels: dayLabels(), tipLabels: dayTips(), series: [{ name: 'ยอดวิว', color: p.color, values: series([p], (x, i) => x.daily[i].v) }] }, 240) : EmptyState({ t: AV[va][0], d: AV[va][2], icon: 'lock' }))}${ChartCard('Engagement Trend', chart('pde', { type: 'bar', labels: dayLabels(), tipLabels: dayTips(), series: [{ name: 'Engagement', color: '#A78BFA', values: series([p], (x, i) => (i < x.failCut ? x.daily[i].e : null)) }] }, 240))}${ChartCard('Follower Trend', chart('pdf', { type: 'line', labels: dayLabels(), tipLabels: dayTips(), zero: false, series: [{ name: 'ผู้ติดตาม', color: '#3B82F6', values: series([p], (x, i) => x.fols[i]) }], emptyMsg: 'ระบบเริ่มเก็บผู้ติดตามรายวันหลังการซิงก์ครั้งแรก' }, 240))}${ChartCard('Content Performance', types.map(x => `<div class="hbar"><span>${TYPE[x.t]} <span class="cap">(${x.n})</span></span><span class="tr"><span class="fl" style="display:block;width:${(x.e / me) * 100}%;background:var(--pri)"></span></span><span class="num">${x.n ? kf(x.e) : '—'}</span></div>`).join('') + '<div class="note">Engagement เฉลี่ยต่อโพสต์ แยกตามประเภท</div>')}</div>`;
  }
  if (S.pdTab === 'posts') body = `<section class="card">${DataTable('pdposts', { cols: postCols().filter(c => c.l !== 'เพจ'), rows: a.ps, def: { sort: 'date' }, row: ['openPost', x => x.id], empty: { t: 'ยังไม่มีโพสต์ในช่วงนี้', icon: 'posts' } })}</section>`;
  if (S.pdTab === 'videos') { const vs = a.ps.filter(isVid).sort((x, y) => y.date - x.date); body = `<section class="card">${vs.length ? `<div class="vgrid">${vs.slice(0, 12).map(VideoCard).join('')}</div>${vs.length > 12 ? `<div class="note">แสดง 12 จาก ${vs.length} คลิป · <button class="link" data-act="pageVideos" data-a="${p.id}">ดูทั้งหมดในหน้าวิดีโอ</button></div>` : ''}` : EmptyState({ t: 'ยังไม่มีวิดีโอในช่วงนี้', icon: 'video' })}</section>`; }
  if (S.pdTab === 'scheduled') body = `<section class="card"><div class="ch"><div><h2>โพสต์ตั้งเวลาของเพจนี้</h2><span class="cap">ส่งให้ Meta แล้ว Meta จะเผยแพร่ให้เองตามเวลา</span></div><span class="sp"></span><button class="btn2" data-act="schedCheck">${I('refresh', 16)}ตรวจสอบสถานะ</button><button class="btn" data-act="compose" data-a="${p.id}" ${p.canPublish ? '' : 'disabled'}>${I('edit', 16)}สร้างโพสต์</button></div>
    ${p.canPublish ? '' : `<div class="banner warn" style="margin-bottom:12px">${I('lock')}<span><b>เพจนี้ยังไม่ได้ให้สิทธิ์โพสต์</b><br>ให้แอดมินของเพจกด Reconnect แล้วอนุญาตสิทธิ์ "จัดการโพสต์" (pages_manage_posts) ในหน้าของ Meta</span><span class="sp"></span><button class="btn2" data-act="reconnectPage" data-a="${p.id}">Reconnect</button></div>`}
    ${SchedTable(pSched, { showPage: false })}</section>`;
  if (S.pdTab === 'insights') {
    const fail = p.status === 'SYNC_FAILED';
    const rows = [['page_followers', 'จำนวนผู้ติดตามเพจ', 'AVAILABLE'], ['page_views', 'ยอดวิวรวมของเพจรายวัน', va], ['post_views', 'จำนวนครั้งที่โพสต์ถูกแสดง/เล่น', va], ['post_reactions', 'จำนวนรีแอคชัน', 'AVAILABLE'], ['post_comments', 'จำนวนคอมเมนต์', 'AVAILABLE'], ['post_shares', 'จำนวนการแชร์', 'AVAILABLE'], ['engagement', 'Reactions + Comments + Shares', 'AVAILABLE']].map(([m, d, s]) => [m, d, fail && s === 'AVAILABLE' ? 'SYNC_FAILED' : s]);
    body = `<section class="card"><div class="ch"><h2>Data Availability</h2><span class="cap">source_type: ${p.src}</span></div><div class="tbl-wrap"><table class="dt"><thead><tr><th>metric_name</th><th>metric_definition</th><th>availability_status</th><th>last_synced_at</th></tr></thead><tbody>${rows.map(([m, d, s]) => `<tr><td><code>${m}</code></td><td>${esc(d)}</td><td>${AvailBadge(s)}<div class="cap">${esc(AV[s][2])}</div></td><td style="white-space:nowrap">${s === 'AVAILABLE' || s === 'SYNC_FAILED' ? fDT(p.lastSync) : '—'}</td></tr>`).join('')}</tbody></table></div><div class="note">${I('alert', 14)}ข้อมูลที่ไม่มีสิทธิ์เข้าถึงจะไม่ถูกบันทึกเป็น 0 และไม่ถูกนำไปรวมกับเพจอื่น</div></section>`;
  }
  if (S.pdTab === 'owner') body = PageOwnerTab(p);
  if (S.pdTab === 'history') body = `<div class="g g21"><section class="card"><h2>Sync Log</h2>${p.logs.length ? `<div class="tbl-wrap" style="margin-top:10px"><table class="dt"><thead><tr><th>เวลา</th><th>Job</th><th>สถานะ</th><th>รายละเอียด</th><th class="r">รายการ</th></tr></thead><tbody>${p.logs.map(l => `<tr><td style="white-space:nowrap">${fDT(l.t)}</td><td><code>${esc(l.job)}</code></td><td>${StatusBadge(l.status)}</td><td>${esc(l.msg)}</td><td class="r num">${l.n}</td></tr>`).join('')}</tbody></table></div>` : EmptyState({ t: 'ยังไม่มีประวัติการซิงก์', icon: 'clock' })}</section>
   <section class="card"><h2>Connection Information</h2><dl class="kv" style="margin-top:12px"><dt>Connection Account</dt><dd>${c ? esc(c.name) : '— (เพจ Public ไม่มีบัญชีเชื่อมต่อ)'}</dd><dt>Permission Status</dt><dd>${p.src === 'PUBLIC' ? AvailBadge('NOT_SUPPORTED') : p.permMissing ? AvailBadge('PERMISSION_REQUIRED') : StatusBadge('SUCCESS')}</dd><dt>Token Status</dt><dd>${p.src === 'AUTHORIZED' ? StatusBadge(p.tokenStatus || 'REVOKED') + (p.tokenExp ? ` <span class="cap">${fDY(p.tokenExp)}</span>` : '') : '—'}</dd><dt>Last Sync</dt><dd>${fDT(p.lastSync)}</dd><dt>Sync Error</dt><dd>${p.error ? `<span style="color:var(--bad)">${esc(p.error)}</span>` : 'ไม่มี'}</dd></dl></section></div>`;
  return head + err + kp + tabs + body;
}

/* ================= MODALS & DRAWER ================= */
export function Modal() {
  const m = S.modal;
  if (!m) return '';
  let inner = '';
  if (m.kind === 'confirm') inner = `<h2>${esc(m.title)}</h2><p class="cap" style="font-size:14px">${esc(m.desc)}</p><div class="mact"><button class="btn2" data-act="closeModal">ยกเลิก</button><button class="btn ${m.danger ? 'btn-d' : ''}" data-act="confirmOk" ${m.busy ? 'disabled' : ''}>${m.busy ? '<span class="spin"></span>' : ''}${esc(m.ok)}</button></div>`;
  if (m.kind === 'addPublic') inner = `<h2>Add Public Page</h2><p class="cap" style="font-size:14px;margin:0">ติดตามข้อมูลสาธารณะของเพจที่คุณไม่ได้เป็นแอดมิน (ไม่มียอดวิวและ Insights)</p>
    <div class="fld"><label for="ap-in">Facebook URL หรือ Page ID</label><input id="ap-in" data-m="input" placeholder="https://www.facebook.com/ชื่อเพจ หรือ 1234567890" value="${esc(m.input)}"></div>${m.err ? `<div class="err">${I('alert', 16)}${esc(m.err)}</div>` : ''}
    ${m.preview ? `<div class="pick" style="cursor:default;margin-top:14px"><span class="pav" style="width:44px;height:44px;background:var(--info)">${esc(m.preview.name.charAt(0))}${m.preview.picture ? `<img src="${esc(m.preview.picture)}" alt="" referrerpolicy="no-referrer">` : ''}</span><span><b style="font-weight:500">${esc(m.preview.name)}</b><br><span class="cap">Page ID ${esc(m.preview.meta_page_id)}${m.preview.followers != null ? ` · ${kf(m.preview.followers)} ผู้ติดตาม` : ''}</span></span><span class="sp"></span>${PageSourceBadge('PUBLIC')}</div>` : ''}
    ${m.manual ? `<div class="banner warn" style="margin-top:14px">${I('alert')}<span>${esc(m.manualMsg)}</span></div><div class="fld"><label for="ap-name">ตั้งชื่อเพจ</label><input id="ap-name" data-m="name" value="${esc(m.name || '')}" placeholder="ชื่อที่จะแสดงในระบบ"></div><div class="fld"><label for="ap-id">Page ID (ตัวเลข) ถ้าทราบ</label><input id="ap-id" data-m="pid" value="${esc(m.pid || '')}" placeholder="${esc(m.slug || '')}"></div>` : ''}
    <div class="mact"><button class="btn2" data-act="closeModal">ยกเลิก</button>${m.preview || m.manual ? `<button class="btn" data-act="confirmPublic" ${m.busy ? 'disabled' : ''}>${m.busy ? '<span class="spin"></span>' : ''}ยืนยันเพิ่มเพจ</button>` : `<button class="btn" data-act="validatePublic" ${m.busy ? 'disabled' : ''}>${m.busy ? '<span class="spin"></span> กำลังตรวจสอบ' : 'ตรวจสอบ'}</button>`}</div>`;
  if (m.kind === 'invite') inner = `<h2>ลิงก์ให้เจ้าของเพจกดเชื่อมต่อ</h2><p class="cap" style="font-size:14px;margin:0">ส่งลิงก์นี้ให้เจ้าของเพจ (เช่น พนักงาน) เขากดแล้วล็อกอิน Facebook ของตัวเองเพื่อเลือกเพจที่จะเชื่อม ไม่ต้องมีบัญชีเว็บนี้ · ลิงก์ใช้ได้ถึง ${m.expires ? fDT(new Date(m.expires)) : '7 วัน'}</p>
    ${m.url ? `<div class="linkbox"><input id="inv-url" readonly value="${esc(m.url)}"><button class="btn" data-act="copyInvite">${I('copy', 16)}คัดลอก</button></div>` : LoadingSkeleton(2)}
    <div class="note">${I('shield', 14)}ใครได้ลิงก์นี้ไปก็เชื่อมเพจเข้าระบบได้ ส่งเฉพาะคนที่ต้องการ</div>
    <div class="banner warn" style="margin-top:12px">${I('alert')}<span><b>ก่อนส่งลิงก์ (ช่วงที่แอป Meta ยังไม่ผ่าน App Review)</b><br>ต้องเพิ่มบัญชี Facebook ของเจ้าของเพจเป็น <b>Tester</b> ในแอป Meta (App roles → Roles) และให้เขากดยอมรับที่ developers.facebook.com/requests ก่อน ไม่เช่นนั้น Facebook จะขึ้นหน้า "App not active"</span></div><div class="mact"><button class="btn2" data-act="closeModal">ปิด</button></div>`;
  if (m.kind === 'cal') {
    const e = m.ev;
    inner = `<h2>${m.isNew ? 'เพิ่มคอนเทนต์' : 'รายละเอียดคอนเทนต์'}</h2><div class="fld"><label for="ce-page">เพจ</label><select id="ce-page" data-m="page">${D.pages.map(p => `<option value="${p.id}" ${e.page === p.id ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select></div><div class="fld"><label for="ce-title">หัวข้อคอนเทนต์</label><input id="ce-title" data-m="title" value="${esc(e.title)}" placeholder="เช่น คลิปสูตรอาหารใหม่"></div>
    <div class="g g11" style="gap:12px"><div class="fld"><label for="ce-type">ประเภท</label><select id="ce-type" data-m="type">${Object.entries(TYPE).map(([v, l]) => `<option value="${v}" ${e.type === v ? 'selected' : ''}>${l}</option>`).join('')}</select></div><div class="fld"><label for="ce-status">สถานะ</label><select id="ce-status" data-m="status">${['DRAFT', 'SCHEDULED', 'PUBLISHED', 'MISSED'].map(s => `<option value="${s}" ${e.status === s ? 'selected' : ''}>${ST[s][0]}</option>`).join('')}</select></div><div class="fld"><label for="ce-date">วันที่</label><input id="ce-date" type="date" data-m="d" value="${e.d}"></div><div class="fld"><label for="ce-time">เวลา</label><input id="ce-time" type="time" data-m="tm" value="${e.tm}"></div></div>
    <div class="fld"><label for="ce-note">หมายเหตุ</label><input id="ce-note" data-m="note" value="${esc(e.note || '')}"></div>
    ${m.err ? `<div class="err">${I('alert', 16)}${esc(m.err)}</div>` : ''}<div class="mact">${m.isNew ? '' : `<button class="btn2" style="color:var(--bad);border-color:var(--bad);margin-right:auto" data-act="calDelete">${I('trash', 16)}ลบ</button>`}<button class="btn2" data-act="closeModal">ยกเลิก</button><button class="btn" data-act="calSave" ${m.busy ? 'disabled' : ''}>${m.busy ? '<span class="spin"></span>' : ''}บันทึก</button></div>`;
  }
  if (m.kind === 'day') { const d = new Date(m.d), E = D.cal.filter(e => sameDay(e.date, d) && (S.calPage === 'all' || e.page === S.calPage)).sort((a, b) => a.date - b.date); inner = `<h2>${WD[d.getDay()]} ${fDY(d)}</h2>${E.map(e => `<button class="ev st-${e.status}" style="--c:${pg(e.page)?.color || '#999'};font-size:14px;padding:8px 10px;margin-top:6px" data-act="calEdit" data-a="${e.id}">${hm(e.date)} · ${esc(pg(e.page)?.name || '')} · ${esc(e.title)}</button>`).join('')}<div class="mact"><button class="btn2" data-act="closeModal">ปิด</button></div>`; }
  if (m.kind === 'compose') inner = Composer(m);
  if (m.kind === 'assign') inner = AssignModal(m);
  if (m.kind === 'emp') inner = EmpModal(m);
  if (m.kind === 'sched') inner = SchedDetail(m);
  if (m.kind === 'info') inner = `<h2>${esc(m.title)}</h2><p style="font-size:14px;white-space:pre-line">${esc(m.desc)}</p><div class="mact">${m.link ? `<a class="btn2" href="${esc(m.link)}" target="_blank" rel="noopener" style="text-decoration:none">${I('ext', 16)}เปิดหน้า Meta</a>` : ''}<button class="btn" data-act="closeModal">ตกลง</button></div>`;
  return `<div class="ov" data-act="ovClose"><div class="modal ${m.kind === 'compose' && !m.results ? 'wide' : ''}" role="dialog" aria-modal="true">${inner}</div></div>`;
}

export function Drawer() {
  const d = S.drawer;
  if (!d) return '';
  const x = D.posts.find(q => q.id === d.id);
  if (!x) return '';
  const p = pg(x.page), va = postViewsAv(x), pva = viewsAv(p);
  const hist = d.hist || [], useViews = pva === 'AVAILABLE' && hist.some(h => h.views != null);
  return `<div class="dscrim" data-act="closeDrawer"></div><aside class="drawer" role="dialog" aria-label="รายละเอียดโพสต์"><div class="ch" style="margin:0"><h2>รายละเอียดโพสต์</h2><span class="sp"></span><button class="ib" data-act="closeDrawer" aria-label="ปิด">${I('x')}</button></div>
  <div style="border:1px solid var(--line);border-radius:14px;overflow:hidden"><div style="display:flex;gap:10px;align-items:center;padding:12px">${PageAvatar(p, 36)}<span><b>${esc(p.name)}</b><br><span class="cap">${fDT(x.date)} · ${TYPE[x.type]}</span></span></div><p style="margin:0;padding:0 12px 12px;white-space:pre-line;max-height:160px;overflow:auto">${esc(x.msg)}</p>${Thumb(x, 0, 0, 1, true)}</div>
  ${fbLink(x.link, 'เปิดโพสต์ต้นฉบับบน Facebook')}
  <div class="mgrid">${[['Views', MV(x.views, va)], ['Reactions', n0(x.reactions)], ['Comments', n0(x.comments)], ['Shares', n0(x.shares)], ['Engagement', n0(x.eng)], ['Engagement Rate', MV(x.er, va, pc)]].map(([l, v]) => `<div class="mbox"><span class="cap">${l}</span><b class="num">${v}</b></div>`).join('')}</div>
  <div><h3>${useViews ? 'Historical Views' : 'Historical Engagement'}</h3><span class="cap">สแนปช็อตรายวันที่ระบบเก็บไว้${useViews ? '' : pva !== 'AVAILABLE' ? ' · ยอดวิว: ' + AV[pva][0] : ''}</span>
  ${d.loading ? LoadingSkeleton(3) : hist.length ? chart('post', { type: 'line', labels: hist.map(h => fD(new Date(h.date + 'T00:00:00'))), series: [{ name: useViews ? 'Views' : 'Engagement', color: '#6C4DFF', values: hist.map(h => (useViews ? h.views : h.eng)) }] }, 180) : EmptyState({ t: 'ยังไม่มีประวัติ', d: 'ระบบจะเก็บสแนปช็อตทุกวันหลังจากนี้', icon: 'chart' })}</div>
  <div><h3>Data Availability</h3><dl class="kv" style="margin-top:8px"><dt>source_type</dt><dd>${PageSourceBadge(p.src)}</dd><dt>views</dt><dd>${AvailBadge(va)}</dd><dt>reactions / comments / shares</dt><dd>${AvailBadge(x.reactions == null ? 'UNAVAILABLE' : 'AVAILABLE')}</dd><dt>collected_at</dt><dd>${fDT(x.collected)}</dd><dt>Last Updated</dt><dd>${rel(p.lastSync)}</dd></dl></div></aside>`;
}
