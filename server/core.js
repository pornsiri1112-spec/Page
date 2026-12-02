// Shared server helpers: config, database, HTTP, crypto, sessions.
import postgres from 'postgres';
import crypto from 'node:crypto';
import { SignJWT, jwtVerify } from 'jose';

/* ---------- config ---------- */
export const env = {
  get DATABASE_URL() { return process.env.DATABASE_URL; },
  get SESSION_SECRET() { return process.env.SESSION_SECRET; },
  get TOKEN_ENC_KEY() { return process.env.TOKEN_ENC_KEY; },
  get META_APP_ID() { return process.env.META_APP_ID; },
  get META_APP_SECRET() { return process.env.META_APP_SECRET; },
  get META_GRAPH_VERSION() { return process.env.META_GRAPH_VERSION || 'v23.0'; },
  get APP_URL() { return (process.env.APP_URL || '').replace(/\/$/, ''); },
  get CRON_SECRET() { return process.env.CRON_SECRET; },
  get INITIAL_SYNC_DAYS() { return +(process.env.INITIAL_SYNC_DAYS || 90); },
  get TZ() { return process.env.APP_TIMEZONE || 'Asia/Bangkok'; },
};
export function requireEnv(...keys) {
  const missing = keys.filter(k => !env[k]);
  if (missing.length) throw new HttpError(500, `ยังไม่ได้ตั้งค่า Environment Variable: ${missing.join(', ')}`, 'CONFIG_MISSING');
}

/* ---------- database ---------- */
let _sql;
export function db() {
  if (!_sql) {
    requireEnv('DATABASE_URL');
    const local = /@(localhost|127\.0\.0\.1)[:/]/.test(env.DATABASE_URL);
    _sql = postgres(env.DATABASE_URL, { prepare: false, max: 3, idle_timeout: 20, ssl: local ? false : 'require', onnotice: () => {} });
  }
  return _sql;
}

/* ---------- HTTP ---------- */
export class HttpError extends Error {
  constructor(status, message, code) { super(message); this.status = status; this.code = code; }
}
export function json(res, status, data) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(data));
}
export function redirect(res, location) { res.statusCode = 302; res.setHeader('Location', location); res.end(); }
export async function readBody(req) {
  if (req.body !== undefined && req.body !== null) {
    if (typeof req.body === 'string') return req.body ? JSON.parse(req.body) : {};
    if (Buffer.isBuffer(req.body)) return req.body.length ? JSON.parse(req.body.toString()) : {};
    return req.body;
  }
  let s = '';
  for await (const c of req) { s += c; if (s.length > 1e6) throw new HttpError(413, 'Request too large'); }
  try { return s ? JSON.parse(s) : {}; } catch { throw new HttpError(400, 'Invalid JSON'); }
}
export function cookies(req) {
  const out = {};
  for (const part of (req.headers.cookie || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}
export function setCookie(res, name, value, { maxAge, path = '/' } = {}) {
  const secure = !!(process.env.VERCEL || process.env.NODE_ENV === 'production');
  const parts = [`${name}=${encodeURIComponent(value)}`, `Path=${path}`, 'HttpOnly', 'SameSite=Lax'];
  if (secure) parts.push('Secure');
  if (maxAge !== undefined) parts.push(`Max-Age=${maxAge}`);
  const prev = res.getHeader('Set-Cookie');
  res.setHeader('Set-Cookie', [...(prev ? [].concat(prev) : []), parts.join('; ')]);
}

/* ---------- crypto: AES-256-GCM for tokens ---------- */
function encKey() {
  requireEnv('TOKEN_ENC_KEY');
  const k = Buffer.from(env.TOKEN_ENC_KEY, 'base64');
  if (k.length !== 32) throw new HttpError(500, 'TOKEN_ENC_KEY ต้องเป็น base64 ของ 32 ไบต์', 'CONFIG_INVALID');
  return k;
}
export function encrypt(text) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', encKey(), iv);
  const ct = Buffer.concat([c.update(String(text), 'utf8'), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), ct]);
}
export function decrypt(buf) {
  const b = Buffer.from(buf);
  const d = crypto.createDecipheriv('aes-256-gcm', encKey(), b.subarray(0, 12));
  d.setAuthTag(b.subarray(12, 28));
  return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8');
}
export const sha256 = s => crypto.createHash('sha256').update(s).digest('hex');
export const randomToken = (n = 24) => crypto.randomBytes(n).toString('base64url');

/* ---------- sessions (signed JWT in an HttpOnly cookie) ---------- */
function sessionKey() {
  requireEnv('SESSION_SECRET');
  if (env.SESSION_SECRET.length < 32) throw new HttpError(500, 'SESSION_SECRET ต้องยาวอย่างน้อย 32 ตัวอักษร', 'CONFIG_INVALID');
  return new TextEncoder().encode(env.SESSION_SECRET);
}
export async function signJwt(payload, seconds) {
  return new SignJWT(payload).setProtectedHeader({ alg: 'HS256' }).setIssuedAt()
    .setExpirationTime(Math.floor(Date.now() / 1000) + seconds).sign(sessionKey());
}
export async function verifyJwt(token) {
  try { return (await jwtVerify(token, sessionKey())).payload; } catch { return null; }
}
export async function getUser(req) {
  const t = cookies(req).pm_session;
  if (!t) return null;
  const p = await verifyJwt(t);
  return p && p.typ === 'session' ? { id: p.sub, email: p.email, name: p.name } : null;
}
export async function requireUser(req) {
  const u = await getUser(req);
  if (!u) throw new HttpError(401, 'กรุณาเข้าสู่ระบบ', 'UNAUTHENTICATED');
  return u;
}

/* ---------- dates in the app's timezone ---------- */
export function localDate(d = new Date()) {
  // YYYY-MM-DD in APP_TIMEZONE
  return new Intl.DateTimeFormat('en-CA', { timeZone: env.TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
}
