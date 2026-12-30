'use strict';
/* 로컬 개발·검증용 zero-dependency 서버
   · public/ 정적 파일 서빙 + /api/reading · /api/verify → api/*.js (Vercel Serverless 와 동일 핸들러)
   · 사용법: node server.js  (PORT 기본 3000)  /  npm run dev
   · .env 파일이 있으면 자동으로 읽습니다 (GEMINI_API_KEY 등). */

const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = __dirname;
const PUBLIC_DIR = path.join(ROOT, 'public');

function loadDotEnv(file) {
  try {
    if (!fs.existsSync(file)) return;
    const txt = fs.readFileSync(file, 'utf8');
    for (const line of txt.split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
      if (!m) continue;
      let val = m[2].trim();
      if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) val = val.slice(1, -1);
      if (process.env[m[1]] === undefined) process.env[m[1]] = val;
    }
  } catch (e) { /* ignore */ }
}
loadDotEnv(path.join(ROOT, '.env'));

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.mp3': 'audio/mpeg'
};

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'X-Frame-Options': 'SAMEORIGIN'
};

const apiHandlers = {};
function getApiHandler(name) {
  if (!apiHandlers[name]) apiHandlers[name] = require('./api/' + name + '.js');
  return apiHandlers[name];
}

function safeStaticPath(urlPath) {
  let decoded;
  try { decoded = decodeURIComponent(urlPath); } catch (e) { return null; }
  if (decoded.includes('\0')) return null;
  const rel = decoded.replace(/^\/+/, '');
  const full = path.resolve(PUBLIC_DIR, rel);
  if (full !== PUBLIC_DIR && !full.startsWith(PUBLIC_DIR + path.sep)) return null;
  return full;
}

function send(res, status, body, headers) {
  res.writeHead(status, Object.assign({ 'Content-Type': 'text/plain; charset=utf-8' }, headers || {}));
  res.end(body);
}

function createServer() {
  return http.createServer((req, res) => {
    let pathname = '/';
    try { pathname = new URL(req.url, 'http://localhost').pathname; } catch (e) { return send(res, 400, 'Bad Request'); }

    const API_ROUTES = {
      '/api/reading': 'reading',
      '/api/verify': 'verify',
      '/api/en-reading': 'en-reading',
      '/api/en-verify': 'en-verify'
    };
    if (Object.prototype.hasOwnProperty.call(API_ROUTES, pathname)) {
      const apiName = API_ROUTES[pathname];
      Promise.resolve(getApiHandler(apiName)(req, res)).catch((err) => {
        console.error('[server] api error', err);
        if (!res.headersSent) send(res, 500, JSON.stringify({ ok: false, code: 'server_error' }), { 'Content-Type': 'application/json; charset=utf-8' });
        else res.end();
      });
      return;
    }
    if (pathname.startsWith('/api/')) {
      return send(res, 404, JSON.stringify({ ok: false, code: 'not_found' }), { 'Content-Type': 'application/json; charset=utf-8' });
    }

    if (req.method !== 'GET' && req.method !== 'HEAD') {
      return send(res, 405, 'Method Not Allowed', { Allow: 'GET, HEAD' });
    }

    let rel = pathname === '/' ? '/index.html' : (pathname === '/en' ? '/en/index.html' : pathname);
    if (rel.endsWith('/')) rel += 'index.html';
    const full = safeStaticPath(rel);
    if (!full) return send(res, 400, 'Bad Request');
    fs.stat(full, (err, st) => {
      if (err || !st.isFile()) return send(res, 404, 'Not Found');
      const ext = path.extname(full).toLowerCase();
      const headers = Object.assign({}, SECURITY_HEADERS, {
        'Content-Type': MIME[ext] || 'application/octet-stream',
        'Content-Length': st.size,
        'Cache-Control': ext === '.webp' ? 'public, max-age=3600' : 'no-cache'
      });
      if (ext === '.html') {
        // CSP: 자체 스크립트/스타일 + Google Fonts(Hahmlet) + Pretendard CDN 만 허용
        headers['Content-Security-Policy'] = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://cdn.jsdelivr.net; font-src 'self' https://fonts.gstatic.com https://cdn.jsdelivr.net data:; img-src 'self' data: blob:; connect-src 'self'; worker-src 'self'; manifest-src 'self'; base-uri 'self'; form-action 'self'";
      }
      res.writeHead(200, headers);
      if (req.method === 'HEAD') return res.end();
      fs.createReadStream(full).pipe(res);
    });
  });
}

if (require.main === module) {
  const port = parseInt(process.env.PORT || '3000', 10);
  const host = process.env.HOST || '0.0.0.0';
  createServer().listen(port, host, () => {
    console.log(`신라의 속삭임 · AI 실전 리딩 — http://localhost:${port}`);
    console.log(`  AI: ${process.env.MOCK_AI === '1' ? 'MOCK' : (process.env.GEMINI_API_KEY ? 'Gemini' : (process.env.OPENAI_API_KEY ? 'OpenAI' : '키 미연결 (미리보기 모드)'))}`);
    console.log(`  인증: ${String(process.env.AUTH_DISABLED).toLowerCase() === 'true' ? '해제(AUTH_DISABLED=true — 로컬 전용)' : (process.env.BUYER_SHEET_CSV_URL ? '구매자 시트 CSV' : (process.env.BUYERS_JSON ? 'BUYERS_JSON' : '명단 미연결 (503 auth_not_configured)'))}`);
  });
}

module.exports = { createServer, loadDotEnv };
