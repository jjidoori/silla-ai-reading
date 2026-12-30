'use strict';
/* ════════════════════════════════════════════════════════════════════
   POST /api/en-reading — Whispers of Silla English AI reading (Vercel Serverless)
   · Requires a valid English reader session (cookie sri_en_auth or Authorization: Bearer)
     · 401 unauthorized otherwise (no bypass; Korean tokens are rejected here).
   Request: { question, topic, subTopic, mode, spread, cards:[{num, orientation?}], todayEnergy? }
   · GEMINI_API_KEY → Google Gemini (default gemini-3.5-flash-lite, JSON schema enforced,
     404/503 model fallback via ListModels)
   · OPENAI_API_KEY → OpenAI (default gpt-4o-mini, json_object)
   · Neither → 503 { ok:false, code:"no_api_key" } (never fabricates a reading)
   · MOCK_AI=1 (local tests only) → structural mock response
   · After a successful reading, logs ONLY { timestamp(KST), access_code, masked email,
     "reading", category } to EN_접속기록 through the Apps Script webhook.
     The question text and the reading body are NEVER logged.
   ════════════════════════════════════════════════════════════════════ */

const {
  ValidationError,
  normalizeRequest,
  buildPrompt,
  parseAIJson,
  normalizeAIResult,
  scrubLiteral,
  sanitizeKeywords,
  isJoker
} = require('../lib/en-prompt.js');
const { authenticateEn, logReading, getHeader } = require('../lib/en-auth.js');

const MAX_BODY_BYTES = 64 * 1024;
const LIMIT_MAP = new Map();
const DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash-lite';

class ProviderError extends Error {
  constructor(message, status, code) {
    super(message);
    this.name = 'ProviderError';
    this.status = status || 502;
    this.code = code || 'ai_provider_error';
  }
}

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

function rateLimit(req) {
  const max = parseInt(process.env.EN_RATE_LIMIT_MAX || process.env.RATE_LIMIT_MAX || '30', 10);
  const windowMs = parseInt(process.env.EN_RATE_LIMIT_WINDOW_MS || process.env.RATE_LIMIT_WINDOW_MS || String(10 * 60 * 1000), 10);
  if (!Number.isFinite(max) || max <= 0) return { ok: true };
  const ip = clientIp(req);
  const now = Date.now();
  const entry = LIMIT_MAP.get(ip);
  if (!entry || now >= entry.resetAt) {
    LIMIT_MAP.set(ip, { count: 1, resetAt: now + windowMs });
    if (LIMIT_MAP.size > 5000) LIMIT_MAP.clear();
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
          reject(new ValidationError('The request body is too large.', 'payload_too_large'));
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
    if (!raw.trim()) throw new ValidationError('The request body is empty.', 'bad_request');
    if (Buffer.byteLength(raw, 'utf8') > MAX_BODY_BYTES) throw new ValidationError('The request body is too large.', 'payload_too_large');
    try { return JSON.parse(raw); } catch (e) { throw new ValidationError('The request body is not valid JSON.', 'bad_request'); }
  }
  if (Buffer.isBuffer(raw)) {
    try { return JSON.parse(raw.toString('utf8')); } catch (e) { throw new ValidationError('The request body is not valid JSON.', 'bad_request'); }
  }
  if (typeof raw === 'object') return raw;
  throw new ValidationError('The request body could not be read.', 'bad_request');
}

/* ───── 프로바이더 선택 ───── */
function pickProvider(env) {
  const e = env || process.env;
  if (e.MOCK_AI === '1') return { name: 'mock', model: 'mock-preview' };
  if (e.GEMINI_API_KEY) return { name: 'gemini', key: e.GEMINI_API_KEY, model: e.GEMINI_MODEL || DEFAULT_GEMINI_MODEL };
  if (e.OPENAI_API_KEY) return { name: 'openai', key: e.OPENAI_API_KEY, model: e.OPENAI_MODEL || 'gpt-4o-mini' };
  return null;
}

function geminiUrl(model) {
  return 'https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(model) + ':generateContent';
}

function buildGeminiBody(prompt) {
  return {
    systemInstruction: { parts: [{ text: prompt.system }] },
    contents: [{ role: 'user', parts: [{ text: prompt.user }] }],
    generationConfig: {
      temperature: 0.75,
      topP: 0.95,
      maxOutputTokens: 2048,
      responseMimeType: 'application/json',
      responseSchema: prompt.schema
    }
  };
}

async function callGemini(prompt, provider, fetchImpl) {
  const f = fetchImpl || fetch;
  let res;
  try {
    res = await f(geminiUrl(provider.model), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': provider.key },
      body: JSON.stringify(buildGeminiBody(prompt))
    });
  } catch (e) {
    throw new ProviderError('We could not reach the AI service. Please try again in a moment.', 502, 'ai_unreachable');
  }
  const text = await res.text();
  if (!res.ok) {
    let detail = '';
    try { detail = (JSON.parse(text).error || {}).status || ''; } catch (e) { /* ignore */ }
    if (res.status === 429) throw new ProviderError('The AI is briefly over its limit. Please try again in about a minute.', 429, 'ai_busy');
    if (res.status === 404 || res.status === 503 || detail === 'NOT_FOUND' || detail === 'UNAVAILABLE') {
      throw new ProviderError('The AI model is not available right now (' + res.status + (detail ? ' ' + detail : '') + ').', 502, 'ai_model_unavailable');
    }
    throw new ProviderError('The AI service failed to answer (' + res.status + (detail ? ' ' + detail : '') + ').', 502, 'ai_provider_error');
  }
  let data;
  try { data = JSON.parse(text); } catch (e) { throw new ProviderError('The AI response could not be read.', 502, 'ai_bad_response'); }
  const cand = data && Array.isArray(data.candidates) ? data.candidates[0] : null;
  if (!cand) {
    const reason = data && data.promptFeedback && data.promptFeedback.blockReason;
    throw new ProviderError(reason ? 'The AI declined this request (' + reason + '). Try rewording your question a little.' : 'The AI returned an empty response.', 502, 'ai_bad_response');
  }
  if (cand.finishReason && String(cand.finishReason).startsWith('SAFETY')) {
    throw new ProviderError('The AI could not answer this question for safety reasons. Try asking it another way.', 502, 'ai_blocked');
  }
  const parts = (cand.content && cand.content.parts) || [];
  const out = parts.map(function (p) { return p.text || ''; }).join('');
  if (!out.trim()) throw new ProviderError('The AI returned an empty response.', 502, 'ai_bad_response');
  return { text: out, finishReason: cand.finishReason || '', model: provider.model };
}

async function listGeminiModels(key, fetchImpl) {
  const f = fetchImpl || fetch;
  try {
    const res = await f('https://generativelanguage.googleapis.com/v1beta/models?key=' + encodeURIComponent(key), { method: 'GET' });
    if (!res || !res.ok) return [];
    const data = await res.json();
    const arr = data && Array.isArray(data.models) ? data.models : [];
    return arr
      .filter(function (m) { return m && typeof m.name === 'string' && (!Array.isArray(m.supportedGenerationMethods) || m.supportedGenerationMethods.includes('generateContent')); })
      .map(function (m) { return m.name.replace(/^models\//, ''); })
      .filter(function (n) { return /^gemini/i.test(n) && !/embedding|imagen|tts|audio|live|vision|thinking/i.test(n); });
  } catch (e) {
    return [];
  }
}

function pickFallbackModel(models, failedModel) {
  const pool = (models || []).filter(function (m) { return m !== failedModel; });
  const prefs = [/flash-lite/i, /flash/i, /pro/i];
  for (const re of prefs) {
    const hit = pool.find(function (m) { return re.test(m); });
    if (hit) return hit;
  }
  return pool[0] || '';
}

async function callGeminiWithFallback(prompt, provider, fetchImpl) {
  try {
    return await callGemini(prompt, provider, fetchImpl);
  } catch (err) {
    if (err instanceof ProviderError && err.code === 'ai_model_unavailable') {
      const models = await listGeminiModels(provider.key, fetchImpl);
      const alt = pickFallbackModel(models, provider.model);
      if (alt) {
        const out = await callGemini(prompt, Object.assign({}, provider, { model: alt }), fetchImpl);
        out.model = alt;
        out.fallback = true;
        return out;
      }
    }
    throw err;
  }
}

async function callOpenAI(prompt, provider, fetchImpl) {
  const f = fetchImpl || fetch;
  let res;
  try {
    res = await f('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + provider.key },
      body: JSON.stringify({
        model: provider.model,
        temperature: 0.75,
        max_tokens: 2000,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: prompt.system },
          { role: 'user', content: prompt.user }
        ]
      })
    });
  } catch (e) {
    throw new ProviderError('We could not reach the AI service. Please try again in a moment.', 502, 'ai_unreachable');
  }
  const text = await res.text();
  if (!res.ok) {
    if (res.status === 429) throw new ProviderError('The AI is briefly over its limit. Please try again in about a minute.', 429, 'ai_busy');
    throw new ProviderError('The AI service failed to answer (' + res.status + ').', 502, 'ai_provider_error');
  }
  let data;
  try { data = JSON.parse(text); } catch (e) { throw new ProviderError('The AI response could not be read.', 502, 'ai_bad_response'); }
  const choice = data && Array.isArray(data.choices) ? data.choices[0] : null;
  const out = choice && choice.message ? String(choice.message.content || '') : '';
  if (!out.trim()) throw new ProviderError('The AI returned an empty response.', 502, 'ai_bad_response');
  return { text: out, finishReason: choice.finish_reason || '', model: provider.model };
}

/* ───── 로컬 테스트 전용 Mock (MOCK_AI=1 일 때만) ───── */
const FLOW_BY_TOPIC = {
  love:   { flow: 'matching pace and drawing a clean line in the relationship', action: 'write one sentence for what you want from the other person, and one for the line you can hold.' },
  work:   { flow: 'clearing the obstacle and re-laying the board', action: 'write the blocking condition in one line and split what you control from what you do not.' },
  money:  { flow: 'plugging the leak and rebuilding the way money comes in', action: 'check one money item you have been putting off today.' },
  people: { flow: 'adjusting the distance and rebuilding trust', action: 'write what you want from that person and what you have actually seen, side by side.' },
  study:  { flow: 'checking the direction and resetting the foundations', action: 'pick one amount you can finish this week and put it on your calendar.' },
  mind:   { flow: 'gathering your energy inward and setting today\'s order', action: 'pick the one thing that matters most today and finish it first.' }
};

function buildMockRaw(req, prompt) {
  const allow = prompt.allowLiteral;
  const pickKw = function (card) {
    const ks = (card.keywords || []).filter(function (k) { return allow || !/[A-Za-z]*pregnan|childbirth|sexual|illness|disease|disorder/i.test(k); });
    return ks.slice(0, 4).map(function (k) { return allow ? k : scrubLiteral(k); });
  };
  const q = req.question || (req.topicLabel + ' — overall flow');
  const flow = FLOW_BY_TOPIC[req.topic] || FLOW_BY_TOPIC.mind;
  const c0 = req.cards[0].card;
  const c0ori = req.cards[0].orientation === 'reversed' ? 'reversed' : 'upright';
  const c0kw = pickKw(c0);
  const sym = (c0.symbols && c0.symbols[0]) || { t: c0.name, d: c0.core };
  const symT = allow ? sym.t : scrubLiteral(sym.t);
  const symD = allow ? sym.d : scrubLiteral(sym.d);
  const core = allow ? c0.core : scrubLiteral(c0.core);
  const kws = sanitizeKeywords(c0kw.length >= 2 ? c0kw.slice(0, 3) : [c0.name, req.topicLabel], allow, [c0], 4);
  const jokerLine = req.cards.some(function (c) { return c.joker; })
    ? ' This spread holds a Joker · Wildcard — a reversal or sudden variable that overrides the ordinary flow.'
    : '';

  if (req.mode === 'consult') {
    const raw = {
      headline: 'Because the ' + c0.name + ' carries "' + core + '" and moves through ' + flow.flow + ', your question — "' + q + '" — is tilted that way.' + jokerLine,
      evidence: 'The card\'s core is "' + core + '", and its symbol "' + symT + '" speaks directly to the ' + req.topicLabel + ' question you asked. Read ' + c0ori + ', it tells us to weigh both the pace and the direction of this current.',
      script: 'What weighs on you most right now is "' + q + '". The ' + c0.name + ' card, with its image of ' + symT + ', shows ' + flow.flow + '. That current is meeting your situation right now — so rather than forcing a quick conclusion, ' + flow.action + ' One calm, concrete step today will make the way forward much clearer.',
      relevantKeywords: kws,
      followUp: 'What would you like to check first — the outcome, or what you can do about it until then?',
      caution: 'Do not settle the whole question on a single card; check the real conditions and dates separately.'
    };
    if (req.spread === 'three') {
      const names = req.cards.map(function (c) { return c.card.name; });
      raw.interaction = 'From the ' + names[0] + ' in the past through the ' + names[1] + ' in the present, the current bends once, and the ' + names[2] + ' in the future carries that turning point forward. The contrast and link between the three cards decide the direction of "' + q + '".';
      raw.cardRoles = req.cards.map(function (c, i) { return { num: c.num, role: 'As the ' + ['past', 'present', 'future'][i] + ' card, it carries the ' + ((pickKw(c.card)[0]) || c.card.name) + ' current.' }; });
    }
    return raw;
  }

  const raw = {
    headline: '"' + q + '" — the ' + c0.name + ' (' + c0ori + ') points through ' + flow.flow + ', so the next move is to turn toward how you hold the question.' + jokerLine,
    deepReading: 'The core of the ' + c0.name + ' is "' + core + '". Its symbol "' + symT + '" means ' + symD + ' — which meets the very situation behind "' + q + '". Placed ' + c0ori + ', it asks you not to rush the outcome but to ' + flow.action,
    flowSteps: [
      { title: '① Reading the Flow', text: 'The ' + c0.name + ' carries ' + kws.slice(0, 2).join(' and ') + ', pointing to ' + flow.flow + '. The answer to "' + q + '" shows up through that tidying, not in one sudden flip.' },
      { title: '② Into Your Real Situation', text: 'The thing to do now is this: ' + flow.action },
      { title: '③ Watch Out for', text: (c0ori === 'reversed' ? 'Placed reversed, haste or overconfidence can tangle the flow. ' : '') + 'Do not conclude from the card\'s direction alone without checking what the other person or the institution actually says.' }
    ],
    relevantKeywords: kws,
    selfQuestion: 'About "' + q + '", have I separated what I can change from what I have to wait for?'
  };
  if (req.spread === 'three') {
    const names = req.cards.map(function (c) { return c.card.name; });
    raw.interaction = 'From the ' + names[0] + ' in the past through the ' + names[1] + ' in the present, the current bends once, and the ' + names[2] + ' in the future carries that turning point forward. Read together, "' + q + '" moves through tidying and a turn into a new phase.';
    raw.cardRoles = req.cards.map(function (c, i) { return { num: c.num, role: 'As the ' + ['past', 'present', 'future'][i] + ' card, it carries the ' + ((pickKw(c.card)[0]) || c.card.name) + ' current.' }; });
  }
  return raw;
}

async function handleRequest(body, req, auth) {
  const ctx = normalizeRequest(body);
  const prompt = buildPrompt(ctx);
  const provider = pickProvider(process.env);

  if (!provider) {
    return {
      status: 503,
      payload: {
        ok: false,
        code: 'no_api_key',
        message: 'The AI key is not connected to this server yet. Add GEMINI_API_KEY (or OPENAI_API_KEY) in the environment variables to turn on live readings.',
        docs: 'DEPLOY_EN.md'
      }
    };
  }

  let rawObj;
  let modelUsed = provider.model;
  if (provider.name === 'mock') {
    rawObj = buildMockRaw(ctx, prompt);
  } else {
    let out;
    if (provider.name === 'gemini') out = await callGeminiWithFallback(prompt, provider);
    else out = await callOpenAI(prompt, provider);
    modelUsed = out.model || provider.model;
    if (out.finishReason === 'MAX_TOKENS') {
      throw new ProviderError('The AI response hit the length limit. Please try again.', 502, 'ai_truncated');
    }
    try {
      rawObj = parseAIJson(out.text);
    } catch (e) {
      throw new ProviderError('The AI response could not be read. Please try again.', 502, 'ai_bad_response');
    }
  }

  let result;
  try {
    result = normalizeAIResult(rawObj, {
      mode: ctx.mode,
      spread: ctx.spread,
      cards: ctx.cards,
      allowLiteral: prompt.allowLiteral
    });
  } catch (e) {
    throw new ProviderError('The AI response was not in the expected format. Please try again.', 502, 'ai_bad_response');
  }

  /* ───── 최소 기록: 시각(KST) · 코드 · 가린 이메일 · reading · 카테고리만 (질문·리딩 본문 없음) ───── */
  if (auth && (auth.code || auth.email)) {
    await logReading({ code: auth.code, email: auth.email, category: ctx.category }, { env: process.env, timeoutMs: 4000 });
  }

  return {
    status: 200,
    payload: {
      ok: true,
      provider: provider.name,
      model: modelUsed,
      mock: provider.name === 'mock',
      mode: ctx.mode,
      spread: ctx.spread,
      category: ctx.category,
      joker: ctx.cards.some(function (c) { return c.joker; }),
      cards: ctx.cards.map(function (c) { return { num: c.num, name: c.card.name, orientation: c.orientation, position: c.position, joker: c.joker }; }),
      result: result
    }
  };
}

module.exports = async function handler(req, res) {
  const cors = corsCheck(req);
  const commonHeaders = { Vary: 'Origin' };
  if (cors.header) commonHeaders['Access-Control-Allow-Origin'] = cors.header;
  if (cors.header) commonHeaders['Access-Control-Allow-Headers'] = 'Content-Type, Authorization';

  const method = String(req.method || 'GET').toUpperCase();
  if (method === 'OPTIONS') {
    res.statusCode = 204;
    res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
    for (const k of Object.keys(commonHeaders)) res.setHeader(k, commonHeaders[k]);
    res.end();
    return;
  }
  if (!cors.allowed) {
    sendJson(res, 403, { ok: false, code: 'forbidden_origin', message: 'This origin is not allowed.' }, commonHeaders);
    return;
  }
  if (method !== 'POST') {
    sendJson(res, 405, { ok: false, code: 'method_not_allowed', message: 'Only POST is supported.' }, Object.assign({}, commonHeaders, { Allow: 'POST, OPTIONS' }));
    return;
  }

  const auth = authenticateEn(req, process.env);
  if (!auth.ok) {
    sendJson(res, 401, {
      ok: false,
      code: 'unauthorized',
      error: 'unauthorized',
      message: 'Please sign in with your registered email to get a reading.'
    }, Object.assign({}, commonHeaders, { 'WWW-Authenticate': 'Bearer realm="whispers-of-silla"' }));
    return;
  }

  const limit = rateLimit(req);
  if (!limit.ok) {
    sendJson(res, 429, { ok: false, code: 'rate_limited', message: 'Too many requests. Please try again in ' + limit.retryAfter + ' seconds.' }, Object.assign({}, commonHeaders, { 'Retry-After': String(limit.retryAfter) }));
    return;
  }

  try {
    const body = await readJsonBody(req);
    const out = await handleRequest(body, req, auth);
    sendJson(res, out.status, out.payload, commonHeaders);
  } catch (err) {
    if (err instanceof ValidationError) {
      const status = err.code === 'payload_too_large' ? 413 : 400;
      sendJson(res, status, { ok: false, code: err.code || 'bad_request', message: err.message }, commonHeaders);
      return;
    }
    if (err instanceof ProviderError) {
      sendJson(res, err.status, { ok: false, code: err.code, message: err.message }, commonHeaders);
      return;
    }
    console.error('[api/en-reading] unexpected error:', err && err.stack ? err.stack : err);
    sendJson(res, 500, { ok: false, code: 'server_error', message: 'Something went wrong on our side. Please try again in a moment.' }, commonHeaders);
  }
};

module.exports._internals = {
  handleRequest,
  buildMockRaw,
  pickProvider,
  callGemini,
  callGeminiWithFallback,
  listGeminiModels,
  pickFallbackModel,
  callOpenAI,
  ProviderError,
  LIMIT_MAP,
  DEFAULT_GEMINI_MODEL,
  isJoker
};
