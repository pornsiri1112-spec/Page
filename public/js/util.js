// Formatting helpers, constants and icons shared by every screen.
export const TM = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
export const TMF = ['มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน', 'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'];
export const WD = ['อา.', 'จ.', 'อ.', 'พ.', 'พฤ.', 'ศ.', 'ส.'];
export const fD = d => d.getDate() + ' ' + TM[d.getMonth()];
export const fDY = d => fD(d) + ' ' + String(d.getFullYear() + 543).slice(2);
export const hm = d => String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
export const fDT = d => (d ? fDY(d) + ' ' + hm(d) : '—');
export const rel = d => {
  if (!d) return 'ยังไม่เคยซิงก์';
  const m = Math.round((Date.now() - d) / 6e4);
  return m < 1 ? 'เมื่อสักครู่' : m < 60 ? m + ' นาทีที่แล้ว' : m < 1440 ? Math.round(m / 60) + ' ชม.ที่แล้ว' : Math.round(m / 1440) + ' วันที่แล้ว';
};
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const n0 = x => (x == null ? '—' : Math.round(x).toLocaleString('th-TH'));
export const kf = x => (x == null ? '—' : x >= 1e6 ? (x / 1e6).toFixed(x >= 1e7 ? 0 : 1) + 'M' : x >= 1e3 ? (x / 1e3).toFixed(x >= 1e5 ? 0 : 1) + 'K' : String(Math.round(x)));
export const pc = x => (x == null ? '—' : (x * 100).toFixed(2) + '%');
export const sum = (a, f) => a.reduce((t, x) => t + (f(x) || 0), 0);
export const sameDay = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();

export const TYPE = { video: 'วิดีโอ', reel: 'Reels', image: 'รูปภาพ', link: 'ลิงก์', text: 'ข้อความ' };
export const isVid = x => x.type === 'video' || x.type === 'reel';
export const KIND = { text: 'ข้อความ', image: 'รูปภาพ', multi_image: 'หลายรูป', video: 'วิดีโอ', reel: 'Reels' };
export const toLocalInput = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}T${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
export const COLORS = ['#6C4DFF', '#3B82F6', '#EC4899', '#F59E0B', '#14B8A6', '#8B5CF6', '#22C55E', '#EF4444', '#0EA5E9', '#A855F7', '#F97316', '#64748B'];

export const AV = {
  AVAILABLE: ['มีข้อมูล', 'b-ok', 'ดึงข้อมูลได้ตามปกติ'],
  UNAVAILABLE: ['ไม่มีข้อมูล', 'b-mute', 'Meta ไม่ส่งข้อมูลนี้กลับมา'],
  NOT_SUPPORTED: ['ไม่รองรับ', 'b-mute', 'เพจ Public: Meta ไม่เปิดเผยตัวเลขนี้แก่ผู้ที่ไม่ใช่แอดมิน'],
  PERMISSION_REQUIRED: ['ต้องขอสิทธิ์', 'b-warn', 'ยังไม่ได้รับสิทธิ์ read_insights จากเพจนี้'],
  SYNC_FAILED: ['ซิงก์ล้มเหลว', 'b-bad', 'การซิงก์ล่าสุดไม่สำเร็จ ข้อมูลอาจไม่เป็นปัจจุบัน'],
};
export const ST = {
  CONNECTED: ['เชื่อมต่อแล้ว', 'b-ok'], TOKEN_EXPIRING: ['Token ใกล้หมดอายุ', 'b-warn'], SYNC_FAILED: ['ซิงก์ล้มเหลว', 'b-bad'],
  DISCONNECTED: ['ตัดการเชื่อมต่อ', 'b-bad'], PUBLIC: ['ข้อมูลสาธารณะ', 'b-info'], SYNCING: ['กำลังซิงก์', 'b-pri'],
  PUBLISHED: ['เผยแพร่แล้ว', 'b-ok'], SCHEDULED: ['ตั้งเวลาแล้ว', 'b-info'], DRAFT: ['แบบร่าง', 'b-mute'], MISSED: ['พลาดกำหนด', 'b-bad'],
  VALID: ['ใช้งานได้', 'b-ok'], EXPIRING: ['ใกล้หมดอายุ', 'b-warn'], REVOKED: ['ถูกเพิกถอน', 'b-bad'],
  SUCCESS: ['สำเร็จ', 'b-ok'], FAILED: ['ล้มเหลว', 'b-bad'], WARNING: ['คำเตือน', 'b-warn'], RUNNING: ['กำลังทำงาน', 'b-pri'], QUEUED: ['รอคิว', 'b-mute'],
  PENDING: ['กำลังส่ง', 'b-mute'], PROCESSING: ['Meta กำลังประมวลผล', 'b-pri'], CANCELLED: ['ยกเลิกแล้ว', 'b-mute'],
};
export const DEF = {
  views: 'จำนวนครั้งที่เนื้อหาถูกแสดง/เล่น (Meta views) เฉพาะเพจที่เชื่อมแบบ Authorized และมีสิทธิ์ Insights',
  engagement: 'Reactions + Comments + Shares (นับได้ทั้ง Authorized และ Public)',
  er: 'Engagement ÷ Views เฉพาะโพสต์ที่มียอดวิว',
  followers: 'จำนวนผู้ติดตามเพจ ณ วันล่าสุดที่ซิงก์',
  posts: 'จำนวนโพสต์ที่เผยแพร่ในช่วงวันที่เลือก',
  videos: 'วิดีโอและ Reels ที่เผยแพร่ในช่วงวันที่เลือก',
  pages: 'จำนวนเพจทั้งหมดในระบบ (Authorized + Public)',
};

const IC = { dash: 'M3 3h7v9H3zM14 3h7v5h-7zM14 12h7v9h-7zM3 16h7v5H3z', pages: 'M4 4h16v16H4zM4 9h16M9 9v11', posts: 'M5 3h14v18H5zM8 8h8M8 12h8M8 16h5', video: 'M3 6h13v12H3zM16 10l5-3v10l-5-3', chart: 'M4 20V11M10 20V5M16 20v-6M2 20h20', cal: 'M3 5h18v16H3zM3 10h18M8 3v4M16 3v4', link: 'M10 14a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1 1M14 10a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1-1', refresh: 'M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7', bell: 'M6 16v-5a6 6 0 1 1 12 0v5l2 2H4zM10 21h4', menu: 'M3 6h18M3 12h18M3 18h18', x: 'M6 6l12 12M18 6L6 18', search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM21 21l-5-5', eye: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z', heart: 'M12 20s-7-4.5-7-10a4 4 0 0 1 7-2.5A4 4 0 0 1 19 10c0 5.5-7 10-7 10z', users: 'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM2 21a7 7 0 0 1 14 0M17 11a3 3 0 1 0 0-6M22 21a6 6 0 0 0-4-5.6', play: 'M8 5v14l11-7z', plus: 'M12 5v14M5 12h14', ext: 'M14 4h6v6M20 4l-9 9M18 14v6H4V6h6', trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13', down: 'M12 4v12M6 10l6 6 6-6M4 20h16', check: 'M5 12l5 5 9-10', alert: 'M12 3l10 18H2zM12 10v4M12 17v.5', grid: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z', list: 'M8 6h13M8 12h13M8 18h13M3 6h1M3 12h1M3 18h1', chev: 'M9 6l6 6-6 6', chevl: 'M15 6l-6 6 6 6', globe: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18', lock: 'M6 11h12v10H6zM8 11V7a4 4 0 0 1 8 0v4', filter: 'M3 5h18l-7 8v6l-4 2v-8z', logout: 'M15 4h4v16h-4M10 8l-4 4 4 4M6 12h11', edit: 'M4 20h4L19 9l-4-4L4 16zM14 6l4 4', msg: 'M4 5h16v11H8l-4 4z', share: 'M4 12v8h16v-8M12 3v12M7 8l5-5 5 5', shield: 'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z', img: 'M3 5h18v14H3zM3 16l5-5 4 4 3-3 6 6M15 9h.01', text: 'M5 6h14M12 6v13M9 19h6', clock: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2', copy: 'M8 8h12v12H8zM4 16V4h12' };
export const I = (n, s = 18) => `<svg class="ic" width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${IC[n]}"/></svg>`;
export const TICON = { video: 'video', reel: 'play', image: 'img', link: 'link', text: 'text' };

export function downloadCsv(filename, head, rows) {
  const q = v => { const s = String(v ?? ''); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  const text = '﻿' + [head, ...rows].map(r => r.map(q).join(',')).join('\n'); // BOM so Excel reads Thai correctly
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' })), download: filename });
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
