// Per-page statistics report: ranges like Facebook's, Meta's daily numbers first, labelled estimates otherwise.
import test from 'node:test';
import assert from 'node:assert/strict';
import { D, ingest, idxOf } from '../public/js/state.js';
import { rperiod, pageStats, reportRows, rtotals, reportText, watchText, netFollows } from '../public/js/stats.js';

const day = (s, n) => { const d = new Date(s + 'T00:00:00'); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const page = (id, name, src, url) => ({ id, name, meta_page_id: 'm' + id, source_type: src, status: src === 'PUBLIC' ? 'PUBLIC' : 'CONNECTED', followers_count: 1,
  added_at: '2026-06-01T00:00:00Z', is_demo: false, has_insights: src === 'AUTHORIZED', page_url: url || null });
const metrics = [];
for (let i = 0; i < 60; i++) {
  const d = day('2026-10-13', i); // 13 Oct … 11 Dec (today)
  // s1: Meta sends every daily figure
  metrics.push({ page_id: 's1', d, metric_name: 'page_views', v: 1000, av: 'AVAILABLE' }, { page_id: 's1', d, metric_name: 'page_follows_new', v: 10, av: 'AVAILABLE' },
    { page_id: 's1', d, metric_name: 'page_engagement', v: 50, av: 'AVAILABLE' }, { page_id: 's1', d, metric_name: 'page_views_3s', v: 400, av: 'AVAILABLE' },
    { page_id: 's1', d, metric_name: 'page_watch_ms', v: 3600e3, av: 'AVAILABLE' });
  // s2: only views and follower snapshots (5000 on 13 Oct, +20 a day)
  metrics.push({ page_id: 's2', d, metric_name: 'page_views', v: 500, av: 'AVAILABLE' }, { page_id: 's2', d, metric_name: 'page_followers', v: 5000 + i * 20, av: 'AVAILABLE' },
    { page_id: 's2', d, metric_name: 'page_follows_new', v: null, av: 'UNAVAILABLE' });
}
const clip = (id, pageId, at, x = {}) => ({ id, page_id: pageId, meta_post_id: id, type: 'reel', message: 'คลิป ' + id, published_at: at, collected_at: at,
  views: 1000, views_av: 'AVAILABLE', reactions: 30, comments: 5, shares: 5, views_60s: x.v60 ?? null, views_3s: x.v3 ?? null, watch_ms: x.wt ?? null });
ingest({
  today: '2026-12-11', user: {}, metrics, jobs: [], connections: [], calendar: [], scheduled: [],
  pages: [page('s1', 'หนังสั้น ซีรีส์ฟินฟิน', 'AUTHORIZED', 'https://www.facebook.com/profile.php?id=61597318855781'), page('s2', 'หนังสั้น พากย์ไทย', 'AUTHORIZED'),
    page('s3', 'หนังสั้น ช็อตเด็ด', 'AUTHORIZED'), page('s4', 'เพจคู่แข่ง', 'PUBLIC')],
  posts: [
    clip('c1', 's1', '2026-11-20T10:00:00', { v60: 100 }), clip('c2', 's1', '2026-12-05T10:00:00', { v60: 200 }),
    clip('c3', 's1', '2026-11-01T10:00:00', { v60: 999 }),            // before the range: not counted
    clip('c4', 's1', '2026-12-11T09:00:00', { v60: 555 }),            // today: after the range
    clip('d1', 's2', '2026-11-15T10:00:00', { v60: 40, v3: 300, wt: 90e3 }), clip('d2', 's2', '2026-12-01T10:00:00', { v3: 200, wt: 30e3 }),
  ],
});
const at = idxOf;

test('ranges end yesterday, like Facebook', () => {
  const p = rperiod('28');
  assert.deepEqual([p.from, p.to, p.days], [at('2026-11-13'), at('2026-12-10'), 28]);
  assert.equal(p.text, '28 วันล่าสุด: 13 พ.ย. – 10 ธ.ค. 2569');
  assert.deepEqual([p.prev.from, p.prev.to], [at('2026-10-16'), at('2026-11-12')]);
  assert.equal(rperiod('1').text, 'เมื่อวาน: 10 ธ.ค. 2569');
  const m0 = rperiod('m0'), m1 = rperiod('m1');
  assert.deepEqual([m0.from, m0.to, m0.prev.from, m0.prev.to], [at('2026-12-01'), at('2026-12-10'), at('2026-11-01'), at('2026-11-10')]);
  assert.deepEqual([m1.from, m1.to, m1.prev.from, m1.prev.to], [at('2026-11-01'), at('2026-11-30'), at('2026-10-01'), at('2026-10-31')]);
  assert.equal(rperiod('nonsense').key, '28');
});

test("Meta's daily page figures are used as they are", () => {
  const r = pageStats(D.pages[0], rperiod('28'));
  assert.deepEqual([r.views, r.follows, r.eng, r.v3, r.wt], [28000, 280, 1400, 11200, 28 * 3600e3]);
  assert.deepEqual([r.folEst, r.engEst, r.v3Est, r.wtEst], [false, false, false, false]);
  assert.equal(r.v60, 300, '1-minute views add up clips published in the range');
  assert.equal(r.clips, 2);
});

test('without daily figures, numbers are estimated and marked', () => {
  const per = rperiod('28'), r = pageStats(D.pages[1], per);
  assert.equal(r.follows, 560, 'follower snapshot on 10 Dec minus the one on 12 Nov');
  assert.equal(netFollows(D.pages[1], per.from, per.to), 560);
  assert.ok(r.folEst && r.engEst && r.v3Est && r.wtEst);
  assert.equal(r.eng, 80, 'reactions + comments + shares of posts in the range');
  assert.deepEqual([r.v3, r.wt, r.v60], [500, 120e3, 40]);
});

test('Public pages are left out; pages without clips count as new', () => {
  const rows = reportRows(rperiod('28')), t = rtotals(rows);
  assert.deepEqual(rows.map(r => r.p.id), ['s1', 's2', 's3']);
  assert.deepEqual([t.active, t.fresh, t.views, t.follows, t.folEst], [2, 1, 42000, 840, true]);
});

test("watch time is written the way the team writes it", () => {
  const s = (d, h, m, x) => ((d * 24 + h) * 3600 + m * 60 + x) * 1000;
  assert.equal(watchText(s(1154, 9, 0, 0)), '1154 วัน 9 ชั่วโมง');
  assert.equal(watchText(s(0, 0, 28, 12)), '28 นาที 12 วิ');
  assert.equal(watchText(s(0, 3, 5, 0)), '3 ชั่วโมง 5 นาที');
  assert.equal(watchText(45e3), '45 วิ');
  assert.equal(watchText(null), null);
});

test('the copied report follows the team format', () => {
  const per = rperiod('28'), rows = reportRows(per).sort((a, b) => (b.views ?? -1) - (a.views ?? -1));
  const txt = reportText(rows, per).split('\n');
  assert.deepEqual(txt.slice(0, 12), ['📊 รายงานสถิติแยกตามเพจ', '28 วันล่าสุด: 13 พ.ย. – 10 ธ.ค. 2569', '',
    'เพจที่ 1 หนังสั้น ซีรีส์ฟินฟิน', 'https://www.facebook.com/profile.php?id=61597318855781',
    '- ยอดวิว: 28,000', '- ผู้ติดตามเพิ่ม: 280 คน', '- Engagement: 1,400', '- 3-second views: 11,200', '- 1-minute views: 300', '- Watch time: 1 วัน 4 ชั่วโมง', '']);
  assert.equal(txt[12], 'เพจที่ 2 หนังสั้น พากย์ไทย');
  assert.equal(txt[13], 'https://www.facebook.com/ms2', 'pages without a stored link use their Page ID');
  assert.equal(txt[15], '- ผู้ติดตามเพิ่ม: ประมาณ 560 คน');
  assert.deepEqual(txt.slice(-7), ['————————————', '', 'เพจที่ใช้งานตอนนี้ 2 เพจ', 'เพจใหม่พึ่งสร้างยังไม่ลงคลิป 1 เพจ',
    '- ยอดวิวรวม: 42,000 Views', '- ผู้ติดตามเพิ่มรวม: ประมาณ 840 คน', '- Engagement รวม: ประมาณ 1,480']);
});

test('a page that posted no clip in the range says so instead of 0', () => {
  const per = rperiod('7'), rows = reportRows(per), s2 = rows.find(r => r.p.id === 's2'); // 4–10 Dec: s2's last clip is from 1 Dec
  assert.deepEqual([s2.active, s2.clips, s2.v60], [true, 0, null]);
  const txt = reportText(rows, per).split('\n'), at2 = txt.indexOf('https://www.facebook.com/ms2');
  assert.equal(txt[at2 + 5], '- 1-minute views: ไม่มีคลิปใหม่ในช่วงนี้');
  assert.equal(txt[at2 + 4], '- 3-second views: ไม่มีข้อมูล', 'no daily figure and no clip to estimate from');
});
