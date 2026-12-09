// Employee performance: results must be credited to whoever was responsible on the day they happened.
import test from 'node:test';
import assert from 'node:assert/strict';
import { D, ingest, idxOf } from '../public/js/state.js';
import { perf, perfCmp, period, months, ranges, assigneeOf, empPages } from '../public/js/perf.js';

const day = (s, n) => { const d = new Date(s + 'T00:00:00'); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const page = (id, name, src) => ({ id, name, meta_page_id: id, source_type: src, status: src === 'PUBLIC' ? 'PUBLIC' : 'CONNECTED', followers_count: 1, added_at: '2026-06-01T00:00:00Z', is_demo: false, has_insights: src === 'AUTHORIZED' });
const metrics = [];
// P1: views 100/day in November, 200/day in December; followers 1000 on 31 Oct, +10 a day
for (let i = 0; i <= 39; i++) {
  const d = day('2026-11-01', i);
  metrics.push({ page_id: 'p1', d, metric_name: 'page_views', v: d < '2026-12-01' ? 100 : 200, av: 'AVAILABLE' });
  metrics.push({ page_id: 'p1', d, metric_name: 'page_followers', v: 1000 + (i + 1) * 10, av: 'AVAILABLE' });
  metrics.push({ page_id: 'p2', d, metric_name: 'page_views', v: null, av: 'NOT_SUPPORTED' });
  metrics.push({ page_id: 'p2', d, metric_name: 'page_followers', v: 500, av: 'AVAILABLE' });
  metrics.push({ page_id: 'p3', d, metric_name: 'page_views', v: 50, av: 'AVAILABLE' });
}
metrics.push({ page_id: 'p1', d: '2026-10-31', metric_name: 'page_followers', v: 1000, av: 'AVAILABLE' });
const post = (id, pageId, at, views) => ({ id, page_id: pageId, meta_post_id: id, type: 'image', message: 'x', published_at: at, collected_at: at, views, views_av: views == null ? 'UNAVAILABLE' : 'AVAILABLE', reactions: 5, comments: 1, shares: 0 });
ingest({
  today: '2026-12-09', user: {}, pages: [page('p1', 'Fashion Review Thailand', 'AUTHORIZED'), page('p2', 'Travel with Us', 'PUBLIC'), page('p3', 'Food Story', 'AUTHORIZED')],
  metrics, jobs: [], connections: [], calendar: [], scheduled: [],
  posts: [post('a001', 'p1', '2026-11-05T10:00:00', 1000), post('b002', 'p1', '2026-11-25T10:00:00', 3000), post('c003', 'p1', '2026-12-02T10:00:00', null), post('d004', 'p2', '2026-11-10T09:00:00', null)],
  employees: [{ id: 'A', code: 'EMP-001', name: 'พนักงาน A', active: true, created_at: '2026-10-01T00:00:00Z' }, { id: 'B', code: 'EMP-002', name: 'พนักงาน B', active: true, created_at: '2026-10-01T00:00:00Z' }],
  assignments: [
    { id: 'x1', page_id: 'p1', employee_id: 'A', start_date: '2026-11-01', end_date: '2026-11-20', created_at: '2026-11-01T00:00:00Z' },
    { id: 'x2', page_id: 'p1', employee_id: 'B', start_date: '2026-11-20', end_date: null, created_at: '2026-11-20T00:00:00Z' },
    { id: 'x3', page_id: 'p2', employee_id: 'A', start_date: '2026-10-15', end_date: null, created_at: '2026-10-15T00:00:00Z' }],
});

test('current assignee and pages per employee', () => {
  assert.equal(assigneeOf('p1').name, 'พนักงาน B');
  assert.equal(assigneeOf('p2').name, 'พนักงาน A');
  assert.equal(assigneeOf('p3'), null);
  assert.deepEqual(empPages('A').map(p => p.id), ['p2']);
});

test('periods: full month vs month-to-date compared with the same days of last month', () => {
  const nov = period('2026-11'), dec = period('2026-12');
  assert.equal(nov.days, 30); assert.equal(nov.cur, false);
  assert.equal(nov.from, idxOf('2026-11-01')); assert.equal(nov.to, idxOf('2026-11-30'));
  assert.equal(dec.cur, true); assert.equal(dec.days, 9);
  assert.equal(dec.prev.from, idxOf('2026-11-01')); assert.equal(dec.prev.to, idxOf('2026-11-09'));
  assert.equal(period('2026-03').prev, null);   // older than the 180 loaded days
  const saved = D.today;
  D.today = new Date(2027, 2, 31);                 // 31 Mar: compared with 1–28 Feb, not spilling into March
  assert.equal(period('2027-03').prev.to, idxOf('2027-02-28'));
  D.today = saved;
  assert.equal(months()[0], '2026-12');
  assert.equal(months().at(-1), '2026-06');   // 180 loaded days reach back to 13 June 2026
});

test('A → B on 20 Nov: each keeps the results of their own days', () => {
  const nov = period('2026-11');
  assert.deepEqual(ranges('p1', 'A', nov.from, nov.to), [[idxOf('2026-11-01'), idxOf('2026-11-19')]]);
  const a = perf('A', nov), b = perf('B', nov);
  assert.equal(a.pages, 2); assert.equal(b.pages, 1);
  assert.equal(a.views, 19 * 100);             // p1 for 1–19 Nov; p2 is Public so it adds no views (not 0)
  assert.equal(a.viewPages, 1); assert.equal(a.avgPage, 1900);
  assert.equal(b.views, 11 * 100);             // p1 for 20–30 Nov
  assert.equal(a.posts, 2); assert.equal(a.avgPost, 1000);   // p1 5 Nov (1000 views) + p2 10 Nov (no views)
  assert.equal(b.posts, 1); assert.equal(b.avgPost, 3000);
  assert.equal(a.folChange, 190 + 0);          // p1 1000 → 1190 while A was responsible; p2 unchanged
  assert.equal(b.folChange, 110);              // p1 1190 → 1300
  assert.equal(a.followers, 500);              // on 30 Nov A only has p2
  assert.equal(b.followers, 1300);
});

test('unassigned pages are reported separately and growth compares like-for-like days', () => {
  const dec = period('2026-12');
  const none = perfCmp(null, dec);
  assert.equal(none.pages, 1); assert.deepEqual(none.ids, ['p3']);
  assert.equal(none.views, 9 * 50); assert.equal(none.prev.views, 9 * 50); assert.equal(none.growth, 0);
  const b = perfCmp('B', dec);
  assert.equal(b.views, 9 * 200); assert.equal(b.prev.views, null); assert.equal(b.growth, null);
  assert.equal(b.current, 1);
  const a = perfCmp('A', dec);
  assert.equal(a.views, null);                 // only a Public page this month: no view data, not zero
  assert.equal(a.prev.views, 9 * 100);
});

test('zero-length assignment (changed on the same day) credits nothing', () => {
  D.asg.push({ id: 'x4', page: 'p3', emp: 'A', start: '2026-12-05', end: '2026-12-05', si: idxOf('2026-12-05'), ei: idxOf('2026-12-05'), created: new Date() });
  assert.equal(perf('A', period('2026-12')).pages, 1);   // still only p2
  assert.equal(perf(null, period('2026-12')).views, 9 * 50);
  D.asg.pop();
});
