// App shell: data loading, rendering, routing and every button action.
import { esc, isVid, downloadCsv, hm } from './util.js';
import { api, ApiError } from './api.js';
import { S, D, ingest, pg, connOf, viewsAv, agg, growth } from './state.js';
import { tst, sortRows, toast, ErrorState } from './components.js';
import { resetCharts, drawCharts } from './charts.js';
import { AppSidebar, AppHeader, scrLogin, scrDashboard, scrConnection, scrPages, scrPosts, scrVideos, scrAnalytics, scrCalendar, scrDetail, Modal, Drawer, postFilter, postCols } from './screens.js';

const root = document.getElementById('root');
const SCREENS = { dashboard: scrDashboard, connection: scrConnection, pages: scrPages, posts: scrPosts, videos: scrVideos, analytics: scrAnalytics, calendar: scrCalendar };

/* ---------- render ---------- */
function render() {
  resetCharts();
  const ae = document.activeElement, fid = ae?.id, s0 = ae?.selectionStart, s1 = ae?.selectionEnd;
  if (S.auth === null) { root.innerHTML = '<div class="boot"><span class="spin"></span></div>'; return; }
  if (!S.auth) { root.innerHTML = scrLogin(); return; }
  let main;
  try {
    if (S.loadErr && !D.pages.length) main = `<section class="card">${ErrorState({ t: 'โหลดข้อมูลไม่สำเร็จ', d: S.loadErr, retry: ['refresh', ''] })}</section>`;
    else main = S.route.startsWith('page-') ? scrDetail(S.route.slice(5)) : (SCREENS[S.route] || scrDashboard)();
  } catch (err) {
    console.error(err);
    main = `<section class="card">${ErrorState({ t: 'เกิดข้อผิดพลาดในการแสดงผล', d: String(err.message || err), retry: ['refresh', ''] })}</section>`;
  }
  root.innerHTML = `<div class="app ${S.navOpen ? 'nav-open' : ''}">${AppSidebar()}<div class="scrim" data-act="toggleNav"></div><div class="col">${AppHeader()}<main class="main" id="main">${main}</main></div></div>${Modal()}${Drawer()}`;
  if (fid) { const el = document.getElementById(fid); if (el) { el.focus({ preventScroll: true }); try { if (s0 != null) el.setSelectionRange(s0, s1); } catch { /* not a text input */ } } }
  drawCharts();
}

/* ---------- data ---------- */
async function load({ quiet } = {}) {
  if (!quiet) { S.loading = true; render(); }
  try {
    ingest(await api('/api/bootstrap'));
    S.loadErr = null;
  } catch (e) {
    if (e.status === 401) { S.auth = false; S.loading = false; render(); return false; }
    S.loadErr = e.message;
    toast(e.message, 'error');
  }
  S.loading = false;
  render();
  return true;
}
async function boot() {
  render();
  try { await api('/api/auth/session'); S.auth = true; } catch { S.auth = false; }
  routeFromHash(true);
  if (S.auth) await load();
  else render();
}

/* ---------- routing (#route?query) ---------- */
function routeFromHash(initial) {
  const raw = location.hash.slice(1), [r, qs] = raw.split('?');
  const ok = Object.prototype.hasOwnProperty.call(SCREENS, r) || r.startsWith('page-');
  S.route = ok ? r : 'dashboard';
  S.query = Object.fromEntries(new URLSearchParams(qs || ''));
  if (S.route === 'connection' && (S.query.pending || S.query.error)) handleOAuthReturn();
  if (!initial) render();
}
function nav(r) {
  S.navOpen = false; S.pop = null; S.sheet = false; S.drawer = null;
  if (location.hash.slice(1) !== r) location.hash = r; else { S.route = r; render(); }
  window.scrollTo(0, 0);
}
async function handleOAuthReturn() {
  const { pending, error, refreshed } = S.query;
  history.replaceState(null, '', '#connection');
  if (error) { S.wiz = { step: 1, err: error }; return; }
  S.wiz = { step: 2, pending, loading: true, sel: new Set(), q: '', refreshed: +refreshed || 0 };
  render();
  try {
    const r = await api(`/api/meta/pending/${encodeURIComponent(pending)}`);
    Object.assign(S.wiz, { loading: false, list: r.pages, missingScopes: r.missingScopes });
    r.pages.filter(p => !p.exists).forEach(p => S.wiz.sel.add(p.id));
    if (S.wiz.refreshed) load({ quiet: true });
  } catch (e) { S.wiz = { step: 1, err: e.message }; }
  render();
}

/* ---------- helpers ---------- */
const confirmDialog = (title, desc, ok, fn, danger = true) => { S.modal = { kind: 'confirm', title, desc, ok, fn, danger }; render(); };
async function syncOne(p, { silent } = {}) {
  if (!p || p.syncing) return null;
  p.syncing = true; render();
  if (!silent) toast(`เริ่มซิงก์ ${p.name}`);
  let r;
  try { r = await api(`/api/pages/${p.id}/sync`, { method: 'POST' }); }
  catch (e) { r = { ok: false, message: e.message }; }
  p.syncing = false;
  if (!silent) toast(r.ok ? `ซิงก์ ${p.name} สำเร็จ${r.items ? ` (${r.items} โพสต์)` : ''}` : `ซิงก์ ${p.name} ไม่สำเร็จ: ${r.message}`, r.ok ? 'success' : 'error');
  return r;
}
const toLocalInput = d => ({ d: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`, tm: hm(d) });
async function copyText(text, inputId) {
  try { await navigator.clipboard.writeText(text); toast('คัดลอกแล้ว', 'success'); }
  catch { const el = document.getElementById(inputId); el?.select(); toast('เลือกข้อความแล้ว กด Ctrl/Cmd+C เพื่อคัดลอก'); }
}

/* ---------- actions ---------- */
const A = {
  nav: a => nav(a), toggleNav: () => { S.navOpen = !S.navOpen; render(); }, pop: a => { S.pop = S.pop === a ? null : a; render(); }, sheet: () => { S.sheet = !S.sheet; render(); },
  refresh: async () => { S.pop = null; if (await load()) toast('อัปเดตข้อมูลล่าสุดแล้ว', 'success'); },
  logout: async () => { await api('/api/auth/logout', { method: 'POST' }).catch(() => {}); S.auth = false; S.pop = null; S.loginErr = ''; render(); },
  forgot: () => { S.modal = { kind: 'info', title: 'ลืมรหัสผ่าน', desc: 'ติดต่อผู้ดูแลระบบเพื่อตั้งรหัสผ่านใหม่ (ผู้ดูแลใช้คำสั่ง npm run user:password)' }; render(); },
  dashMetric: a => { S.dashMetric = a; render(); }, dashPage: a => { S.dashPage = a; render(); },
  covGo: a => { const [tab, st] = a.split('|'); S.pmTab = tab; S.f['pm.st'] = st || 'all'; nav('pages'); },
  sort: a => { const [id, k] = a.split('|'), st = tst(id); if (st.sort === k) st.dir *= -1; else { st.sort = k; st.dir = -1; } st.page = 1; render(); },
  pg: a => { const [id, n] = a.split('|'); tst(id).page = +n; render(); },
  pmTab: a => { S.pmTab = a; tst('pages').page = 1; render(); },
  openPage: a => { S.pdTab = 'overview'; nav('page-' + a); },
  openPost: async a => {
    S.pop = null; S.drawer = { id: a, loading: true, hist: [] }; render();
    try {
      const { metrics } = await api(`/api/posts/${a}/metrics`);
      const by = {};
      for (const m of metrics) { const r = by[m.date] || (by[m.date] = { date: m.date, views: null, eng: 0 }); if (m.metric_name === 'views') r.views = m.value; else r.eng += m.value || 0; }
      if (S.drawer?.id === a) S.drawer = { id: a, loading: false, hist: Object.values(by).sort((x, y) => x.date.localeCompare(y.date)) };
    } catch (e) { if (S.drawer?.id === a) S.drawer = { id: a, loading: false, hist: [] }; toast(e.message, 'error'); }
    render();
  },
  closeDrawer: () => { S.drawer = null; render(); },
  syncPage: async a => { const r = await syncOne(pg(a)); if (r) await load({ quiet: true }); },
  reconnectPage: a => { const p = pg(a); confirmDialog('Reconnect ' + p.name, 'ระบบจะพาไปหน้าอนุญาตของ Meta ให้แอดมินของเพจนี้ล็อกอินและกดยืนยัน เพื่อรับ Token ใหม่ ข้อมูลเดิมจะไม่หาย', 'ไปที่ Meta', () => { location.href = '/api/meta/connect'; }, false); },
  removePage: a => {
    const p = pg(a);
    confirmDialog('ลบเพจ ' + p.name + '?', 'ข้อมูลโพสต์ เมตริกย้อนหลัง และ Token ของเพจนี้จะถูกลบออกจากระบบ ย้อนกลับไม่ได้ (ไม่มีผลกับเพจบน Facebook)', 'ลบเพจ', async () => {
      await api(`/api/pages/${p.id}`, { method: 'DELETE' });
      toast('ลบเพจ ' + p.name + ' แล้ว', 'success');
      if (S.dashPage === p.id) S.dashPage = 'all';
      if (S.route === 'page-' + p.id) nav('pages');
      await load({ quiet: true });
    });
  },
  confirmOk: async () => {
    const m = S.modal; m.busy = true; render();
    try { await m.fn(); if (S.modal === m) S.modal = null; } catch (e) { toast(e.message, 'error'); if (S.modal === m) m.busy = false; }
    render();
  },
  closeModal: () => { S.modal = null; render(); },
  ovClose: (a, el, e) => { if (e.target === el) { S.modal = null; render(); } },
  addPublic: () => { S.pop = null; S.modal = { kind: 'addPublic', input: '' }; render(); setTimeout(() => document.getElementById('ap-in')?.focus(), 0); },
  addAuth: () => { S.pop = null; S.wiz = { step: 1 }; nav('connection'); },
  validatePublic: async () => {
    const m = S.modal; m.err = ''; m.busy = true; render();
    try {
      const r = await api('/api/pages/public/validate', { method: 'POST', body: { input: m.input } });
      if (r.ok) m.preview = r.preview; else Object.assign(m, { manual: true, manualMsg: r.message, slug: r.slug, pid: /^\d+$/.test(r.slug) ? r.slug : '', name: /^\d+$/.test(r.slug) ? '' : r.slug });
    } catch (e) { m.err = e.message; }
    m.busy = false; render();
  },
  confirmPublic: async () => {
    const m = S.modal;
    const body = m.preview ? m.preview : { meta_page_id: (m.pid || m.slug || '').trim(), name: (m.name || '').trim(), link: `https://www.facebook.com/${m.slug}` };
    if (!body.name) { m.err = 'กรุณาตั้งชื่อเพจ'; render(); return; }
    m.busy = true; render();
    try {
      const { page } = await api('/api/pages/public', { method: 'POST', body });
      S.modal = null; toast('เพิ่มเพจสาธารณะ ' + page.name + ' แล้ว', 'success');
      await load({ quiet: true });
      if (m.preview) { const p = pg(page.id); if (p) { await syncOne(p, { silent: true }); await load({ quiet: true }); } }
    } catch (e) { m.err = e.message; m.busy = false; render(); }
  },
  export: a => {
    const stamp = new Date().toISOString().slice(0, 10);
    if (a === 'posts' || a === 'videos') {
      const L = sortRows(postFilter(a === 'posts' ? 'po' : 'vi', a === 'videos'), postCols(), tst(a));
      downloadCsv(`${a}-${stamp}.csv`, ['post_id', 'page', 'source_type', 'type', 'published_at', 'message', 'views', 'views_availability', 'reactions', 'comments', 'shares', 'engagement_rate', 'url'],
        L.map(x => { const p = pg(x.page); return [x.ext, p.name, p.src, x.type, x.date.toISOString(), x.msg, x.views ?? '', x.views != null ? 'AVAILABLE' : viewsAv(p) !== 'AVAILABLE' ? viewsAv(p) : x.viewsAv, x.reactions ?? '', x.comments ?? '', x.shares ?? '', x.er == null ? '' : x.er.toFixed(4), x.link || ''] }));
    } else {
      downloadCsv(`page-comparison-${stamp}.csv`, ['page', 'source_type', 'followers', 'posts', 'videos', 'views', 'views_availability', 'engagement', 'follower_growth'],
        D.pages.filter(p => S.anSel.has(p.id)).map(p => { const x = agg([p]), g = growth(p); return [p.name, p.src, p.fol ?? '', x.posts, x.videos, x.views ?? '', viewsAv(p), x.eng, g == null ? '' : g.toFixed(4)]; }));
    }
    toast('ดาวน์โหลดไฟล์ CSV แล้ว', 'success');
  },
  vMode: a => { S.vMode = a; render(); },
  anTab: a => { S.anTab = a; render(); }, anToggle: a => { S.anSel.has(a) ? S.anSel.delete(a) : S.anSel.add(a); render(); },
  anAll: () => { S.anSel = S.anSel.size === D.pages.length ? new Set() : new Set(D.pages.map(p => p.id)); render(); }, anChart: a => { S.anChart = a; render(); },
  pdTab: a => { S.pdTab = a; render(); }, pageVideos: a => { S.f['vi.page'] = a; nav('videos'); },
  /* connection wizard */
  wizConnect: () => { location.href = '/api/meta/connect'; },
  wizToggle: a => { const s = S.wiz.sel; s.has(a) ? s.delete(a) : s.add(a); render(); },
  wizAll: () => { const sel = S.wiz.list.filter(a => !a.exists), s = S.wiz.sel; if (sel.every(a => s.has(a.id))) s.clear(); else sel.forEach(a => s.add(a.id)); render(); },
  wizBack: () => { S.wiz.step--; S.wiz.err = null; render(); },
  wizNext: () => { S.wiz.step++; S.wiz.err = null; render(); },
  wizReset: () => { S.wiz = { step: 1 }; render(); },
  wizSave: async () => {
    const w = S.wiz; w.busy = true; w.err = null; render();
    try {
      const { pages } = await api('/api/meta/select-pages', { method: 'POST', body: { pending: w.pending, pageIds: [...w.sel] } });
      Object.assign(w, { step: 4, busy: false, total: pages.length, done: 0, items: 0, failed: [] });
      render();
      for (const p of pages) {
        try { const r = await api('/api/sync/run', { method: 'POST', body: { pageId: p.id } }); if (r.ok) w.items += r.items || 0; else w.failed.push(`${p.name}: ${r.message}`); }
        catch (e) { w.failed.push(`${p.name}: ${e.message}`); }
        w.done++; if (S.route === 'connection') render();
      }
      await load({ quiet: true });
      toast(`เชื่อมต่อ ${pages.length} เพจสำเร็จ`, 'success');
    } catch (e) { w.busy = false; w.err = e.message; render(); }
  },
  makeInvite: async () => {
    S.modal = { kind: 'invite' }; render();
    try { const r = await api('/api/meta/invites', { method: 'POST', body: { days: 7 } }); if (S.modal?.kind === 'invite') Object.assign(S.modal, { url: r.url.startsWith('http') ? r.url : location.origin + r.url, expires: r.expires_at }); }
    catch (e) { S.modal = null; toast(e.message, 'error'); }
    render();
  },
  copyInvite: () => copyText(S.modal.url, 'inv-url'),
  connSync: async a => { const ps = D.pages.filter(p => p.conn === a && p.status !== 'DISCONNECTED'); for (const p of ps) await syncOne(p); await load({ quiet: true }); },
  connReconnect: a => { const c = D.conns.find(x => x.id === a); confirmDialog('Reconnect ' + c.name, 'ระบบจะพาไปหน้าอนุญาตของ Meta ให้เจ้าของบัญชีนี้ล็อกอินและยืนยัน เพื่อต่ออายุ Token ของทุกเพจภายใต้บัญชี', 'ไปที่ Meta', () => { location.href = '/api/meta/connect'; }, false); },
  connDisconnect: a => {
    const c = D.conns.find(x => x.id === a);
    confirmDialog('ตัดการเชื่อมต่อ ' + c.name + '?', 'Token จะถูกลบออกจากระบบ และระบบหยุดดึงข้อมูลเพจภายใต้บัญชีนี้ ข้อมูลย้อนหลังยังคงอยู่', 'Disconnect', async () => {
      await api(`/api/meta/connections/${a}/disconnect`, { method: 'POST' });
      toast('ตัดการเชื่อมต่อแล้ว', 'success');
      await load({ quiet: true });
    });
  },
  /* calendar */
  calView: a => { S.calView = a; render(); },
  calMove: a => { const c = new Date(S.calCur); if (S.calView === 'week') c.setDate(c.getDate() + 7 * a); else c.setMonth(c.getMonth() + +a, 1); S.calCur = c; render(); },
  calToday: () => { S.calCur = new Date(); render(); },
  calDay: a => { S.modal = { kind: 'day', d: +a }; render(); },
  calEdit: a => { const e = D.cal.find(x => x.id === a); S.modal = { kind: 'cal', isNew: false, id: a, ev: { ...e, ...toLocalInput(e.date) } }; render(); },
  calAdd: () => {
    if (!D.pages.length) return;
    const d = new Date(S.calCur); if (d < new Date()) d.setTime(Date.now()); d.setHours(18, 0, 0, 0);
    S.modal = { kind: 'cal', isNew: true, ev: { page: S.calPage !== 'all' ? S.calPage : D.pages[0].id, title: '', type: 'reel', status: 'DRAFT', note: '', ...toLocalInput(d) } };
    render(); setTimeout(() => document.getElementById('ce-title')?.focus(), 0);
  },
  calSave: async () => {
    const m = S.modal, e = m.ev;
    if (!e.title.trim()) { m.err = 'กรุณาใส่หัวข้อคอนเทนต์'; render(); return; }
    if (!e.d) { m.err = 'กรุณาเลือกวันที่'; render(); return; }
    const [y, mo, da] = e.d.split('-').map(Number), [h, mi] = (e.tm || '09:00').split(':').map(Number), date = new Date(y, mo - 1, da, h, mi);
    const body = { page_id: e.page, title: e.title.trim(), content_type: e.type, status: e.status, scheduled_at: date.toISOString(), notes: e.note || null };
    m.busy = true; render();
    try {
      await api(m.isNew ? '/api/calendar' : `/api/calendar/${m.id}`, { method: m.isNew ? 'POST' : 'PUT', body });
      S.modal = null; S.calCur = date; toast(m.isNew ? 'เพิ่มคอนเทนต์ในปฏิทินแล้ว' : 'บันทึกการแก้ไขแล้ว', 'success');
      await load({ quiet: true });
    } catch (err) { m.busy = false; m.err = err.message; render(); }
  },
  calDelete: () => {
    const id = S.modal.id, e = D.cal.find(x => x.id === id);
    confirmDialog('ลบคอนเทนต์นี้?', `"${e.title}" จะถูกลบออกจากปฏิทิน (ไม่มีผลกับ Facebook)`, 'ลบ', async () => {
      await api(`/api/calendar/${id}`, { method: 'DELETE' });
      toast('ลบคอนเทนต์แล้ว', 'success');
      await load({ quiet: true });
    });
  },
};

/* ---------- events ---------- */
document.addEventListener('click', e => {
  const el = e.target.closest('[data-act]');
  if (!el) { if (S.pop && !e.target.closest('.pop')) { S.pop = null; render(); } return; }
  const fn = A[el.dataset.act];
  if (!fn) return;
  if (el.tagName !== 'A') e.preventDefault();
  if (S.pop && el.dataset.act !== 'pop' && !el.closest('.pop')) S.pop = null;
  Promise.resolve(fn(el.dataset.a, el, e)).catch(err => { console.error(err); toast(err instanceof ApiError ? err.message : 'เกิดข้อผิดพลาด', 'error'); });
});
document.addEventListener('input', e => {
  const el = e.target;
  if (el.dataset.f) { const k = el.dataset.f; if (k === 'range') S.range = +el.value; else S.f[k] = el.value; Object.values(S.t).forEach(t => (t.page = 1)); render(); }
  else if (el.dataset.sort) { const st = tst(el.dataset.sort); st.sort = el.value; st.dir = -1; st.page = 1; render(); }
  else if (el.dataset.cal) { S.calPage = el.value; render(); }
  else if (el.dataset.w) { S.wiz[el.dataset.w] = el.value; render(); }
  else if (el.dataset.m && S.modal) {
    const m = S.modal;
    if (m.kind === 'cal') m.ev[el.dataset.m] = el.value;
    else { m[el.dataset.m] = el.value; if (el.dataset.m === 'input' && (m.preview || m.manual || m.err)) { m.preview = null; m.manual = false; m.err = ''; render(); } }
  }
});
document.addEventListener('submit', async e => {
  if (e.target.id !== 'loginForm') return;
  e.preventDefault();
  const email = document.getElementById('lg-email').value.trim(), password = document.getElementById('lg-pass').value, remember = document.getElementById('lg-rem').checked;
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { S.loginErr = 'รูปแบบอีเมลไม่ถูกต้อง'; render(); return; }
  if (!password) { S.loginErr = 'กรุณากรอกรหัสผ่าน'; render(); return; }
  S.loginBusy = true; S.loginErr = ''; render();
  try {
    await api('/api/auth/login', { method: 'POST', body: { email, password, remember } });
    S.auth = true; S.loginBusy = false;
    if (!location.hash) location.hash = 'dashboard';
    routeFromHash(true);
    await load();
    toast('เข้าสู่ระบบสำเร็จ', 'success');
  } catch (err) { S.loginBusy = false; S.loginErr = err.message; render(); document.getElementById('lg-email').value = email; }
});
document.addEventListener('keydown', e => {
  if (e.key !== 'Escape') return;
  if (S.modal) S.modal = null; else if (S.drawer) S.drawer = null; else if (S.pop) S.pop = null; else if (S.sheet) S.sheet = false; else return;
  render();
});
window.addEventListener('hashchange', () => routeFromHash(false));
let rz;
new ResizeObserver(() => { clearTimeout(rz); rz = setTimeout(drawCharts, 60); }).observe(root);
// Keep data fresh while the tab is open (the server syncs hourly).
setInterval(() => { if (S.auth && !document.hidden && !S.modal && !S.loading) load({ quiet: true }); }, 10 * 60 * 1000);

boot();
