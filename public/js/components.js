// Reusable UI components (spec Part 1.4). Every screen builds from these.
import { I, esc, n0, kf, AV, ST, TICON } from './util.js';
import { S, D } from './state.js';

export const StatusBadge = s => { const v = ST[s] || [s, 'b-mute']; return `<span class="badge ${v[1]}"><i></i>${esc(v[0])}</span>`; };
export const AvailBadge = a => `<span class="badge ${AV[a][1]}" title="${esc(AV[a][2])}">${esc(a)}</span>`;
export const PageSourceBadge = s => (s === 'AUTHORIZED' ? `<span class="badge b-pri">${I('lock', 12)}Authorized</span>` : `<span class="badge b-info">${I('globe', 12)}Public</span>`);
export const PageAvatar = (p, s = 36) => `<span class="pav" style="width:${s}px;height:${s}px;background:${p.color};font-size:${Math.round(s * 0.42)}px">${esc(p.init)}${p.avatar ? `<img src="${esc(p.avatar)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()">` : ''}</span>`;
export const PageName = (p, sub) => `<span class="pn">${PageAvatar(p, 32)}<span><b>${esc(p.name)}</b>${sub ? `<small>${sub}</small>` : ''}</span></span>`;
export const Thumb = (x, w = 48, h = 48, dur, big) => {
  const size = big ? 'width:100%;height:200px;border-radius:0' : w ? `width:${w}px;height:${h}px` : '';
  const d = dur && x.duration ? `<span class="dur">${Math.floor(x.duration / 60)}:${String(x.duration % 60).padStart(2, '0')}</span>` : '';
  const img = x.thumb ? `<img src="${esc(x.thumb)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()">` : '';
  return `<span class="th" style="--h:${x.hue};${size}">${I(TICON[x.type], w ? Math.min(22, w / 2.4) : 44)}${img}${d}</span>`;
};
export const VideoThumb = x => `<span class="th" style="--h:${x.hue}">${x.thumb ? `<img src="${esc(x.thumb)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()">` : ''}<span class="play" style="position:relative">${I('play', 20)}</span>${x.duration ? `<span class="dur">${Math.floor(x.duration / 60)}:${String(x.duration % 60).padStart(2, '0')}</span>` : ''}</span>`;
export const MV = (v, av = 'AVAILABLE', f = n0) => {
  if (av === 'AVAILABLE' && v != null) return f(v);
  const k = av === 'AVAILABLE' ? 'UNAVAILABLE' : av;
  return `<span class="na" title="${esc(AV[k][2])}">—<small>${esc(AV[k][0])}</small></span>`;
};
export const Chg = c => (c == null ? '<span class="chg cap">ไม่มีข้อมูลเทียบ</span>' : `<span class="chg ${c >= 0 ? 'up' : 'dn'}">${c >= 0 ? '▲' : '▼'} ${Math.abs(c * 100).toFixed(1)}%</span>`);
export const KPIStatCard = ({ icon, label, value, change, cmp, act, arg, tip }) =>
  `<button class="kpi" ${act ? `data-act="${act}" data-a="${esc(arg || '')}"` : ''} title="${esc(tip || '')}"><span class="kt"><span class="ki">${I(icon)}</span>${esc(label)}</span><span class="kv num">${value}</span><span>${change === undefined ? '' : Chg(change)} <span class="cap">${esc(cmp || '')}</span></span></button>`;
export const cmpTxt = () => `เทียบ ${S.range} วันก่อนหน้า`;
export const SearchInput = (k, ph) => `<label class="srch">${I('search', 16)}<input id="f-${k}" data-f="${k}" type="search" placeholder="${esc(ph)}" value="${esc(S.f[k] || '')}"></label>`;
export const FilterDropdown = (k, label, opts) => `<span class="fdd"><select id="f-${k}" data-f="${k}" aria-label="${esc(label)}">${opts.map(([v, l]) => `<option value="${esc(v)}" ${(k === 'range' ? S.range : S.f[k] ?? opts[0][0]) == v ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></span>`;
export const FilterBar = inner => `<button class="btn2 fbtn" data-act="sheet">${I('filter', 16)}ตัวกรอง</button><div class="filters sheet ${S.sheet ? 'open' : ''}"><div class="sheet-h">ตัวกรอง<button class="ib" data-act="sheet" aria-label="ปิด">${I('x')}</button></div>${inner}</div>`;
export const fv = (k, d = 'all') => S.f[k] ?? d;
export const EmptyState = ({ t, d, cta, icon = 'search' }) => `<div class="empty"><span class="ei">${I(icon, 24)}</span><b>${esc(t)}</b><span>${esc(d || '')}</span>${cta || ''}</div>`;
export const ErrorState = ({ t, d, code, retry, reconnect }) =>
  `<div class="empty"><span class="ei" style="color:var(--bad)">${I('alert', 24)}</span><b>${esc(t)}</b><span>${esc(d)}</span>${code ? `<span class="cap">รหัสข้อผิดพลาด: ${esc(code)}</span>` : ''}<span style="display:flex;gap:8px;flex-wrap:wrap;justify-content:center">${retry ? `<button class="btn2" data-act="${retry[0]}" data-a="${retry[1]}">${I('refresh', 16)}ลองใหม่</button>` : ''}${reconnect ? `<button class="btn" data-act="reconnectPage" data-a="${reconnect}">${I('link', 16)}Reconnect</button>` : ''}</span></div>`;
export const LoadingSkeleton = (n = 5) => `<div aria-busy="true">${Array.from({ length: n }, (_, i) => `<div class="sk" style="width:${92 - (i * 7) % 30}%"></div>`).join('')}</div>`;
export const ChartCard = (title, body, { sub, actions, legend } = {}) =>
  `<section class="card"><div class="ch"><div><h2>${esc(title)}</h2>${sub ? `<span class="cap">${sub}</span>` : ''}</div><span class="sp"></span>${actions || ''}</div>${legend ? `<div class="lg" style="margin-bottom:8px">${legend}</div>` : ''}${S.loading ? LoadingSkeleton(6) : body}</section>`;
export const Seg = (act, cur, opts) => `<span class="seg">${opts.map(([v, l, ic]) => `<button data-act="${act}" data-a="${v}" aria-pressed="${cur == v}">${ic ? I(ic, 14) : ''}${esc(l)}</button>`).join('')}</span>`;
export const Tabs = (act, cur, opts) => `<div class="tabs" role="tablist">${opts.map(([v, l, c]) => `<button role="tab" data-act="${act}" data-a="${v}" aria-selected="${cur == v}">${esc(l)}${c != null ? `<span class="cnt">${c}</span>` : ''}</button>`).join('')}</div>`;
export function ConnectionStatusCard() {
  const iss = D.pages.filter(p => ['TOKEN_EXPIRING', 'SYNC_FAILED', 'DISCONNECTED'].includes(p.status)).length;
  return `<button class="ccard" data-act="nav" data-a="connection"><b>${I('link', 14)} การเชื่อมต่อ Meta</b>${D.conns.filter(c => c.status === 'CONNECTED').length} บัญชี · ${D.pages.filter(p => p.src === 'AUTHORIZED').length} เพจ Authorized<br>${iss ? `<span style="color:#fbbf24">${iss} เพจต้องตรวจสอบ</span>` : D.conns.length ? 'ทุกการเชื่อมต่อปกติ' : 'ยังไม่ได้เชื่อมต่อ'}</button>`;
}

/* DataTable with sorting, pagination, empty and loading states */
export const tst = (id, def = {}) => S.t[id] || (S.t[id] = { sort: def.sort || null, dir: def.dir || -1, page: 1, size: def.size || 10 });
export function sortRows(rows, cols, st) {
  const c = cols.find(c => c.k === st.sort);
  if (!c) return rows;
  const g = c.v || (x => x[c.k]);
  return rows.slice().sort((a, b) => { const A = g(a), B = g(b); if (A == null && B == null) return 0; if (A == null) return 1; if (B == null) return -1; return (A > B ? 1 : A < B ? -1 : 0) * st.dir; });
}
export function DataTable(id, { cols, rows, def, empty, row }) {
  const st = tst(id, def);
  if (S.loading) return LoadingSkeleton(7);
  const r = sortRows(rows, cols, st), pages = Math.max(1, Math.ceil(r.length / st.size));
  if (st.page > pages) st.page = pages;
  const sl = r.slice((st.page - 1) * st.size, st.page * st.size);
  if (!sl.length) return EmptyState(empty || { t: 'ไม่พบข้อมูล', d: 'ลองปรับตัวกรองหรือคำค้นหา' });
  return `<div class="tbl-wrap"><table class="dt"><thead><tr>${cols.map(c => `<th class="${c.r ? 'r' : ''}${c.k ? ' s' : ''}" ${c.k ? `data-act="sort" data-a="${id}|${c.k}"` : ''}>${c.l}${st.sort === c.k && c.k ? (st.dir < 0 ? ' ↓' : ' ↑') : ''}</th>`).join('')}</tr></thead><tbody>${sl.map(x => `<tr ${row ? `class="click" data-act="${row[0]}" data-a="${esc(row[1](x))}"` : ''}>${cols.map(c => `<td class="${c.r ? 'r num' : ''}">${c.h(x)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>${Pagination(id, r.length, st.page, st.size)}`;
}
export function Pagination(id, total, page, size) {
  const pages = Math.ceil(total / size);
  const info = `<span class="cap">${n0((page - 1) * size + 1)}–${n0(Math.min(total, page * size))} จาก ${n0(total)} รายการ</span>`;
  if (pages <= 1) return `<div class="pgn">${info}</div>`;
  const set = [...new Set([1, pages, page - 1, page, page + 1])].filter(n => n >= 1 && n <= pages).sort((a, b) => a - b);
  let last = 0, b = '';
  set.forEach(n => { if (n - last > 1) b += '<span class="cap">…</span>'; b += `<button class="pgb" aria-current="${n === page}" data-act="pg" data-a="${id}|${n}">${n}</button>`; last = n; });
  return `<div class="pgn">${info}<span class="sp"></span><button class="pgb" data-act="pg" data-a="${id}|${page - 1}" ${page <= 1 ? 'disabled' : ''} aria-label="ก่อนหน้า">‹</button>${b}<button class="pgb" data-act="pg" data-a="${id}|${page + 1}" ${page >= pages ? 'disabled' : ''} aria-label="ถัดไป">›</button></div>`;
}

export function toast(msg, type = 'info') {
  const box = document.getElementById('toasts'), t = document.createElement('div');
  t.className = 'toast ' + type;
  t.innerHTML = I(type === 'success' ? 'check' : type === 'error' ? 'alert' : 'bell');
  const s = document.createElement('span'); s.textContent = msg; t.appendChild(s);
  box.appendChild(t);
  setTimeout(() => t.remove(), type === 'error' ? 6000 : 3400);
}
export { kf };
