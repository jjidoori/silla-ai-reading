'use strict';
/* ════════════════════════════════════════════════════════════════════
   /api/en-verify — Whispers of Silla English reader access (Vercel Serverless)
   · POST { mode:"activate", code, email } → first-time one-time code binding
         (Apps Script webhook checks EN_Access `active`, binds email, marks `used`)
   · POST { mode:"login", email }          → returning reader, unlimited re-entry
   · GET    → current session (cookie sri_en_auth / Bearer token)
   · DELETE → sign out (clears the cookie)
   · Session token = HMAC-SHA256 (AUTH_SECRET, domain-separated) · cookie HttpOnly
   · The Korean /api/verify is untouched.
   ════════════════════════════════════════════════════════════════════ */

const {
  AuthError,
  normalizeEmail,
  normalizeCode,
  maskEmail,
  signEnToken,
  authenticateEn,
  buildCookie,
  isSecureRequest,
  getHeader,
  activate,
  login
} = require('../lib/en-auth.js');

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
  const list = String(process.env.ALLOWED_ORIGINS || '').split(',').map(function (s) { return s.trim(); }).filter(Boolean);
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
  const max = parseInt(process.env.EN_VERIFY_RATE_LIMIT_MAX || '20', 10);
  const windowMs = parseInt(process.env.EN_VERIFY_RATE_WINDOW_MS || String(10 * 60 * 1000), 10);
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
    raw = await new Promise(function (resolve, reject) {
      let size = 0;
      const chunks = [];
      req.on('data', function (c) {
        size += c.length;
        if (size > MAX_BODY_BYTES) {
          reject(new AuthError('The request body is too large.', 413, 'payload_too_large'));
          try { req.destroy(); } catch (e) { /* ignore */ }
          return;
        }
        chunks.push(c);
      });
      req.on('end', function () { resolve(Buffer.concat(chunks).toString('utf8')); });
      req.on('error', function (e) { reject(e); });
    });
  }
  if (typeof raw === 'string') {
    if (!raw.trim()) throw new AuthError('The request body is empty.', 400, 'bad_request');
    if (Buffer.byteLength(raw, 'utf8') > MAX_BODY_BYTES) throw new AuthError('The request body is too large.', 413, 'payload_too_large');
    try { return JSON.parse(raw); } catch (e) { throw new AuthError('The request body is not valid JSON.', 400, 'bad_request'); }
  }
  if (Buffer.isBuffer(raw)) {
    try { return JSON.parse(raw.toString('utf8')); } catch (e) { throw new AuthError('The request body is not valid JSON.', 400, 'bad_request'); }
  }
  if (typeof raw === 'object') return raw;
  throw new AuthError('The request body could not be read.', 400, 'bad_request');
}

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
    sendJson(res, 403, { ok: false, error: 'forbidden_origin', code: 'forbidden_origin', message: 'This origin is not allowed.' }, commonHeaders);
    return;
  }

  /* ───── 현재 세션 확인 ───── */
  if (method === 'GET') {
    const auth = authenticateEn(req, process.env);
    if (!auth.ok) {
      sendJson(res, 401, {
        ok: false, error: 'unauthorized', code: 'unauthorized',
        message: 'Your session has ended. Please sign in again with your email.'
      }, commonHeaders);
      return;
    }
    sendJson(res, 200, { ok: true, email: auth.email, maskedEmail: auth.maskedEmail, code: auth.code, expiresAt: auth.exp }, commonHeaders);
    return;
  }

  /* ───── 로그아웃 ───── */
  if (method === 'DELETE') {
    const cookie = buildCookie('', { maxAge: 0, secure: isSecureRequest(req) });
    sendJson(res, 200, { ok: true }, Object.assign({}, commonHeaders, { 'Set-Cookie': cookie }));
    return;
  }

  if (method !== 'POST') {
    sendJson(res, 405, { ok: false, error: 'method_not_allowed', code: 'method_not_allowed', message: 'Only GET, POST and DELETE are supported.' }, Object.assign({}, commonHeaders, { Allow: 'GET, POST, DELETE, OPTIONS' }));
    return;
  }

  const limit = verifyRateLimit(req);
  if (!limit.ok) {
    sendJson(res, 429, { ok: false, error: 'rate_limited', code: 'rate_limited', message: 'Too many attempts. Please try again in ' + limit.retryAfter + ' seconds.' }, Object.assign({}, commonHeaders, { 'Retry-After': String(limit.retryAfter) }));
    return;
  }

  try {
    const body = await readJsonBody(req);
    const mode = body && body.mode === 'login' ? 'login' : (body && body.mode === 'activate' ? 'activate' : null);
    if (!mode) {
      sendJson(res, 400, { ok: false, error: 'bad_request', code: 'bad_request', message: 'mode must be "activate" or "login".' }, commonHeaders);
      return;
    }
    if (mode === 'activate' && !normalizeCode(body.code)) {
      sendJson(res, 400, { ok: false, error: 'bad_request', code: 'bad_request', message: 'Please enter a valid access code (for example, ABCD-EFGH).' }, commonHeaders);
      return;
    }
    if (!normalizeEmail(body.email)) {
      sendJson(res, 400, { ok: false, error: 'bad_request', code: 'bad_request', message: 'Please enter a valid email address.' }, commonHeaders);
      return;
    }

    const outcome = mode === 'activate'
      ? await activate(body.code, body.email, { env: process.env })
      : await login(body.email, { env: process.env });

    const signed = signEnToken({ email: outcome.email, code: outcome.code }, { env: process.env });
    const cookie = buildCookie(signed.token, { maxAge: signed.expiresIn, secure: isSecureRequest(req) });
    sendJson(res, 200, {
      ok: true,
      mode: mode,
      email: outcome.email,
      maskedEmail: maskEmail(outcome.email),
      code: outcome.code,
      token: signed.token,
      expiresIn: signed.expiresIn,
      newlyActivated: !!outcome.newlyActivated,
      alreadyActivated: !!outcome.alreadyActivated
    }, Object.assign({}, commonHeaders, { 'Set-Cookie': cookie }));
  } catch (err) {
    if (err instanceof AuthError) {
      sendJson(res, err.status, { ok: false, error: err.code, code: err.code, message: err.message }, commonHeaders);
      return;
    }
    console.error('[api/en-verify] unexpected error:', err && err.stack ? err.stack : err);
    sendJson(res, 500, { ok: false, error: 'server_error', code: 'server_error', message: 'Something went wrong on our side. Please try again in a moment.' }, commonHeaders);
  }
};

module.exports._internals = {
  verifyRateLimit,
  ATTEMPT_MAP
};
