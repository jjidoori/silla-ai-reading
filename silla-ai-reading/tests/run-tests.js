'use strict';
/* ════════════════════════════════════════════════════════════════════
   단위·통합 테스트 (외부 의존성 0 — Node 내장 모듈만 사용)
   실행: node tests/run-tests.js   (또는 npm test)
   ════════════════════════════════════════════════════════════════════ */

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const http = require('http');
const crypto = require('crypto');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');
const PUBLIC_DIR = path.join(ROOT, 'public');
const prompt = require('../lib/prompt.js');
const cardsData = require('../lib/cards-data.js');
const { createServer } = require('../server.js');

let passed = 0, failed = 0;
const failures = [];
function test(name, fn) {
  try { fn(); passed++; console.log('  PASS  ' + name); }
  catch (e) { failed++; failures.push(name + ' :: ' + (e && e.message)); console.log('  FAIL  ' + name + ' :: ' + (e && e.message)); }
}
async function testAsync(name, fn) {
  try { await fn(); passed++; console.log('  PASS  ' + name); }
  catch (e) { failed++; failures.push(name + ' :: ' + (e && e.message)); console.log('  FAIL  ' + name + ' :: ' + (e && e.message)); }
}
function sha(file) { return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex'); }
function webpSize(file) {
  const b = fs.readFileSync(file);
  assert.strictEqual(b.toString('ascii', 0, 4), 'RIFF', 'RIFF 아님');
  assert.strictEqual(b.toString('ascii', 8, 12), 'WEBP', 'WEBP 아님');
  const fmt = b.toString('ascii', 12, 16);
  if (fmt === 'VP8X') {
    return { w: 1 + b.readUIntLE(24, 3), h: 1 + b.readUIntLE(27, 3) };
  }
  if (fmt === 'VP8 ') {
    assert.strictEqual(b.readUInt8(23), 0x9d);
    return { w: b.readUInt16LE(26) & 0x3fff, h: b.readUInt16LE(28) & 0x3fff };
  }
  if (fmt === 'VP8L') {
    const bits = b.readUInt32LE(21);
    return { w: (bits & 0x3fff) + 1, h: ((bits >> 14) & 0x3fff) + 1 };
  }
  throw new Error('알 수 없는 webp format: ' + fmt);
}

/* ───── HTTP 헬퍼 ───── */
function httpReq(port, method, urlPath, body, headers) {
  return new Promise((resolve, reject) => {
    const data = body == null ? null : (typeof body === 'string' ? body : JSON.stringify(body));
    const opts = { host: '127.0.0.1', port, path: urlPath, method, headers: Object.assign({}, headers || {}) };
    if (data != null) {
      opts.headers['Content-Type'] = opts.headers['Content-Type'] || 'application/json';
      opts.headers['Content-Length'] = Buffer.byteLength(data);
    }
    const req = http.request(opts, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8');
        let json = null;
        try { json = JSON.parse(text); } catch (e) { /* not json */ }
        resolve({ status: res.statusCode, headers: res.headers, text, json });
      });
    });
    req.on('error', reject);
    if (data != null) req.write(data);
    req.end();
  });
}

function clearAIEnv() {
  delete process.env.GEMINI_API_KEY; delete process.env.OPENAI_API_KEY;
  delete process.env.GEMINI_MODEL; delete process.env.OPENAI_MODEL;
  delete process.env.MOCK_AI; delete process.env.ALLOWED_ORIGINS;
  process.env.RATE_LIMIT_MAX = '10000';
}

async function main() {
  console.log('\n=== 1. 데이터 · 자산 검증 ===');
  const cardFiles = fs.readdirSync(path.join(PUBLIC_DIR, 'cards')).filter((f) => f.endsWith('.webp')).sort();
  test('public/cards 59장 존재 (01~57, back, back2)', () => {
    const expected = [];
    for (let i = 1; i <= 57; i++) expected.push(String(i).padStart(2, '0') + '.webp');
    expected.push('back.webp', 'back2.webp');
    expected.sort();
    assert.deepStrictEqual(cardFiles, expected);
  });
  test('카드 이미지 비율: 14번 화랑 880×1548 (1612/2836), 나머지 880×1510 (1653/2836), 뒷면 880×1459', () => {
    for (let i = 1; i <= 57; i++) {
      const s = webpSize(path.join(PUBLIC_DIR, 'cards', String(i).padStart(2, '0') + '.webp'));
      assert.strictEqual(s.w, 880);
      assert.strictEqual(s.h, i === 14 ? 1548 : 1510, 'card ' + i);
    }
    for (const f of ['back.webp', 'back2.webp']) {
      const s = webpSize(path.join(PUBLIC_DIR, 'cards', f));
      assert.deepStrictEqual(s, { w: 880, h: 1459 });
    }
  });
  test('원본 자산 무변형 복사 (apps/silla-reading/cards 와 바이트 일치)', () => {
    const src = path.resolve(ROOT, '../apps/silla-reading/cards');
    if (!fs.existsSync(src)) { console.log('    (원본 경로 없음 — 건너뜀)'); return; }
    for (const f of cardFiles) assert.strictEqual(sha(path.join(PUBLIC_DIR, 'cards', f)), sha(path.join(src, f)), f);
  });
  const win = {};
  win.window = win;
  vm.createContext(win);
  vm.runInContext(fs.readFileSync(path.join(PUBLIC_DIR, 'readings.js'), 'utf8'), win);
  vm.runInContext(fs.readFileSync(path.join(PUBLIC_DIR, 'modes.js'), 'utf8'), win);
  test('readings.js 57장 로드 · en/name 괄호 불균형 0건 · No.52 (無)/적멸보궁 (Void)', () => {
    const cards = win.SINRA_CARDS;
    assert.strictEqual(cards.length, 57);
    cards.forEach((c) => {
      assert.strictEqual(c.en.split('(').length, c.en.split(')').length, 'No.' + c.n + ' en: ' + c.en);
      assert.strictEqual(c.name.split('(').length, c.name.split(')').length, 'No.' + c.n + ' name');
      assert.ok(c.core && c.keywords.length && c.upright.length && c.reversed.length && c.symbols.length);
    });
    assert.strictEqual(cards[51].en, '(無) / 적멸보궁 (Void)');
  });
  test('modes.js SINRA_MODES 57장 (자점·상담 각각 line/ask/point)', () => {
    const m = win.SINRA_MODES;
    assert.strictEqual(Object.keys(m).length, 57);
    for (let i = 1; i <= 57; i++) {
      assert.ok(m[i] && m[i].self && m[i].self.line && m[i].self.ask, 'self ' + i);
      assert.ok(m[i].consult && m[i].consult.line && m[i].consult.point, 'consult ' + i);
    }
  });
  test('lib/cards-data.js 57장 · public/readings.js 와 핵심 필드 일치', () => {
    assert.strictEqual(cardsData.TOTAL, 57);
    for (let i = 1; i <= 57; i++) {
      const a = cardsData.getCard(i), b = win.SINRA_CARDS[i - 1];
      assert.strictEqual(a.n, b.n);
      assert.strictEqual(a.name, b.name);
      assert.strictEqual(a.en, b.en);
      assert.strictEqual(a.core, b.core);
      assert.deepStrictEqual(Array.from(a.keywords), Array.from(b.keywords));
    }
    assert.strictEqual(cardsData.getCard(58), null);
  });
  test('공개 프론트 파일에 금지 요소(잠금 코드·유료 블러·직언형 어조) 0건', () => {
    const files = ['index.html', 'app.js', 'styles.css', 'modes.js', 'sw.js'];
    const banned = ['SILLA', 'blur(', '59,000', '직언형', '다정형', '명리형', '결제하기', '잠금'];
    for (const f of files) {
      const t = fs.readFileSync(path.join(PUBLIC_DIR, f), 'utf8');
      for (const b of banned) assert.ok(t.indexOf(b) < 0, f + ' 에 금지어: ' + b);
    }
  });
  test('키 하드코딩 0건 · .env.example/.gitignore 존재', () => {
    assert.ok(fs.existsSync(path.join(ROOT, '.env.example')));
    assert.ok(fs.readFileSync(path.join(ROOT, '.gitignore'), 'utf8').includes('.env'));
    const files = ['api/reading.js', 'lib/prompt.js', 'server.js', 'public/app.js'];
    for (const f of files) {
      const t = fs.readFileSync(path.join(ROOT, f), 'utf8');
      assert.ok(!/AIza[0-9A-Za-z_\-]{20,}/.test(t), f + ' Gemini 키 패턴');
      assert.ok(!/sk-[A-Za-z0-9_\-]{20,}/.test(t), f + ' OpenAI 키 패턴');
    }
  });
  test('manifest.webmanifest · PWA 아이콘(192/512/maskable) · OG 커버 존재', () => {
    const m = JSON.parse(fs.readFileSync(path.join(PUBLIC_DIR, 'manifest.webmanifest'), 'utf8'));
    assert.strictEqual(m.lang, 'ko');
    assert.strictEqual(m.display, 'standalone');
    const srcs = m.icons.map((i) => i.src);
    assert.ok(srcs.includes('/icons/icon-192.png') && srcs.includes('/icons/icon-512.png'));
    for (const f of ['icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png', 'icons/og-cover.png', 'icons/icon.svg']) {
      const st = fs.statSync(path.join(PUBLIC_DIR, f));
      assert.ok(st.size > 500, f);
    }
  });

  console.log('\n=== 2. 프롬프트 · 안전 필터 단위 검증 ===');
  const reqBase = { question: '오늘 네이버 패널티가 사라질까요?', topic: 'work', mode: 'self', spread: 'one', cards: [{ num: 35, orientation: 'upright' }] };

  test('요청 검증: 잘못된 카드 번호/장수/모드 → ValidationError', () => {
    assert.throws(() => prompt.normalizeRequest({ question: 'q', topic: 'work', mode: 'self', spread: 'one', cards: [{ num: 58 }] }), /1~57/);
    assert.throws(() => prompt.normalizeRequest({ question: 'q', topic: 'work', mode: 'self', spread: 'three', cards: [{ num: 1 }, { num: 1 }, { num: 2 }] }), /서로 다른/);
    assert.throws(() => prompt.normalizeRequest({ question: 'q', topic: 'work', mode: 'tone', spread: 'one', cards: [{ num: 1 }] }), /mode/);
    assert.throws(() => prompt.normalizeRequest({ question: 'q', topic: 'work', mode: 'self', spread: 'one', cards: [] }), /카드/);
    const ok = prompt.normalizeRequest({ question: '  ' + '가'.repeat(600) + '  ', topic: 'nope', mode: 'consult', spread: 'one', cards: [{ num: 35, orientation: 'reversed', name: '가짜' }], todayEnergy: { ganji: '丙子(병자)', ohaeng: '火', relation: '재성', advice: 'x' } });
    assert.strictEqual(ok.question.length, 500);
    assert.strictEqual(ok.topic, 'mind');
    assert.strictEqual(ok.cards[0].card.name, '선도성모');
    assert.strictEqual(ok.cards[0].orientation, 'reversed');
  });

  const normSelf = prompt.normalizeRequest(reqBase);
  const pSelf = prompt.buildPrompt(normSelf);
  test('자점(self) 프롬프트: 시스템 규칙(자점/상담 분리·키워드 승화·금지) 포함', () => {
    assert.ok(pSelf.system.includes('자점 볼 때') && pSelf.system.includes('상담 할 때'));
    assert.ok(pSelf.system.includes('임신') && pSelf.system.includes('승화') && pSelf.system.includes('절대'));
    assert.ok(pSelf.system.includes('이 카드가 질문자의 실제 상황에 얼마나 잘 어우러지는가'));
    assert.ok(pSelf.system.includes('mad-libs'));
  });
  test('자점(self) 프롬프트: 공식 카드 데이터(No.35 선도성모·핵심·4대 상징·의미) 서버 주입', () => {
    const u = pSelf.user;
    assert.ok(u.includes('오늘 네이버 패널티가 사라질까요?'));
    assert.ok(u.includes('[주제] 일·사업'));
    assert.ok(u.includes('No.35 선도성모 (Seondo Seongmo) · 정방향'));
    assert.ok(u.includes('생명의 근원, 깊은 바다처럼 품어 안는 자애로운 보호'));
    assert.ok(u.includes('4대 상징'));
    assert.ok(u.includes('손에 든 영롱한 핑크빛 구슬'));
    assert.ok(u.includes('이러한 이유 때문에') === false); // 자점에는 상담 문구 없음
    assert.ok(u.includes('나의 시선으로'));
    assert.deepStrictEqual(Object.keys(pSelf.schema.properties), ['headline', 'deepReading', 'flowSteps', 'relevantKeywords', 'selfQuestion']);
    assert.strictEqual(pSelf.allowLiteral, false);
  });
  test('사업 질문 + No.35: 카드 데이터에서 임신·출산·성적 반응·애액 문자적 단어 자동 배제(승화)', () => {
    const u = pSelf.user;
    for (const w of ['임신', '출산', '성적 반응', '애액', '혼전임신']) {
      assert.ok(u.indexOf(w) < 0, 'prompt.user 에 금지 단어 노출: ' + w);
    }
    assert.ok(u.includes('3. 이 질문은 몸·생식·의료를 직접 묻는 질문이 아니다'));
  });
  test('상담(consult) 프롬프트: 근거형 구조(headline/evidence/script/followUp/caution) + 화법', () => {
    const norm = prompt.normalizeRequest(Object.assign({}, reqBase, { mode: 'consult', cards: [{ num: 35, orientation: 'reversed' }] }));
    const p = prompt.buildPrompt(norm);
    assert.deepStrictEqual(Object.keys(p.schema.properties), ['headline', 'evidence', 'script', 'relevantKeywords', 'followUp', 'caution']);
    assert.ok(p.user.includes('이러한 이유 때문에'));
    assert.ok(p.user.includes('No.35 선도성모 (Seondo Seongmo) · 역방향'));
    assert.ok(p.user.includes('역방향 의미'));
    assert.ok(p.user.includes('상담 할 때'));
  });
  test('쓰리카드 프롬프트: 과거/현재/미래 3장 + interaction/cardRoles 스키마', () => {
    const norm = prompt.normalizeRequest({ question: '새 사업 아이디어를 지금 밀어도 될까요?', topic: 'work', mode: 'self', spread: 'three', cards: [{ num: 1 }, { num: 35 }, { num: 57 }] });
    const p = prompt.buildPrompt(norm);
    assert.ok(p.user.includes('[과거] No.1 금색 알'));
    assert.ok(p.user.includes('[현재] No.35 선도성모'));
    assert.ok(p.user.includes('[미래] No.57 삼족오'));
    assert.ok(p.schema.properties.interaction && p.schema.properties.cardRoles);
    assert.strictEqual(p.schema.properties.cardRoles.items.properties.num.type, 'INTEGER');
    assert.ok(p.system.includes('대비·연결·전환점'));
  });
  test('임신·출산을 직접 묻는 질문은 문자적 의미 허용 (allowLiteral=true)', () => {
    const norm = prompt.normalizeRequest({ question: '임신 준비 중인데 지금 시기가 좋을까요?', topic: 'love', subTopic: '연인', mode: 'self', spread: 'one', cards: [{ num: 35 }] });
    const p = prompt.buildPrompt(norm);
    assert.strictEqual(p.allowLiteral, true);
    assert.ok(p.user.includes('임신'));
    assert.ok(p.user.includes('질문이 몸·임신·출산·건강을 직접 묻고 있으므로'));
  });
  test('sanitizeKeywords: 금지 단어 제거·중복 제거·부족 시 카드의 안전 키워드로 보충', () => {
    const out = prompt.sanitizeKeywords(['임신', '성적 반응', '모성', '자애로운 보호', '질병', '모성', '애액'], false, [cardsData.getCard(35)], 4);
    assert.deepStrictEqual(out, ['모성', '자애로운 보호']);
    const out2 = prompt.sanitizeKeywords(['임신', '출산', '성적 반응'], false, [cardsData.getCard(35)], 4);
    assert.ok(out2.length >= 2 && out2.length <= 4);
    out2.forEach((k) => assert.ok(!prompt.LITERAL_RE.test(k), '금지어 잔존: ' + k));
    const out3 = prompt.sanitizeKeywords(['임신', '출산'], true, [cardsData.getCard(35)], 4);
    assert.ok(out3.includes('임신'));
  });
  test('scrubLiteral: 문자적 단어 → 상징 승화 문구', () => {
    const s = prompt.scrubLiteral('자연스러운 성적 반응과 애액 분비, 임신·출산, 질병');
    assert.ok(!prompt.LITERAL_RE.test(s), s);
    assert.ok(s.includes('생명력의 활력') && s.includes('새로운 결실'));
  });
  test('parseAIJson: 코드펜스/주변 텍스트 제거 후 JSON 파싱, normalizeAIResult 정규화', () => {
    const raw = prompt.parseAIJson('```json\n{"headline":"결론","deepReading":"심화","flowSteps":[{"title":"① 흐름 읽기","text":"a"},{"title":"② 실제 상황 대입","text":"b"}],"relevantKeywords":["임신","모성","보호"],"selfQuestion":"질문?"}\n```');
    const r = prompt.normalizeAIResult(raw, { mode: 'self', spread: 'one', cards: normSelf.cards, allowLiteral: false });
    assert.strictEqual(r.headline, '결론');
    assert.strictEqual(r.flowSteps.length, 3);
    assert.strictEqual(r.flowSteps[2].title, '③ 조심할 포인트');
    assert.deepStrictEqual(r.relevantKeywords, ['모성', '보호']);
    assert.throws(() => prompt.normalizeAIResult({ headline: 'x', evidence: 'y' }, { mode: 'consult', spread: 'one', cards: normSelf.cards, allowLiteral: false }), /script/);
  });

  console.log('\n=== 3. 로컬 서버 · /api/reading 통합 검증 ===');
  clearAIEnv();
  const server = createServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  const base = 'http://127.0.0.1:' + port;

  await testAsync('정적 서빙: / 200(html, lang=ko) · /cards/14.webp 200(image/webp) · 없는 경로 404', async () => {
    const home = await httpReq(port, 'GET', '/');
    assert.strictEqual(home.status, 200);
    assert.ok(home.text.includes('<html lang="ko">'));
    assert.ok(home.text.includes('AI 실전 리딩'));
    assert.ok(String(home.headers['content-security-policy'] || '').includes("script-src 'self'"));
    const img = await httpReq(port, 'GET', '/cards/14.webp');
    assert.strictEqual(img.status, 200);
    assert.strictEqual(img.headers['content-type'], 'image/webp');
    const nf = await httpReq(port, 'GET', '/no-such-file.png');
    assert.strictEqual(nf.status, 404);
    const trav = await httpReq(port, 'GET', '/%2e%2e/lib/prompt.js');
    assert.ok(trav.status === 404 || trav.status === 400, 'traversal status ' + trav.status);
  });

  await testAsync('GET /api/reading → 405 method_not_allowed', async () => {
    const r = await httpReq(port, 'GET', '/api/reading');
    assert.strictEqual(r.status, 405);
    assert.strictEqual(r.json.code, 'method_not_allowed');
  });

  await testAsync('잘못된 JSON / 카드 번호 오류 → 400 bad_request', async () => {
    const r1 = await httpReq(port, 'POST', '/api/reading', '{bad json');
    assert.strictEqual(r1.status, 400);
    assert.strictEqual(r1.json.code, 'bad_request');
    const r2 = await httpReq(port, 'POST', '/api/reading', { question: 'q', topic: 'work', mode: 'self', spread: 'one', cards: [{ num: 99 }] });
    assert.strictEqual(r2.status, 400);
    assert.ok(r2.json.message.includes('1~57'));
  });

  await testAsync('키 없는 상태 → 503 no_api_key (가짜 리딩 생성 안 함)', async () => {
    clearAIEnv();
    const r = await httpReq(port, 'POST', '/api/reading', reqBase);
    assert.strictEqual(r.status, 503);
    assert.strictEqual(r.json.ok, false);
    assert.strictEqual(r.json.code, 'no_api_key');
    assert.ok(r.json.message.includes('GEMINI_API_KEY'));
    assert.strictEqual(r.json.docs, 'DEPLOY.md');
    assert.ok(!r.json.result);
  });

  await testAsync('MOCK_AI=1 자점: 구조 검증 + 서버 공식 카드명 + 금지 키워드 0건', async () => {
    clearAIEnv(); process.env.MOCK_AI = '1';
    const tampered = { question: '오늘 네이버 패널티가 사라질까요?', topic: 'work', mode: 'self', spread: 'one', cards: [{ num: 35, orientation: 'upright', name: '가짜카드', core: '가짜' }] };
    const r = await httpReq(port, 'POST', '/api/reading', tampered);
    assert.strictEqual(r.status, 200);
    assert.strictEqual(r.json.ok, true);
    assert.strictEqual(r.json.provider, 'mock');
    assert.strictEqual(r.json.mock, true);
    assert.strictEqual(r.json.cards[0].name, '선도성모');
    const res = r.json.result;
    assert.ok(res.headline.includes('네이버 패널티'));
    assert.ok(res.deepReading.length > 30);
    assert.strictEqual(res.flowSteps.length, 3);
    assert.deepStrictEqual(res.flowSteps.map((s) => s.title), ['① 흐름 읽기', '② 실제 상황 대입', '③ 조심할 포인트']);
    assert.ok(res.relevantKeywords.length >= 2 && res.relevantKeywords.length <= 4);
    const all = JSON.stringify(res);
    for (const w of ['임신', '출산', '성적 반응', '애액']) assert.ok(all.indexOf(w) < 0, '금지어 노출: ' + w);
    assert.ok(res.selfQuestion.length > 5);
  });

  await testAsync('MOCK_AI=1 상담: headline/evidence/script/followUp/caution', async () => {
    clearAIEnv(); process.env.MOCK_AI = '1';
    const r = await httpReq(port, 'POST', '/api/reading', Object.assign({}, reqBase, { mode: 'consult' }));
    assert.strictEqual(r.status, 200);
    const res = r.json.result;
    for (const k of ['headline', 'evidence', 'script', 'followUp', 'caution']) assert.ok(typeof res[k] === 'string' && res[k].length > 3, k);
    assert.ok(res.relevantKeywords.length >= 2);
    assert.ok(res.script.includes('네이버 패널티'));
    assert.ok(!JSON.stringify(res).match(/임신|출산|성적 반응/));
  });

  await testAsync('MOCK_AI=1 쓰리카드: interaction + cardRoles 3장', async () => {
    clearAIEnv(); process.env.MOCK_AI = '1';
    const r = await httpReq(port, 'POST', '/api/reading', { question: '새 사업 아이디어를 지금 밀어도 될까요?', topic: 'work', mode: 'self', spread: 'three', cards: [{ num: 1 }, { num: 35, orientation: 'reversed' }, { num: 57 }] });
    assert.strictEqual(r.status, 200);
    const res = r.json.result;
    assert.ok(res.interaction.length > 20);
    assert.strictEqual(res.cardRoles.length, 3);
    assert.deepStrictEqual(res.cardRoles.map((x) => x.num), [1, 35, 57]);
    res.cardRoles.forEach((x) => assert.ok(x.role.length > 3));
    assert.ok(!JSON.stringify(res).match(/임신|출산|성적 반응|애액/));
  });

  await testAsync('Gemini 자동 선택: URL·모델·시스템 프롬프트·responseSchema·JSON 강제 + 응답 키워드 필터', async () => {
    clearAIEnv();
    process.env.GEMINI_API_KEY = 'test-gemini-key';
    const origFetch = global.fetch;
    let captured = null;
    const fakeResult = {
      headline: '「오늘 네이버 패널티가 사라질까요?」 — 선도성모의 보호 기운이 받쳐 주지만, 정리는 필요해요.',
      deepReading: '카드의 바다 상징은 넓게 품어 안는 회복을 뜻합니다.',
      flowSteps: [{ title: '① 흐름 읽기', text: 'a' }, { title: '② 실제 상황 대입', text: 'b' }, { title: '③ 조심할 포인트', text: 'c' }],
      relevantKeywords: ['임신', '성적 반응', '모성', '자애로운 보호', '애액'],
      selfQuestion: '내가 확인할 수 있는 조건은 무엇인가요?'
    };
    global.fetch = async (url, opts) => {
      captured = { url: String(url), opts, body: JSON.parse(opts.body) };
      return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: '```json\n' + JSON.stringify(fakeResult) + '\n```' }] }, finishReason: 'STOP' }] }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    };
    try {
      const r = await httpReq(port, 'POST', '/api/reading', reqBase);
      assert.strictEqual(r.status, 200, r.text);
      assert.strictEqual(r.json.provider, 'gemini');
      assert.strictEqual(r.json.model, 'gemini-2.5-flash');
      assert.ok(captured.url.includes('generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent'));
      assert.strictEqual(captured.opts.headers['x-goog-api-key'], 'test-gemini-key');
      const b = captured.body;
      assert.ok(b.systemInstruction.parts[0].text.includes('자점 볼 때'));
      assert.ok(b.contents[0].parts[0].text.includes('No.35 선도성모'));
      assert.ok(!b.contents[0].parts[0].text.includes('성적 반응'));
      assert.strictEqual(b.generationConfig.responseMimeType, 'application/json');
      assert.strictEqual(b.generationConfig.temperature, 0.75);
      assert.strictEqual(b.generationConfig.responseSchema.type, 'OBJECT');
      assert.ok(b.generationConfig.responseSchema.required.includes('deepReading'));
      assert.deepStrictEqual(r.json.result.relevantKeywords, ['모성', '자애로운 보호']);
      assert.ok(!JSON.stringify(r.json.result).match(/임신|성적 반응|애액/));
    } finally { global.fetch = origFetch; }
  });

  await testAsync('Gemini 모델 env 덮어쓰기 (GEMINI_MODEL)', async () => {
    clearAIEnv(); process.env.GEMINI_API_KEY = 'k'; process.env.GEMINI_MODEL = 'gemini-2.5-flash-lite';
    const origFetch = global.fetch; let urlSeen = '';
    global.fetch = async (url) => { urlSeen = String(url); return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify({ headline: 'h', deepReading: 'd', flowSteps: [], relevantKeywords: [], selfQuestion: 'q' }) }] } }] }), { status: 200 }); };
    try {
      const r = await httpReq(port, 'POST', '/api/reading', reqBase);
      assert.strictEqual(r.status, 200);
      assert.strictEqual(r.json.model, 'gemini-2.5-flash-lite');
      assert.ok(urlSeen.includes('gemini-2.5-flash-lite:generateContent'));
    } finally { global.fetch = origFetch; }
  });

  await testAsync('OpenAI 자동 선택 (Gemini 키 없을 때): gpt-4o-mini + json_object', async () => {
    clearAIEnv();
    process.env.OPENAI_API_KEY = 'test-openai-key';
    const origFetch = global.fetch; let captured = null;
    const fakeConsult = { headline: '근거 있는 결론', evidence: '근거', script: '상담 멘트입니다. 지금 흐름을 차분히 보세요.', relevantKeywords: ['모성', '보호'], followUp: '다음 질문?', caution: '단정 금지' };
    global.fetch = async (url, opts) => {
      captured = { url: String(url), opts, body: JSON.parse(opts.body) };
      return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(fakeConsult) }, finish_reason: 'stop' }] }), { status: 200 });
    };
    try {
      const r = await httpReq(port, 'POST', '/api/reading', Object.assign({}, reqBase, { mode: 'consult' }));
      assert.strictEqual(r.status, 200, r.text);
      assert.strictEqual(r.json.provider, 'openai');
      assert.strictEqual(r.json.model, 'gpt-4o-mini');
      assert.ok(captured.url.includes('api.openai.com/v1/chat/completions'));
      assert.strictEqual(captured.opts.headers.Authorization, 'Bearer test-openai-key');
      assert.strictEqual(captured.body.model, 'gpt-4o-mini');
      assert.deepStrictEqual(captured.body.response_format, { type: 'json_object' });
      assert.strictEqual(captured.body.messages[0].role, 'system');
      assert.ok(captured.body.messages[0].content.includes('JSON'));
    } finally { global.fetch = origFetch; }
  });

  await testAsync('AI 오류 응답 → 502 ai_provider_error / 형식 오류 → 502 ai_bad_response', async () => {
    clearAIEnv(); process.env.GEMINI_API_KEY = 'k';
    const origFetch = global.fetch;
    global.fetch = async () => new Response(JSON.stringify({ error: { status: 'INTERNAL' } }), { status: 500 });
    try {
      const r = await httpReq(port, 'POST', '/api/reading', reqBase);
      assert.strictEqual(r.status, 502);
      assert.strictEqual(r.json.code, 'ai_provider_error');
    } finally { global.fetch = origFetch; }
    clearAIEnv(); process.env.GEMINI_API_KEY = 'k';
    global.fetch = async () => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: 'not json at all' }] } }] }), { status: 200 });
    try {
      const r = await httpReq(port, 'POST', '/api/reading', reqBase);
      assert.strictEqual(r.status, 502);
      assert.strictEqual(r.json.code, 'ai_bad_response');
    } finally { global.fetch = origFetch; }
  });

  await testAsync('CORS: 다른 출처 403 / 같은 출처 허용', async () => {
    clearAIEnv(); process.env.MOCK_AI = '1';
    const evil = await httpReq(port, 'POST', '/api/reading', reqBase, { Origin: 'https://evil.example' });
    assert.strictEqual(evil.status, 403);
    assert.strictEqual(evil.json.code, 'forbidden_origin');
    const same = await httpReq(port, 'POST', '/api/reading', reqBase, { Origin: 'http://127.0.0.1:' + port });
    assert.strictEqual(same.status, 200);
    assert.strictEqual(same.headers['access-control-allow-origin'], 'http://127.0.0.1:' + port);
  });

  await testAsync('레이트 리밋: RATE_LIMIT_MAX=2 → 3번째 429 rate_limited + Retry-After', async () => {
    clearAIEnv(); process.env.MOCK_AI = '1'; process.env.RATE_LIMIT_MAX = '2';
    const hdr = { 'x-forwarded-for': '203.0.113.77' };
    const a = await httpReq(port, 'POST', '/api/reading', reqBase, hdr);
    const b = await httpReq(port, 'POST', '/api/reading', reqBase, hdr);
    const c = await httpReq(port, 'POST', '/api/reading', reqBase, hdr);
    assert.strictEqual(a.status, 200);
    assert.strictEqual(b.status, 200);
    assert.strictEqual(c.status, 429);
    assert.strictEqual(c.json.code, 'rate_limited');
    assert.ok(Number(c.headers['retry-after']) >= 1);
    clearAIEnv();
  });

  await new Promise((resolve) => server.close(resolve));

  console.log('\n──────────────────────────────────────────────');
  console.log(`결과: ${passed} PASS / ${failed} FAIL`);
  if (failed) { console.log('실패 목록:'); failures.forEach((f) => console.log('  - ' + f)); process.exit(1); }
}

main().catch((e) => { console.error(e); process.exit(1); });
