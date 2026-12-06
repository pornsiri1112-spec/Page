// Page owner flow: submit Facebook profile → wait for approval → accept Tester invite → connect page.
import { esc, I } from './util.js';
import { api } from './api.js';

const box = document.getElementById('box');
const t = new URLSearchParams(location.search).get('t');
const head = `<div class="logo" style="color:var(--t1);padding:0 0 16px"><b style="color:#fff">PM</b><span>Page Management<small style="color:var(--t2)">ขอเชื่อมต่อเพจเข้าระบบ</small></span></div>`;
const show = html => { box.innerHTML = head + html; };
const step = (n, title, body, state) => `<div class="chk" style="align-items:flex-start"><span class="dot" style="width:28px;height:28px;border-radius:50%;display:grid;place-items:center;flex:none;font-weight:600;${state === 'done' ? 'background:var(--ok);color:#fff' : state === 'now' ? 'background:var(--pri);color:#fff' : 'background:var(--soft);color:var(--t2)'}">${state === 'done' ? I('check', 14) : n}</span><span style="flex:1"><b style="font-weight:600">${title}</b>${body ? `<div style="margin-top:6px">${body}</div>` : ''}</span></div>`;

function form(err = '', v = {}) {
  show(`<h1 style="font-size:22px;margin:0 0 6px">ขอเชื่อมต่อเพจของคุณ</h1>
  <p class="cap" style="margin:0 0 4px;font-size:14px">กรอกข้อมูลด้านล่าง ผู้ดูแลระบบจะตรวจสอบและส่งลิงก์ให้คุณเชื่อมเพจ</p>
  <form id="f" novalidate>
    <div class="fld"><label for="r-name">ชื่อของคุณ</label><input id="r-name" value="${esc(v.name || '')}" required></div>
    <div class="fld"><label for="r-profile">ลิงก์โปรไฟล์ Facebook ที่เป็นแอดมินเพจ</label><input id="r-profile" type="url" value="${esc(v.profile_url || '')}" placeholder="https://www.facebook.com/..." required>
      <span class="cap">วิธีหา: เปิด <a href="https://www.facebook.com/me" target="_blank" rel="noopener">facebook.com/me</a> ด้วยบัญชีที่ถือเพจ แล้วคัดลอกที่อยู่เว็บด้านบนมาวาง</span></div>
    <div class="fld"><label for="r-pages">ชื่อเพจ หรือลิงก์เพจที่จะเชื่อม</label><input id="r-pages" value="${esc(v.pages || '')}" placeholder="เช่น หนังสั้นใหม่ ในใจฉัน" required></div>
    <div class="fld"><label for="r-contact">เบอร์โทร / LINE / อีเมล (ไม่บังคับ)</label><input id="r-contact" value="${esc(v.contact || '')}"></div>
    <input id="r-web" tabindex="-1" autocomplete="off" style="position:absolute;left:-9999px" aria-hidden="true">
    ${err ? `<div class="err" role="alert">${I('alert', 16)}${esc(err)}</div>` : ''}
    <button class="btn" id="send" style="width:100%;margin-top:18px;height:46px">ส่งคำขอ</button>
  </form>`);
  document.getElementById('f').addEventListener('submit', async e => {
    e.preventDefault();
    const val = { name: document.getElementById('r-name').value, profile_url: document.getElementById('r-profile').value, pages: document.getElementById('r-pages').value, contact: document.getElementById('r-contact').value, website: document.getElementById('r-web').value };
    const btn = document.getElementById('send'); btn.disabled = true; btn.innerHTML = '<span class="spin"></span> กำลังส่ง';
    try {
      const r = await api('/api/access-requests', { method: 'POST', body: val });
      if (!r.status_url) return show('<p>ส่งคำขอแล้ว</p>');
      const url = r.status_url.startsWith('http') ? r.status_url : location.origin + r.status_url;
      history.replaceState(null, '', url.slice(url.indexOf('/request.html')));
      show(`<div class="empty" style="padding:8px 0 16px"><span class="ei" style="color:var(--ok)">${I('check', 24)}</span><b>ส่งคำขอแล้ว</b><span>ผู้ดูแลระบบจะตรวจสอบ แล้วลิงก์เชื่อมต่อจะขึ้นในหน้านี้</span></div>
      <div class="banner warn">${I('alert')}<span><b>เก็บลิงก์นี้ไว้</b> (บุ๊กมาร์กหน้านี้ หรือคัดลอกไว้) เพื่อกลับมาดูสถานะและกดเชื่อมเพจ<br><input readonly value="${esc(url)}" style="width:100%;margin-top:8px;height:40px;border:1px solid var(--line);border-radius:10px;padding:0 10px;font-size:13px;background:var(--surface)" onclick="this.select()"></span></div>
      <a class="btn2" style="margin-top:14px;text-decoration:none" href="${esc(url)}">ดูสถานะ</a>`);
    } catch (err) { form(err.message, val); }
  });
}

async function status() {
  let r;
  try { r = await api(`/api/access-requests/status?t=${encodeURIComponent(t)}`); }
  catch (e) { return show(`<div class="banner bad">${I('alert')}<span>${esc(e.message)}</span></div><a class="btn" style="margin-top:16px;text-decoration:none" href="/request.html">ส่งคำขอใหม่</a>`); }
  if (r.status === 'REJECTED') return show(`<h1 style="font-size:22px;margin:0 0 6px">คำขอไม่ได้รับการอนุมัติ</h1>${r.note ? `<p>${esc(r.note)}</p>` : ''}<p class="cap">ติดต่อผู้ดูแลระบบหากมีคำถาม</p>`);
  const approved = r.status === 'APPROVED' || r.status === 'CONNECTED', done = r.status === 'CONNECTED';
  show(`<h1 style="font-size:22px;margin:0 0 4px">สถานะคำขอของ ${esc(r.name)}</h1><p class="cap" style="margin:0 0 10px">เพจ: ${esc(r.pages || '')}</p>
  ${step(1, 'ส่งคำขอแล้ว', '', 'done')}
  ${step(2, approved ? 'ผู้ดูแลอนุมัติแล้ว' : 'รอผู้ดูแลระบบตรวจสอบ', approved ? '' : '<span class="cap">หน้านี้จะอัปเดตเอง ไม่ต้องรีเฟรช</span>', approved ? 'done' : 'now')}
  ${step(3, 'กดยอมรับคำเชิญจาก Facebook', approved && !done ? `<span class="cap">เปิดลิงก์นี้ด้วยบัญชี Facebook ที่ถือเพจ แล้วกด <b>Accept</b> (ถ้าขึ้นปุ่ม Get Started ให้สมัครสั้นๆ ก่อน)</span><br><a class="btn2" style="margin-top:8px;text-decoration:none" href="https://developers.facebook.com/requests/" target="_blank" rel="noopener">${I('ext', 16)}เปิดหน้ายอมรับคำเชิญ</a>` : '', done ? 'done' : approved ? 'now' : '')}
  ${step(4, done ? 'เชื่อมต่อเพจเรียบร้อย' : 'เชื่อมต่อเพจ', approved && !done && r.invite_url ? `<span class="cap">หลังกดยอมรับในข้อ 3 แล้ว กดปุ่มนี้ เลือกเพจของคุณ</span><br><a class="btn" style="margin-top:8px;text-decoration:none" href="${esc(r.invite_url)}">${I('link', 16)}เชื่อมต่อเพจด้วย Facebook</a>${r.invite_expires_at ? `<div class="cap" style="margin-top:6px">ลิงก์ใช้ได้ถึง ${new Date(r.invite_expires_at).toLocaleString('th-TH')}</div>` : ''}` : done ? '<span class="cap">ระบบจะเริ่มดึงข้อมูลภายใน 1 ชั่วโมง ปิดหน้านี้ได้เลย</span>' : '', done ? 'done' : '')}`);
  if (!approved) setTimeout(status, 20000);
}

if (t) status(); else form();
