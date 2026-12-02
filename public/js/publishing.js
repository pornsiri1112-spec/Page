// Post composer and scheduled-post views (v1.1: scheduled publishing).
import { I, esc, fDT, rel, KIND, ST, toLocalInput } from './util.js';
import { S, D, pg } from './state.js';
import { StatusBadge, PageAvatar, PageName, EmptyState, LoadingSkeleton } from './components.js';

export const EDITABLE = ['PENDING', 'SCHEDULED', 'FAILED'];
const TYPES = [['text', 'ข้อความ', 'text'], ['image', 'รูปภาพ', 'img'], ['video', 'วิดีโอ', 'video'], ['reel', 'Reels', 'play']];
const HINT = {
  text: 'ข้อความ และลิงก์ (ถ้ามี) Facebook จะแสดงตัวอย่างลิงก์ให้อัตโนมัติ',
  image: 'รูปภาพ 1–10 รูป · JPG, PNG, GIF, WEBP · ไม่เกิน 10MB ต่อรูป',
  video: 'วิดีโอ 1 ไฟล์ · MP4 หรือ MOV · ไม่เกิน 1GB',
  reel: 'Reels 1 ไฟล์ · แนวตั้ง 9:16 · ยาว 3–90 วินาที · MP4 หรือ MOV',
};
export const publishable = () => D.pages.filter(p => p.src === 'AUTHORIZED');
export const defaultAt = () => { const d = new Date(Date.now() + 60 * 60e3); d.setMinutes(Math.ceil(d.getMinutes() / 15) * 15, 0, 0); return toLocalInput(d); };
export const minAt = () => toLocalInput(new Date(Date.now() + (D.schedule.minMinutes + 1) * 60e3));
export const maxAt = () => toLocalInput(new Date(Date.now() + D.schedule.maxDays * 864e5));
const uploading = m => m.media.some(x => x.uploading);
const thumb = (x, size = 64) => x.type?.startsWith('video/')
  ? `<span class="th" style="--h:270;width:${size}px;height:${size}px">${I('video', 20)}</span>`
  : `<span class="th" style="--h:250;width:${size}px;height:${size}px"><img src="${esc(x.preview || x.url)}" alt="" referrerpolicy="no-referrer" onerror="this.remove()"></span>`;

export function Composer(m) {
  if (m.results) {
    const ok = m.results.filter(r => r.ok).length;
    return `<h2>${ok === m.results.length ? 'ส่งโพสต์สำเร็จ' : ok ? 'ส่งสำเร็จบางเพจ' : 'ส่งโพสต์ไม่สำเร็จ'}</h2>
    <p class="cap" style="font-size:14px;margin:0 0 8px">${m.when === 'later' ? 'Meta จะเผยแพร่ให้เองตามเวลาที่ตั้งไว้ ดูและแก้ไขได้ใน Content Calendar' : 'โพสต์ทันทีแล้ว วิดีโอและ Reels อาจใช้เวลาประมวลผลสักครู่'}</p>
    ${m.results.map(r => `<div class="chk"><span style="flex:1"><b style="font-weight:500">${esc(r.name || pg(r.page_id)?.name || '')}</b>${r.message ? `<br><span class="cap" style="color:var(--bad)">${esc(r.message)}</span>` : ''}</span>${StatusBadge(r.status || (r.ok ? 'SUCCESS' : 'FAILED'))}</div>`).join('')}
    <div class="mact"><button class="btn2" data-act="closeModal">ปิด</button><button class="btn2" data-act="nav" data-a="calendar">ไปที่ปฏิทิน</button><button class="btn" data-act="compose">${I('plus', 16)}สร้างโพสต์ใหม่</button></div>`;
  }
  const pages = publishable(), sel = m.pages, selPages = pages.filter(p => sel.has(p.id)), first = selPages[0];
  const blocked = pages.filter(p => !p.canPublish);
  const pageChips = pages.length ? `<div class="chips">${pages.map(p => {
    const dis = !p.canPublish || (m.editId && !sel.has(p.id));
    return `<button class="chip" data-act="cmpPage" data-a="${p.id}" aria-pressed="${sel.has(p.id)}" ${dis ? 'disabled style="opacity:.45;cursor:not-allowed"' : ''} title="${esc(!p.canPublish ? 'ยังไม่ได้ให้สิทธิ์โพสต์ กด Reconnect ที่หน้าเพจนี้' : p.name)}"><i style="background:${p.color}"></i>${esc(p.name)}</button>`;
  }).join('')}${!m.editId && pages.filter(p => p.canPublish).length > 1 ? `<button class="chip" data-act="cmpAllPages">${pages.filter(p => p.canPublish).every(p => sel.has(p.id)) ? 'ล้างการเลือก' : 'เลือกทุกเพจที่โพสต์ได้'}</button>` : ''}</div>` : EmptyState({ t: 'ยังไม่มีเพจแบบ Authorized', d: 'เชื่อมต่อเพจผ่าน Facebook ก่อน จึงจะโพสต์ได้', icon: 'link' });
  const media = m.type === 'text' ? '' : `<div class="fld"><label>${m.type === 'image' ? 'รูปภาพ' : 'ไฟล์วิดีโอ'}</label>
    <div class="mtiles">${m.media.map(x => `<div class="mtile" id="mi-${x.key}">${thumb(x, 84)}<div class="mt-info"><span class="mt-name">${esc(x.name || 'ไฟล์')}</span>${x.err ? `<span class="err" style="margin:0">${esc(x.err)}</span>` : x.uploading ? `<span class="prog"><span class="bar" style="width:${x.progress || 0}%"></span></span><span class="cap">กำลังอัปโหลด ${Math.round(x.progress || 0)}%</span>` : `<span class="cap" style="color:var(--ok)">${I('check', 12)} พร้อมโพสต์${x.duration ? ` · ${Math.round(x.duration)} วินาที` : ''}</span>`}${x.warn ? `<span class="cap" style="color:light-dark(#b45309,#fbbf24)">${esc(x.warn)}</span>` : ''}</div><button class="ib" data-act="cmpRemove" data-a="${x.key}" aria-label="ลบไฟล์">${I('x', 16)}</button></div>`).join('')}
    ${m.type === 'image' && m.media.length >= 10 || m.type !== 'image' && m.media.length ? '' : `<label class="drop" for="cmp-file">${I('plus', 20)}<span>${m.type === 'image' ? 'เลือกรูปภาพ (เลือกได้หลายรูป)' : 'เลือกไฟล์วิดีโอ'}</span><input id="cmp-file" type="file" accept="${m.type === 'image' ? 'image/jpeg,image/png,image/gif,image/webp' : 'video/mp4,video/quicktime,video/webm'}" ${m.type === 'image' ? 'multiple' : ''} hidden></label>`}</div>
    ${D.media === 'none' ? `<div class="banner warn">${I('alert')}<span>ยังไม่ได้เปิดที่เก็บไฟล์ (Vercel Blob) ผู้ดูแลระบบต้องเปิด Blob Storage ในโปรเจกต์ Vercel ก่อน จึงจะแนบรูปหรือวิดีโอได้</span></div>` : ''}</div>`;
  const prevMedia = !m.media.length ? '' : m.type === 'image' ? `<div class="pv-grid n${Math.min(m.media.length, 4)}">${m.media.slice(0, 4).map((x, i) => `<span style="background-image:url('${esc(x.preview || x.url)}')">${i === 3 && m.media.length > 4 ? `<b>+${m.media.length - 4}</b>` : ''}</span>`).join('')}</div>` : `<div class="pv-vid ${m.type === 'reel' ? 'reel' : ''}">${I('play', 34)}</div>`;
  return `<div class="cmp"><div class="cmp-form"><h2>${m.editId ? 'แก้ไขโพสต์' : 'สร้างโพสต์'}</h2>
    <div class="fld"><label>เพจที่จะโพสต์ ${selPages.length ? `<span class="cap">(${selPages.length} เพจ)</span>` : ''}</label>${pageChips}${blocked.length ? `<span class="cap">${I('lock', 12)} เพจที่จาง (${blocked.length}) ยังไม่ได้ให้สิทธิ์โพสต์ ให้แอดมินเพจกด Reconnect ก่อน</span>` : ''}</div>
    <div class="fld"><label>ประเภทโพสต์</label><span class="seg" style="align-self:flex-start;flex-wrap:wrap">${TYPES.map(([v, l, ic]) => `<button data-act="cmpType" data-a="${v}" aria-pressed="${m.type === v}">${I(ic, 14)}${l}</button>`).join('')}</span><span class="cap">${HINT[m.type]}</span></div>
    <div class="fld"><label for="cmp-msg">${m.type === 'text' ? 'ข้อความ' : 'คำบรรยาย'} <span class="cap" id="cmp-count">${m.message.length.toLocaleString('th-TH')} ตัวอักษร</span></label><textarea id="cmp-msg" class="txt" data-m="message" rows="5" placeholder="เขียนอะไรสักหน่อย…">${esc(m.message)}</textarea></div>
    ${m.type === 'text' ? `<div class="fld"><label for="cmp-link">ลิงก์ (ไม่บังคับ)</label><input id="cmp-link" data-m="link" type="url" value="${esc(m.link)}" placeholder="https://"></div>` : ''}
    ${m.type === 'video' ? `<div class="fld"><label for="cmp-title">ชื่อวิดีโอ (ไม่บังคับ)</label><input id="cmp-title" data-m="title" value="${esc(m.title)}"></div>` : ''}
    ${media}
    <div class="fld"><label>เวลาเผยแพร่</label><span class="seg" style="align-self:flex-start">${[['later', 'ตั้งเวลา', 'clock'], ['now', 'โพสต์ทันที', 'share']].map(([v, l, ic]) => `<button data-act="cmpWhen" data-a="${v}" aria-pressed="${m.when === v}">${I(ic, 14)}${l}</button>`).join('')}</span>
      ${m.when === 'later' ? `<input id="cmp-at" data-m="at" type="datetime-local" value="${esc(m.at)}" min="${minAt()}" max="${maxAt()}" style="max-width:260px"><span class="cap">ล่วงหน้าอย่างน้อย ${D.schedule.minMinutes} นาที ไม่เกิน ${D.schedule.maxDays} วัน · Meta เป็นผู้เผยแพร่ให้ตรงเวลา โพสต์จะเห็นใน Meta Business Suite ของเพจด้วย</span>` : `<span class="cap">ส่งไปที่ Facebook ทันทีที่กดปุ่ม</span>`}</div>
    ${m.err ? `<div class="err" role="alert">${I('alert', 16)}${esc(m.err)}</div>` : ''}
    <div class="mact"><button class="btn2" data-act="closeModal">ยกเลิก</button><button class="btn" data-act="cmpSubmit" ${m.busy || uploading(m) || !selPages.length ? 'disabled' : ''}>${m.busy ? '<span class="spin"></span> กำลังส่งให้ Meta…' : uploading(m) ? 'รออัปโหลดไฟล์…' : m.when === 'later' ? `${I('clock', 16)} ตั้งเวลาโพสต์` : `${I('share', 16)} โพสต์ทันที`}</button></div></div>
  <aside class="cmp-prev"><div class="cap" style="margin-bottom:8px">ตัวอย่าง</div><div class="pv">${first ? `<div class="pv-h">${PageAvatar(first, 36)}<span><b>${esc(first.name)}</b><br><span class="cap">${m.when === 'later' && m.at ? fDT(new Date(m.at)) : 'ตอนนี้'} · ${I('globe', 11)}</span></span></div>` : '<div class="pv-h cap">เลือกเพจก่อน</div>'}
    <p id="cmp-prev-msg" class="pv-msg">${esc(m.message) || '<span class="cap">ข้อความจะแสดงตรงนี้</span>'}</p>${prevMedia}${m.type === 'text' && m.link ? `<div class="pv-link">${I('link', 14)}${esc(m.link.replace(/^https?:\/\//, '').split('/')[0])}</div>` : ''}</div>
    ${selPages.length > 1 ? `<div class="cap" style="margin-top:8px">จะโพสต์แยกในแต่ละเพจ ${selPages.length} เพจ</div>` : ''}</aside></div>`;
}

export function SchedDetail(m) {
  const x = D.sched.find(s => s.id === m.id);
  if (!x) return `<h2>ไม่พบโพสต์</h2><div class="mact"><button class="btn2" data-act="closeModal">ปิด</button></div>`;
  const p = pg(x.page), canEdit = EDITABLE.includes(x.status) && p?.canPublish;
  return `<div class="ch" style="margin-bottom:8px"><h2 style="margin:0">โพสต์ที่ส่งให้ Meta</h2><span class="sp"></span>${StatusBadge(x.status)}</div>
  ${p ? PageName(p, KIND[x.kind]) : ''}
  ${x.status === 'FAILED' ? `<div class="banner bad" style="margin-top:12px">${I('alert')}<span><b>ส่งไม่สำเร็จ</b><br>${esc(x.error || '')}</span></div>` : ''}
  ${x.status === 'SCHEDULED' && x.at && x.at < new Date() ? `<div class="banner warn" style="margin-top:12px">${I('clock')}<span>เลยเวลาที่ตั้งแล้ว ระบบกำลังรอยืนยันจาก Meta (ตรวจทุกชั่วโมง หรือกด "ตรวจสอบสถานะ")</span></div>` : ''}
  <dl class="kv" style="margin-top:14px"><dt>เวลาเผยแพร่</dt><dd>${x.at ? fDT(x.at) : 'โพสต์ทันที'}</dd><dt>สร้างโดย</dt><dd>${esc(x.by || '—')} · ${fDT(x.created)}</dd>${x.editedBy && x.editedBy !== x.by ? `<dt>แก้ไขล่าสุดโดย</dt><dd>${esc(x.editedBy)}</dd>` : ''}<dt>ส่งให้ Meta</dt><dd>${x.submitted ? fDT(x.submitted) : '—'}</dd>${x.published ? `<dt>เผยแพร่เมื่อ</dt><dd>${fDT(x.published)}</dd>` : ''}</dl>
  ${x.message ? `<div class="mbox" style="margin-top:12px;white-space:pre-line;max-height:180px;overflow:auto">${esc(x.message)}</div>` : ''}
  ${x.link ? `<p class="cap">${I('link', 12)} ${esc(x.link)}</p>` : ''}
  ${x.media.length ? `<div class="chips" style="margin-top:10px">${x.media.map(md => thumb(md, 64)).join('')}</div>` : ''}
  <div style="margin-top:14px">${m.logs ? `<div class="grp">ประวัติ</div>${m.logs.map(l => `<div class="cap" style="padding:3px 0">${fDT(new Date(l.created_at))} · <b style="color:var(--t1);font-weight:500">${esc(l.user_name || 'ระบบ')}</b> · ${esc(l.detail || l.action)}</div>`).join('')}` : m.logsLoading ? LoadingSkeleton(2) : `<button class="link" data-act="schedLogs" data-a="${x.id}">ดูประวัติการแก้ไข</button>`}</div>
  <div class="mact">${x.permalink ? `<a class="btn2" href="${esc(x.permalink)}" target="_blank" rel="noopener" style="text-decoration:none">${I('ext', 16)}เปิดบน Facebook</a>` : ''}
   ${EDITABLE.includes(x.status) ? `<button class="btn2" style="color:var(--bad);border-color:var(--bad)" data-act="schedCancel" data-a="${x.id}">ยกเลิกโพสต์</button>` : ''}
   ${x.status === 'FAILED' && p?.canPublish ? `<button class="btn2" data-act="schedRetry" data-a="${x.id}">${I('refresh', 16)}ลองใหม่</button>` : ''}
   ${canEdit ? `<button class="btn" data-act="schedEdit" data-a="${x.id}">${I('edit', 16)}แก้ไข</button>` : ''}
   ${!canEdit && EDITABLE.includes(x.status) && p && !p.canPublish ? `<span class="cap">แก้ไขไม่ได้: เพจนี้ไม่มีสิทธิ์โพสต์แล้ว ต้อง Reconnect</span>` : ''}
   <button class="btn2" data-act="closeModal">ปิด</button></div>`;
}

export function SchedTable(list, { showPage = true } = {}) {
  if (!list.length) return EmptyState({ t: 'ยังไม่มีโพสต์ตั้งเวลา', d: 'กด "สร้างโพสต์" เพื่อโพสต์หรือตั้งเวลาโพสต์', icon: 'clock' });
  return `<div class="tbl-wrap"><table class="dt"><thead><tr><th>เวลาเผยแพร่</th>${showPage ? '<th>เพจ</th>' : ''}<th>ประเภท</th><th>ข้อความ</th><th>สถานะ</th><th>สร้างโดย</th></tr></thead><tbody>${list.map(x => `<tr class="click" data-act="schedOpen" data-a="${x.id}"><td style="white-space:nowrap">${x.at ? fDT(x.at) : 'ทันที · ' + fDT(x.created)}</td>${showPage ? `<td>${pg(x.page) ? PageName(pg(x.page)) : '—'}</td>` : ''}<td><span class="badge b-pri">${KIND[x.kind]}${x.media.length > 1 ? ' ' + x.media.length : ''}</span></td><td><div class="msg">${esc(x.message || x.title || '—')}</div></td><td>${StatusBadge(x.status)}</td><td class="cap" style="white-space:nowrap">${esc(x.by || '—')}</td></tr>`).join('')}</tbody></table></div>`;
}
export const schedEvent = x => `<button class="ev spv st-${x.status}" style="--c:${pg(x.page)?.color || '#999'}" data-act="schedOpen" data-a="${x.id}" title="${esc((pg(x.page)?.name || '') + ' · ' + KIND[x.kind] + ' · ' + ST[x.status][0])}">${I('clock', 11)}${x.at ? x.date.toTimeString().slice(0, 5) : ''} ${esc(x.message || x.title || KIND[x.kind])}</button>`;
