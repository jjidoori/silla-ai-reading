'use strict';
/* 기록 연동 — 구매자별 리딩 기록을 Upstash Redis(KV)에 저장 */
const crypto = require('crypto');
const auth = require('../lib/auth');

function kvEnv() {
  return {
    url: process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL || '',
    token: process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN || ''
  };
}
async function kv(cmd) {
  const { url, token } = kvEnv();
  const res = await fetch(url, {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: JSON.stringify(cmd)
  });
  if (!res.ok) throw new Error('kv ' + res.status);
  const j = await res.json();
  return j.result;
}
function keyFor(displayName) {
  const h = crypto.createHmac('sha256', process.env.AUTH_SECRET || 'silla')
    .update(auth.normalizeName(displayName)).digest('hex');
  return 'sri:records:' + h;
}
module.exports = async function handler(req, res) {
  const check = auth.authenticate(req, process.env);
  if (!check.ok) { res.status(401).json({ ok: false, code: 'unauthorized' }); return; }
  const { url, token } = kvEnv();
  if (!url || !token) { res.status(503).json({ ok: false, code: 'records_not_configured' }); return; }
  const key = keyFor(check.displayName);
  try {
    if (req.method === 'GET') {
      const raw = await kv(['GET', key]);
      let records = [];
      try { records = raw ? JSON.parse(raw) : []; } catch (e) { records = []; }
      res.status(200).json({ ok: true, records: Array.isArray(records) ? records : [] });
      return;
    }
    if (req.method === 'PUT' || req.method === 'POST') {
      let body = req.body;
      if (typeof body === 'string') { try { body = JSON.parse(body); } catch (e) { body = null; } }
      const records = body && Array.isArray(body.records) ? body.records.slice(0, 50) : null;
      if (!records) { res.status(400).json({ ok: false, code: 'bad_records' }); return; }
      await kv(['SET', key, JSON.stringify(records)]);
      res.status(200).json({ ok: true, count: records.length });
      return;
    }
    res.status(405).json({ ok: false, code: 'method_not_allowed' });
  } catch (e) {
    res.status(502).json({ ok: false, code: 'records_unavailable' });
  }
};
