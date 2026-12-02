// ChartCard bodies: line/bar charts with hover tooltip, and a donut. Drawn at real pixel size after render.
import { esc, kf, n0, sum, fD } from './util.js';
import { EmptyState } from './components.js';
import { S, DAYS, dOf } from './state.js';

let CH = {};
export const resetCharts = () => { CH = {}; };
export const chart = (id, cfg, h = 280) => { CH[id] = cfg; return `<div class="chart" id="ch-${id}" style="height:${h}px"></div>`; };
const niceStep = m => { const raw = m / 4, p = 10 ** Math.floor(Math.log10(raw || 1)); return [1, 2, 2.5, 5, 10].map(k => k * p).find(s => s >= raw); };

function drawXY(el, cfg) {
  const W = el.clientWidth, H = el.clientHeight;
  if (!W) return;
  const m = { l: 46, r: 12, t: 10, b: 26 }, iw = W - m.l - m.r, ih = H - m.t - m.b, L = cfg.labels.length;
  const all = cfg.series.flatMap(s => s.values).filter(v => v != null);
  if (!all.length) { el.innerHTML = EmptyState({ t: 'ไม่มีข้อมูลสำหรับกราฟนี้', d: cfg.emptyMsg || '', icon: 'chart' }); return; }
  const lo = cfg.zero === false ? Math.min(...all) * 0.98 : 0, max = Math.max(...all), st = niceStep(max - lo || 1);
  const bot = cfg.zero === false ? Math.floor(lo / st) * st : 0, top = Math.ceil(max / st) * st || st;
  const bar = cfg.type === 'bar', bw = iw / L;
  const x = j => (bar ? m.l + bw * (j + 0.5) : m.l + (L < 2 ? iw / 2 : (j / (L - 1)) * iw)), y = v => m.t + ih - ((v - bot) / (top - bot)) * ih;
  let g = '';
  for (let v = bot; v <= top + 1e-9; v += st) g += `<line class="gl" x1="${m.l}" x2="${W - m.r}" y1="${y(v)}" y2="${y(v)}"/><text x="${m.l - 8}" y="${y(v) + 4}" text-anchor="end">${kf(v)}</text>`;
  const ns = cfg.series.length;
  cfg.series.forEach((s, k) => {
    if (bar) {
      const w = Math.max(1.5, (bw * 0.72) / ns);
      s.values.forEach((v, j) => { if (v == null) return; g += `<rect x="${x(j) - bw * 0.36 + k * w}" y="${y(v)}" width="${Math.max(1, w - 1)}" height="${Math.max(0, m.t + ih - y(v))}" rx="${Math.min(3, w / 3)}" fill="${s.color}"/>`; });
    } else {
      const segs = []; let cur = [];
      s.values.forEach((v, j) => { if (v == null) { if (cur.length) segs.push(cur); cur = []; } else cur.push(j); });
      if (cur.length) segs.push(cur);
      segs.forEach(sg => {
        const d = sg.map((j, q) => (q ? 'L' : 'M') + x(j).toFixed(1) + ',' + y(s.values[j]).toFixed(1)).join('');
        if (ns === 1) g += `<path d="${d}L${x(sg[sg.length - 1])},${m.t + ih}L${x(sg[0])},${m.t + ih}Z" fill="${s.color}" opacity=".1"/>`;
        g += `<path d="${d}" fill="none" stroke="${s.color}" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"/>`;
        if (sg.length === 1) g += `<circle cx="${x(sg[0])}" cy="${y(s.values[sg[0]])}" r="3" fill="${s.color}"/>`;
      });
    }
  });
  const every = Math.max(1, Math.ceil(L / (W < 520 ? 4 : 8)));
  cfg.labels.forEach((lb, j) => { if ((L - 1 - j) % every === 0) g += `<text x="${Math.min(W - m.r - 14, Math.max(m.l + 14, x(j)))}" y="${H - 6}" text-anchor="middle">${esc(lb)}</text>`; });
  g += `<line class="hov" y1="${m.t}" y2="${m.t + ih}" x1="-9" x2="-9"/>`;
  el.innerHTML = `<svg width="${W}" height="${H}" role="img" aria-label="${esc(cfg.aria || 'กราฟ')}">${g}</svg><div class="tip" hidden></div>`;
  const svg = el.firstChild, tip = el.lastChild, hl = svg.lastChild, tf = cfg.tf || n0;
  svg.addEventListener('pointermove', e => {
    const r = svg.getBoundingClientRect(), px = e.clientX - r.left;
    let j = bar ? Math.floor((px - m.l) / bw) : Math.round(((px - m.l) / iw) * (L - 1));
    j = Math.max(0, Math.min(L - 1, j));
    hl.setAttribute('x1', x(j)); hl.setAttribute('x2', x(j)); tip.hidden = false;
    tip.innerHTML = `<b>${esc((cfg.tipLabels || cfg.labels)[j])}</b>` + cfg.series.map(s => `<div><i style="background:${s.color}"></i>${esc(s.name)}<span class="num">${s.values[j] == null ? 'ไม่มีข้อมูล' : tf(s.values[j])}</span></div>`).join('');
    const tw = tip.offsetWidth;
    tip.style.left = (x(j) + 12 + tw > W ? Math.max(0, x(j) - tw - 12) : x(j) + 12) + 'px';
    tip.style.top = m.t + 'px';
  });
  svg.addEventListener('pointerleave', () => { tip.hidden = true; hl.setAttribute('x1', -9); hl.setAttribute('x2', -9); });
}

function drawDonut(el, cfg) {
  const W = el.clientWidth, H = el.clientHeight;
  if (!W) return;
  const tot = sum(cfg.items, x => x.value);
  if (!tot) { el.innerHTML = EmptyState({ t: 'ยังไม่มีโพสต์ในช่วงนี้', icon: 'posts' }); return; }
  const r = Math.min(W, H) / 2 - 4, cx = W / 2, cy = H / 2, t = r * 0.3;
  let a0 = -Math.PI / 2, g = '';
  const P = (a, rr) => [cx + rr * Math.cos(a), cy + rr * Math.sin(a)];
  cfg.items.filter(i => i.value).forEach(it => {
    let a1 = a0 + (it.value / tot) * Math.PI * 2;
    if (a1 - a0 >= Math.PI * 2 - 1e-6) a1 = a0 + Math.PI * 2 - 1e-4;
    const lg = a1 - a0 > Math.PI ? 1 : 0, [x0, y0] = P(a0, r), [x1, y1] = P(a1, r), [x2, y2] = P(a1, r - t), [x3, y3] = P(a0, r - t);
    g += `<path d="M${x0},${y0}A${r},${r} 0 ${lg} 1 ${x1},${y1}L${x2},${y2}A${r - t},${r - t} 0 ${lg} 0 ${x3},${y3}Z" fill="${it.color}" stroke="var(--surface)" stroke-width="2"><title>${esc(it.label)}: ${n0(it.value)}</title></path>`;
    a0 = a1;
  });
  el.innerHTML = `<svg width="${W}" height="${H}" role="img" aria-label="สัดส่วนประเภทคอนเทนต์">${g}<text x="${cx}" y="${cy + 4}" text-anchor="middle" class="dn-v">${n0(tot)}</text><text x="${cx}" y="${cy + 24}" text-anchor="middle">โพสต์</text></svg>`;
}

export function drawCharts() {
  for (const [id, cfg] of Object.entries(CH)) {
    const el = document.getElementById('ch-' + id);
    if (el) (cfg.type === 'donut' ? drawDonut : drawXY)(el, cfg);
  }
}
export const dayLabels = () => { const a = []; for (let i = DAYS - S.range; i < DAYS; i++) a.push(fD(dOf(i))); return a; };
export const dayTips = () => { const a = []; for (let i = DAYS - S.range; i < DAYS; i++) a.push(dOf(i).toLocaleDateString('th-TH', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })); return a; };
