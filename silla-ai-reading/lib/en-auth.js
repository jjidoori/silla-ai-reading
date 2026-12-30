'use strict';
/* ════════════════════════════════════════════════════════════════════
   English reader access — lib/en-auth.js  (Whispers of Silla /en)
   · Model: "one-time activation, unlimited return"
       1) activate(code, email)  → the Apps Script webhook atomically checks the
          code is `active` in EN_Access, binds the email, marks `used`, and logs.
       2) login(email)           → the webhook finds an activated row with that
          email (case-insensitive) and logs; unlimited re-entry on any device.
   · Session: HMAC-SHA256 signed token (cookie sri_en_auth or Bearer), separate
     from the Korean token (payload carries v:"en") so the two never mix.
   · All sheet reads/writes go through the Apps Script web app (EN_GAS_WEBAPP_URL)
     protected by EN_GAS_SECRET — the browser never sees the sheet or the secret.
   · The Korean lib/auth.js is untouched.
   ════════════════════════════════════════════════════════════════════ */

const crypto = require('crypto');

const COOKIE_NAME = 'sri_en_auth';
const TOKEN_VERSION = 'en';
const DEFAULT_TTL_DAYS = 365;
const DEFAULT_TIMEOUT_MS = 12000;

const CODE_RE = /^[A-Z0-9][A-Z0-9-]{2,31}$/;
const EMAIL_RE = /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/;

class AuthError extends Error {
  constructor(message, status, code) {
    super(message);
    this.name = 'AuthError';
    this.status = status || 500;
    this.code = code || 'auth_error';
  }
}

/* ───── 입력 정규화 ───── */
function normalizeEmail(input) {
  const s = String(input == null ? '' : input).trim().toLowerCase();
  if (!s || s.length > 254) return '';
  if (!EMAIL_RE.test(s)) return '';
  if (s.split('@')[0].length > 64) return '';
  return s;
}

/** 'jevvmk6p' / ' JEVA-MK6P ' / 'JEVV‐MK6P' → 'JEVV-MK6P' (8자리는 4-4로 하이픈 자동 삽입) */
function normalizeCode(input) {
  let s = String(input == null ? '' : input)
    .toUpperCase()
    .replace(/[\s\u2010-\u2015\u2212_]/g, '-')
    .replace(/[^A-Z0-9-]/g, '');
  s = s.replace(/-+/g, '-').replace(/^-+|-+$/g, '');
  if (/^[A-Z0-9]{8}$/.test(s)) s = s.slice(0, 4) + '-' + s.slice(4);
  if (s.length < 6 || !CODE_RE.test(s)) return '';
  return s;
}

/** 'amanda@gmail.com' → 'am***@gmail.com' (로그·화면 표시용 최소 식별자) */
function maskEmail(email) {
  const e = String(email == null ? '' : email).trim().toLowerCase();
  const at = e.indexOf('@');
  if (at <= 0) return '***';
  const local = e.slice(0, at);
  const domain = e.slice(at + 1);
  const keep = local.length <= 2 ? local.slice(0, 1) : local.slice(0, 2);
  return keep + '***@' + domain;
}

/* ───── HMAC-SHA256 세션 토큰 ───── */
let ephemeralSecret = null;
let warnedEphemeral = false;

function getSecret(env) {
  const e = env || process.env;
  const s = e && typeof e.AUTH_SECRET === 'string' ? e.AUTH_SECRET.trim() : '';
  if (s) return 'silla-en|' + s; // 도메인 분리: 한국어 토큰 서명과 같은 키라도 다른 입력
  if (!ephemeralSecret) ephemeralSecret = crypto.randomBytes(32).toString('hex');
  if (!warnedEphemeral) {
    warnedEphemeral = true;
    console.warn('[en-auth] AUTH_SECRET 미설정 — 프로세스 임시 시크릿을 사용합니다. 배포 환경에서는 AUTH_SECRET 환경변수를 반드시 설정하세요.');
  }
  return 'silla-en|' + ephemeralSecret;
}

function getTtlSec(env) {
  const e = env || process.env;
  const days = parseFloat(e && e.EN_AUTH_TTL_DAYS);
  if (Number.isFinite(days) && days > 0) return Math.floor(days * 24 * 60 * 60);
  return DEFAULT_TTL_DAYS * 24 * 60 * 60;
}

function hmac(secret, data) {
  return crypto.createHmac('sha256', secret).update(String(data)).digest('base64url');
}

function signEnToken(identity, opts) {
  const o = opts || {};
  const env = o.env || process.env;
  const nowSec = Math.floor((typeof o.now === 'number' ? o.now : Date.now()) / 1000);
  const ttlSec = typeof o.ttlSec === 'number' ? o.ttlSec : getTtlSec(env);
  const email = normalizeEmail(identity && identity.email);
  const code = normalizeCode(identity && identity.code);
  const payload = { v: TOKEN_VERSION, e: email, c: code, iat: nowSec, exp: nowSec + ttlSec };
  const body = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  return { token: body + '.' + hmac(getSecret(env), body), expiresIn: ttlSec, exp: payload.exp, email: email, code: code };
}

function verifyEnToken(token, opts) {
  const o = opts || {};
  const env = o.env || process.env;
  const nowSec = Math.floor((typeof o.now === 'number' ? o.now : Date.now()) / 1000);
  if (typeof token !== 'string' || !token || token.length > 2048) return null;
  const parts = token.split('.');
  if (parts.length !== 2 || !parts[0] || !parts[1]) return null;
  const expected = hmac(getSecret(env), parts[0]);
  const gotHash = crypto.createHash('sha256').update(parts[1]).digest();
  const expHash = crypto.createHash('sha256').update(expected).digest();
  if (gotHash.length !== expHash.length || !crypto.timingSafeEqual(gotHash, expHash)) return null;
  let payload;
  try { payload = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8')); } catch (e) { return null; }
  if (!payload || typeof payload !== 'object') return null;
  if (payload.v !== TOKEN_VERSION) return null;
  if (typeof payload.e !== 'string' || normalizeEmail(payload.e) !== payload.e) return null;
  if (typeof payload.exp !== 'number' || !Number.isFinite(payload.exp) || payload.exp <= nowSec) return null;
  if (typeof payload.iat === 'number' && payload.iat > nowSec + 300) return null;
  return { email: payload.e, code: typeof payload.c === 'string' ? payload.c : '', iat: payload.iat, exp: payload.exp };
}

/* ───── 요청 헤더 · 쿠키 ───── */
function getHeader(req, name) {
  const h = (req && req.headers) || {};
  const lower = String(name).toLowerCase();
  if (h[lower] != null) return h[lower];
  for (const k of Object.keys(h)) if (k.toLowerCase() === lower) return h[k];
  return '';
}

function parseCookies(headerStr) {
  const out = {};
  String(headerStr || '').split(';').forEach(function (part) {
    const i = part.indexOf('=');
    if (i < 0) return;
    const k = part.slice(0, i).trim();
    if (!k) return;
    let v = part.slice(i + 1).trim();
    try { v = decodeURIComponent(v); } catch (e) { /* keep raw */ }
    out[k] = v;
  });
  return out;
}

function buildCookie(value, opts) {
  const o = opts || {};
  const parts = [COOKIE_NAME + '=' + encodeURIComponent(value == null ? '' : value), 'Path=/', 'HttpOnly', 'SameSite=Lax'];
  if (o.maxAge != null) parts.push('Max-Age=' + Math.max(0, Math.floor(o.maxAge)));
  if (o.secure) parts.push('Secure');
  return parts.join('; ');
}

function isSecureRequest(req) {
  const proto = String(getHeader(req, 'x-forwarded-proto') || '').split(',')[0].trim().toLowerCase();
  if (proto === 'https') return true;
  if (req && req.socket && req.socket.encrypted) return true;
  return false;
}

function extractEnToken(req) {
  const authHeader = String(getHeader(req, 'authorization') || '').trim();
  const m = /^Bearer\s+(.+)$/i.exec(authHeader);
  if (m) return m[1].trim();
  const cookies = parseCookies(getHeader(req, 'cookie'));
  return cookies[COOKIE_NAME] || '';
}

function authenticateEn(req, env) {
  const e = env || process.env;
  const token = extractEnToken(req);
  const payload = verifyEnToken(token, { env: e });
  if (!payload) return { ok: false, code: 'unauthorized' };
  return { ok: true, email: payload.email, maskedEmail: maskEmail(payload.email), code: payload.code, exp: payload.exp, token: token };
}

/* ───── Apps Script 웹앱 호출 ───── */
function getWebhookConfig(env) {
  const e = env || process.env;
  const url = String(e.EN_GAS_WEBAPP_URL || '').trim();
  const secret = String(e.EN_GAS_SECRET || '').trim();
  let timeoutMs = parseInt(e.EN_GAS_TIMEOUT_MS || '', 10);
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) timeoutMs = DEFAULT_TIMEOUT_MS;
  timeoutMs = Math.min(Math.max(timeoutMs, 1000), 30000);
  return { url: url, secret: secret, timeoutMs: timeoutMs };
}

const WEBHOOK_ERRORS = {
  code_not_found:   [404, 'code_not_found',   "We couldn't find that access code. Please check the code on your card's QR sticker and try again."],
  code_used:        [409, 'code_used',        'This code has already been activated with a different email. If it is your code, sign in with the email you used the first time.'],
  code_inactive:    [403, 'code_inactive',    'This access code is no longer active. Please contact the shop where you purchased your deck.'],
  email_not_found:  [401, 'email_not_found',  "We couldn't find a reader with that email. Please use the email you registered when you first activated your code."],
  bad_request:      [400, 'bad_request',      'Please check the details you entered and try again.'],
  server_error:     [502, 'en_service_error', 'The reader service had a problem. Please try again in a moment.']
};

function raiseWebhookError(data) {
  const err = data && data.error;
  if (err === 'unauthorized') throw new AuthError('The reader service rejected the request (secret mismatch).', 503, 'en_service_misconfigured');
  const m = WEBHOOK_ERRORS[err] || [502, 'en_service_error', 'The reader service had a problem. Please try again in a moment.'];
  throw new AuthError(m[2], m[0], m[1]);
}

async function callWebhook(payload, opts) {
  const o = opts || {};
  const env = o.env || process.env;
  const cfg = getWebhookConfig(env);
  if (!cfg.url || !cfg.secret) {
    throw new AuthError('The English reader service is not configured yet. Please try again later.', 503, 'en_not_configured');
  }
  const f = o.fetchImpl || fetch;
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? setTimeout(function () { try { controller.abort(); } catch (e) { /* ignore */ } }, o.timeoutMs || cfg.timeoutMs) : null;
  let res;
  try {
    res = await f(cfg.url, {
      method: 'POST',
      redirect: 'follow',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(Object.assign({ secret: cfg.secret }, payload)),
      signal: controller ? controller.signal : undefined
    });
  } catch (e) {
    throw new AuthError('The reader service could not be reached. Please try again in a moment.', 503, 'en_service_unavailable');
  } finally {
    if (timer) clearTimeout(timer);
  }
  let text = '';
  try { text = await res.text(); } catch (e) { /* ignore */ }
  let data = null;
  try { data = JSON.parse(text); } catch (e) { data = null; }
  if (!res || !res.ok || !data || typeof data !== 'object') {
    throw new AuthError('The reader service returned an unexpected response. Please try again in a moment.', 503, 'en_service_unavailable');
  }
  return data;
}

/* ───── 액션 ───── */
async function activate(codeInput, emailInput, opts) {
  const code = normalizeCode(codeInput);
  const email = normalizeEmail(emailInput);
  if (!code) throw new AuthError('Please enter a valid access code (for example, ABCD-EFGH).', 400, 'bad_request');
  if (!email) throw new AuthError('Please enter a valid email address.', 400, 'bad_request');
  const data = await callWebhook({ action: 'activate', code: code, email: email }, opts);
  if (!data.ok) raiseWebhookError(data);
  return {
    email: email,
    code: normalizeCode(data.code) || code,
    newlyActivated: !!data.newlyActivated,
    alreadyActivated: !!data.alreadyActivated
  };
}

async function login(emailInput, opts) {
  const email = normalizeEmail(emailInput);
  if (!email) throw new AuthError('Please enter a valid email address.', 400, 'bad_request');
  const data = await callWebhook({ action: 'login', email: email }, opts);
  if (!data.ok) raiseWebhookError(data);
  return {
    email: email,
    code: normalizeCode(data.code) || '',
    newlyActivated: !!data.newlyActivated
  };
}

/** 리딩 1건 기록 — 실패해도 리딩 응답은 막지 않는다. 질문·결과 본문은 절대 보내지 않음. */
async function logReading(entry, opts) {
  const o = opts || {};
  const code = normalizeCode(entry && entry.code);
  const email = normalizeEmail(entry && entry.email);
  const category = String((entry && entry.category) || '').slice(0, 60);
  if (!code && !email) return { ok: false, skipped: true };
  try {
    const data = await callWebhook({ action: 'log_reading', code: code, email: email, category: category }, Object.assign({ timeoutMs: o.timeoutMs || 4000 }, o));
    return { ok: !!(data && data.ok) };
  } catch (e) {
    console.warn('[en-auth] 리딩 기록 웹훅 실패(리딩 응답에는 영향 없음):', e && e.message);
    return { ok: false };
  }
}

module.exports = {
  COOKIE_NAME,
  TOKEN_VERSION,
  DEFAULT_TTL_DAYS,
  AuthError,
  normalizeEmail,
  normalizeCode,
  maskEmail,
  getSecret,
  getTtlSec,
  signEnToken,
  verifyEnToken,
  getHeader,
  parseCookies,
  buildCookie,
  isSecureRequest,
  extractEnToken,
  authenticateEn,
  getWebhookConfig,
  callWebhook,
  activate,
  login,
  logReading
};
