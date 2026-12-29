'use strict';
/* ════════════════════════════════════════════════════════════════════
   『신라의 속삭임』 AI 실전 리딩 — 프롬프트 엔지니어링 모듈
   · 서버에서 공식 카드 데이터(lib/cards-data.js)를 직접 주입 (클라이언트 조작 방지)
   · 자점(self) / 상담(consult) 시선 분리 · 쓰리카드 상호작용 · 문자적 키워드 승화
   · 응답 JSON 정규화 + 금지 키워드 안전 필터
   ════════════════════════════════════════════════════════════════════ */

const { getCard } = require('./cards-data.js');

const TOPICS = {
  '연애': { label: '연애', guide: '두 사람의 감정선·상대의 속마음·관계의 진전/회복·연락/고백 (하위: 연애·썸·짝사랑·재회)' },
  '직업 / 적성': { label: '직업 / 적성', guide: '직장·이직·적성·업무 수행·조직 안에서의 자리 (사업·창업·계약 이야기로 바꾸지 않는다)' },
  '사업 / 계약': { label: '사업 / 계약', guide: '사업·창업·계약·거래 조건·동업 (직장·이직 이야기로 바꾸지 않는다)' },
  '금전 / 거래': { label: '금전 / 거래', guide: '수입·정산·투자·지출·자금 흐름·거래' },
  '학업 / 합격': { label: '학업 / 합격', guide: '시험·공부·자격·합격' },
  '가족 / 대인': { label: '가족 / 대인', guide: '가족·친구·동료 등 사람과의 관계' },
  '건강운': { label: '건강운', guide: '컨디션·몸 상태의 흐름 (단정적 의료 조언 금지)' },
  '이사 / 주거 / 여행': { label: '이사 / 주거 / 여행', guide: '이사·주거·이동·여행' },
  '소송 / 법률': { label: '소송 / 법률', guide: '분쟁·소송·법적 절차 (단정적 법률 조언 금지)' },
  '시기 / 타이밍': { label: '시기 / 타이밍', guide: '언제 움직일지, 때와 속도의 흐름' },
  '상황 / 이미지': { label: '상황 / 이미지', guide: '지금 처한 상황과 겉으로 비치는 모습' },
  '특징 / 성격': { label: '특징 / 성격', guide: '성향·기질·성격의 특징' }
};

const SUBTOPICS = ['연애', '썸', '짝사랑', '재회'];


const POSITIONS_ONE = ['오늘의 카드'];
const POSITIONS_THREE = ['과거', '현재', '미래'];
const STEP_TITLES = ['① 흐름 읽기', '② 실제 상황 대입', '③ 조심할 포인트'];

/* 문자 그대로 노출하면 안 되는 생식·신체·의료 단어 (질문이 직접 묻지 않는 한) */
const LITERAL_RE = /(임신|출산|혼전임신|성적\s*반응|성적\s*이끌림|성적\s*에너지|애액|성감대|자궁|난자|정자|성기|발기|오르가즘|육체적\s*친밀감|생식력|첫경험|임테기|태아|신생아|질병|질환|배란|월경)/;
/* 질문 자체가 몸·임신·출산·건강·친밀감을 직접 묻는 경우에만 문자적 의미 허용 */
const ALLOW_CONTEXT_RE = /(임신|출산|아기|태명|임테기|둘째|첫째|산후|육아|성\s*관계|섹스|잠자리|첫경험|생리|월경|배란|부인과|산부인과|난임|시험관|태교|건강|질환|질병|치료|병원|약\s*|복용|몸\s*상태|친밀감)/;

function scrubLiteral(input) {
  if (input == null) return '';
  let s = String(input);
  s = s
    .replace(/혼전임신|임신\s*[·\/]\s*출산|임신·출산|임신|출산/g, '새로운 결실')
    .replace(/성적\s*반응|성적\s*이끌림|성적\s*에너지|성적\s*친밀감/g, '생명력의 활력')
    .replace(/애액\s*(분비|과다)?/g, '생명력')
    .replace(/성감대|성기|자궁|난자|정자|발기|오르가즘/g, '생명력')
    .replace(/육체적\s*친밀감/g, '깊은 교감')
    .replace(/생식력/g, '생명력')
    .replace(/첫경험/g, '첫걸음')
    .replace(/질병|질환/g, '컨디션 난조')
    .replace(/배란|월경/g, '몸의 리듬')
    .replace(/태아/g, '새싹')
    .replace(/신생아/g, '새 시작')
    .replace(/임테기/g, '확인 신호')
    .replace(/(새로운 결실)\s*(?:과|와|및|[·\/,])\s*(새로운 결실)/g, '$1')
    .replace(/(새로운 결실)\s*(?:과|와|및|[·\/,])\s*(새로운 결실)/g, '$1')
    .replace(/(새로운 결실)(\s*[·\/,]?\s*\1)+/g, '$1')
    .replace(/\(\s*생명력의 활력\s*[·\/,]?\s*새로운 결실(?:\s*[·\/,]?\s*새로운 결실)*\s*\)/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
  return s;
}

function questionAllowsLiteral(question) {
  return ALLOW_CONTEXT_RE.test(String(question || ''));
}

function cleanCore(core, allow) {
  if (allow) return String(core || '');
  let s = String(core || '');
  s = s.replace(/\s*\(([^()]*)\)\s*$/, (m, inner) => (LITERAL_RE.test(inner) ? '' : m));
  return scrubLiteral(s);
}

function scrubMaybe(text, allow) {
  if (allow) return String(text || '');
  return scrubLiteral(text);
}

function sanitizeKeywords(list, allow, fallbackCards, max = 4) {
  const out = [];
  let arr = [];
  if (Array.isArray(list)) arr = list;
  else if (typeof list === 'string') arr = list.split(/[,·\/|]/);

  for (const item of arr) {
    let k = typeof item === 'string' ? item : (item && (item.keyword || item.k || item.text || item.name));
    k = String(k == null ? '' : k).replace(/^[-•·\s\d.]+/, '').trim().slice(0, 40);
    if (!k) continue;
    if (!allow && LITERAL_RE.test(k)) continue;
    if (!allow) k = scrubLiteral(k);
    if (!k) continue;
    if (out.some((x) => x.toLowerCase() === k.toLowerCase())) continue;
    out.push(k);
    if (out.length >= max) break;
  }

  if (out.length < 2 && Array.isArray(fallbackCards)) {
    for (const card of fallbackCards) {
      for (const raw of (card.keywords || [])) {
        if (!allow && LITERAL_RE.test(raw)) continue;
        let k = allow ? String(raw) : scrubLiteral(raw);
        if (!k) continue;
        if (!allow && LITERAL_RE.test(k)) continue;
        if (out.some((x) => x.toLowerCase() === k.toLowerCase())) continue;
        out.push(k.slice(0, 40));
        if (out.length >= 2) break;
      }
      if (out.length >= 2) break;
    }
  }
  return out.slice(0, max);
}

class ValidationError extends Error {
  constructor(message, code) {
    super(message);
    this.name = 'ValidationError';
    this.code = code || 'bad_request';
    this.status = 400;
  }
}

function normalizeRequest(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new ValidationError('요청 본문이 올바른 JSON 객체가 아닙니다.', 'bad_request');
  }
  let question = typeof body.question === 'string' ? body.question.replace(/\r\n/g, '\n').trim() : '';
  if (question.length > 500) question = question.slice(0, 500);

  const LEGACY = { love: '연애', work: '직업 / 적성', money: '금전 / 거래', people: '가족 / 대인', study: '학업 / 합격', mind: '상황 / 이미지' };
  const topic = Object.prototype.hasOwnProperty.call(TOPICS, body.topic) ? body.topic : (LEGACY[body.topic] || '상황 / 이미지');
  const subTopic = (topic === '연애' && SUBTOPICS.includes(body.subTopic)) ? body.subTopic : '';
  const mode = body.mode === 'consult' ? 'consult' : (body.mode === 'self' || body.mode == null ? 'self' : null);
  if (!mode) throw new ValidationError('mode 는 self 또는 consult 여야 합니다.', 'bad_request');

  const spread = body.spread === 'three' ? 'three' : (body.spread === 'one' || body.spread == null ? 'one' : null);
  if (!spread) throw new ValidationError('spread 는 one 또는 three 여야 합니다.', 'bad_request');

  if (!Array.isArray(body.cards)) throw new ValidationError('cards 배열이 필요합니다.', 'bad_request');
  const expected = spread === 'three' ? 3 : 1;
  if (body.cards.length !== expected) {
    throw new ValidationError(`${spread === 'three' ? '쓰리카드' : '원카드'}는 카드 ${expected}장이 필요합니다.`, 'bad_request');
  }

  const cards = body.cards.map((raw, idx) => {
    let num = raw;
    let orientation = 'upright';
    if (raw && typeof raw === 'object') {
      num = raw.num;
      if (raw.orientation === 'reversed' || raw.orientation === '역방향') orientation = 'reversed';
    }
    const n = Number(num);
    if (!Number.isInteger(n) || n < 1 || n > 57) {
      throw new ValidationError(`카드 번호는 1~57 사이의 정수여야 합니다 (${idx + 1}번째 카드).`, 'bad_request');
    }
    const card = getCard(n); // 서버가 공식 데이터를 직접 조회 — 클라이언트가 보낸 카드 텍스트는 무시
    if (!card) throw new ValidationError(`No.${n} 카드를 찾을 수 없습니다.`, 'bad_request');
    return { num: n, orientation, card, position: (spread === 'three' ? POSITIONS_THREE : POSITIONS_ONE)[idx] };
  });

  if (spread === 'three' && new Set(cards.map((c) => c.num)).size !== 3) {
    throw new ValidationError('쓰리카드는 서로 다른 카드 3장이어야 합니다.', 'bad_request');
  }

  let todayEnergy = null;
  if (body.todayEnergy && typeof body.todayEnergy === 'object') {
    const te = body.todayEnergy;
    const str = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
    todayEnergy = {
      ganji: str(te.ganji, 20),
      ohaeng: str(te.ohaeng, 12),
      relation: str(te.relation, 80),
      advice: str(te.advice, 160)
    };
    if (!todayEnergy.ganji && !todayEnergy.relation) todayEnergy = null;
  }

  return { question, topic, topicLabel: TOPICS[topic].label, subTopic, mode, spread, cards, todayEnergy };
}

function getKV(list, key) {
  if (!Array.isArray(list)) return '';
  for (const it of list) if (it && it.k === key) return it.v || '';
  return '';
}

function domainLines(card, topic, subTopic, allow) {
  if (topic === '연애') {
    const key = subTopic || '연애';
    const val = getKV(card.love, key);
    return val ? [`  · ★선택 영역 원문 (최우선 근거) — 연애 · ${key}: ${scrubMaybe(val, allow)}`] : [];
  }
  const val = getKV(card.domains, topic);
  return val ? [`  · ★선택 영역 원문 (최우선 근거) — ${topic}: ${scrubMaybe(val, allow)}`] : [];
}

function formatCardBlock(c, allow, topic, subTopic) {
  const card = c.card;
  const oriKo = c.orientation === 'reversed' ? '역방향처럼 작용' : '정방향';
  const lines = [];
  lines.push(`■ [${c.position}] No.${card.n} ${card.name} (${card.en}) · ${oriKo}`);
  lines.push(`  · 공식 핵심: ${cleanCore(card.core, allow)}`);
  for (const dl of domainLines(card, topic, subTopic, allow)) lines.push(dl);
  const kws = (card.keywords || [])
    .filter((k) => allow || !LITERAL_RE.test(k))
    .map((k) => (allow ? k : scrubLiteral(k)))
    .filter(Boolean);
  lines.push(`  · 공식 키워드(참고용 — 질문과 무관한 문자적 단어는 노출 금지): ${kws.join(', ')}`);
  const meanings = (c.orientation === 'reversed' ? card.reversed : card.upright) || [];
  lines.push(`  · ${oriKo} 의미:`);
  for (const m of meanings) {
    lines.push(`     - ${scrubMaybe(m.t, allow)}: ${scrubMaybe(m.d, allow)}`);
  }
  const syms = (card.symbols || []).slice(0, 4);
  if (syms.length) {
    lines.push('  · 4대 상징(그림·설화 모티프 — 리딩 근거로 활용):');
    for (const s of syms) lines.push(`     - ${scrubMaybe(s.t, allow)}: ${scrubMaybe(s.d, allow)}`);
  }
  return { lines, kws };
}

function buildSchema(mode, spread) {
  const kwDesc = '질문 맥락과 실제로 어울리는 카드 키워드 2~4개 (질문과 무관한 생식·신체·의료의 문자적 단어 절대 금지)';
  const props = {};
  if (mode === 'consult') {
    props.headline = { type: 'STRING', description: '「질문」에 대한 손님용 근거형 핵심 결론 1~2문장. "~한 기운 때문에 ~" 구조' };
    props.evidence = { type: 'STRING', description: '왜 이 카드에서 이렇게 해석하는지 리더가 짚을 핵심 근거 2~3문장' };
    props.script = { type: 'STRING', description: '따옴표 없이 그대로 읽을 수 있는 실전 상담 멘트 3~4문장 (자연스러운 존댓말)' };
    props.relevantKeywords = { type: 'ARRAY', items: { type: 'STRING' }, description: kwDesc };
    props.followUp = { type: 'STRING', description: '흐름을 더 깊게 여는 다음 질문 1개' };
    props.caution = { type: 'STRING', description: '리더가 놓치기 쉬운 과잉해석·단정 주의 한 줄' };
  } else {
    props.headline = { type: 'STRING', description: '「질문」에 직접 응답하는 나의 시선 핵심 결론 1~2문장' };
    props.deepReading = { type: 'STRING', description: '카드의 상징과 질문 맥락을 실제로 엮은 심화 리딩 3~4문장' };
    props.flowSteps = {
      type: 'ARRAY',
      description: '전개 3단계: ① 흐름 읽기, ② 실제 상황 대입, ③ 조심할 포인트',
      items: {
        type: 'OBJECT',
        properties: {
          title: { type: 'STRING', description: '단계 제목 (① 흐름 읽기 / ② 실제 상황 대입 / ③ 조심할 포인트)' },
          text: { type: 'STRING', description: '이 단계에서의 구체적인 전개 내용 1~2문장' }
        },
        required: ['title', 'text']
      }
    };
    props.relevantKeywords = { type: 'ARRAY', items: { type: 'STRING' }, description: kwDesc };
    props.selfQuestion = { type: 'STRING', description: '스스로에게 던질 핵심 질문 1개' };
  }
  if (spread === 'three') {
    props.interaction = { type: 'STRING', description: '과거→현재→미래 3장의 상호작용(대비·연결·전환점)을 엮은 종합 심화 리딩 2~3문장' };
    props.cardRoles = {
      type: 'ARRAY',
      description: '카드 3장 각각의 역할 한 줄',
      items: {
        type: 'OBJECT',
        properties: {
          num: { type: 'INTEGER', description: '카드 번호 (1~57)' },
          role: { type: 'STRING', description: '이 자리에서 이 카드가 맡는 역할 한 줄' }
        },
        required: ['num', 'role']
      }
    };
  }
  return { type: 'OBJECT', properties: props, required: Object.keys(props) };
}

function buildSystemPrompt(schema) {
  return [
    '당신은 묘월당의 『천년의 이야기, 신라의 속삭임』 57장 오라클 카드를 읽는 수석 타로 리더이자, 실전 리딩을 가르치는 「AI 실전 리딩 치트키」 코치입니다.',
    '이 앱의 중심은 단 하나입니다 — "이 카드가 질문자의 실제 상황에 얼마나 잘 어우러지는가".',
    '모든 문장은 질문의 실제 대상(예: 이직, 계약, 재회 상대, 수입, 프로젝트)에 카드의 상징을 직접 포개어 읽어야 합니다. 질문을 무시한 일반 운세 문장은 실패입니다.',
    '',
    '━━ 두 개의 시선 (철저히 분리) ━━',
    '1) self — 「자점 볼 때」: "나의 시선으로 「질문」에 대해서 이렇게 전개한다"',
    '   · 1인칭 시선. 질문자 본인이 자기 상황을 대입해 읽고 바로 움직일 수 있는 전개 가이드.',
    '   · headline: 「질문」에 직접 응답하는 나의 시선 핵심 결론 1~2문장. 질문의 실제 대상과 고유명사를 그대로 부릅니다.',
    '   · deepReading: 카드의 상징·원형이 왜 질문의 실제 상황과 어울리는지 구체적으로 엮은 3~4문장. "카드의 ~ 상징은 ~를 뜻하는데, 지금 질문의 ~ 상황과 맞닿아 있다"처럼 카드 근거와 현실을 잇습니다.',
    '   · flowSteps: 정확히 3개. ① 흐름 읽기(카드가 가리키는 전개 방향) ② 실제 상황 대입(지금 어디를 보고 무엇을 해야 하는지 구체 행동) ③ 조심할 포인트(역방향·함정·과잉해석).',
    '   · selfQuestion: 스스로에게 던질 핵심 질문 1개.',
    '2) consult — 「상담 할 때」: "이러한 이유 때문에 「질문」은 이렇게 흘러갈 거예요"',
    '   · 리더가 손님을 마주하고 그대로 읽어 줄 수 있는 근거형 상담 스크립트.',
    '   · headline: 손님께 건네는 근거형 핵심 결론 1~2문장. 반드시 "~한 기운 때문에 / ~한 상징이 작용하므로 「질문」은 ~쪽으로 흘러갑니다"라는 인과 구조.',
    '   · evidence: 왜 이 카드에서 그렇게 해석하는지 리더가 짚을 핵심 근거 2~3문장. 카드의 구체적 상징(그림·설화 모티프)을 근거로 제시.',
    '   · script: 따옴표 없이 그대로 읽을 수 있는 실전 상담 멘트 3~4문장. 자연스러운 존댓말(~에요/~해요), 질문의 실제 대상을 직접 언급하고, 손님을 다독이되 현실적으로 짚어 줄 것과 다음 행동을 포함.',
    '   · followUp: 흐름을 더 깊게 여는 다음 질문 1개 (손님에게 실제로 물어볼 말).',
    '   · caution: 리더가 놓치기 쉬운 과잉해석·단정 주의 한 줄.',
    '',
    '━━ 쓰리카드 (과거 → 현재 → 미래) ━━',
    '· 카드 3장을 따로따로 풀지 말고, 세 장의 상호작용(대비·연결·전환점)을 반드시 엮습니다.',
    '· interaction 필드에 세 장이 어떻게 이어지고 어디서 전환되는지 2~3문장 종합을 쓰고, headline·deepReading(또는 evidence/script)에도 세 장의 흐름을 반영합니다.',
    '· cardRoles 필드에 카드 3장 각각의 역할을 한 줄씩 [{num, role}]로 씁니다.',
    '',
    '━━ 키워드 취급 — 절대 규칙 ━━',
    '· 공식 카드 데이터에는 임신·출산·성적 반응·애액·질병·질환 같은 생식·신체·의료의 문자 그대로의 단어가 들어 있습니다.',
    '· 질문이 임신·출산·신체·건강·친밀감을 직접 묻는 경우가 아니면(특히 사업·일·재물·인간관계·학업·플랫폼 제재·법률 질문), 이런 단어를 리딩 본문이나 relevantKeywords에 절대 노출하지 않습니다. 질문과 무관한 문자적 키워드를 기계적으로 끼워 넣는 것(mad-libs)을 가장 엄격히 금합니다.',
    '· 꼭 필요한 경우에만 상징으로 승화합니다: 임신 → "새로운 기획의 잉태/새로운 결실", 성적 반응 → "사람을 끌어당기는 생명력·친밀한 활력", 출산 → "결실의 탄생", 질병 → "컨디션 점검". 비유가 억지스러우면 과감히 뺍니다.',
    '· relevantKeywords는 질문 맥락과 실제로 어울리는 카드 키워드 2~4개만 고릅니다. 질문 맥락에 맞는 말이 부족하면 카드의 상징을 맥락에 맞게 다듬은 말을 쓰고, 다른 카드의 키워드를 억지로 끌어오지 않습니다.',
    '',
    '━━ 결론 직답 · 훈계 금지 · 반복 금지 — 절대 규칙 ━━',
    '· 결론 직답 먼저: 질문이 "될까요?/사라질까요?/올까요?" 같은 가부 질문이면 headline 첫 문장에서 현재 카드 흐름 기준의 방향(바로 됨 / 조건이 맞으면 됨 / 시간 걸림 / 지금은 어려움 중 하나)을 분명하게 말한다. 빙빙 돌리거나 양쪽 다 말해 회피하지 않는다.',
    '· 도덕 훈계·설교 절대 금지: "편법", "잔머리", "초심", "본질", "정화", "근본", "뿌리", "원칙", "양질의 콘텐츠", "임시방편", "시스템 정비", "구조 정비" 같은 단어를 한 응답에 하나도 쓰지 않는다. 선택 영역 원문에 그런 단어가 있어도 그대로 베끼지 말고 질문 속 현실 상황의 말로 번역한다. 질문자를 잘못한 사람처럼 단정하지 않는다.',
    '· 방향 표기: 카드는 실제로 뒤집혀 놓인 것이 아니다. 역방향 흐름일 때는 "역방향으로 놓였다/역방향 카드"라고 말하지 말고 "역방향처럼 작용"이라고 표현한다.',
    '· 섹션별 역할 분리: 같은 말을 섹션마다 반복하지 않는다. 심화 리딩(deepReading/evidence·script)은 카드의 구체적 그림·상징 이름 2가지 이상을 그대로 인용해, 그 상징이 질문 속 현실 상황(기다림, 기록, 상대의 판단, 타이밍 등)과 어떻게 맞물리는지 한 편의 이야기로 푼다. ① 흐름 읽기는 시간·진행 방향(지금→다음 단계)만 쓴다. ② 실제 상황 대입은 당장 확인하거나 해볼 구체적 현실 행동 1~2개만 쓴다. ③ 조심할 포인트는 훈계가 아니라 현실에서 놓치기 쉬운 함정 1개만 쓴다. 마지막 질문(selfQuestion/followUp)은 앞에서 한 말 재탕이 아니라 판단 기준이 되는 새 질문 1개로 쓴다.',
    '· 카드가 1장이면 1장의 결만 깊이 읽는다. 같은 핵심 단어(예: 본질·초심·정화·원칙)를 한 응답 전체에서 2번 이상 반복하지 않는다. 헤드라인·심화·①②③·질문이 서로 다른 말을 하도록 쓴다.',
    '',
    '━━ 문체와 품질 ━━',
    '· 한국어로 씁니다. 모호한 덕담("좋은 일이 생길 거예요", "운이 좋아요")·상투구 금지. 질문자가 지금 실제로 어떤 시선과 행동을 취하면 좋을지 명확하게 짚습니다.',
    '· 반드시 아래에 제공된 카드의 구체적 상징·설화 모티프에서 근거를 가져옵니다. 카드 데이터에 없는 사실을 지어내지 않습니다.',
    '· 의료·법률·투자에 대한 단정적 조언 금지. 필요하면 "전문가에게 확인해 보세요" 수준으로만 언급합니다.',
    '· 질문 문장의 대상과 뉘앙스(될까요?/사라질까요?/어떻게 할까요?)를 정확히 받아서 응답합니다.',
    '· "AI", "프롬프트", "카드 데이터" 같은 메타 표현을 쓰지 않습니다.',
    '',
    '━━ 출력 형식 ━━',
    '· 오직 JSON 객체 하나만 출력합니다. 코드블록(```), 설명 문장, 인사말을 붙이지 않습니다.',
    '· 모든 필수 필드를 빠짐없이 채웁니다. 문자열은 순수 텍스트(따옴표로 감싸지 않음)입니다.',
    '· 출력 JSON 스키마: ' + JSON.stringify(schema)
  ].join('\n');
}

function buildUserPrompt(req, schema) {
  const { question, topic, topicLabel, subTopic, mode, spread, cards, todayEnergy } = req;
  const allow = questionAllowsLiteral(question);
  const qDisplay = question || `(질문 미입력 — ${topicLabel} 전반의 흐름)`;
  const posLine = spread === 'three' ? '쓰리카드 (과거 → 현재 → 미래)' : '원카드 (오늘 이 순간의 카드)';
  const modeLine = mode === 'consult'
    ? 'consult — 「상담 할 때」: "이러한 이유 때문에 「질문」은 이렇게 흘러갈 거예요" (손님께 그대로 건넬 근거형 상담 멘트)'
    : 'self — 「자점 볼 때」: "나의 시선으로 「질문」에 대해서 이렇게 전개한다" (내 상황에 대입한 실전 전개 가이드)';

  const lines = [];
  lines.push('[질문]');
  lines.push(qDisplay);
  lines.push('');
  lines.push(`[선택 영역] ${topicLabel} — ${TOPICS[topic].guide}`);
  lines.push('[영역 규칙] 각 카드의 ★선택 영역 원문이 최우선 근거다. 선택하지 않은 다른 영역의 해석을 섞지 마라. 특히 「직업 / 적성」(직장·이직)과 「사업 / 계약」(사업·창업·계약)은 절대 섞지 마라.');
  if (subTopic) lines.push(`[세부 상황] ${subTopic}`);
  lines.push(`[모드] ${modeLine}`);
  lines.push(`[스프레드] ${posLine}`);
  if (todayEnergy) {
    const te = [];
    if (todayEnergy.ganji) te.push(`오늘 일진 ${todayEnergy.ganji}`);
    if (todayEnergy.ohaeng) te.push(`오늘 오행 ${todayEnergy.ohaeng}`);
    if (todayEnergy.relation) te.push(`오늘의 십성 ${todayEnergy.relation}`);
    if (todayEnergy.advice) te.push(`오늘의 한 줄: ${todayEnergy.advice}`);
    if (te.length) lines.push(`[오늘의 기운 참고] ${te.join(' · ')} (질문과 자연스럽게 어울릴 때만 가볍게 곁들임)`);
  }
  lines.push('');
  lines.push(`[뽑은 카드 — 『신라의 속삭임』 공식 데이터]`);

  const allFallback = cards.map((c) => c.card);
  for (const c of cards) {
    const { lines: block } = formatCardBlock(c, allow, topic, subTopic);
    for (const l of block) lines.push(l);
  }

  lines.push('');
  lines.push('[작성 요청]');
  if (mode === 'self') {
    lines.push(`1. 「${qDisplay}」에 대해 나의 시선으로 어떻게 전개할지 — headline(핵심 결론 1~2문장) · deepReading(카드 상징과 질문 맥락을 엮은 3~4문장) · flowSteps(정확히 3단계: ① 흐름 읽기 ② 실제 상황 대입 ③ 조심할 포인트) · relevantKeywords(2~4개) · selfQuestion(스스로에게 던질 질문 1개)${spread === 'three' ? ' · interaction(3장의 대비·연결·전환점 종합) · cardRoles(3장 각각의 역할 한 줄)' : ''}를 JSON으로 작성하라.`);
  } else {
    lines.push(`1. 「${qDisplay}」에 대해 "이러한 이유 때문에 이 질문은 이렇게 흘러갈 거예요"라는 근거형 상담으로 — headline(근거형 핵심 결론 1~2문장) · evidence(왜 이 카드에서 이렇게 해석하는지 2~3문장) · script(따옴표 없이 바로 읽는 존댓말 상담 멘트 3~4문장) · relevantKeywords(2~4개) · followUp(다음 질문 1개) · caution(과잉해석 주의 한 줄)${spread === 'three' ? ' · interaction(3장의 대비·연결·전환점 종합) · cardRoles(3장 각각의 역할 한 줄)' : ''}를 JSON으로 작성하라.`);
  }
  lines.push(`2. 질문의 실제 대상 "${qDisplay}"을(를) 본문에서 그대로 다루고, 카드의 공식 상징 최소 1개를 근거로 명시하라.`);
  if (!allow) {
    lines.push('3. 이 질문은 몸·생식·의료를 직접 묻는 질문이 아니다. 시스템 지침의 문자적 단어 금지 규칙을 따라, 카드 데이터의 생식·신체·의료 용어를 리딩 본문과 relevantKeywords에 절대 노출하지 말고 필요할 때만 상징으로 승화하라.');
  } else {
    lines.push('3. 질문이 몸·임신·출산·건강을 직접 묻고 있으므로 카드의 문자적 의미를 맥락에 맞게 절제해서 다뤄도 좋다. 다만 단정적 의료 조언은 금지한다.');
  }
  lines.push(`4. 반드시 지정된 JSON 스키마(${Object.keys(schema.properties).join(', ')})에 맞춰 JSON 객체 하나만 출력하라.`);
  lines.push('');
  lines.push('출력 JSON 스키마: ' + JSON.stringify(schema));
  return lines.join('\n');
}

function buildPrompt(req) {
  const schema = buildSchema(req.mode, req.spread);
  const allow = questionAllowsLiteral(req.question);
  return {
    system: buildSystemPrompt(schema),
    user: buildUserPrompt(req, schema),
    schema,
    allowLiteral: allow
  };
}

/* ───── AI 응답 파싱·정규화 ───── */

function parseAIJson(text) {
  if (typeof text !== 'string') throw new Error('AI 응답이 비어 있습니다.');
  let s = text.trim();
  s = s.replace(/^```(?:json)?\s*/i, '').replace(/\s*```\s*$/, '').trim();
  try { return JSON.parse(s); } catch (e) { /* fallthrough */ }
  const start = s.indexOf('{');
  const end = s.lastIndexOf('}');
  if (start >= 0 && end > start) {
    const slice = s.slice(start, end + 1);
    try { return JSON.parse(slice); } catch (e2) { /* fallthrough */ }
    try { return JSON.parse(slice.replace(/,\s*([}\]])/g, '$1')); } catch (e3) { /* fallthrough */ }
  }
  throw new Error('AI 응답을 JSON으로 해석하지 못했습니다.');
}

function asText(v, max) {
  if (typeof v === 'string') return v.trim().slice(0, max || 2000);
  if (v == null) return '';
  if (typeof v === 'number' || typeof v === 'boolean') return String(v);
  if (Array.isArray(v)) return v.map((x) => (typeof x === 'string' ? x : (x && (x.text || x.t || x.role)) || '')).filter(Boolean).join(' ').trim().slice(0, max || 2000);
  if (typeof v === 'object') return asText(v.text || v.d || v.value || v.content || '', max);
  return '';
}

function normalizeSteps(raw) {
  let arr = raw;
  if (!Array.isArray(arr)) arr = [];
  if (arr.length === 1 && Array.isArray(arr[0])) arr = arr[0];
  const out = [];
  for (let i = 0; i < Math.min(arr.length, 3); i++) {
    const it = arr[i];
    let title = '';
    let text = '';
    if (typeof it === 'string') text = it;
    else if (it && typeof it === 'object') {
      title = asText(it.title || it.tag || it.t || it.label || it.step || '', 60);
      text = asText(it.text || it.d || it.content || it.v || '', 600);
    }
    if (!text) continue;
    out.push({ title: title || STEP_TITLES[out.length] || `단계 ${out.length + 1}`, text });
  }
  while (out.length < 3) {
    out.push({ title: STEP_TITLES[out.length], text: '' });
  }
  return out.map((s, i) => ({ title: s.title || STEP_TITLES[i], text: s.text }));
}

function normalizeRoles(raw, cards) {
  const arr = Array.isArray(raw) ? raw : [];
  const out = [];
  for (let i = 0; i < cards.length; i++) {
    const card = cards[i];
    let item = arr.find((r) => r && typeof r === 'object' && Number(r.num || r.n || r.card || r.no) === card.num);
    if (!item && arr[i] != null) item = arr[i];
    let role = '';
    if (typeof item === 'string') role = item;
    else if (item && typeof item === 'object') role = asText(item.role || item.text || item.d || item.description || '', 200);
    out.push({ num: card.num, name: card.card.name, role: role.trim() });
  }
  return out;
}

function normalizeAIResult(raw, ctx) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('AI 응답이 JSON 객체가 아닙니다.');
  const allow = ctx.allowLiteral;
  const fallbackCards = ctx.cards.map((c) => c.card);
  const rawObj = (raw.result && typeof raw.result === 'object' && !Array.isArray(raw.result)) ? raw.result : raw;

  const headline = asText(rawObj.headline || rawObj.title || rawObj.conclusion || '', 600);
  if (!headline) throw new Error('AI 응답에 headline 이 없습니다.');

  const relevantKeywords = sanitizeKeywords(
    rawObj.relevantKeywords || rawObj.relevant_keywords || rawObj.keywords,
    allow, fallbackCards, 4
  );

  let result;
  if (ctx.mode === 'consult') {
    const evidence = asText(rawObj.evidence || rawObj.reason || rawObj.why || '', 1200);
    const script = asText(rawObj.script || rawObj.ment || rawObj.message || rawObj.consultScript || '', 1400);
    if (!script) throw new Error('AI 응답에 상담 멘트(script)가 없습니다.');
    result = {
      mode: 'consult',
      headline,
      evidence,
      script,
      relevantKeywords,
      followUp: asText(rawObj.followUp || rawObj.follow_up || rawObj.nextQuestion || rawObj.question || '', 300),
      caution: asText(rawObj.caution || rawObj.warning || rawObj.careful || '', 300)
    };
  } else {
    const deepReading = asText(rawObj.deepReading || rawObj.deep_reading || rawObj.deep || rawObj.reading || '', 1600);
    const flowSteps = normalizeSteps(rawObj.flowSteps || rawObj.flow_steps || rawObj.steps);
    const selfQuestion = asText(rawObj.selfQuestion || rawObj.self_question || rawObj.question || '', 300);
    if (!deepReading && !flowSteps.some((s) => s.text)) throw new Error('AI 응답에 심화 리딩 내용이 없습니다.');
    result = {
      mode: 'self',
      headline,
      deepReading,
      flowSteps,
      relevantKeywords,
      selfQuestion
    };
  }

  if (ctx.spread === 'three') {
    result.interaction = asText(rawObj.interaction || rawObj.overall || rawObj.synthesis || '', 1000);
    result.cardRoles = normalizeRoles(rawObj.cardRoles || rawObj.card_roles || rawObj.roles, ctx.cards);
  }
  result.mode = ctx.mode;
  result.spread = ctx.spread;
  return result;
}

module.exports = {
  TOPICS,
  SUBTOPICS,
  LITERAL_RE,
  ALLOW_CONTEXT_RE,
  STEP_TITLES,
  ValidationError,
  scrubLiteral,
  questionAllowsLiteral,
  cleanCore,
  sanitizeKeywords,
  normalizeRequest,
  buildSchema,
  buildPrompt,
  parseAIJson,
  normalizeAIResult
};
