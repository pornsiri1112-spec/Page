// Invite page: lets a page owner connect their own page without a web login.
import { esc, kf, I } from './util.js';
import { api } from './api.js';

const box = document.getElementById('box');
const q = new URLSearchParams(location.search);
const invite = q.get('i');
const state = { list: [], sel: new Set(), busy: false, missing: [] };
const head = `<div class="logo" style="color:var(--t1);padding:0 0 16px"><b style="color:#fff">PM</b><span>Page Management<small style="color:var(--t2)">เชื่อมต่อเพจเข้าระบบ</small></span></div>`;
const show = html => { box.innerHTML = head + html; };
const fail = msg => show(`<div class="banner bad">${I('alert')}<span>${esc(msg)}${/not active|ไม่ได้|permission|สิทธิ์/i.test(msg) ? '<br><span class="cap">ถ้าเป็นเรื่องสิทธิ์ ให้ผู้ดูแลตรวจว่าเพิ่มบัญชีของคุณเป็น Tester ในแอป Meta แล้ว</span>' : ''}</span></div>${invite ? `<a class="btn" style="margin-top:16px;text-decoration:none" href="/api/meta/connect?invite=${encodeURIComponent(invite)}">ลองเชื่อมต่ออีกครั้ง</a>` : ''}`);

function renderPick() {
  show(`<h1 style="font-size:22px;margin:0 0 4px">เลือกเพจที่จะเชื่อม</h1><p class="cap" style="margin:0 0 8px">ระบบจะอ่านข้อมูลโพสต์และยอดวิวของเพจที่เลือก และทีมจะใช้ตั้งเวลาโพสต์ลงเพจได้ ไม่แก้ไขหรือลบโพสต์เดิมของคุณ</p>
  ${state.missing.length ? `<div class="banner warn">${I('alert')}<span>ไม่ได้รับสิทธิ์: ${esc(state.missing.join(', '))} ข้อมูลบางส่วน (เช่น ยอดวิว) อาจดูไม่ได้</span></div>` : ''}
  ${state.list.map(p => `<button class="pick" data-id="${esc(p.id)}" aria-pressed="${state.sel.has(p.id)}" ${p.exists ? 'disabled' : ''}><span class="cb">${state.sel.has(p.id) ? I('check', 14) : ''}</span><span><b style="font-weight:500">${esc(p.name)}</b><br><span class="cap">Page ID ${esc(p.id)}${p.followers != null ? ' · ' + kf(p.followers) + ' ผู้ติดตาม' : ''}</span></span><span class="sp"></span>${p.exists ? '<span class="badge b-mute">มีในระบบแล้ว</span>' : ''}</button>`).join('') || '<p>บัญชีนี้ไม่มีเพจที่เป็นแอดมิน</p>'}
  <button class="btn" id="save" style="width:100%;margin-top:16px;height:46px" ${state.sel.size && !state.busy ? '' : 'disabled'}>${state.busy ? '<span class="spin"></span> กำลังบันทึก' : `เชื่อมต่อ ${state.sel.size} เพจ`}</button>`);
}
box.addEventListener('click', async e => {
  const b = e.target.closest('.pick');
  if (b && !b.disabled) { const id = b.dataset.id; state.sel.has(id) ? state.sel.delete(id) : state.sel.add(id); renderPick(); return; }
  if (e.target.closest('#save')) {
    state.busy = true; renderPick();
    try {
      const r = await api('/api/meta/select-pages', { method: 'POST', body: { pending: q.get('pending'), invite, pageIds: [...state.sel] } });
      show(`<div class="empty"><span class="ei" style="color:var(--ok)">${I('check', 24)}</span><b>เชื่อมต่อสำเร็จ ${r.pages.length} เพจ</b><span>${r.pages.map(p => esc(p.name)).join(', ')}</span><span>ระบบจะเริ่มดึงข้อมูลภายใน 1 ชั่วโมง ปิดหน้านี้ได้เลย</span></div>`);
    } catch (err) { state.busy = false; fail(err.message); }
  }
});

(async () => {
  if (!invite) return fail('ลิงก์ไม่ถูกต้อง กรุณาขอลิงก์ใหม่จากผู้ดูแลระบบ');
  if (q.get('error')) return fail(q.get('error'));
  if (q.get('pending')) {
    try {
      const r = await api(`/api/meta/pending/${encodeURIComponent(q.get('pending'))}?invite=${encodeURIComponent(invite)}`);
      state.list = r.pages; state.missing = r.missingScopes || [];
      r.pages.filter(p => !p.exists).forEach(p => state.sel.add(p.id));
      return renderPick();
    } catch (err) { return fail(err.message); }
  }
  try {
    const r = await api(`/api/meta/invite-check?i=${encodeURIComponent(invite)}`);
    show(`<h1 style="font-size:22px;margin:0 0 6px">เชื่อมต่อเพจของคุณ</h1>
    <p style="margin:0 0 12px">ทีมขอให้คุณเชื่อมต่อเพจ Facebook ที่คุณเป็นแอดมิน เพื่อให้ระบบดึงยอดวิวและข้อมูลโพสต์มาแสดงบนแดชบอร์ดของทีม</p>
    <div class="secn">${I('shield', 18)}<span>ระบบขอสิทธิ์<b>อ่านข้อมูลเพจ</b> และ<b>สร้าง/ตั้งเวลาโพสต์</b>ในนามเพจ (เพื่อให้ทีมตั้งเวลาโพสต์ได้) ไม่เห็นรหัสผ่านของคุณ · ยกเลิกได้ทุกเมื่อในการตั้งค่า Facebook</span></div>
    <a class="btn" style="width:100%;margin-top:18px;height:46px;text-decoration:none" href="/api/meta/connect?invite=${encodeURIComponent(invite)}">${I('link', 16)}เชื่อมต่อด้วย Facebook</a>
    <p class="cap" style="margin:12px 0 0">ใช้บัญชี Facebook ที่เป็นแอดมินของเพจ ถ้า Facebook ขึ้นว่า <b>"App not active"</b> ให้แจ้งผู้ดูแลระบบเพิ่มบัญชีของคุณเป็นผู้ทดสอบ (Tester) แล้วกดยอมรับคำเชิญที่ developers.facebook.com/requests จากนั้นกดปุ่มนี้อีกครั้ง</p>
    <p class="cap" style="margin:12px 0 0">ลิงก์นี้ใช้ได้ถึง ${new Date(r.expires_at).toLocaleString('th-TH')}</p>`);
  } catch (err) { fail(err.message); }
})();
