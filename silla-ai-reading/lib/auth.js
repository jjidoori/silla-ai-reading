'use strict';
/* ════════════════════════════════════════════════════════════════════
   구매자 인증 — lib/auth.js
   · 입장 조건: 구매자 명단에 있는 「이름 + 전화번호 뒤 4자리」
   · 명단 소스 우선순위
       1) BUYER_SHEET_CSV_URL — 비공개/공유 Google Sheet CSV (60초 메모리 캐시)
       2) BUYERS_JSON         — [{"name":"홍길동","last4":"1234"}] 또는 ["홍길동:1234"]
       둘 다 없으면 503 auth_not_configured (가짜 통과 없음)
   · 토큰: HMAC-SHA256 서명 (기본 30일 만료)
   · AUTH_DISABLED=true 는 로컬 개발·검증 전용 opt-out (기본값: 인증 필수)
   ════════════════════════════════════════════════════════════════════ */

const crypto = require('crypto');

const COOKIE_NAME = 'sri_auth';
const DEFAULT_TTL_SEC = 30 * 24 * 60 * 60;
const DEFAULT_CACHE_MS = 60 * 1000;
const LAST4_RE = /^\d{4}$/;

class AuthError extends Error {
  constructor(message, status, code) {
    super(message);
    this.name = 'AuthError';
    this.status = status || 500;
    this.code = code || 'auth_error';
  }
}

/* ───── 입력 정규화 ───── */
function normalizeName(input) {
  return String(input == null ? '' : input).normalize('NFC').replace(/\s+/g, '').toLowerCase();
}

function isValidLast4(input) {
  return LAST4_RE.test(String(input == null ? '' : input).trim());
}

/** 전화번호/뒤4자리 문자열에서 숫자만 남겨 마지막 4자리를 뽑는다. 4자리 미만이면 ''. */
function extractLast4(input) {
  const digits = String(input == null ? '' : input).replace(/\D/g, '');
  if (digits.length < 4) return '';
  return digits.slice(-4);
}

/* ───── 명단 파싱 ───── */
function normalizeBuyerEntry(nameRaw, last4Raw) {
  const name = normalizeName(nameRaw);
  const last4 = extractLast4(last4Raw);
  if (!name || !LAST4_RE.test(last4)) return null;
  const rawName = String(nameRaw == null ? '' : nameRaw).trim().replace(/\s+/g, ' ');
  return { name: name, rawName: rawName || name, last4: last4 };
}

function dedupeBuyers(list) {
  const seen = new Set();
  const out = [];
  for (const b of list) {
    const key = b.name + '\u0000' + b.last4;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(b);
  }
  return out;
}

function parseBuyersJson(raw) {
  let data;
  try { data = JSON.parse(String(raw == null ? '' : raw)); } catch (e) { throw new AuthError('구매자 명단(BUYERS_JSON) 형식이 올바르지 않아요.', 503, 'auth_not_configured'); }
  if (!Array.isArray(data)) throw new AuthError('구매자 명단(BUYERS_JSON)은 배열이어야 해요.', 503, 'auth_not_configured');
  const out = [];
  for (const item of data) {
    let entry = null;
    if (typeof item === 'string') {
      const i = item.lastIndexOf(':');
      if (i > 0) entry = normalizeBuyerEntry(item.slice(0, i), item.slice(i + 1));
    } else if (item && typeof item === 'object') {
      const nameRaw = item.name != null ? item.name : (item['이름'] != null ? item['이름'] : (item['성함'] != null ? item['성함'] : item['수령인']));
      let last4Raw = item.last4 != null ? item.last4 : null;
      if (last4Raw == null) last4Raw = item['뒤4자리'] != null ? item['뒤4자리'] : (item['뒷4자리'] != null ? item['뒷4자리'] : null);
      if (last4Raw == null) last4Raw = item.phone != null ? item.phone : (item['전화번호'] != null ? item['전화번호'] : (item['연락처'] != null ? item['연락처'] : item['휴대폰']));
      entry = normalizeBuyerEntry(nameRaw, last4Raw);
    }
    if (entry) out.push(entry);
  }
  return dedupeBuyers(out);
}

/** RFC 4180 호환에 가까운 작은 CSV 파서 (따옴표·쉼표·줄바꿈 포함 필드·BOM 처리) */
function parseCsv(text) {
  const src = String(text == null ? '' : text).replace(/^\uFEFF/, '');
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (inQuotes) {
      if (ch === '"') {
        if (src[i + 1] === '"') { field += '"'; i++; }
        else inQuotes = false;
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field); field = '';
    } else if (ch === '\n') {
      row.push(field); field = ''; rows.push(row); row = [];
    } else if (ch === '\r') {
      if (src[i + 1] !== '\n') { row.push(field); field = ''; rows.push(row); row = []; }
    } else {
      field += ch;
    }
  }
  if (field.length || row.length) { row.push(field); rows.push(row); }
  return rows.filter(function (r) { return r.some(function (c) { return String(c).trim() !== ''; }); });
}

function cleanHeader(cell) {
  return String(cell == null ? '' : cell)
    .replace(/^\uFEFF/, '')
    .replace(/\([^)]*\)/g, '')
    .replace(/\[[^\]]*\]/g, '')
    .replace(/[\s*:：_\-/]/g, '')
    .toLowerCase();
}

const NAME_HEADER_RE = /^(이름|성함|수령인|받는분|받는사람|주문자|주문자명|입금자|입금자명|고객명|고객이름|구매자|구매자명|신청자|신청자명|닉네임|채널명|유튜버|유튜브채널|방송명|name)/;
const LAST4_EXPLICIT_RE = /^(뒤|뒷|끝)(4|네)?(자리|번호)?$/;
const LAST4_WITH_PHONE_RE = /^(전화번호|연락처|휴대폰|휴대폰번호|핸드폰|핸드폰번호|전화|휴대전화|연락처번호|폰번호|tel|phone).*(뒤|뒷|끝)/;
const PHONE_HEADER_RE = /^(전화번호|연락처|휴대폰|휴대폰번호|핸드폰|핸드폰번호|전화|휴대전화|연락처번호|폰번호|tel|phone)/;

/** 헤더 행에서 이름 열과 뒤4자리(또는 전화번호) 열을 자동 감지 */
function detectColumns(headerRow) {
  const cells = (headerRow || []).map(cleanHeader);
  let nameIdx = -1;
  let last4Idx = -1;
  let phoneIdx = -1;
  for (let i = 0; i < cells.length; i++) {
    const c = cells[i];
    if (!c) continue;
    if (nameIdx < 0 && NAME_HEADER_RE.test(c)) { nameIdx = i; continue; }
    if (LAST4_EXPLICIT_RE.test(c) || LAST4_WITH_PHONE_RE.test(c)) {
      if (last4Idx < 0) last4Idx = i;
      continue;
    }
    if (PHONE_HEADER_RE.test(c) && phoneIdx < 0) phoneIdx = i;
  }
  if (last4Idx < 0) last4Idx = phoneIdx;
  return { nameIdx: nameIdx, last4Idx: last4Idx };
}

function parseBuyersCsv(text) {
  const rows = parseCsv(text);
  if (!rows.length) return [];
  let headerIdx = -1;
  let nameIdx = -1;
  let last4Idx = -1;
  const limit = Math.min(rows.length, 10); // 시트 맨 위 제목 행이 있어도 헤더를 찾도록 상위 10행까지 탐색
  for (let r = 0; r < limit; r++) {
    const cols = detectColumns(rows[r]);
    if (cols.nameIdx >= 0 && cols.last4Idx >= 0 && cols.nameIdx !== cols.last4Idx) {
      headerIdx = r; nameIdx = cols.nameIdx; last4Idx = cols.last4Idx;
      break;
    }
  }
  if (headerIdx < 0) return [];
  const out = [];
  for (let r = headerIdx + 1; r < rows.length; r++) {
    const row = rows[r];
    if (!row) continue;
    const entry = normalizeBuyerEntry(row[nameIdx], row[last4Idx]);
    if (entry) out.push(entry);
  }
  return dedupeBuyers(out);
}

/* ───── 명단 조회 (캐시) ───── */
let sheetCache = { url: '', expiresAt: 0, buyers: null };
let jsonCache = { raw: '', buyers: null };

function _resetCache() {
  sheetCache = { url: '', expiresAt: 0, buyers: null };
  jsonCache = { raw: '', buyers: null };
}

function getCacheMs(env) {
  const n = parseInt((env && env.BUYER_SHEET_CACHE_MS) || '', 10);
  if (Number.isFinite(n) && n >= 0) return n;
  return DEFAULT_CACHE_MS;
}

async function getBuyers(env, opts) {
  const e = env || process.env;
  const o = opts || {};
  const now = typeof o.now === 'number' ? o.now : Date.now();

  const url = String(e.BUYER_SHEET_CSV_URL || '').trim();
  if (url) {
    if (sheetCache.buyers && sheetCache.url === url && now < sheetCache.expiresAt) return sheetCache.buyers;
    const f = o.fetchImpl || fetch;
    let text;
    try {
      const res = await f(url, { method: 'GET', redirect: 'follow', headers: { Accept: 'text/csv,text/plain,*/*' } });
      if (!res || !res.ok) throw new Error('HTTP ' + (res ? res.status : 'no-response'));
      text = await res.text();
    } catch (err) {
      if (sheetCache.buyers && sheetCache.url === url) {
        console.warn('[auth] 명단 시트를 새로 불러오지 못해 이전 캐시를 사용합니다:', err && err.message);
        return sheetCache.buyers;
      }
      throw new AuthError('구매자 명단을 불러오지 못했어요. 잠시 후 다시 시도해 주세요.', 503, 'buyer_sheet_unavailable');
    }
    const buyers = parseBuyersCsv(text);
    sheetCache = { url: url, expiresAt: now + getCacheMs(e), buyers: buyers };
    return buyers;
  }

  const raw = String(e.BUYERS_JSON || '').trim();
  if (raw) {
    if (jsonCache.buyers && jsonCache.raw === raw) return jsonCache.buyers;
    const buyers = parseBuyersJson(raw);
    jsonCache = { raw: raw, buyers: buyers };
    return buyers;
  }

  throw new AuthError('아직 구매자 명단이 연결되지 않았어요. 판매처에 문의해 주세요.', 503, 'auth_not_configured');
}

/* ───── 명단 대조 ───── */
function sha256(buf) { return crypto.createHash('sha256').update(buf).digest(); }

function findBuyer(buyers, nameInput, last4Input) {
  const name = normalizeName(nameInput);
  const last4 = String(last4Input == null ? '' : last4Input).trim();
  if (!name || !LAST4_RE.test(last4)) return null;
  const target = sha256(name + '\u0000' + last4);
  let found = null;
  const list = Array.isArray(buyers) ? buyers : [];
  for (const b of list) {
    const h = sha256(String(b.name || '') + '\u0000' + String(b.last4 || ''));
    if (crypto.timingSafeEqual(target, h) && !found) found = b;
  }
  return found;
}

/* ───── HMAC-SHA256 토큰 ───── */
let ephemeralSecret = null;
let warnedEphemeral = false;

function getSecret(env) {
  const e = env || process.env;
  const s = e && typeof e.AUTH_SECRET === 'string' ? e.AUTH_SECRET.trim() : '';
  if (s) return s;
  if (!ephemeralSecret) ephemeralSecret = crypto.randomBytes(32).toString('hex');
  if (!warnedEphemeral) {
    warnedEphemeral = true;
    console.warn('[auth] AUTH_SECRET 미설정 — 프로세스 임시 시크릿을 사용합니다. 배포 환경에서는 AUTH_SECRET 환경변수를 반드시 설정하세요.');
  }
  return ephemeralSecret;
}

function getTtlSec(env) {
  const e = env || process.env;
  const days = parseFloat(e && e.AUTH_TTL_DAYS);
  if (Number.isFinite(days) && days > 0) return Math.floor(days * 24 * 60 * 60);
  return DEFAULT_TTL_SEC;
}

function hmac(secret, data) {
  return crypto.createHmac('sha256', secret).update(String(data)).digest('base64url');
}

function signToken(displayName, opts) {
  const o = opts || {};
  const env = o.env || process.env;
  const nowSec = Math.floor((typeof o.now === 'number' ? o.now : Date.now()) / 1000);
  const ttlSec = typeof o.ttlSec === 'number' ? o.ttlSec : getTtlSec(env);
  const payload = { n: String(displayName == null ? '' : displayName).slice(0, 40), l: /^\d{4}$/.test(String(o.last4||'')) ? String(o.last4) : '', iat: nowSec, exp: nowSec + ttlSec };
  const body = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  return { token: body + '.' + hmac(getSecret(env), body), expiresIn: ttlSec, exp: payload.exp };
}

function verifyToken(token, opts) {
  const o = opts || {};
  const env = o.env || process.env;
  const nowSec = Math.floor((typeof o.now === 'number' ? o.now : Date.now()) / 1000);
  if (typeof token !== 'string' || !token || token.length > 2048) return null;
  const parts = token.split('.');
  if (parts.length !== 2 || !parts[0] || !parts[1]) return null;
  const expected = hmac(getSecret(env), parts[0]);
  const gotHash = sha256(parts[1]);
  const expHash = sha256(expected);
  if (!crypto.timingSafeEqual(gotHash, expHash)) return null;
  let payload;
  try { payload = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8')); } catch (e) { return null; }
  if (!payload || typeof payload !== 'object' || typeof payload.n !== 'string') return null;
  if (typeof payload.exp !== 'number' || !Number.isFinite(payload.exp)) return null;
  if (payload.exp <= nowSec) return null;
  if (typeof payload.iat === 'number' && payload.iat > nowSec + 300) return null;
  return { displayName: payload.n, last4: typeof payload.l==='string'?payload.l:'', iat: payload.iat, exp: payload.exp };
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

function extractToken(req) {
  const authHeader = String(getHeader(req, 'authorization') || '').trim();
  const m = /^Bearer\s+(.+)$/i.exec(authHeader);
  if (m) return m[1].trim();
  const cookies = parseCookies(getHeader(req, 'cookie'));
  return cookies[COOKIE_NAME] || '';
}

function isAuthDisabled(env) {
  const v = String((env || process.env).AUTH_DISABLED || '').trim().toLowerCase();
  return v === 'true' || v === '1' || v === 'yes';
}

function authenticate(req, env) {
  const e = env || process.env;
  if (isAuthDisabled(e)) return { ok: true, displayName: '게스트', disabled: true, token: '' };
  const token = extractToken(req);
  const payload = verifyToken(token, { env: e });
  if (!payload) return { ok: false, code: 'unauthorized' };
  return { ok: true, displayName: payload.displayName, last4: payload.last4||'', disabled: false, token: token };
}

module.exports = {
  COOKIE_NAME,
  DEFAULT_TTL_SEC,
  DEFAULT_CACHE_MS,
  AuthError,
  normalizeName,
  isValidLast4,
  extractLast4,
  normalizeBuyerEntry,
  parseBuyersJson,
  parseCsv,
  detectColumns,
  parseBuyersCsv,
  getBuyers,
  findBuyer,
  getSecret,
  getTtlSec,
  signToken,
  verifyToken,
  getHeader,
  parseCookies,
  buildCookie,
  isSecureRequest,
  extractToken,
  isAuthDisabled,
  authenticate,
  _resetCache
};
