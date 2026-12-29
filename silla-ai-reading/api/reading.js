'use strict';
/* ════════════════════════════════════════════════════════════════════
   POST /api/reading — Vercel Serverless Function
   · 구매자 인증 필수: 유효한 서명 토큰(쿠키 sri_auth 또는 Authorization: Bearer)이 없으면 401 unauthorized
     (lib/auth.js · AUTH_DISABLED=true 인 로컬/검증 환경에서만 통과)
   요청: { question, topic, subTopic, mode, spread, cards:[{num,orientation?}], todayEnergy? }
   · GEMINI_API_KEY → Google Gemini (기본 gemini-flash-latest (유료 등급 전환 후 flash 사용), 404 시 사용 가능 모델 조회 후 자동 교체, JSON schema 강제)
   · OPENAI_API_KEY → OpenAI (기본 gpt-4o-mini, json_object)
   · 둘 다 없으면 503 { ok:false, code:"no_api_key" } (가짜 문장 생성 안 함)
   · MOCK_AI=1 (로컬 테스트 전용) → 구조 검증용 mock 응답
   ════════════════════════════════════════════════════════════════════ */

const {
  ValidationError,
  normalizeRequest,
  buildPrompt,
  parseAIJson,
  normalizeAIResult,
  scrubLiteral
} = require('../lib/prompt.js');
const { authenticate } = require('../lib/auth.js');

const MAX_BODY_BYTES = 64 * 1024;
const LIMIT_MAP = new Map();

class ProviderError extends Error {
  constructor(message, status, code) {
    super(message);
    this.name = 'ProviderError';
    this.status = status || 502;
    this.code = code || 'ai_provider_error';
  }
}

function getHeader(req, name) {
  const h = req.headers || {};
  const lower = name.toLowerCase();
  if (h[lower] != null) return h[lower];
  for (const k of Object.keys(h)) if (k.toLowerCase() === lower) return h[k];
  return '';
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

function rateLimit(req) {
  const max = parseInt(process.env.RATE_LIMIT_MAX || '30', 10);
  const windowMs = parseInt(process.env.RATE_LIMIT_WINDOW_MS || String(10 * 60 * 1000), 10);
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
    raw = await new Promise((resolve, reject) => {
      let size = 0;
      const chunks = [];
      req.on('data', (c) => {
        size += c.length;
        if (size > MAX_BODY_BYTES) {
          reject(new ValidationError('요청 본문이 너무 큽니다.', 'payload_too_large'));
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
    if (!raw.trim()) throw new ValidationError('요청 본문이 비어 있습니다.', 'bad_request');
    if (Buffer.byteLength(raw, 'utf8') > MAX_BODY_BYTES) throw new ValidationError('요청 본문이 너무 큽니다.', 'payload_too_large');
    try { return JSON.parse(raw); } catch (e) { throw new ValidationError('요청 본문이 올바른 JSON이 아닙니다.', 'bad_request'); }
  }
  if (Buffer.isBuffer(raw)) {
    try { return JSON.parse(raw.toString('utf8')); } catch (e) { throw new ValidationError('요청 본문이 올바른 JSON이 아닙니다.', 'bad_request'); }
  }
  if (typeof raw === 'object') return raw;
  throw new ValidationError('요청 본문을 읽을 수 없습니다.', 'bad_request');
}

/* ───── 프로바이더 선택 ───── */
function pickProvider(env) {
  const e = env || process.env;
  if (e.MOCK_AI === '1') return { name: 'mock', model: 'mock-preview' };
  if (e.GEMINI_API_KEY) {
    return { name: 'gemini', key: e.GEMINI_API_KEY, model: e.GEMINI_MODEL || 'gemini-flash-latest' };
  }
  if (e.OPENAI_API_KEY) {
    return { name: 'openai', key: e.OPENAI_API_KEY, model: e.OPENAI_MODEL || 'gpt-4o-mini' };
  }
  return null;
}

async function pickAvailableFlashModel(provider, f) {
  try {
    const r = await f('https://generativelanguage.googleapis.com/v1beta/models?pageSize=200', {
      headers: { 'x-goog-api-key': provider.key }
    });
    if (!r.ok) return null;
    const data = JSON.parse(await r.text());
    const names = (data.models || [])
      .filter((m) => (m.supportedGenerationMethods || []).includes('generateContent'))
      .map((m) => String(m.name || '').replace(/^models\//, ''))
      .filter((n) => /flash/.test(n) && !/(image|audio|tts|live|embedding)/.test(n));
    const score = (n) => {
      const v = n.match(/gemini-(\d+)\.(\d+)/);
      return (v ? Number(v[1]) * 100 + Number(v[2]) : 0)  + (/lite/.test(n) ? 50 : 0) - (/preview|exp/.test(n) ? 10 : 0);
    };
    const tried = provider._tried || [];
    const rest = names.filter((n) => !tried.includes(n));
    rest.sort((a, b) => score(b) - score(a));
    return rest[0] || null;
  } catch (e) { return null; }
}

async function callGemini(prompt, provider, fetchImpl) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(provider.model)}:generateContent`;
  const body = {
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
  const f = fetchImpl || fetch;
  let res;
  try {
    res = await f(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': provider.key },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(30000)
    });
  } catch (e) {
    throw new ProviderError('AI 서비스에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요.', 502, 'ai_unreachable');
  }
  const text = await res.text();
  if (!res.ok) {
    let detail = '';
    try { detail = (JSON.parse(text).error || {}).status || ''; } catch (e) { /* ignore */ }
    if (res.status === 429) throw new ProviderError('AI 사용량이 잠시 한도에 걸렸어요. 1분 뒤 다시 시도해 주세요.', 429, 'ai_busy');
    if ((res.status === 404 || res.status === 503) && (provider._tried || []).length < 2) {
      provider._tried = (provider._tried || []).concat(provider.model);
      const picked = await pickAvailableFlashModel(provider, f);
      if (picked && !provider._tried.includes(picked)) {
        provider.model = picked;
        return callGemini(prompt, provider, fetchImpl);
      }
    }
    throw new ProviderError(`AI 응답에 실패했습니다 (${res.status}${detail ? ' ' + detail : ''}).`, 502, 'ai_provider_error');
  }
  let data;
  try { data = JSON.parse(text); } catch (e) { throw new ProviderError('AI 응답을 해석하지 못했습니다.', 502, 'ai_bad_response'); }
  const cand = data && Array.isArray(data.candidates) ? data.candidates[0] : null;
  if (!cand) {
    const reason = data && data.promptFeedback && data.promptFeedback.blockReason;
    throw new ProviderError(reason ? `AI가 요청을 거절했어요 (${reason}). 질문을 조금 바꿔 다시 시도해 주세요.` : 'AI가 빈 응답을 보냈습니다.', 502, 'ai_bad_response');
  }
  if (cand.finishReason && String(cand.finishReason).startsWith('SAFETY')) {
    throw new ProviderError('AI가 안전 정책상 이 질문에 답하지 못했어요. 표현을 바꿔 다시 시도해 주세요.', 502, 'ai_blocked');
  }
  const parts = (cand.content && cand.content.parts) || [];
  const out = parts.map((p) => p.text || '').join('');
  if (!out.trim()) throw new ProviderError('AI가 빈 응답을 보냈습니다.', 502, 'ai_bad_response');
  return { text: out, finishReason: cand.finishReason || '' };
}

async function callOpenAI(prompt, provider, fetchImpl) {
  const url = 'https://api.openai.com/v1/chat/completions';
  const body = {
    model: provider.model,
    temperature: 0.75,
    max_tokens: 2000,
    response_format: { type: 'json_object' },
    messages: [
      { role: 'system', content: prompt.system },
      { role: 'user', content: prompt.user }
    ]
  };
  const f = fetchImpl || fetch;
  let res;
  try {
    res = await f(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${provider.key}` },
      body: JSON.stringify(body)
    });
  } catch (e) {
    throw new ProviderError('AI 서비스에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요.', 502, 'ai_unreachable');
  }
  const text = await res.text();
  if (!res.ok) {
    if (res.status === 429) throw new ProviderError('AI 사용량이 잠시 한도에 걸렸어요. 1분 뒤 다시 시도해 주세요.', 429, 'ai_busy');
    throw new ProviderError(`AI 응답에 실패했습니다 (${res.status}).`, 502, 'ai_provider_error');
  }
  let data;
  try { data = JSON.parse(text); } catch (e) { throw new ProviderError('AI 응답을 해석하지 못했습니다.', 502, 'ai_bad_response'); }
  const choice = data && Array.isArray(data.choices) ? data.choices[0] : null;
  const out = choice && choice.message ? String(choice.message.content || '') : '';
  if (!out.trim()) throw new ProviderError('AI가 빈 응답을 보냈습니다.', 502, 'ai_bad_response');
  return { text: out, finishReason: choice.finish_reason || '' };
}

/* ───── 로컬 테스트 전용 Mock (MOCK_AI=1 일 때만) ───── */
const FLOW_BY_TOPIC = {
  '연애':   { flow: '서로의 속도를 맞추며 관계의 선을 분명히 긋는 흐름', action: '상대에게 바라는 것과 내가 감당할 수 있는 선을 한 문장씩 적어 보세요.' },
  '직업 / 적성':   { flow: '걸림돌을 정리하고 판을 다시 짜는 흐름', action: '지금 막고 있는 조건을 한 줄로 적고, 내가 통제할 수 있는 것과 바깥 조건을 나눠 보세요.' },
  '금전 / 거래':  { flow: '새는 곳을 막고 들어오는 길을 재정비하는 흐름', action: '이번 달 들어오고 나간 돈 중 미뤄 둔 항목 하나를 오늘 확인해 보세요.' },
  '가족 / 대인': { flow: '거리를 조절하며 신뢰를 다시 쌓는 흐름', action: '그 사람에게 바라는 것과 실제로 확인된 사실을 나눠서 적어 보세요.' },
  '학업 / 합격':  { flow: '방향을 점검하고 기초를 다시 세우는 흐름', action: '이번 주에 끝낼 수 있는 분량 하나만 정해 시간표에 박아 두세요.' },
  '상황 / 이미지':   { flow: '기운을 안으로 모으고 하루의 순서를 정하는 흐름', action: '오늘 꼭 해야 할 일 하나만 골라 먼저 끝내 보세요.' }
};

function buildMockRaw(req, prompt) {
  const allow = prompt.allowLiteral;
  const pickKw = (card) => {
    const ks = (card.keywords || []).filter((k) => allow || !/임신|출산|성적|애액|질환|질병|생리/.test(k));
    return ks.slice(0, 4);
  };
  const q = req.question || `${req.topicLabel} 전반의 흐름`;
  const flow = FLOW_BY_TOPIC[req.topic] || FLOW_BY_TOPIC['상황 / 이미지'];
  const c0 = req.cards[0].card;
  const c0ori = req.cards[0].orientation === 'reversed' ? '역방향처럼 작용' : '정방향';
  const c0kw = pickKw(c0);
  const c0core = c0.core.replace(/\s*\([^()]*\)\s*$/, '');
  const rawSym = (c0.symbols && c0.symbols[0]) || { t: c0.name, d: c0core };
  const sym = { t: allow ? rawSym.t : scrubLiteral(rawSym.t), d: allow ? rawSym.d : scrubLiteral(rawSym.d) };
  const kws = (c0kw.length >= 2 ? c0kw.slice(0, 3) : [c0.name, req.topicLabel]).map((k) => (allow ? k : scrubLiteral(k)));

  if (req.mode === 'consult') {
    const raw = {
      headline: `「${q}」 — ${c0.name}의 ${kws[0]} 기운이 ${flow.flow}을 만들기 때문에, 지금은 서두르기보다 순서를 정리하며 흘러갈 거예요.`,
      evidence: `이 카드는 「${c0core}」를 핵심으로 하며, 특히 ‘${sym.t}’ 상징이 ${req.topicLabel} 상황에서 말하신 「${q}」의 핵심과 맞닿아 있습니다. ${c0ori}으로 놓인 만큼 흐름의 속도와 방향을 함께 짚어 주는 것이 중요합니다.`,
      script: `지금 마음에 「${q}」이(가) 가장 크게 걸려 있으시죠. ${c0.name} 카드의 ‘${sym.t}’ 상징은 ${flow.flow}을 뜻하는데, 이 기운이 지금 상황과 맞물려 있어요. 그래서 조급하게 결론을 내리기보다 ${flow.action.replace(/보세요\.?$/, '보시는 게 좋아요.')} 오늘은 할 수 있는 것 하나만 골라 차분히 움직여 보시면 흐름이 훨씬 선명해질 거예요.`,
      relevantKeywords: kws,
      followUp: `지금 가장 먼저 확인하고 싶은 건 결과인가요, 아니면 그때까지 내가 할 수 있는 행동인가요?`,
      caution: `카드 한 장으로 결과를 단정하지 말고, 실제 조건과 일정은 따로 확인해 주세요.`
    };
    if (req.spread === 'three') {
      const names = req.cards.map((c) => c.card.name);
      raw.interaction = `과거의 ${names[0]}에서 현재의 ${names[1]}로 넘어오며 흐름이 한 번 꺾이고, 미래의 ${names[2]}가 그 전환점을 받아 이어 갑니다. 세 장이 대비와 연결을 이루며 「${q}」의 방향을 결정합니다.`;
      raw.cardRoles = req.cards.map((c, i) => ({ num: c.num, role: `${['과거', '현재', '미래'][i]} 자리에서 ${c.card.name}의 ${(pickKw(c.card)[0] || c.card.name)} 기운을 맡습니다.` }));
    }
    return raw;
  }

  const raw = {
    headline: `「${q}」 — ${c0.name}(${c0ori})의 ${kws[0]} 기운으로 보면, 지금은 ${flow.flow} 쪽으로 내 시선을 전개해 보는 게 좋아요.`,
    deepReading: `${c0.name}의 핵심은 「${c0core}」예요. 카드의 ‘${sym.t}’ 상징은 ${sym.d}라는 뜻을 품고 있는데, 이는 지금 질문하신 「${q}」의 상황과 그대로 맞닿아 있어요. ${c0ori}의 결로 놓인 만큼 결과를 서두르기보다 ${flow.flow}을 통해 상황을 내 손에 올려놓는 시선이 필요합니다. 오늘은 ${flow.action}`,
    flowSteps: [
      { title: '① 흐름 읽기', text: `${c0.name}는 ${kws.slice(0, 2).join('·')}의 기운으로 ${flow.flow}을 가리켜요. 「${q}」의 답은 한 번에 뒤집히기보다 이 정리의 과정에서 드러납니다.` },
      { title: '② 실제 상황 대입', text: `지금 바로 할 일은 ${flow.action}` },
      { title: '③ 조심할 포인트', text: `${c0ori === '역방향처럼 작용' ? '역방향처럼 작용하는 만큼 조급함이나 과신이 흐름을 꼬을 수 있어요. ' : ''}카드가 가리키는 방향만 믿고 상대나 기관의 실제 답을 확인하지 않은 채 결론을 내리지 마세요.` }
    ],
    relevantKeywords: kws,
    selfQuestion: `「${q}」에 대해 지금 내가 바꿀 수 있는 것과 기다려야 하는 것을 나눠 보고 있나요?`
  };
  if (req.spread === 'three') {
    const names = req.cards.map((c) => c.card.name);
    raw.interaction = `과거의 ${names[0]}에서 현재의 ${names[1]}로 넘어오며 흐름이 한 번 꺾이고, 미래의 ${names[2]}가 그 전환점을 받아 이어 갑니다. 세 장의 대비와 연결을 함께 읽으면 「${q}」은(는) 정리와 전환을 거쳐 새 국면으로 움직입니다.`;
    raw.cardRoles = req.cards.map((c, i) => ({ num: c.num, role: `${['과거', '현재', '미래'][i]} 자리에서 ${c.card.name}의 ${(pickKw(c.card)[0] || c.card.name)} 기운을 맡습니다.` }));
  }
  return raw;
}

async function handleRequest(body, req) {
  const ctx = normalizeRequest(body);
  const prompt = buildPrompt(ctx);
  const provider = pickProvider(process.env);

  if (!provider) {
    return {
      status: 503,
      payload: {
        ok: false,
        code: 'no_api_key',
        message: '이 서버에는 아직 AI 키가 연결되지 않았어요. GEMINI_API_KEY(또는 OPENAI_API_KEY)를 환경변수에 넣으면 실시간 심화 리딩이 켜집니다.',
        docs: 'DEPLOY.md'
      }
    };
  }

  let rawObj;
  let modelUsed = provider.model;
  if (provider.name === 'mock') {
    rawObj = buildMockRaw(ctx, prompt);
  } else {
    let out;
    const BANNED = /(편법|잔머리|초심|본질|정화|근본|뿌리|임시방편|양질의 콘텐츠|시스템 정비|구조 정비)/;
    for (let attempt = 0; attempt < 2; attempt++) {
      const p2 = attempt === 0 ? prompt : { ...prompt, user: prompt.user + '\n\n[재작성 지시] 직전 응답에 금지 단어(편법·잔머리·초심·본질·정화·근본·뿌리·임시방편 등 훈계 표현)가 들어갔다. 그 단어를 하나도 쓰지 말고, 질문 속 현실 상황의 말로만 다시 써라.' };
      if (provider.name === 'gemini') { out = await callGemini(p2, provider); modelUsed = provider.model; }
      else out = await callOpenAI(p2, provider);
      if (!BANNED.test(out.text || '')) break;
    }
    if (out.finishReason === 'MAX_TOKENS') {
      throw new ProviderError('AI 응답이 길이 제한에 걸렸어요. 다시 시도해 주세요.', 502, 'ai_truncated');
    }
    try {
      rawObj = parseAIJson(out.text);
    } catch (e) {
      throw new ProviderError('AI 응답을 해석하지 못했습니다. 다시 시도해 주세요.', 502, 'ai_bad_response');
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
    throw new ProviderError('AI 응답 형식이 올바르지 않아요. 다시 시도해 주세요.', 502, 'ai_bad_response');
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
      cards: ctx.cards.map((c) => ({ num: c.num, name: c.card.name, orientation: c.orientation, position: c.position })),
      result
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
    sendJson(res, 403, { ok: false, code: 'forbidden_origin', message: '허용되지 않은 출처입니다.' }, commonHeaders);
    return;
  }
  if (method !== 'POST') {
    sendJson(res, 405, { ok: false, code: 'method_not_allowed', message: 'POST 요청만 지원합니다.' }, { ...commonHeaders, Allow: 'POST, OPTIONS' });
    return;
  }

  // 구매자 인증 게이트 — 유효한 서명 토큰(쿠키 또는 Authorization: Bearer)이 없으면 차단
  // (AUTH_DISABLED=true 인 로컬/검증 환경에서만 통과)
  const auth = authenticate(req, process.env);
  if (!auth.ok) {
    sendJson(res, 401, {
      ok: false,
      code: 'unauthorized',
      error: 'unauthorized',
      message: '구매자 인증이 필요해요. 이름과 전화번호 뒤 4자리를 입력해 입장해 주세요.'
    }, { ...commonHeaders, 'WWW-Authenticate': 'Bearer realm="silla-ai-reading"' });
    return;
  }

  const limit = rateLimit(req);
  if (!limit.ok) {
    sendJson(res, 429, { ok: false, code: 'rate_limited', message: `요청이 너무 잦아요. ${limit.retryAfter}초 뒤에 다시 시도해 주세요.` }, { ...commonHeaders, 'Retry-After': String(limit.retryAfter) });
    return;
  }

  try {
    const body = await readJsonBody(req);
    const out = await handleRequest(body, req);
    if (out.status===200 && out.payload && out.payload.ok) { const cat=[body.topic,body.subTopic].filter(Boolean).join(' · ').slice(0,60); await require('../lib/stats.js').logEvent({name:auth.displayName,last4:auth.last4||'',type:'리딩',category:cat}); }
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
    console.error('[api/reading] unexpected error:', err && err.stack ? err.stack : err);
    sendJson(res, 500, { ok: false, code: 'server_error', message: '서버 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.' }, commonHeaders);
  }
};

module.exports._internals = {
  handleRequest,
  buildMockRaw,
  pickProvider,
  callGemini,
  callOpenAI,
  ProviderError,
  LIMIT_MAP
};
