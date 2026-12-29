'use strict';
/* ════════════════════════════════════════════════════════════════════
   /api/verify — 구매자 입장 게이트 (Vercel Serverless Function)
   · POST   { name, last4 } → 명단 대조 후 HMAC 서명 토큰 + HttpOnly 쿠키 발급
   · GET    현재 쿠키/Bearer 토큰 유효성 확인
   · DELETE 로그아웃 (쿠키 삭제)
   · 명단은 lib/auth.js 가 BUYER_SHEET_CSV_URL(60초 캐시) 또는 BUYERS_JSON 에서만 읽는다.
     (public/ 정적 파일에는 고객 이름·전화번호가 절대 들어가지 않는다.)
   ════════════════════════════════════════════════════════════════════ */

const {
  AuthError,
  normalizeName,
  isValidLast4,
  getBuyers,
  findBuyer,
  signToken,
  authenticate,
  buildCookie,
  isAuthDisabled,
  isSecureRequest,
  getHeader
} = require('../lib/auth.js');

const MAX_BODY_BYTES = 8 * 1024;
const ATTEMPT_MAP = new Map();

function sendJson(res, status, payload, extraHeaders) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (extraHeaders) for (const k of Object.keys(extraHeaders)) res.setHeader(k, extraHeaders[k]);
  res.end(JSON.stringify(payload));
}

function corsCheck(req) {
  const origin = getHeader(req, 'origin');
  if (!origin) return { allowed: true, header: null };
  const host = getHeader(req, 'host');
  try {
    const u = new URL(origin);
    if (host && u.host === host) return { allowed: true, header: origin };
  } catch (e) { /* ignore */ }
  const list = String(process.env.ALLOWED_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean);
  if (list.includes('*') || list.includes(origin)) return { allowed: true, header: origin };
  return { allowed: false, header: null };
}

function clientIp(req) {
  const xff = String(getHeader(req, 'x-forwarded-for') || '').split(',')[0].trim();
  if (xff) return xff;
  if (req.socket && req.socket.remoteAddress) return req.socket.remoteAddress;
  return 'unknown';
}

function verifyRateLimit(req) {
  const max = parseInt(process.env.VERIFY_RATE_LIMIT_MAX || '30', 10);
  const windowMs = parseInt(process.env.VERIFY_RATE_WINDOW_MS || String(10 * 60 * 1000), 10);
  if (!Number.isFinite(max) || max <= 0) return { ok: true };
  const ip = clientIp(req);
  const now = Date.now();
  const entry = ATTEMPT_MAP.get(ip);
  if (!entry || now >= entry.resetAt) {
    ATTEMPT_MAP.set(ip, { count: 1, resetAt: now + windowMs });
    if (ATTEMPT_MAP.size > 5000) ATTEMPT_MAP.clear();
    return { ok: true };
  }
  entry.count += 1;
  if (entry.count > max) {
    return { ok: false, retryAfter: Math.max(1, Math.ceil((entry.resetAt - now) / 1000)) };
  }
  return { ok: true };
}

async function readJsonBody(req) {
  let raw = req.body;
  if (raw === undefined || raw === null) {
    raw = await new Promise((resolve, reject) => {
      let size = 0;
      const chunks = [];
      req.on('data', (c) => {
        size += c.length;
        if (size > MAX_BODY_BYTES) {
          reject(new AuthError('요청 본문이 너무 큽니다.', 413, 'payload_too_large'));
          try { req.destroy(); } catch (e) { /* ignore */ }
          return;
        }
        chunks.push(c);
      });
      req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
      req.on('error', (e) => reject(e));
    });
  }
  if (typeof raw === 'string') {
    if (!raw.trim()) throw new AuthError('요청 본문이 비어 있습니다.', 400, 'bad_request');
    if (Buffer.byteLength(raw, 'utf8') > MAX_BODY_BYTES) throw new AuthError('요청 본문이 너무 큽니다.', 413, 'payload_too_large');
    try { return JSON.parse(raw); } catch (e) { throw new AuthError('요청 본문이 올바른 JSON이 아닙니다.', 400, 'bad_request'); }
  }
  if (Buffer.isBuffer(raw)) {
    try { return JSON.parse(raw.toString('utf8')); } catch (e) { throw new AuthError('요청 본문이 올바른 JSON이 아닙니다.', 400, 'bad_request'); }
  }
  if (typeof raw === 'object') return raw;
  throw new AuthError('요청 본문을 읽을 수 없습니다.', 400, 'bad_request');
}

const NOT_FOUND_MESSAGE = '구매자 명단에서 확인되지 않았어요. 주문 시 입력한 이름과 전화번호 뒤 4자리를 다시 확인해 주세요.';

module.exports = async function handler(req, res) {
  const cors = corsCheck(req);
  const commonHeaders = { Vary: 'Origin' };
  if (cors.header) commonHeaders['Access-Control-Allow-Origin'] = cors.header;
  if (cors.header) commonHeaders['Access-Control-Allow-Headers'] = 'Content-Type, Authorization';

  const method = String(req.method || 'GET').toUpperCase();
  if (method === 'OPTIONS') {
    res.statusCode = 204;
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
    for (const k of Object.keys(commonHeaders)) res.setHeader(k, commonHeaders[k]);
    res.end();
    return;
  }
  if (!cors.allowed) {
    sendJson(res, 403, { ok: false, error: 'forbidden_origin', code: 'forbidden_origin', message: '허용되지 않은 출처입니다.' }, commonHeaders);
    return;
  }

  /* ───── 현재 입장 상태 확인 ───── */
  if (method === 'GET') {
    if (isAuthDisabled(process.env)) {
      sendJson(res, 200, { ok: true, displayName: '게스트', authDisabled: true }, commonHeaders);
      return;
    }
    const auth = authenticate(req, process.env);
    if (!auth.ok) {
      sendJson(res, 401, { ok: false, error: 'unauthorized', code: 'unauthorized', message: '입장 정보가 없거나 만료되었어요. 이름과 전화번호 뒤 4자리를 다시 입력해 주세요.' }, commonHeaders);
      return;
    }
    sendJson(res, 200, { ok: true, displayName: auth.displayName }, commonHeaders);
    return;
  }

  /* ───── 로그아웃 ───── */
  if (method === 'DELETE') {
    const cookie = buildCookie('', { maxAge: 0, secure: isSecureRequest(req) });
    sendJson(res, 200, { ok: true }, Object.assign({}, commonHeaders, { 'Set-Cookie': cookie }));
    return;
  }

  if (method !== 'POST') {
    sendJson(res, 405, { ok: false, error: 'method_not_allowed', code: 'method_not_allowed', message: 'GET·POST·DELETE 요청만 지원합니다.' }, Object.assign({}, commonHeaders, { Allow: 'GET, POST, DELETE, OPTIONS' }));
    return;
  }

  const limit = verifyRateLimit(req);
  if (!limit.ok) {
    sendJson(res, 429, { ok: false, error: 'rate_limited', code: 'rate_limited', message: `시도가 너무 잦아요. ${limit.retryAfter}초 뒤에 다시 시도해 주세요.` }, Object.assign({}, commonHeaders, { 'Retry-After': String(limit.retryAfter) }));
    return;
  }

  try {
    const body = await readJsonBody(req);
    const nameInput = body && typeof body.name === 'string' ? body.name : '';
    const last4Input = body && (typeof body.last4 === 'string' || typeof body.last4 === 'number') ? String(body.last4) : '';
    const name = normalizeName(nameInput);
    const last4 = last4Input.trim();

    if (!name || !isValidLast4(last4)) {
      sendJson(res, 400, { ok: false, error: 'bad_request', code: 'bad_request', message: '이름과 전화번호 뒤 4자리(숫자 4자리)를 모두 입력해 주세요.' }, commonHeaders);
      return;
    }

    if (isAuthDisabled(process.env)) {
      sendJson(res, 200, { ok: true, token: '', displayName: nameInput.trim().slice(0, 40) || '게스트', authDisabled: true }, commonHeaders);
      return;
    }

    const buyers = await getBuyers(process.env);
    const hit = findBuyer(buyers, name, last4);
    if (!hit) {
      sendJson(res, 401, { ok: false, error: 'not_found', code: 'not_found', message: NOT_FOUND_MESSAGE }, commonHeaders);
      return;
    }

    const displayName = hit.rawName || hit.name;
    const signed = signToken(displayName, { env: process.env, last4: last4 });
    await require('../lib/stats.js').logEvent({name:displayName,last4:last4,type:'입장',category:''});
    const cookie = buildCookie(signed.token, { maxAge: signed.expiresIn, secure: isSecureRequest(req) });
    sendJson(res, 200, { ok: true, token: signed.token, displayName: displayName, expiresIn: signed.expiresIn }, Object.assign({}, commonHeaders, { 'Set-Cookie': cookie }));
  } catch (err) {
    if (err instanceof AuthError) {
      sendJson(res, err.status, { ok: false, error: err.code, code: err.code, message: err.message }, commonHeaders);
      return;
    }
    console.error('[api/verify] unexpected error:', err && err.stack ? err.stack : err);
    sendJson(res, 500, { ok: false, error: 'server_error', code: 'server_error', message: '서버 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.' }, commonHeaders);
  }
};

module.exports._internals = {
  NOT_FOUND_MESSAGE,
  verifyRateLimit,
  ATTEMPT_MAP
};
