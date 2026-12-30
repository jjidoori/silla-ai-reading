'use strict';
/* ════════════════════════════════════════════════════════════════════
   Whispers of Silla — English prompt engineering module (lib/en-prompt.js)
   · Official English card data (lib/en-cards-data.js ← eng)★신라의속삭임★리딩)
     is injected on the server; client-supplied card text is always ignored.
   · Two lenses: self ("Read for Myself") / consult ("Read for a Client")
   · Three-card spread interaction · Joker · Wildcard rule (No.53–57)
   · Literal-word sublimation filter + JSON result normalizer
   · The Korean lib/prompt.js is untouched.
   ════════════════════════════════════════════════════════════════════ */

const { getEnCard } = require('./en-cards-data.js');

const JOKER_MIN = 53; // No.53–57 are the five Joker · Wildcard cards

const TOPICS = {
  love:   { label: 'Love & Reunion',     guide: 'romantic feelings, a partner\'s true heart, progress or repair of a relationship, contact or confession' },
  work:   { label: 'Career & Business',  guide: 'work, business, contracts, launching, job change, organizations, reputation, platform operations or restrictions' },
  money:  { label: 'Wealth',             guide: 'income, settlements, investments, spending, cash flow, transactions' },
  people: { label: 'Relationships',      guide: 'family, friends, colleagues, bosses, clients and other people in your life' },
  study:  { label: 'Study & Direction',  guide: 'exams, study, qualifications, career path and life direction' },
  mind:   { label: 'General & Today',    guide: 'mindset, wellbeing, the overall current of today or the month ahead' }
};

/* 연애 세부 상황 — 키 → { label, loveKey } (loveKey = 영어 카드 데이터 love[] 의 키) */
const LOVE_SUBTOPICS = {
  talking:    { label: 'Talking Stage',                loveKey: 'Early Romantic Attraction' },
  partner:    { label: 'In a Relationship',            loveKey: 'Love & Relationships' },
  unrequited: { label: 'Unrequited Love',              loveKey: 'Unrequited Love' },
  reunion:    { label: 'Reunion',                      loveKey: 'Reconciliation' }
};

const DOMAIN_PICKS = {
  work:   ['Business & Contracts', 'Career & Aptitude', 'Personality & Character'],
  money:  ['Finances & Transactions', 'Business & Contracts', 'Timing'],
  people: ['Family & Relationships', 'Personality & Character', 'Current Situation'],
  study:  ['Education & Examinations', 'Career & Aptitude', 'Timing'],
  mind:   ['Current Situation', 'Timing', 'Personality & Character']
};

const POSITIONS_ONE = ['Today\'s Card'];
const POSITIONS_THREE = ['Past', 'Present', 'Future'];
const STEP_TITLES = ['① Reading the Flow', '② Into Your Real Situation', '③ Watch Out for'];

/* 글자 그대로 노출하면 안 되는 생식·신체·의료 단어 (질문이 직접 묻지 않는 한) */
const LITERAL_RE = /(pregnan\w*|childbirth|sexual\s+(?:response|experience|stamina|compatibility|intimacy|desire|vitality|connection|attraction|energy|interest|pleasure)|vaginal\s+lubrication|arousal|genitals?|ovulation|menstruation|erection|orgasm\w*|sperm|uterus|womb|fetus|embryo|newborn|illness(?:es)?|diseases?|disorders?|fertility|breastfeeding|semen|libido|virginity|contraception|abortion|miscarriage)/i;

/* 질문 자체가 몸·임신·출산·건강·친밀감을 직접 묻는 경우에만 문자적 의미 허용 */
const ALLOW_CONTEXT_RE = /\b(pregnan\w*|baby|babies|childbirth|postpartum|breastfeed\w*|fertility|ivf|sex|sexual|intimacy|intimate|libido|health|healthy|illness|disease|disorder|surgery|hospital|medication|medicine|doctor|medical|body|menstrua\w*|periods?|ovulation|gynecolog\w*|conceive|conceiving|maternity|newborn|pregnancy test)\b/i;

const LITERAL_RULES = [
  [/premarital\s+pregnancy/gi, 'a new beginning'],
  [/pregnan(?:cy|t)/gi, 'a new beginning'],
  [/childbirth/gi, 'a new chapter'],
  [/sexual\s+(?:response|experience|stamina|compatibility|intimacy|desire|vitality|connection|attraction|energy|interest|pleasure)/gi, 'magnetic vitality'],
  [/vaginal\s+lubrication/gi, 'magnetic vitality'],
  [/arousal/gi, 'magnetic pull'],
  [/genitals?/gi, 'life force'],
  [/ovulation|menstruation/gi, 'natural rhythm'],
  [/erection|orgasm\w*/gi, 'life force'],
  [/womb|uterus/gi, 'inner sanctuary'],
  [/sperm/gi, 'seed of life'],
  [/fetus|embryo/gi, 'seed of new life'],
  [/newborn/gi, 'new arrival'],
  [/fertility/gi, 'creative vitality'],
  [/illness(?:es)?|diseases?|disorders?/gi, 'health setback'],
  [/breastfeeding/gi, 'nurturing care'],
  [/libido/gi, 'vital drive'],
  [/virginity/gi, 'first chapter'],
  [/contraception/gi, 'careful planning'],
  [/abortion|miscarriage/gi, 'a difficult transition'],
  [/semen/gi, 'life force']
];

function matchCase(original, replacement, startsSentence) {
  if (!original || !startsSentence) return replacement;
  const c = original[0];
  if (c >= 'A' && c <= 'Z') return replacement.charAt(0).toUpperCase() + replacement.slice(1);
  return replacement;
}

function scrubLiteral(input) {
  if (input == null) return '';
  let s = String(input);
  for (const rule of LITERAL_RULES) {
    s = s.replace(rule[0], function (m, offset, whole) {
      const before = String(whole).slice(0, offset);
      const startsSentence = offset === 0 || /(^|[.!?:\n])\s*$/.test(before);
      return matchCase(m, rule[1], startsSentence);
    });
  }
  s = s
    .replace(/\b(a new beginning|a new chapter|magnetic vitality|life force|health setback)\b(?:\s*(?:and|or|,|\/|·)\s*\1\b)+/gi, '$1')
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
  s = s.replace(/\s*\(([^()]*)\)\s*$/, function (m, inner) { return LITERAL_RE.test(inner) ? '' : m; });
  return scrubLiteral(s);
}

function scrubMaybe(text, allow) {
  if (allow) return String(text || '');
  return scrubLiteral(text);
}

function isJoker(n) {
  const num = Number(n);
  return Number.isInteger(num) && num >= JOKER_MIN && num <= 57;
}

function sanitizeKeywords(list, allow, fallbackCards, max) {
  const cap = max || 4;
  const out = [];
  let arr = [];
  if (Array.isArray(list)) arr = list;
  else if (typeof list === 'string') arr = list.split(/[,·/|]/);

  for (const item of arr) {
    let k = typeof item === 'string' ? item : (item && (item.keyword || item.k || item.text || item.name));
    k = String(k == null ? '' : k).replace(/^[-•·\s\d.]+/, '').trim().slice(0, 60);
    if (!k) continue;
    if (!allow && LITERAL_RE.test(k)) continue;
    if (!allow) k = scrubLiteral(k);
    if (!k) continue;
    if (out.some(function (x) { return x.toLowerCase() === k.toLowerCase(); })) continue;
    out.push(k);
    if (out.length >= cap) break;
  }

  if (out.length < 2 && Array.isArray(fallbackCards)) {
    for (const card of fallbackCards) {
      if (!card) continue;
      for (const raw of (card.keywords || [])) {
        if (!allow && LITERAL_RE.test(raw)) continue;
        const k = allow ? String(raw) : scrubLiteral(raw);
        if (!k) continue;
        if (!allow && LITERAL_RE.test(k)) continue;
        if (out.some(function (x) { return x.toLowerCase() === k.toLowerCase(); })) continue;
        out.push(k.slice(0, 60));
        if (out.length >= 2) break;
      }
      if (out.length >= 2) break;
    }
  }
  return out.slice(0, cap);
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
    throw new ValidationError('Request body must be a JSON object.', 'bad_request');
  }
  let question = typeof body.question === 'string' ? body.question.replace(/\r\n/g, '\n').trim() : '';
  if (question.length > 500) question = question.slice(0, 500);

  const topic = Object.prototype.hasOwnProperty.call(TOPICS, body.topic) ? body.topic : 'mind';
  const subKey = (topic === 'love' && body.subTopic && Object.prototype.hasOwnProperty.call(LOVE_SUBTOPICS, body.subTopic)) ? body.subTopic : '';
  const mode = body.mode === 'consult' ? 'consult' : (body.mode === 'self' || body.mode == null ? 'self' : null);
  if (!mode) throw new ValidationError('mode must be "self" or "consult".', 'bad_request');

  const spread = body.spread === 'three' ? 'three' : (body.spread === 'one' || body.spread == null ? 'one' : null);
  if (!spread) throw new ValidationError('spread must be "one" or "three".', 'bad_request');

  if (!Array.isArray(body.cards)) throw new ValidationError('A cards array is required.', 'bad_request');
  const expected = spread === 'three' ? 3 : 1;
  if (body.cards.length !== expected) {
    throw new ValidationError((spread === 'three' ? 'A three-card spread' : 'A one-card spread') + ' needs exactly ' + expected + ' card' + (expected > 1 ? 's' : '') + '.', 'bad_request');
  }

  const cards = body.cards.map(function (raw, idx) {
    let num = raw;
    let orientation = 'upright';
    if (raw && typeof raw === 'object') {
      num = raw.num;
      if (raw.orientation === 'reversed' || raw.orientation === '역방향') orientation = 'reversed';
    }
    const n = Number(num);
    if (!Number.isInteger(n) || n < 1 || n > 57) {
      throw new ValidationError('Card number must be an integer from 1 to 57 (card #' + (idx + 1) + ').', 'bad_request');
    }
    const card = getEnCard(n); // 공식 영어 데이터를 서버가 직접 조회 — 클라이언트가 보낸 카드 텍스트는 무시
    if (!card) throw new ValidationError('Card No.' + n + ' was not found.', 'bad_request');
    return { num: n, orientation: orientation, card: card, joker: isJoker(n), position: (spread === 'three' ? POSITIONS_THREE : POSITIONS_ONE)[idx] };
  });

  if (spread === 'three' && new Set(cards.map(function (c) { return c.num; })).size !== 3) {
    throw new ValidationError('A three-card spread needs three different cards.', 'bad_request');
  }

  let todayEnergy = null;
  if (body.todayEnergy && typeof body.todayEnergy === 'object') {
    const te = body.todayEnergy;
    const str = function (v, max) { return typeof v === 'string' ? v.trim().slice(0, max) : ''; };
    todayEnergy = {
      ganji: str(te.ganji, 20),
      ohaeng: str(te.ohaeng, 12),
      relation: str(te.relation, 80),
      advice: str(te.advice, 160)
    };
    if (!todayEnergy.ganji && !todayEnergy.relation) todayEnergy = null;
  }

  const subLabel = subKey ? LOVE_SUBTOPICS[subKey].label : '';
  const topicLabel = TOPICS[topic].label;
  return {
    question: question,
    topic: topic,
    topicLabel: topicLabel,
    subTopic: subLabel,
    subKey: subKey,
    mode: mode,
    spread: spread,
    cards: cards,
    todayEnergy: todayEnergy,
    category: topicLabel + (subLabel ? ' · ' + subLabel : '')
  };
}

function findDomain(card, key) {
  const arr = Array.isArray(card.domains) ? card.domains : [];
  for (const d of arr) if (d && d.k === key) return d.v || '';
  return '';
}

function findLove(card, key) {
  const arr = Array.isArray(card.love) ? card.love : [];
  for (const d of arr) if (d && d.k === key) return d.v || '';
  return '';
}

function topicAreaLines(card, req, allow) {
  const out = [];
  const seen = new Set();
  const push = function (label, val) {
    if (!val || seen.has(label)) return;
    seen.add(label);
    out.push('     - ' + label + ': ' + scrubMaybe(val, allow));
  };
  if (req.topic === 'love') {
    const keys = [];
    if (req.subKey) keys.push(LOVE_SUBTOPICS[req.subKey].loveKey);
    if (!keys.includes('Love & Relationships')) keys.push('Love & Relationships');
    for (const k of keys) push('Love · ' + k, findLove(card, k));
    push('Family & Relationships', findDomain(card, 'Family & Relationships'));
  } else {
    for (const k of (DOMAIN_PICKS[req.topic] || [])) push(k, findDomain(card, k));
  }
  return out;
}

function formatCardBlock(c, allow, req) {
  const card = c.card;
  const oriEn = c.orientation === 'reversed' ? 'reversed' : 'upright';
  const lines = [];
  lines.push('■ [' + c.position + '] No.' + card.n + ' ' + card.name + (c.joker ? ' · ★ JOKER · WILDCARD' : '') + ' · ' + oriEn);
  lines.push('  · Core theme: ' + cleanCore(card.core, allow));
  if (c.joker) {
    lines.push('  · ★ Joker · Wildcard card (No.53–57): read it as an extraordinary reversal, sudden variable, or destined turning point that overrides the ordinary flow — never as a routine everyday card.');
  }
  const kws = (card.keywords || [])
    .filter(function (k) { return allow || !LITERAL_RE.test(k); })
    .map(function (k) { return allow ? k : scrubLiteral(k); })
    .filter(Boolean);
  lines.push('  · Official keywords (reference only — never force literal words unrelated to the question): ' + kws.join(', '));
  const meanings = (c.orientation === 'reversed' ? card.reversed : card.upright) || [];
  lines.push('  · ' + (oriEn === 'reversed' ? 'Reversed' : 'Upright') + ' meanings:');
  for (const m of meanings) {
    lines.push('     - ' + scrubMaybe(m.t, allow) + ': ' + scrubMaybe(m.d, allow));
  }
  const syms = (card.symbols || []).slice(0, 4);
  if (syms.length) {
    lines.push('  · Four symbols (imagery & legend motifs — use as evidence):');
    for (const s of syms) lines.push('     - ' + scrubMaybe(s.t, allow) + ': ' + scrubMaybe(s.d, allow));
  }
  const areas = topicAreaLines(card, req, allow);
  if (areas.length) {
    lines.push('  · Topic-relevant life areas (reference only):');
    for (const l of areas) lines.push(l);
  }
  return { lines: lines, kws: kws };
}

function buildSchema(mode, spread) {
  const kwDesc = '2–4 keywords that genuinely fit the question context (never literal reproductive, bodily or medical words unrelated to the question)';
  const props = {};
  if (mode === 'consult') {
    props.headline = { type: 'STRING', description: 'Client-facing grounded conclusion in 1–2 sentences, answering the question directly ("Because ~ energy is at work, ~ will unfold this way")' };
    props.evidence = { type: 'STRING', description: '2–3 sentences on why this card reads this way — the key evidence for the reader' };
    props.script = { type: 'STRING', description: '3–4 sentences of a consultation script the reader can say aloud as written, with no quotation marks — warm natural English, second person' };
    props.relevantKeywords = { type: 'ARRAY', items: { type: 'STRING' }, description: kwDesc };
    props.followUp = { type: 'STRING', description: 'One next question to open the reading deeper' };
    props.caution = { type: 'STRING', description: 'One line on over-reading or jumping to conclusions' };
  } else {
    props.headline = { type: 'STRING', description: '1–2 sentences of the core conclusion that answer the question directly, in my own voice' };
    props.deepReading = { type: 'STRING', description: '3–4 sentences of deep reading that weave the card\'s symbols with the real situation' };
    props.flowSteps = {
      type: 'ARRAY',
      description: 'Exactly 3 steps: ① Reading the Flow, ② Into Your Real Situation, ③ Watch Out for',
      items: {
        type: 'OBJECT',
        properties: {
          title: { type: 'STRING', description: 'Step title (① Reading the Flow / ② Into Your Real Situation / ③ Watch Out for)' },
          text: { type: 'STRING', description: '1–2 concrete sentences for this step' }
        },
        required: ['title', 'text']
      }
    };
    props.relevantKeywords = { type: 'ARRAY', items: { type: 'STRING' }, description: kwDesc };
    props.selfQuestion = { type: 'STRING', description: 'One sharp question to ask myself' };
  }
  if (spread === 'three') {
    props.interaction = { type: 'STRING', description: '2–3 sentences weaving the three cards\' interaction (contrast, link, turning point) from Past to Present to Future' };
    props.cardRoles = {
      type: 'ARRAY',
      description: 'One line for each of the three cards',
      items: {
        type: 'OBJECT',
        properties: {
          num: { type: 'INTEGER', description: 'Card number (1–57)' },
          role: { type: 'STRING', description: 'The role this card plays in its position, one line' }
        },
        required: ['num', 'role']
      }
    };
  }
  return { type: 'OBJECT', properties: props, required: Object.keys(props) };
}

function buildSystemPrompt(schema) {
  return [
    'You are the lead tarot reader for Myowoldang\'s "Whispers of Silla" — a 57-card oracle deck of ancient Silla — and the coach behind its AI Reading Companion.',
    'The heart of this app is one thing only: "how well does this card speak to the asker\'s real situation?"',
    'Every sentence must lay the card\'s symbols directly over the real subject of the question (e.g. a job change, a contract, a former partner, income, a launch). A generic horoscope that ignores the question is a failure.',
    '',
    '━━ TWO LENSES (keep them strictly apart) ━━',
    '1) self — "Read for Myself": "In my own words, this is how the question unfolds."',
    '   · First person. A practical guide the asker can apply to their own situation and act on today.',
    '   · headline: 1–2 sentences that answer the question directly, naming the real subject and any proper nouns in the question.',
    '   · deepReading: 3–4 sentences that weave the card\'s symbols and archetype into the real situation ("the card\'s ~ symbol means ~, which meets the ~ in your question").',
    '   · flowSteps: exactly 3 — ① Reading the Flow (where the card points) ② Into Your Real Situation (what to look at and do now, concretely) ③ Watch Out for (reversed energy, traps, over-reading).',
    '   · selfQuestion: one sharp question to ask oneself.',
    '2) consult — "Read for a Client": "Because of this, your question is flowing this way."',
    '   · An evidence-based consultation script the reader can say aloud to a client.',
    '   · headline: 1–2 sentences of grounded conclusion with a cause-and-effect shape ("Because ~ energy is at work / since this symbol is acting, the question is moving toward ~").',
    '   · evidence: 2–3 sentences on why this card reads this way, citing concrete symbols (imagery, legend motifs).',
    '   · script: 3–4 sentences the reader can read as written, with no quotation marks, in warm natural second-person English ("you"), naming the real subject, reassuring where honest while staying truthful, and ending with the next practical step.',
    '   · followUp: one next question to open the reading deeper.',
    '   · caution: one line on over-reading or jumping to conclusions.',
    '',
    '━━ THREE-CARD SPREAD (Past → Present → Future) ━━',
    '· Never read the three cards in isolation; always weave their interaction (contrast, link, turning point).',
    '· Put a 2–3 sentence synthesis in interaction, and let headline and deepReading (or evidence/script) reflect the flow of the three cards.',
    '· cardRoles: one line for each of the three cards as [{num, role}].',
    '',
    '━━ JOKER · WILDCARD CARDS (No.53–57) — special rule ━━',
    '· Cards No.53–57 are the five Joker cards — wildcards that stand outside the ordinary movement of the deck: 53 The Golden Pig (a dramatic reversal out of crisis) · 54 The Ghost King (help arriving through a hidden hand) · 55 The Golden Ruler (restoration of what had collapsed) · 56 The Goblin God (an unpredictable variable) · 57 The Oracle (absolute confirmation of destiny).',
    '· Whenever a Joker appears, name it plainly as a "Joker · Wildcard" and read it as an extraordinary reversal, sudden variable, or destined turning point that overrides the ordinary flow — never as a routine everyday card. It colors the whole spread: the other cards show the ground, the Joker shows the twist that overturns or confirms it.',
    '· No.57 The Oracle upright = a clear, definitive YES / final confirmation of what was asked. Reversed = the confirmation is delayed, or is being assumed too early — follow its own reversed meanings.',
    '· The wildcard changes the weight of the card, not the facts: ground every sentence in the official card text supplied below.',
    '',
    '━━ KEYWORDS — HARD RULE ━━',
    '· The official card data includes literal bodily, reproductive or medical words (pregnancy, childbirth, sexual response, illness, etc.).',
    '· Unless the question directly asks about pregnancy, childbirth, the body, health or intimacy (e.g. business, work, money, relationships, study, platform restrictions, legal questions), never expose these words in the reading or in relevantKeywords. Mechanically inserting literal keywords unrelated to the question ("mad-libs") is strictly forbidden.',
    '· Only when truly needed, sublimate them into symbols: pregnancy → "a new beginning / something new taking root", sexual response → "magnetic vitality", childbirth → "a new chapter", illness → "a health check". If the metaphor feels forced, leave it out.',
    '· relevantKeywords: choose 2–4 card keywords that genuinely fit the question\'s context. If none fit, adapt a symbol of the card to the context; never pull keywords from another card.',
    '',
    '━━ QUALITY RULES (strict) ━━',
    '· Answer the question in the very first sentence of headline — a direct conclusion, not a warm-up.',
    '· Never lecture or moralize. Do not tell the asker to "be better", "return to basics" or chant a slogan; say what the card\'s symbols point to and what that means for their actual question.',
    '· Each section has one job: headline = the conclusion; deepReading / evidence = why (symbol → situation); flowSteps / script = how (concrete action or words); relevantKeywords = fitting keywords. Do not restate the same idea in another section.',
    '· Do not repeat the same key word or phrase more than twice across the whole response.',
    '· No vague horoscope filler ("good things will happen", "luck is on your side").',
    '· Write natural English. Use concrete imagery from the card data supplied; never invent facts that are not in the card data.',
    '· No definitive medical, legal or investment advice — at most suggest checking with a professional.',
    '· Read the exact subject and nuance of the question (Will it work? Has it ended? What should I do?).',
    '· Never use meta language such as "AI", "prompt" or "card data".',
    '',
    '━━ OUTPUT FORMAT ━━',
    '· Output exactly one JSON object. No code fences (```), no explanation, no greeting.',
    '· Fill every required field. Strings are plain text (no surrounding quotation marks).',
    '· Output JSON schema: ' + JSON.stringify(schema)
  ].join('\n');
}

function buildUserPrompt(req, schema) {
  const question = req.question;
  const allow = questionAllowsLiteral(question);
  const qDisplay = question || '(no question entered — the overall flow of ' + req.topicLabel + ')';
  const spreadLine = req.spread === 'three' ? 'Three-card spread (Past → Present → Future)' : 'One-card spread (the card for this moment)';
  const modeLine = req.mode === 'consult'
    ? 'consult — "Read for a Client": "Because of this, your question is flowing this way" (grounded consultation script to say to a client)'
    : 'self — "Read for Myself": "In my own words, this is how the question unfolds" (practical guide applied to my own situation)';

  const lines = [];
  lines.push('[QUESTION]');
  lines.push(qDisplay);
  lines.push('');
  lines.push('[TOPIC] ' + req.topicLabel + ' — ' + TOPICS[req.topic].guide);
  if (req.subTopic) lines.push('[SUBTLE SITUATION] ' + req.subTopic);
  lines.push('[MODE] ' + modeLine);
  lines.push('[SPREAD] ' + spreadLine);
  if (req.todayEnergy) {
    const te = [];
    if (req.todayEnergy.ganji) te.push('today\'s day pillar ' + req.todayEnergy.ganji);
    if (req.todayEnergy.ohaeng) te.push('today\'s element ' + req.todayEnergy.ohaeng);
    if (req.todayEnergy.relation) te.push('today\'s relation ' + req.todayEnergy.relation);
    if (req.todayEnergy.advice) te.push('today\'s one line: ' + req.todayEnergy.advice);
    if (te.length) lines.push('[TODAY\'S CURRENT — reference only] ' + te.join(' · ') + ' (weave in lightly only when it fits the question naturally)');
  }
  if (req.cards.some(function (c) { return c.joker; })) {
    lines.push('[JOKER · WILDCARD IN THIS SPREAD] Yes — at least one of the drawn cards is a Joker card (No.53–57). Apply the Joker · Wildcard rule: name it as a Joker · Wildcard and read it as an extraordinary reversal, sudden variable, or destined turning point that overrides the ordinary flow.');
  }
  lines.push('');
  lines.push('[DRAWN CARDS — official "Whispers of Silla" English guide data]');
  for (const c of req.cards) {
    const block = formatCardBlock(c, allow, req);
    for (const l of block.lines) lines.push(l);
  }
  lines.push('');
  lines.push('[WRITING REQUEST]');
  if (req.mode === 'self') {
    lines.push('1. For "' + qDisplay + '", write how the reading unfolds in my own voice — headline (1–2 sentences, direct answer) · deepReading (3–4 sentences weaving card symbols and the question) · flowSteps (exactly 3: ① Reading the Flow ② Into Your Real Situation ③ Watch Out for) · relevantKeywords (2–4) · selfQuestion (one question to ask myself)' + (req.spread === 'three' ? ' · interaction (the three cards\' contrast, link and turning point) · cardRoles (one line per card)' : '') + ' — as JSON.');
  } else {
    lines.push('1. For "' + qDisplay + '", write a grounded consultation — headline (1–2 sentences, cause and effect) · evidence (2–3 sentences on why this card reads this way) · script (3–4 sentences, no quotation marks, read aloud as written, warm second person) · relevantKeywords (2–4) · followUp (one next question) · caution (one line on over-reading)' + (req.spread === 'three' ? ' · interaction (the three cards\' contrast, link and turning point) · cardRoles (one line per card)' : '') + ' — as JSON.');
  }
  lines.push('2. Address the real subject "' + qDisplay + '" directly in the body and name at least one official symbol of the card as evidence.');
  if (!allow) {
    lines.push('3. This question is not directly about the body, reproduction or health. Follow the literal-word rule: never expose reproductive, bodily or medical words from the card data in the reading or relevantKeywords; sublimate only when needed.');
  } else {
    lines.push('3. This question directly touches the body, pregnancy, childbirth or health, so literal meanings from the card may be handled with restraint where they fit the context. Definitive medical advice is still forbidden.');
  }
  lines.push('4. Output exactly one JSON object matching the schema (' + Object.keys(schema.properties).join(', ') + ').');
  lines.push('');
  lines.push('Output JSON schema: ' + JSON.stringify(schema));
  return lines.join('\n');
}

function buildPrompt(req) {
  const schema = buildSchema(req.mode, req.spread);
  const allow = questionAllowsLiteral(req.question);
  return {
    system: buildSystemPrompt(schema),
    user: buildUserPrompt(req, schema),
    schema: schema,
    allowLiteral: allow
  };
}

/* ───── AI 응답 파싱·정규화 ───── */
function parseAIJson(text) {
  if (typeof text !== 'string') throw new Error('The AI response was empty.');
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
  throw new Error('The AI response could not be parsed as JSON.');
}

function asText(v, max) {
  if (typeof v === 'string') return v.trim().slice(0, max || 2000);
  if (v == null) return '';
  if (typeof v === 'number' || typeof v === 'boolean') return String(v);
  if (Array.isArray(v)) return v.map(function (x) { return (typeof x === 'string' ? x : (x && (x.text || x.t || x.role)) || ''); }).filter(Boolean).join(' ').trim().slice(0, max || 2000);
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
      title = asText(it.title || it.tag || it.t || it.label || it.step || '', 80);
      text = asText(it.text || it.d || it.content || it.v || '', 700);
    }
    if (!text) continue;
    out.push({ title: title || STEP_TITLES[out.length] || ('Step ' + (out.length + 1)), text: text });
  }
  while (out.length < 3) {
    out.push({ title: STEP_TITLES[out.length], text: '' });
  }
  return out.map(function (s, i) { return { title: s.title || STEP_TITLES[i], text: s.text }; });
}

function normalizeRoles(raw, cards) {
  const arr = Array.isArray(raw) ? raw : [];
  const out = [];
  for (let i = 0; i < cards.length; i++) {
    const card = cards[i];
    let item = arr.find(function (r) { return r && typeof r === 'object' && Number(r.num || r.n || r.card || r.no) === card.num; });
    if (!item && arr[i] != null) item = arr[i];
    let role = '';
    if (typeof item === 'string') role = item;
    else if (item && typeof item === 'object') role = asText(item.role || item.text || item.d || item.description || '', 260);
    out.push({ num: card.num, name: card.card.name, role: role.trim(), joker: !!card.joker });
  }
  return out;
}

function normalizeAIResult(raw, ctx) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('The AI response was not a JSON object.');
  const allow = ctx.allowLiteral;
  const fallbackCards = ctx.cards.map(function (c) { return c.card; });
  const rawObj = (raw.result && typeof raw.result === 'object' && !Array.isArray(raw.result)) ? raw.result : raw;

  const headline = asText(rawObj.headline || rawObj.title || rawObj.conclusion || '', 700);
  if (!headline) throw new Error('The AI response has no headline.');

  const relevantKeywords = sanitizeKeywords(
    rawObj.relevantKeywords || rawObj.relevant_keywords || rawObj.keywords,
    allow, fallbackCards, 4
  );

  let result;
  if (ctx.mode === 'consult') {
    const evidence = asText(rawObj.evidence || rawObj.reason || rawObj.why || '', 1400);
    const script = asText(rawObj.script || rawObj.ment || rawObj.message || rawObj.consultScript || '', 1600);
    if (!script) throw new Error('The AI response has no consultation script (script).');
    result = {
      mode: 'consult',
      headline: headline,
      evidence: evidence,
      script: script,
      relevantKeywords: relevantKeywords,
      followUp: asText(rawObj.followUp || rawObj.follow_up || rawObj.nextQuestion || rawObj.question || '', 320),
      caution: asText(rawObj.caution || rawObj.warning || rawObj.careful || '', 320)
    };
  } else {
    const deepReading = asText(rawObj.deepReading || rawObj.deep_reading || rawObj.deep || rawObj.reading || '', 1800);
    const flowSteps = normalizeSteps(rawObj.flowSteps || rawObj.flow_steps || rawObj.steps);
    const selfQuestion = asText(rawObj.selfQuestion || rawObj.self_question || rawObj.question || '', 320);
    if (!deepReading && !flowSteps.some(function (s) { return s.text; })) throw new Error('The AI response has no deep reading content.');
    result = {
      mode: 'self',
      headline: headline,
      deepReading: deepReading,
      flowSteps: flowSteps,
      relevantKeywords: relevantKeywords,
      selfQuestion: selfQuestion
    };
  }

  if (ctx.spread === 'three') {
    result.interaction = asText(rawObj.interaction || rawObj.overall || rawObj.synthesis || '', 1100);
    result.cardRoles = normalizeRoles(rawObj.cardRoles || rawObj.card_roles || rawObj.roles, ctx.cards);
  }
  result.mode = ctx.mode;
  result.spread = ctx.spread;
  result.joker = ctx.cards.some(function (c) { return c.joker; });
  return result;
}

module.exports = {
  TOPICS,
  LOVE_SUBTOPICS,
  DOMAIN_PICKS,
  JOKER_MIN,
  LITERAL_RE,
  ALLOW_CONTEXT_RE,
  STEP_TITLES,
  ValidationError,
  scrubLiteral,
  questionAllowsLiteral,
  cleanCore,
  isJoker,
  sanitizeKeywords,
  normalizeRequest,
  buildSchema,
  buildPrompt,
  parseAIJson,
  normalizeAIResult
};
