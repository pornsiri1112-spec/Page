# Page Management · Social Media Control Center

ระบบดูแลเพจ Facebook แบบครบวงจร: ดูภาพรวมทุกเพจ, นับวิดีโอ/Reels ที่ลง, ตรวจสอบโพสต์ ยอดวิวรายโพสต์ และ**สร้าง/ตั้งเวลาโพสต์** (ข้อความ, รูปเดียว/หลายรูป, วิดีโอ, Reels)
คนในทีมเข้าดูด้วยอีเมลและรหัสผ่าน **ไม่ต้องอยู่ในเพจ และไม่ต้องล็อกอิน Facebook**
แอดมินเพจเชื่อมต่อกับ Meta แค่ครั้งเดียว แล้วระบบจะดึงข้อมูลเองทุกชั่วโมง

ตามสเปก *UI Specification & Developer Handoff v1.0*

---

## สารบัญ
1. [ภาพรวมการทำงาน](#1-ภาพรวมการทำงาน)
2. [ติดตั้งบน Vercel (สำหรับเดฟ)](#2-ติดตั้งบน-vercel-สำหรับเดฟ)
3. [ตั้งค่าแอปใน Meta for Developers](#3-ตั้งค่าแอปใน-meta-for-developers)
4. [สร้างบัญชีผู้ใช้ 5 คน](#4-สร้างบัญชีผู้ใช้)
5. [ซิงก์อัตโนมัติทุกชั่วโมง](#5-ซิงก์อัตโนมัติทุกชั่วโมง)
6. [การเชื่อมต่อเพจ 3 แบบ](#6-การเชื่อมต่อเพจ-3-แบบ)
6.1 [ตั้งเวลาโพสต์](#61-ตั้งเวลาโพสต์)
7. [พัฒนาในเครื่อง (local)](#7-พัฒนาในเครื่อง)
8. [โครงสร้างโค้ด](#8-โครงสร้างโค้ด)
9. [API](#9-internal-api)
10. [ข้อจำกัดที่ต้องรู้](#10-ข้อจำกัดที่ต้องรู้)

---

## 1. ภาพรวมการทำงาน

```
แอดมินเพจ ──(Connect Facebook ครั้งเดียว)──► /api/meta/callback ──► Token เข้ารหัส (AES-256-GCM) เก็บใน PostgreSQL
                                                                        │
GitHub Actions ทุกชั่วโมง ──► /api/sync/run ──► Meta Graph API ──► posts / videos / metrics (สแนปช็อตรายวัน)
                                                                        │
ทีม 5 คน ──(อีเมล + รหัสผ่าน)──► เว็บแดชบอร์ด ──► /api/bootstrap (อ่านจากฐานข้อมูลของเรา ไม่แตะ Facebook)
```

- **Frontend:** HTML + ES modules ล้วน ไม่มีขั้นตอน build (`public/`)
- **Backend:** Vercel Serverless Function ตัวเดียว (`api/index.js` → `server/routes.js`)
- **Database:** PostgreSQL (แนะนำ Neon หรือ Supabase แพ็กเกจฟรีพอสำหรับ 11 เพจ)
- **กฎข้อมูล (สเปก Part 5):** ทุกเมตริกมี `source_type`, `availability_status`, `metric_definition`, `collected_at`, `last_synced_at`
  ข้อมูลที่ไม่มีสิทธิ์จะเก็บเป็น `NULL` + สถานะ (`NOT_SUPPORTED`, `PERMISSION_REQUIRED`, ...) **ไม่บันทึกเป็น 0** (ฐานข้อมูลบังคับด้วย CHECK constraint)

## 2. ติดตั้งบน Vercel (สำหรับเดฟ)

1. **Import โปรเจกต์:** Vercel → Add New → Project → เลือก repo นี้ → Framework Preset: **Other** → Deploy
   (ไม่ต้องตั้ง Build Command; Vercel เสิร์ฟ `public/` และ `api/` ให้อัตโนมัติ)
2. **ฐานข้อมูล:** Vercel → Storage → เชื่อม **Neon** (หรือสร้างที่ supabase.com) แล้วคัดลอก connection string แบบ **pooled**
3. **สร้าง secrets** ในเครื่อง: `npm run keys` (ได้ `SESSION_SECRET`, `TOKEN_ENC_KEY`, `CRON_SECRET`)
4. **Environment Variables** (Project → Settings → Environment Variables):

   | ตัวแปร | ค่า |
   |---|---|
   | `DATABASE_URL` | connection string ของ PostgreSQL |
   | `APP_URL` | URL ของเว็บ เช่น `https://page-management.vercel.app` (ไม่มี `/` ท้าย) |
   | `META_APP_ID` | จาก Meta for Developers |
   | `META_APP_SECRET` | จาก Meta for Developers (**ห้ามใส่ในโค้ดหรือส่งในแชท**) |
   | `SESSION_SECRET` | จาก `npm run keys` |
   | `TOKEN_ENC_KEY` | จาก `npm run keys` (**ถ้าเปลี่ยน Token เดิมจะถอดรหัสไม่ได้ ต้อง Reconnect ทุกเพจ**) |
   | `CRON_SECRET` | จาก `npm run keys` |
   | `META_GRAPH_VERSION` | ไม่บังคับ ค่าเริ่มต้น `v23.0` |
   | `BLOB_READ_WRITE_TOKEN` | ใส่ให้อัตโนมัติเมื่อเปิด **Vercel Blob** (Storage → Create → Blob → Connect) ใช้เก็บรูป/วิดีโอสำหรับโพสต์ |
   | `SCHEDULE_MAX_DAYS` | ไม่บังคับ ตั้งเวลาล่วงหน้าได้สูงสุดกี่วัน ค่าเริ่มต้น `29` |

5. **ฐานข้อมูล:** ไม่ต้องสร้างตารางเอง ระบบสร้างและอัปเดตตารางให้อัตโนมัติตอนมีคนเปิดเว็บครั้งแรกหลัง deploy (ปิดได้ด้วย `AUTO_MIGRATE=false`)
   ถ้าอยากสั่งเองจากเครื่อง: ตั้ง `DATABASE_URL` ใน `.env` แล้วรัน `npm install` และ `npm run db:migrate`
6. Redeploy แล้วเปิด `https://<APP_URL>/api/health` ต้องได้ `{"ok":true,"db":true,"meta":true,"appUrl":true}`

## 3. ตั้งค่าแอปใน Meta for Developers

1. developers.facebook.com → My Apps → **Create App** → เลือกการใช้งานแบบ Business / จัดการเพจ
2. **App settings → Basic:** คัดลอก App ID และ App Secret ไปใส่ใน Vercel · ใส่ App Domains = โดเมนของเว็บ · ใส่ Privacy Policy URL
3. เพิ่ม product **Facebook Login for Business** (หรือ Facebook Login) → Settings →
   **Valid OAuth Redirect URIs:** `https://<APP_URL>/api/meta/callback`
4. สิทธิ์ที่ระบบขอ: `pages_show_list`, `pages_read_engagement`, `read_insights`, `pages_read_user_content`, `pages_manage_posts` (สำหรับโพสต์/ตั้งเวลาโพสต์), `business_management`
5. **Development mode:** ใช้ได้ทันที แต่เฉพาะคนที่มี Role ในแอป (Admin/Developer/Tester)
   → เพิ่มบัญชีแอดมินเพจทุกคนที่จะกดเชื่อมใน App Roles ระหว่างทดสอบ
6. **Live mode (เชื่อมเพจของพนักงาน/ลูกค้าที่ไม่มี Role):** ต้องผ่าน **Business Verification** และ **App Review** ของแต่ละสิทธิ์ข้างบน
   (อัดวิดีโอสาธิตการกด Connect → เลือกเพจ → เห็นยอดวิวในแดชบอร์ด และสาธิตการสร้างโพสต์ตั้งเวลา สำหรับ `pages_manage_posts`)

## 4. สร้างบัญชีผู้ใช้

ไม่มีหน้าสมัครสมาชิก ผู้ดูแลสร้างบัญชีจากเครื่องที่มี `DATABASE_URL` ของจริง:

```bash
npm run user:create -- somchai@company.com "รหัสผ่านอย่างน้อย8ตัว" "สมชาย"
npm run user:list
npm run user:password -- somchai@company.com "รหัสผ่านใหม่"
npm run user:delete -- somchai@company.com
```

ทุกคนที่ล็อกอินได้ เห็นข้อมูลทุกเพจเท่ากัน (ตามสเปก Part 2) · ล็อกอินผิด 5 ครั้งติดกัน ล็อก 15 นาที

## 5. ซิงก์อัตโนมัติทุกชั่วโมง

Vercel แพ็กเกจฟรีรัน Cron ได้วันละครั้ง (ตั้งไว้แล้วใน `vercel.json`) จึงใช้ GitHub Actions เรียกทุกชั่วโมงแทน:

GitHub repo → Settings → Secrets and variables → Actions → New repository secret
- `APP_URL` = URL ของเว็บ
- `CRON_SECRET` = ค่าเดียวกับใน Vercel

Workflow อยู่ที่ `.github/workflows/sync.yml` (กด Run workflow เพื่อทดสอบได้) · ถ้าใช้ Vercel Pro เปลี่ยน schedule ใน `vercel.json` เป็น `0 * * * *` แทนได้

## 6. การเชื่อมต่อเพจ 3 แบบ

| แบบ | เหมาะกับ | ยอดวิว | วิธี |
|---|---|---|---|
| **Authorized (Connect Facebook)** | เพจที่เราเป็นแอดมิน | ✅ | หน้า "การเชื่อมต่อ Facebook" → Connect Facebook |
| **ลิงก์เชิญ (Invite)** | เพจของพนักงาน | ✅ | กด "สร้างลิงก์ให้เจ้าของเพจกดเชื่อม" → ส่งลิงก์ → พนักงานกดเชื่อมด้วย Facebook ของตัวเอง (ไม่ต้องมีบัญชีเว็บ) |
| **Public** | เพจภายนอก/คู่แข่ง | ❌ ไม่รองรับ | จัดการเพจ → เพิ่มเพจ → Add Public Page (ต้องได้ **Page Public Content Access** จาก Meta ก่อนจึงจะซิงก์โพสต์ได้) |

### ฟอร์มขอเชื่อมต่อ (แนะนำสำหรับเพจของพนักงาน)

1. คัดลอก **ลิงก์ฟอร์มขอเชื่อมต่อ** (`<APP_URL>/request.html`) จากหน้า การเชื่อมต่อ Facebook ส่งให้พนักงานทุกคน (ลิงก์เดียวใช้ได้ทุกคน)
2. พนักงานกรอกชื่อ **ลิงก์โปรไฟล์ Facebook ที่ถือเพจ** และชื่อเพจ แล้วได้ **ลิงก์ติดตามสถานะ** ส่วนตัวไว้
3. คำขอขึ้นในหน้า การเชื่อมต่อ Facebook และกระดิ่งแจ้งเตือน → กด **เพิ่มเป็น Tester** (ระบบลองเพิ่มผ่าน Graph API `/{app-id}/roles` ให้ ถ้า Meta ไม่ยอม จะเปิดหน้า Meta ให้เพิ่มเอง แล้วกด "เพิ่มเองแล้ว") → กด **อนุมัติและออกลิงก์**
4. ลิงก์เชื่อมต่อ (ใช้ได้ 14 วัน) ขึ้นให้คัดลอกส่ง และขึ้นในหน้าติดตามสถานะของพนักงานอัตโนมัติ พร้อมปุ่มกดยอมรับคำเชิญ Tester
5. พนักงานเชื่อมเพจเสร็จ คำขอเปลี่ยนเป็น **เชื่อมแล้ว** เอง

**ลิงก์เชิญคือวิธีหลักสำหรับเพจของพนักงาน:** เจ้าของเพจกดเชื่อมด้วย Facebook ของตัวเอง บริษัทได้แค่สิทธิ์เข้าถึง ไม่ต้องโอนเพจ และความเสี่ยงกระจายออกไป ถ้าบัญชีใครโดนปิด กระทบแค่เพจของคนนั้น (ให้คนนั้นกดลิงก์ใหม่ด้วยบัญชีอื่นที่เป็นแอดมินเพจ)

⚠ **ช่วงที่แอปยังไม่ผ่าน App Review:** ต้องเพิ่มบัญชีของเจ้าของเพจเป็น **Tester** (App roles → Roles) และให้เขากด Accept ที่ https://developers.facebook.com/requests/ ก่อนส่งลิงก์ ไม่เช่นนั้น Facebook จะขึ้นหน้า **"App not active"**

ทางที่เสถียรที่สุดสำหรับเพจในบริษัท: เพิ่มเพจเข้า **Meta Business Suite** ของบริษัท แล้วให้แอดมินของ Business กด Connect ครั้งเดียว

Token ไม่ผูกกับคนที่เข้ามาดู ถ้า Token หลุด (เปลี่ยนรหัสผ่าน, ถอนสิทธิ์, Checkpoint) เพจจะขึ้น **ซิงก์ล้มเหลว** และแจ้งเตือนในกระดิ่ง ให้แอดมินคนนั้นกด **Reconnect** ครั้งเดียว ข้อมูลเดิมไม่หาย

### 6.1 ตั้งเวลาโพสต์

- เปิดได้จาก **Content Calendar → สร้างโพสต์**, **Page Detail → สร้างโพสต์ / แท็บโพสต์ตั้งเวลา** หรือไอคอนดินสอในตารางจัดการเพจ
- ทุกคนที่ล็อกอินได้ โพสต์ได้เท่ากัน · ทุกการสร้าง/แก้ไข/ยกเลิกถูกบันทึกในประวัติ (`scheduled_post_logs`) พร้อมชื่อผู้ทำ
- เลือกได้หลายเพจในครั้งเดียว (ระบบโพสต์แยกในแต่ละเพจ)
- **Meta เป็นผู้ถือโพสต์และเผยแพร่ให้เองตามเวลา** (`published=false` + `scheduled_publish_time`) จึงตรงเวลาแม้เซิร์ฟเวอร์ของเราจะล่ม และโพสต์จะเห็นใน Meta Business Suite ของเพจด้วย
  ระบบตรวจสถานะหลังถึงเวลาทุกชั่วโมง (หรือกด "ตรวจสอบสถานะ") แล้วบันทึกเป็น เผยแพร่แล้ว / ล้มเหลว พร้อมลิงก์โพสต์
- ตั้งเวลาล่วงหน้าอย่างน้อย 10 นาที ไม่เกิน `SCHEDULE_MAX_DAYS` วัน
- **แก้ไข** = ลบโพสต์เดิมออกจากคิวของ Meta แล้วส่งเวอร์ชันใหม่ (Meta ไม่ให้เปลี่ยนไฟล์ของโพสต์ที่ตั้งเวลาไว้) · **ยกเลิก** = ลบออกจากคิวของ Meta
- รูปแบบที่ใช้กับ Meta: ข้อความ/ลิงก์ → `/{page}/feed` · รูปเดียว → `/{page}/photos` · หลายรูป → อัปโหลด `/{page}/photos` แบบ unpublished แล้ว `/{page}/feed` + `attached_media` · วิดีโอ → `/{page}/videos` (`file_url`) · Reels → `/{page}/video_reels` start → upload (`file_url`) → finish
- **เงื่อนไข:** เพจต้องเชื่อมแบบ Authorized และแอดมินเพจต้องอนุญาต `pages_manage_posts` และมีสิทธิ์ CREATE_CONTENT
  เพจที่เชื่อมไว้ก่อนเวอร์ชันนี้ ต้องกด **Reconnect** หนึ่งครั้ง (เพจที่ยังไม่มีสิทธิ์จะแสดงเป็นสีจางในหน้าสร้างโพสต์)
- **ไฟล์:** เบราว์เซอร์อัปโหลดตรงไปที่ Vercel Blob (ไม่ผ่าน function จึงส่งวิดีโอใหญ่ได้ถึง 1GB) โดยโหลดไลบรารีอัปโหลดของ Vercel จาก `esm.sh` ตอนเลือกไฟล์ · ไฟล์ถูกลบอัตโนมัติ 2 วันหลังเผยแพร่หรือเมื่อยกเลิก
  ตอนพัฒนาในเครื่องไฟล์เก็บที่ `./uploads` (แต่ Meta ดึงไฟล์จาก localhost ไม่ได้ ต้องทดสอบโพสต์จริงบน Vercel)

## 7. พัฒนาในเครื่อง

```bash
cp .env.example .env      # แล้วใส่ DATABASE_URL และผลจาก npm run keys
npm install
npm run db:migrate
npm run user:create -- admin@example.com "test-pass-123" "Admin"
npm run seed:demo         # ข้อมูลตัวอย่าง (ติดธง is_demo, หัวเว็บจะขึ้นป้าย Mock)
npm run dev               # http://localhost:3000
npm run seed:demo:remove  # ลบข้อมูลตัวอย่างก่อนใช้งานจริง (ข้อมูลจริงไม่ถูกแตะ)
```

ทดสอบ flow ของ Meta ทั้งหมด (connect → เลือกเพจ → sync → invite → token หลุด → disconnect) กับ Graph API จำลอง:

```bash
TEST_DATABASE_URL=postgres://postgres@localhost:5432/pm_test npm test   # ⚠ ล้างฐานข้อมูลนี้ทุกครั้ง
```

## 8. โครงสร้างโค้ด

```
api/index.js            Vercel function → server/routes.js
server/core.js          config, DB, cookies, AES-GCM, JWT session
server/meta.js          Graph API client (appsecret_proof, batch, pagination, metric fallback)
server/sync.js          ดึงเพจ/โพสต์/วิดีโอ/เมตริก → ฐานข้อมูล
server/routes.js        Internal API ทั้งหมด (สเปก Part 6)
server/publish.js       โพสต์/ตั้งเวลาโพสต์ไป Meta, ยกเลิก, ตรวจสถานะ
db/schema.sql           12 ตารางตามสเปก Part 7 + connect_invites, pending_connections
public/index.html       แอปหลัก
public/connect.html     หน้าลิงก์เชิญสำหรับเจ้าของเพจ
public/request.html     ฟอร์มขอเชื่อมต่อ + หน้าติดตามสถานะของเจ้าของเพจ
public/app.css          Design tokens + components (สเปก Part 1)
public/js/components.js Shared components 20 ตัว (AppSidebar, KPIStatCard, DataTable, ...)
public/js/screens.js    Screen 00–08
public/js/publishing.js หน้าสร้างโพสต์ และรายละเอียดโพสต์ตั้งเวลา
public/js/main.js       routing, actions, data loading, อัปโหลดไฟล์
scripts/                migrate, user, keys, seed-demo, dev-server
test/                   integration test กับ Graph API จำลอง
```

## 9. Internal API

ทุก endpoint (ยกเว้น login, OAuth callback, ลิงก์เชิญ และ cron) ต้องมี session cookie

| กลุ่ม | Endpoint |
|---|---|
| Auth | `POST /api/auth/login` · `POST /api/auth/logout` · `GET /api/auth/session` |
| Access requests | `POST /api/access-requests` (สาธารณะ) · `GET /api/access-requests/status?t=` (สาธารณะ) · `GET /api/access-requests` · `POST /api/access-requests/:id/add-tester` · `POST /api/access-requests/:id/tester-done` · `POST /api/access-requests/:id/approve` · `POST /api/access-requests/:id/reject` · `DELETE /api/access-requests/:id` |
| Meta | `GET /api/meta/connect` · `GET /api/meta/callback` · `GET /api/meta/pending/:id` · `POST /api/meta/select-pages` · `GET /api/meta/connections` · `POST /api/meta/reconnect` · `POST /api/meta/connections/:id/disconnect` · `POST /api/meta/invites` · `GET /api/meta/invite-check` |
| Pages | `GET /api/pages` · `POST /api/pages/public/validate` · `POST /api/pages/public` · `GET /api/pages/:id` · `DELETE /api/pages/:id` · `POST /api/pages/:id/sync` |
| Posts | `GET /api/posts` · `GET /api/posts/:id` · `GET /api/posts/:id/metrics` |
| Videos | `GET /api/videos` · `GET /api/videos/:id` |
| Analytics | `GET /api/analytics/overview` · `/pages` · `/posts` · `/videos` (`?days=30`) |
| Calendar | `GET /api/calendar` · `POST /api/calendar` · `PUT /api/calendar/:id` · `DELETE /api/calendar/:id` |
| Scheduled posts | `GET /api/scheduled` · `POST /api/scheduled` (`pageIds[]`, `kind`, `message`, `link_url`, `title`, `media[]`, `scheduled_at` หรือ `null` = ทันที) · `PUT /api/scheduled/:id` · `POST /api/scheduled/:id/cancel` · `POST /api/scheduled/:id/retry` · `POST /api/scheduled/check` · `GET /api/scheduled/:id/logs` |
| Media | `POST /api/media/blob-token` (Vercel Blob client upload) · `POST /api/media/upload` (เฉพาะ local) |
| Sync | `GET /api/sync/status` · `POST /api/sync/run` (session หรือ `Authorization: Bearer $CRON_SECRET`) · `GET /api/cron/sync` |
| อื่นๆ | `GET /api/bootstrap` (ข้อมูลทั้งหมดที่แดชบอร์ดใช้) · `GET /api/health` |

Endpoint เหล่านี้เป็นของเว็บเรา ไม่ใช่ Meta Graph API โดยตรง

## 10. ข้อจำกัดที่ต้องรู้

- **ยังไม่ได้ทดสอบกับ Meta จริง** โค้ดเชื่อมต่อผ่านการทดสอบกับ Graph API จำลองครบทุกขั้น แต่ต้องลองกับแอปจริงอีกครั้งเมื่อได้ App ID
- **ชื่อเมตริกยอดวิวของ Meta เปลี่ยนบ่อย** ระบบลองชื่อตามลำดับแล้วจำตัวที่ใช้ได้ (`page_media_view` → `page_impressions`, `post_media_view` → `post_impressions`, `total_video_views` → `blue_reels_play_count`) ถ้า Meta เปลี่ยนอีก ตั้ง `META_*_VIEW_METRICS` ใน env ได้โดยไม่ต้องแก้โค้ด ดูข้อผิดพลาดได้ที่ Page Detail → Connection History
- **ข้อมูลย้อนหลัง:** ซิงก์ครั้งแรกดึงโพสต์ย้อนหลัง `INITIAL_SYNC_DAYS` (ค่าเริ่มต้น 90 วัน) · กราฟผู้ติดตามและประวัติยอดวิวรายโพสต์เริ่มเก็บตั้งแต่วันที่เชื่อมต่อ
- **Reels ที่ไม่ขึ้นใน Feed** ของเพจ (ไม่อยู่ใน `published_posts`) ยังไม่ถูกดึง
- **Public Page** ต้องได้ Page Public Content Access จาก Meta ก่อน และไม่มียอดวิวไม่ว่ากรณีใด
- **Content Calendar → เพิ่มแผนคอนเทนต์** เป็นการวางแผนเท่านั้น ส่วน **สร้างโพสต์** คือโพสต์จริง
- **ตั้งเวลาโพสต์ยังไม่ได้ทดสอบกับ Meta จริง** (ผ่านการทดสอบกับ Graph API จำลองทุกประเภทโพสต์) โดยเฉพาะ Reels ที่ Meta มีเงื่อนไขไฟล์เข้มงวด (แนวตั้ง 9:16, 3–90 วินาที)
- เพจ **Public** ตั้งเวลาโพสต์ไม่ได้
- **ลืมรหัสผ่าน:** ยังไม่มีระบบส่งอีเมล ผู้ดูแลรีเซ็ตด้วย `npm run user:password`
