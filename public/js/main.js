// App shell: data loading, rendering, routing and every button action.
import { esc, isVid, downloadCsv, hm, toLocalInput } from './util.js';
import { publishable, defaultAt, EDITABLE } from './publishing.js';
import { api, ApiError } from './api.js';
import { S, D, ingest, pg, connOf, viewsAv, agg, growth } from './state.js';
import { tst, sortRows, toast, ErrorState } from './components.js';
import { resetCharts, drawCharts } from './charts.js';
import { AppSidebar, AppHeader, scrLogin, scrDashboard, scrConnection, scrPages, scrPosts, scrVideos, scrAnalytics, scrCalendar, scrDetail, Modal, Drawer, postFilter, postCols } from './screens.js';
import { scrEmployees, scrEmployee, quickDate, empMonth, empRows, perfCols, UNASSIGNED } from './employees.js';
import { curAsg, empOf, assigneeOf, period, perfCmp, minStartFor } from './perf.js';
import { scrReport, rpCsv, rpText, rpStale, rpPer } from './report.js';

const root = document.getElementById('root');
const SCREENS = { dashboard: scrDashboard, report: scrReport, connection: scrConnection, pages: scrPages, employees: scrEmployees, posts: scrPosts, videos: scrVideos, analytics: scrAnalytics, calendar: scrCalendar };

/* ---------- render ---------- */
function render() {
  resetCharts();
  const ae = document.activeElement, fid = ae?.id, s0 = ae?.selectionStart, s1 = ae?.selectionEnd;
  if (S.auth === null) { root.innerHTML = '<div class="boot"><span class="spin"></span></div>'; return; }
  if (!S.auth) { root.innerHTML = scrLogin(); return; }
  let main;
  try {
    if (S.loadErr && !D.pages.length) main = `<section class="card">${ErrorState({ t: 'โหลดข้อมูลไม่สำเร็จ', d: S.loadErr, retry: ['refresh', ''] })}</section>`;
    else main = S.route.startsWith('page-') ? scrDetail(S.route.slice(5)) : S.route.startsWith('emp-') ? scrEmployee(S.route.slice(4)) : (SCREENS[S.route] || scrDashboard)();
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
  const ok = Object.prototype.hasOwnProperty.call(SCREENS, r) || r.startsWith('page-') || r.startsWith('emp-');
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
const calInput = d => ({ d: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`, tm: hm(d) });
async function copyText(text, inputId) {
  try { await navigator.clipboard.writeText(text); toast('คัดลอกแล้ว', 'success'); }
  catch { const el = document.getElementById(inputId); el?.select(); toast('เลือกข้อความแล้ว กด Ctrl/Cmd+C เพื่อคัดลอก'); }
}

/* ---------- employees & page assignment ---------- */
function openAssign(pageIds, { multi = false, emp = '' } = {}) {
  S.pop = null;
  const ids = pageIds.filter(id => pg(id));
  S.modal = { kind: 'assign', pages: new Set(ids), multi: multi || ids.length !== 1, emp: emp || '', newName: '', newCode: '', note: '', q: '', date: '' };
  S.modal.date = quickDate('today', ids);
  render();
}
// The start date may not fall before a period already recorded for any selected page.
function clampAsgDate() { const m = S.modal, min = minStartFor([...m.pages]); if (min && m.date < min) m.date = min; }
async function saveAssign() {
  const m = S.modal, ids = [...m.pages];
  m.err = '';
  if (!ids.length) m.err = 'กรุณาเลือกอย่างน้อย 1 เพจ';
  else if (!m.emp) m.err = 'กรุณาเลือกผู้รับผิดชอบ';
  else if (m.emp === '__new' && !m.newName.trim()) m.err = 'กรุณาใส่ชื่อพนักงานใหม่';
  else if (!m.date) m.err = 'กรุณาเลือกวันที่เริ่ม';
  if (m.err) { render(); return; }
  const body = { page_ids: ids, start_date: m.date, note: m.note, ...(m.emp === '__new' ? { new_employee: { name: m.newName, code: m.newCode } } : m.emp === '__none' ? { employee_id: null } : { employee_id: m.emp }) };
  m.busy = true; render();
  try {
    const r = await api('/api/assignments', { method: 'POST', body });
    const n = r.results.filter(x => x.changed).length;
    S.modal = null;
    toast(n ? (r.employee ? `กำหนด ${r.employee.name} เป็นผู้รับผิดชอบ ${n} เพจแล้ว` : `ยกเลิกผู้รับผิดชอบ ${n} เพจแล้ว`) : 'ไม่มีการเปลี่ยนแปลง (เป็นผู้รับผิดชอบอยู่แล้ว)', n ? 'success' : 'info');
    await load({ quiet: true });
  } catch (e) { m.busy = false; m.err = e.message; render(); }
}

/* ---------- composer: uploads ---------- */
const MEDIA_OK = ['image/jpeg', 'image/png', 'image/gif', 'image/webp', 'video/mp4', 'video/quicktime', 'video/webm'];
const BLOB_CLIENT = 'https://esm.sh/@vercel/blob@2.8.2/client?bundle';
async function uploadFile(file, onProgress) {
  const safe = file.name.replace(/[^\w.\-]+/g, '_').slice(-80) || 'file';
  if (D.media === 'blob') {
    const { upload } = await import(BLOB_CLIENT);
    const r = await upload(`posts/${safe}`, file, { access: 'public', handleUploadUrl: '/api/media/blob-token', multipart: file.size > 50 * 1024 * 1024, onUploadProgress: p => onProgress(p.percentage) });
    return r.url;
  }
  if (D.media === 'local') {
    return new Promise((ok, fail) => {
      const x = new XMLHttpRequest();
      x.open('POST', `/api/media/upload?name=${encodeURIComponent(safe)}`);
      x.setRequestHeader('Content-Type', file.type);
      x.upload.onprogress = e => e.lengthComputable && onProgress((e.loaded / e.total) * 100);
      x.onload = () => { try { const j = JSON.parse(x.responseText); x.status < 300 ? ok(j.url) : fail(new Error(j.error?.message || 'อัปโหลดไม่สำเร็จ')); } catch { fail(new Error('อัปโหลดไม่สำเร็จ')); } };
      x.onerror = () => fail(new Error('อัปโหลดไม่สำเร็จ ตรวจสอบอินเทอร์เน็ต'));
      x.send(file);
    });
  }
  throw new Error('ยังไม่ได้เปิดที่เก็บไฟล์ (Vercel Blob)');
}
function setProgress(item) {
  const el = document.querySelector(`#mi-${item.key} .bar`), cap = document.querySelector(`#mi-${item.key} .prog + .cap`);
  if (el) el.style.width = item.progress + '%';
  if (cap) cap.textContent = `กำลังอัปโหลด ${Math.round(item.progress)}%`;
}
function addFiles(files) {
  const m = S.modal;
  if (!m || m.kind !== 'compose') return;
  for (const f of files) {
    if (m.type === 'image' && m.media.length >= 10) { toast('ใส่รูปได้สูงสุด 10 รูป', 'error'); break; }
    if (m.type !== 'image') m.media = [];
    const img = f.type.startsWith('image/'), vid = f.type.startsWith('video/');
    let err = !MEDIA_OK.includes(f.type) ? 'ไม่รองรับไฟล์ประเภทนี้' : m.type === 'image' && !img ? 'ต้องเป็นไฟล์รูปภาพ' : m.type !== 'image' && !vid ? 'ต้องเป็นไฟล์วิดีโอ'
      : img && f.size > 10 * 1024 * 1024 ? 'รูปต้องไม่เกิน 10MB' : vid && f.size > 1024 ** 3 ? 'วิดีโอต้องไม่เกิน 1GB' : null;
    const item = { key: Math.random().toString(36).slice(2, 9), name: f.name, type: f.type, size: f.size, preview: img ? URL.createObjectURL(f) : null, progress: 0, err, uploading: !err };
    m.media.push(item);
    if (vid && !err) {
      const v = document.createElement('video'); v.preload = 'metadata'; v.src = URL.createObjectURL(f);
      v.onloadedmetadata = () => { item.duration = v.duration; if (m.type === 'reel' && (v.duration < 3 || v.duration > 90)) item.warn = 'Reels ต้องยาว 3–90 วินาที Meta อาจไม่รับไฟล์นี้'; if (S.modal === m) render(); URL.revokeObjectURL(v.src); };
    }
    if (!err) uploadFile(f, p => { item.progress = p; setProgress(item); })
      .then(url => { item.url = url; }).catch(e => { item.err = e.message; })
      .finally(() => { item.uploading = false; if (S.modal === m) render(); });
  }
  render();
}
function openComposer(pageId, sp) {
  const pages = publishable();
  if (!pages.length) { S.modal = { kind: 'info', title: 'ยังไม่มีเพจที่โพสต์ได้', desc: 'เชื่อมต่อเพจแบบ Authorized ผ่าน Facebook และอนุญาตสิทธิ์โพสต์ก่อน (หน้า การเชื่อมต่อ Facebook)' }; render(); return; }
  if (sp) {
    const later = sp.at && sp.at - Date.now() > 11 * 60e3;
    S.modal = { kind: 'compose', editId: sp.id, pages: new Set([sp.page]), type: sp.kind === 'multi_image' ? 'image' : sp.kind, message: sp.message, link: sp.link, title: sp.title,
      media: sp.media.map(x => ({ ...x, key: Math.random().toString(36).slice(2, 9), progress: 100 })), when: 'later', at: later ? toLocalInput(sp.at) : defaultAt() };
  } else {
    const pre = pageId && pg(pageId)?.canPublish ? [pageId] : S.route.startsWith('page-') && pg(S.route.slice(5))?.canPublish ? [S.route.slice(5)] : [];
    S.modal = { kind: 'compose', pages: new Set(pre), type: 'text', message: '', link: '', title: '', media: [], when: 'later', at: defaultAt() };
  }
  render();
  setTimeout(() => document.getElementById('cmp-msg')?.focus(), 0);
}
async function submitComposer() {
  const m = S.modal;
  m.err = '';
  const media = m.media.filter(x => !x.err);
  if (!m.pages.size) m.err = 'กรุณาเลือกเพจอย่างน้อย 1 เพจ';
  else if (m.media.some(x => x.uploading)) m.err = 'รออัปโหลดไฟล์ให้เสร็จก่อน';
  else if (m.media.some(x => x.err)) m.err = 'มีไฟล์ที่อัปโหลดไม่สำเร็จ ลบไฟล์นั้นออกก่อน';
  else if (m.type === 'text' && !m.message.trim() && !m.link.trim()) m.err = 'กรุณาใส่ข้อความหรือลิงก์';
  else if (m.type !== 'text' && !media.length) m.err = m.type === 'image' ? 'กรุณาเลือกรูปภาพอย่างน้อย 1 รูป' : 'กรุณาเลือกไฟล์วิดีโอ';
  let at = null;
  if (!m.err && m.when === 'later') {
    at = new Date(m.at);
    if (!m.at || isNaN(at)) m.err = 'กรุณาเลือกวันเวลา';
    else if (at - Date.now() < D.schedule.minMinutes * 60e3) m.err = `ต้องตั้งเวลาล่วงหน้าอย่างน้อย ${D.schedule.minMinutes} นาที`;
    else if (at - Date.now() > D.schedule.maxDays * 864e5) m.err = `ตั้งเวลาล่วงหน้าได้ไม่เกิน ${D.schedule.maxDays} วัน`;
  }
  if (m.err) { render(); return; }
  const body = { kind: m.type, message: m.message, link_url: m.type === 'text' ? m.link : '', title: m.type === 'video' ? m.title : '', media: media.map(({ url, type, name, size }) => ({ url, type, name, size })), scheduled_at: at ? at.toISOString() : null };
  m.busy = true; render();
  try {
    if (m.editId) {
      const r = await api(`/api/scheduled/${m.editId}`, { method: 'PUT', body });
      m.results = [{ page_id: [...m.pages][0], ...r }];
    } else {
      const r = await api('/api/scheduled', { method: 'POST', body: { ...body, pageIds: [...m.pages] } });
      m.results = r.results;
    }
    const ok = m.results.filter(r => r.ok).length;
    toast(ok === m.results.length ? (m.when === 'later' ? 'ตั้งเวลาโพสต์แล้ว' : 'โพสต์แล้ว') : `สำเร็จ ${ok}/${m.results.length} เพจ`, ok === m.results.length ? 'success' : 'error');
    load({ quiet: true });
  } catch (e) { m.err = e.message; }
  m.busy = false; render();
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
    } else if (a === 'report') {
      downloadCsv(...rpCsv());
    } else if (a === 'employees') {
      const per = period(empMonth()), rows = sortRows(empRows(per), perfCols(), tst('emp')), none = perfCmp(null, per), num = v => (v == null ? '' : Math.round(v));
      const line = (code, name, status, r) => [code, name, status, per.key, per.days, r.pages, r.current, num(r.views), num(r.avgPage), num(r.avgPost), r.posts, num(r.followers), num(r.folChange), num(r.prev?.views), r.growth == null ? '' : r.growth.toFixed(4)];
      downloadCsv(`employee-performance-${per.key}.csv`, ['employee_id', 'employee_name', 'status', 'month', 'days', 'pages', 'pages_now', 'views', 'avg_views_per_page', 'avg_views_per_post', 'posts', 'followers', 'follower_change', 'previous_period_views', 'views_growth'],
        [...rows.map(r => line(r.e.code, r.e.name, r.e.active ? 'ACTIVE' : 'INACTIVE', r)), ...(none.pages ? [line('', UNASSIGNED, 'UNASSIGNED', none)] : [])]);
    } else {
      downloadCsv(`page-comparison-${stamp}.csv`, ['page', 'assignee_id', 'assignee', 'source_type', 'followers', 'posts', 'videos', 'views', 'views_availability', 'engagement', 'follower_growth'],
        D.pages.filter(p => S.anSel.has(p.id)).map(p => { const x = agg([p]), g = growth(p), e = assigneeOf(p.id); return [p.name, e?.code || '', e?.name || UNASSIGNED, p.src, p.fol ?? '', x.posts, x.videos, x.views ?? '', viewsAv(p), x.eng, g == null ? '' : g.toFixed(4)]; }));
    }
    toast('ดาวน์โหลดไฟล์ CSV แล้ว', 'success');
  },
  vMode: a => { S.vMode = a; render(); },
  anTab: a => { S.anTab = a; render(); }, anToggle: a => { S.anSel.has(a) ? S.anSel.delete(a) : S.anSel.add(a); render(); },
  anAll: () => { S.anSel = S.anSel.size === D.pages.length ? new Set() : new Set(D.pages.map(p => p.id)); render(); }, anChart: a => { S.anChart = a; render(); },
  pdTab: a => { S.pdTab = a; render(); }, pageVideos: a => { S.f['vi.page'] = a; nav('videos'); },
  /* employees & page assignment */
  empTab: a => { S.empTab = a; render(); },
  openEmp: a => nav('emp-' + a),
  empAdd: () => { S.pop = null; S.modal = { kind: 'emp', name: '', code: '', note: '' }; render(); setTimeout(() => document.getElementById('em-name')?.focus(), 0); },
  empEdit: a => { const e = empOf(a); S.modal = { kind: 'emp', id: a, name: e.name, code: e.code, note: e.note }; render(); },
  empSave: async () => {
    const m = S.modal;
    if (!m.name.trim()) { m.err = 'กรุณาใส่ชื่อพนักงาน'; render(); return; }
    if (m.id && !m.code.trim()) { m.err = 'กรุณาใส่รหัสพนักงาน'; render(); return; }
    m.busy = true; m.err = ''; render();
    try {
      const r = await api(m.id ? `/api/employees/${m.id}` : '/api/employees', { method: m.id ? 'PUT' : 'POST', body: { name: m.name, code: m.code, note: m.note } });
      S.modal = null; toast(m.id ? 'บันทึกการแก้ไขแล้ว' : `เพิ่ม ${r.employee.name} (${r.employee.code}) แล้ว`, 'success');
      await load({ quiet: true });
    } catch (e) { m.busy = false; m.err = e.message; render(); }
  },
  empToggle: a => {
    const e = empOf(a), n = D.pages.filter(p => curAsg(p.id)?.emp === a).length;
    if (!e.active) return api(`/api/employees/${a}/activate`, { method: 'POST' }).then(() => { toast(`เปิดใช้งาน ${e.name} แล้ว`, 'success'); return load({ quiet: true }); });
    confirmDialog(`ปิดใช้งาน ${e.name}?`, n ? `${e.name} ดูแลอยู่ ${n} เพจ เพจเหล่านี้จะเป็น "ยังไม่กำหนด" ตั้งแต่วันนี้ ผลงานย้อนหลังของ ${e.name} ยังเก็บไว้ครบ และเปิดใช้งานใหม่ได้ภายหลัง` : `ผลงานย้อนหลังยังเก็บไว้ครบ และเปิดใช้งานใหม่ได้ภายหลัง`, 'ปิดใช้งาน', async () => {
      const r = await api(`/api/employees/${a}/deactivate`, { method: 'POST' });
      toast(`ปิดใช้งาน ${e.name} แล้ว${r.unassigned ? ` · ${r.unassigned} เพจเป็น "ยังไม่กำหนด"` : ''}`, 'success');
      await load({ quiet: true });
    });
  },
  empDelete: a => { const e = empOf(a); confirmDialog(`ลบ ${e.name}?`, 'ลบชื่อนี้ออกจากระบบ (ทำได้เพราะยังไม่เคยดูแลเพจ)', 'ลบ', async () => { await api(`/api/employees/${a}`, { method: 'DELETE' }); toast(`ลบ ${e.name} แล้ว`, 'success'); if (S.route === 'emp-' + a) nav('employees'); await load({ quiet: true }); }); },
  empUnassigned: () => { S.pmTab = 'all'; S.f['pm.emp'] = 'none'; nav('pages'); },
  pmUnassigned: () => { S.f['pm.emp'] = 'none'; tst('pages').page = 1; render(); },
  assignOpen: a => openAssign([a]),
  assignMulti: a => openAssign(a === 'unassigned' ? D.pages.filter(p => !curAsg(p.id)).map(p => p.id) : a.split(','), { multi: true }),
  assignForEmp: a => openAssign([], { multi: true, emp: a }),
  asgToggle: a => { const s = S.modal.pages; s.has(a) ? s.delete(a) : s.add(a); clampAsgDate(); render(); },
  asgUnassigned: () => { D.pages.filter(p => !curAsg(p.id)).forEach(p => S.modal.pages.add(p.id)); clampAsgDate(); render(); },
  asgQuick: a => { S.modal.date = quickDate(a, [...S.modal.pages]); render(); },
  assignSave: () => saveAssign(),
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
      Object.assign(w, { step: 4, busy: false, total: pages.length, done: 0, items: 0, failed: [], created: pages.map(p => p.id) });
      render();
      for (const p of pages) {
        try { const r = await api('/api/sync/run', { method: 'POST', body: { pageId: p.id } }); if (r.ok) w.items += r.items || 0; else w.failed.push(`${p.name}: ${r.message}`); }
        catch (e) { w.failed.push(`${p.name}: ${e.message}`); }
        w.done++; if (S.route === 'connection') render();
      }
      await load({ quiet: true });
      w.ready = true; render(); // the assign banner needs the new pages in D.pages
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
  rpCopy: () => copyText(rpText(), 'rp-text'),
  rpSync: async () => { for (const p of rpStale(rpPer())) await syncOne(p); await load({ quiet: true }); },
  reqCopyForm: () => copyText(document.getElementById('req-form-url').value, 'req-form-url'),
  reqCopy: a => copyText(document.getElementById('req-url-' + a).value, 'req-url-' + a),
  reqTester: async a => {
    const r = await api(`/api/access-requests/${a}/add-tester`, { method: 'POST' });
    if (r.ok) toast('เพิ่มเป็น Tester แล้ว ให้เจ้าของเพจกดยอมรับที่ developers.facebook.com/requests', 'success');
    else {
      const x = D.areqs.find(q => q.id === a);
      try { await navigator.clipboard.writeText(x.profile_url); } catch { /* ignore */ }
      S.modal = { kind: 'info', title: 'เพิ่ม Tester ในหน้า Meta', desc: `${r.message}\n\nผมคัดลอกลิงก์โปรไฟล์ไว้ให้แล้ว: เปิดหน้า Meta → Add People → เลือก Tester → วางลิงก์หรือ ID → Add แล้วกลับมากด "เพิ่มเองแล้ว"`, link: r.manual_url };
      render();
    }
    await load({ quiet: true });
  },
  reqTesterDone: async a => { await api(`/api/access-requests/${a}/tester-done`, { method: 'POST' }); await load({ quiet: true }); },
  reqApprove: a => {
    const x = D.areqs.find(q => q.id === a);
    confirmDialog(`อนุมัติคำขอของ ${x.name}?`, x.tester_added ? 'ระบบจะออกลิงก์เชื่อมต่อ (ใช้ได้ 14 วัน) ให้คุณคัดลอกส่ง และขึ้นในหน้าติดตามสถานะของเขาด้วย' : 'ยังไม่ได้เพิ่มเขาเป็น Tester ถ้าแอป Meta ยังไม่ผ่าน App Review เขาจะเจอหน้า "App not active" ตอนกดลิงก์ อนุมัติต่อเลยไหม', 'อนุมัติและออกลิงก์', async () => {
      await api(`/api/access-requests/${a}/approve`, { method: 'POST' });
      toast('อนุมัติแล้ว คัดลอกลิงก์ส่งให้เจ้าของเพจได้เลย', 'success');
      await load({ quiet: true });
    }, false);
  },
  reqReject: a => { const x = D.areqs.find(q => q.id === a); confirmDialog(`ไม่อนุมัติคำขอของ ${x.name}?`, 'เจ้าของเพจจะเห็นว่าคำขอไม่ได้รับการอนุมัติในหน้าติดตามสถานะ', 'ไม่อนุมัติ', async () => { await api(`/api/access-requests/${a}/reject`, { method: 'POST', body: {} }); await load({ quiet: true }); }); },
  reqDelete: a => confirmDialog('ลบคำขอนี้?', 'ลบออกจากรายการ (เพจที่เชื่อมแล้วไม่ได้รับผลกระทบ)', 'ลบ', async () => { await api(`/api/access-requests/${a}`, { method: 'DELETE' }); await load({ quiet: true }); }),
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
  compose: a => { S.pop = null; openComposer(a); },
  cmpPage: a => { const s = S.modal.pages; s.has(a) ? s.delete(a) : s.add(a); render(); },
  cmpAllPages: () => { const ok = publishable().filter(p => p.canPublish), s = S.modal.pages; if (ok.every(p => s.has(p.id))) s.clear(); else ok.forEach(p => s.add(p.id)); render(); },
  cmpType: a => { const m = S.modal; if (m.type !== a) { const keep = (a === 'image') === (m.type === 'image') && a !== 'text' && m.type !== 'text'; if (!keep) m.media = []; m.type = a; m.err = ''; } render(); },
  cmpWhen: a => { S.modal.when = a; render(); },
  cmpRemove: a => { const m = S.modal; m.media = m.media.filter(x => x.key !== a); render(); },
  cmpSubmit: () => submitComposer(),
  schedOpen: a => { S.pop = null; S.modal = { kind: 'sched', id: a }; render(); },
  schedLogs: async a => { const m = S.modal; m.logsLoading = true; render(); try { m.logs = (await api(`/api/scheduled/${a}/logs`)).logs; } catch (e) { toast(e.message, 'error'); } m.logsLoading = false; render(); },
  schedEdit: a => openComposer(null, D.sched.find(x => x.id === a)),
  schedCancel: a => {
    const x = D.sched.find(s => s.id === a);
    confirmDialog('ยกเลิกโพสต์นี้?', x.status === 'SCHEDULED' ? 'โพสต์จะถูกลบออกจากคิวของ Meta และจะไม่ถูกเผยแพร่' : 'โพสต์นี้จะถูกยกเลิก', 'ยกเลิกโพสต์', async () => {
      await api(`/api/scheduled/${a}/cancel`, { method: 'POST' });
      toast('ยกเลิกโพสต์แล้ว', 'success');
      await load({ quiet: true });
    });
  },
  schedRetry: async a => {
    const m = S.modal; m.busy = true;
    try { const r = await api(`/api/scheduled/${a}/retry`, { method: 'POST' }); toast(r.ok ? 'ส่งใหม่สำเร็จ' : r.message, r.ok ? 'success' : 'error'); }
    catch (e) { toast(e.message, 'error'); }
    await load({ quiet: true });
  },
  schedCheck: async () => { try { const r = await api('/api/scheduled/check', { method: 'POST' }); toast(`ตรวจสอบสถานะแล้ว ${r.checked} โพสต์`, 'success'); } catch (e) { toast(e.message, 'error'); } await load({ quiet: true }); },
  calView: a => { S.calView = a; render(); },
  calMove: a => { const c = new Date(S.calCur); if (S.calView === 'week') c.setDate(c.getDate() + 7 * a); else c.setMonth(c.getMonth() + +a, 1); S.calCur = c; render(); },
  calToday: () => { S.calCur = new Date(); render(); },
  calDay: a => { S.modal = { kind: 'day', d: +a }; render(); },
  calEdit: a => { const e = D.cal.find(x => x.id === a); S.modal = { kind: 'cal', isNew: false, id: a, ev: { ...e, ...calInput(e.date) } }; render(); },
  calAdd: () => {
    if (!D.pages.length) return;
    const d = new Date(S.calCur); if (d < new Date()) d.setTime(Date.now()); d.setHours(18, 0, 0, 0);
    S.modal = { kind: 'cal', isNew: true, ev: { page: S.calPage !== 'all' ? S.calPage : D.pages[0].id, title: '', type: 'reel', status: 'DRAFT', note: '', ...calInput(d) } };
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
    else if (m.kind === 'compose') {
      m[el.dataset.m] = el.value;
      if (el.dataset.m === 'message') {
        const pv = document.getElementById('cmp-prev-msg'), c = document.getElementById('cmp-count');
        if (pv) pv.textContent = el.value;
        if (c) c.textContent = el.value.length.toLocaleString('th-TH') + ' ตัวอักษร';
      }
    }
    else if (m.kind === 'assign') { m[el.dataset.m] = el.value; if (['emp', 'q', 'newName'].includes(el.dataset.m)) render(); }
    else { m[el.dataset.m] = el.value; if (el.dataset.m === 'input' && (m.preview || m.manual || m.err)) { m.preview = null; m.manual = false; m.err = ''; render(); } }
  }
});
document.addEventListener('change', e => {
  if (e.target.id === 'cmp-file') { addFiles([...e.target.files]); e.target.value = ''; }
  else if (S.modal?.kind === 'compose' && e.target.dataset.m && ['at', 'link'].includes(e.target.dataset.m)) render();
  else if (S.modal?.kind === 'assign' && e.target.dataset.m === 'date') render();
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
