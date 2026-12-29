/* ════════════════════════════════════════════════════════════════════
   『신라의 속삭임 · AI 실전 리딩 치트키』 프론트엔드 (zero-build, vanilla JS)
   · 4탭: 오늘의 오행 · 리딩(AI 실시간 심화) · 도감(57장) · 기록
   · 카드 그림: 원본 그대로 object-fit: contain (자르기·변형 없음)
   · 14번 화랑 전용 비율 1612/2836, 기본 1653/2836, 조커 53–57 전용 뒷면 back2
   ════════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';

  /* ───── 데이터 ───── */
  var CARDS = window.SINRA_CARDS || [];
  var MODES = window.SINRA_MODES || {};
  var byN = {};
  CARDS.forEach(function (c) { byN[c.n] = c; });

  var TODAY = (function () { var d = new Date(); return { y: d.getFullYear(), m: d.getMonth() + 1, d: d.getDate(), w: d.getDay() }; })();
  var TK = TODAY.y * 10000 + TODAY.m * 100 + TODAY.d;
  var WEEK = ['일', '월', '화', '수', '목', '금', '토'];

  var TOPICS = [
    { id: '연애', label: '연애' },
    { id: '직업 / 적성', label: '직업 / 적성' },
    { id: '사업 / 계약', label: '사업 / 계약' },
    { id: '금전 / 거래', label: '금전 / 거래' },
    { id: '학업 / 합격', label: '학업 / 합격' },
    { id: '가족 / 대인', label: '가족 / 대인' },
    { id: '건강운', label: '건강운' },
    { id: '이사 / 주거 / 여행', label: '이사 / 주거 / 여행' },
    { id: '소송 / 법률', label: '소송 / 법률' },
    { id: '시기 / 타이밍', label: '시기 / 타이밍' },
    { id: '상황 / 이미지', label: '상황 / 이미지' },
    { id: '특징 / 성격', label: '특징 / 성격' }
  ];
  var SUBTOPICS = [
    { id: '연애', label: '연애' },
    { id: '썸', label: '썸' },
    { id: '짝사랑', label: '짝사랑' },
    { id: '재회', label: '재회' }
  ];
  var EXAMPLES = [
    { topic: '직업 / 적성', q: '이직을 준비해도 괜찮을까요?' },
    { topic: '금전 / 거래', q: '이번 달 수입 흐름이 괜찮을까요?' },
    { topic: '연애', q: '그 사람과 다시 이어질 수 있을까요?' },
    { topic: '사업 / 계약', q: '새 아이디어를 지금 밀어도 될까요?' },
    { topic: '상황 / 이미지', q: '이번 주에 조심해야 할 흐름이 있을까요?' }
  ];
  var POS1 = ['오늘의 카드'];
  var POS3 = ['과거', '현재', '미래'];
  var GROUPS = [
    { id: 'all', label: '전체 57장' },
    { id: 'g1', label: '1–12 시작', title: '천년의 시작 · 왕권', sub: '1–12 · 탄생과 왕권의 자리', from: 1, to: 12 },
    { id: 'g2', label: '13–21 풍류', title: '화랑과 풍류', sub: '13–21 · 화랑과 궁궐의 문화', from: 13, to: 21 },
    { id: 'g3', label: '22–30 예술', title: '예술과 수호', sub: '22–30 · 예술과 수호의 기운', from: 22, to: 30 },
    { id: 'g4', label: '31–42 전설', title: '전설과 불교', sub: '31–42 · 바다·전설·불교', from: 31, to: 42 },
    { id: 'g5', label: '43–52 신앙', title: '성지와 기도', sub: '43–52 · 성지와 기도', from: 43, to: 52 },
    { id: 'g6', label: '53–57 조커', title: '조커 · 신령 카드', sub: '53–57 · 전용 뒷면(back2)', from: 53, to: 57 }
  ];

  /* ───── 공통 도우미 ───── */
  function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* ignore */ } }
  function lsDel(k) { try { localStorage.removeItem(k); } catch (e) { /* ignore */ } }
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function imgSrc(n) { return '/cards/' + pad2(n) + '.webp'; }
  function backSrc(n) { return n >= 53 ? '/cards/back2.webp' : '/cards/back.webp'; }
  function isNarrow(n) { return n === 14; }
  function cardName(n) { return byN[n] ? byN[n].name : ('No.' + n); }
  function shortCore(core) { return String(core || '').replace(/\s*\([^()]*\)\s*$/, '').trim(); }
  function firstSentence(t) {
    var s = String(t || '').replace(/\n/g, ' ').trim();
    var m = s.match(/^(.+?[.!?])(\s|$)/);
    return m ? m[1] : s;
  }
  function shuffle(arr) {
    var a = arr.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }
  function hashStr(s) {
    var h = 2166136261 >>> 0;
    for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function fmtTime(ts) {
    var d = new Date(ts);
    return (d.getMonth() + 1) + '월 ' + d.getDate() + '일 (' + WEEK[d.getDay()] + ') ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  }
  function fmtShort(ts) {
    var d = new Date(ts);
    return (d.getMonth() + 1) + '.' + pad2(d.getDate()) + ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  }
  function topicLabel(id) { for (var i = 0; i < TOPICS.length; i++) if (TOPICS[i].id === id) return TOPICS[i].label; return '상황 / 이미지'; }
  function topicValid(id) { for (var i = 0; i < TOPICS.length; i++) if (TOPICS[i].id === id) return true; return false; }
  function spreadLabel(sp) { return sp === 'three' ? '쓰리카드' : '원카드'; }

  /* ───── 만세력: 양력 → 일진 60갑자 (2000-01-01 = 戊午) ───── */
  var STEMS = ['갑', '을', '병', '정', '무', '기', '경', '신', '임', '계'];
  var STEM_HANJA = ['甲', '乙', '丙', '丁', '戊', '己', '庚', '辛', '壬', '癸'];
  var BRANCHES = ['자', '축', '인', '묘', '진', '사', '오', '미', '신', '유', '술', '해'];
  var BRANCH_HANJA = ['子', '丑', '寅', '卯', '辰', '巳', '午', '未', '申', '酉', '戌', '亥'];
  var STEM_OHAENG = ['木', '木', '火', '火', '土', '土', '金', '金', '水', '水'];

  var OHAENG = {
    '木': { hanja: '木', name: '나무', color: '#8FD3B0', desc: '뻗어 오르는 나무의 기운. 목표가 분명하고 곧게 자라며, 부드러우면서도 꺾이지 않는 고집이 있어요. 새 일을 벌이고 키워내는 데 강합니다.' },
    '火': { hanja: '火', name: '불', color: '#F2A7AE', desc: '타오르는 불의 기운. 감정이 밝고 추진력이 세며, 사람 앞에 서고 알리는 데 능해요. 빠르게 타오르는 만큼 쉬어 가는 시간이 약이 됩니다.' },
    '土': { hanja: '土', name: '흙', color: '#E3C68E', desc: '품어 안는 흙의 기운. 묵묵히 자리를 지키며 주변을 안정시키고, 맡은 일을 끝까지 해냅니다. 가끔은 변화를 스스로 허락해 주세요.' },
    '金': { hanja: '金', name: '쇠', color: '#E6E1D3', desc: '단단한 쇠의 기운. 맺고 끊음이 분명하고 원칙이 있으며, 마무리와 완성에 탁월해요. 스스로에게 조금 덜 엄격해도 괜찮습니다.' },
    '水': { hanja: '水', name: '물', color: '#9CCBE6', desc: '흐르는 물의 기운. 흐름을 읽고 부드럽게 스며드는 재주가 있으며, 생각이 깊고 어디든 통합니다. 생각이 많아질 때는 한 줄로 적어 보세요.' }
  };
  var SANG = { '木': '火', '火': '土', '土': '金', '金': '水', '水': '木' };
  var GEUK = { '木': '土', '土': '水', '水': '火', '火': '金', '金': '木' };

  function jdn(y, m, d) {
    var a = Math.floor((14 - m) / 12);
    var yy = y + 4800 - a;
    var mm = m + 12 * a - 3;
    return d + Math.floor((153 * mm + 2) / 5) + 365 * yy + Math.floor(yy / 4) - Math.floor(yy / 100) + Math.floor(yy / 400) - 32045;
  }
  function ganjiIndex(y, m, d) {
    var n = (jdn(y, m, d) - 2451545 + 54) % 60;
    if (n < 0) n += 60;
    return n;
  }
  function ganjiOf(y, m, d) {
    var n = ganjiIndex(y, m, d);
    var s = n % 10, b = n % 12;
    return {
      idx: n,
      stem: STEMS[s], stemHanja: STEM_HANJA[s],
      branch: BRANCHES[b], branchHanja: BRANCH_HANJA[b],
      hanja: STEM_HANJA[s] + BRANCH_HANJA[b],
      kor: STEMS[s] + BRANCHES[b],
      ohaeng: STEM_OHAENG[s]
    };
  }
  function relation(me, todayOh) {
    if (me === todayOh) return { key: '비겁', name: '비겁 · 나와 같은 기운 (' + me + '→' + todayOh + ')', text: '오늘의 기운은 나와 같은 ' + todayOh + ' — 힘이 모이고 마음이 편한 날입니다. 내 페이스대로 밀고 나가기 좋아요.', advice: '오늘은 내 기운이 그대로 통하는 날이니 끌리는 쪽으로 한 걸음.' };
    if (SANG[me] === todayOh) return { key: '식상', name: '식상 · 내가 생하는 기운 (' + me + '→' + todayOh + ')', text: '내 ' + me + '의 기운이 오늘의 ' + todayOh + '로 뻗어 나가는 날 — 표현·창작·발표에 좋고 말과 글이 잘 풀립니다. 기운을 쓰는 날이니 무리한 약속은 하나만.', advice: '떠오른 생각은 미루지 말고 오늘 말로 꺼내 보세요.' };
    if (SANG[todayOh] === me) return { key: '인성', name: '인성 · 나를 생하는 기운 (' + todayOh + '→' + me + ')', text: '오늘의 ' + todayOh + '가 내 ' + me + '를 도와주는 날 — 윗사람이나 귀인의 도움, 뜻밖의 지원이 들어오기 쉬워요. 부탁할 일이 있다면 오늘이 기회.', advice: '혼자 안고 있지 말고 오늘은 한 번 부탁해 보세요.' };
    if (GEUK[me] === todayOh) return { key: '재성', name: '재성 · 내가 극하는 기운 (' + me + '→' + todayOh + ')', text: '내가 오늘의 ' + todayOh + '를 다스리는 날 — 노력한 만큼 결과를 손에 쥐는 날입니다. 결제·계약·정리처럼 미뤄 둔 실무를 끝내기 좋아요.', advice: '미뤄 둔 실무 하나를 오늘 안에 끝내면 손에 남는 것이 생깁니다.' };
    return { key: '관성', name: '관성 · 나를 극하는 기운 (' + todayOh + '→' + me + ')', text: '오늘의 ' + todayOh + '가 내 ' + me + '를 다스리는 날 — 규칙·마감·책임이 나를 부르기 쉬워요. 무리하지 말고 해야 할 일 하나만 골라 차분히.', advice: '오늘은 속도보다 순서입니다. 할 일 하나만 골라 차분히.' };
  }
  function sipsinFive(me, todayOh) {
    var gen = '', geuker = '';
    Object.keys(SANG).forEach(function (k) { if (SANG[k] === me) gen = k; });
    Object.keys(GEUK).forEach(function (k) { if (GEUK[k] === me) geuker = k; });
    var list = [
      { key: '비겁', plain: '나와 같은 기운', arrow: me + '→' + me, el: me },
      { key: '식상', plain: '내가 생하는 기운', arrow: me + '→' + SANG[me], el: SANG[me] },
      { key: '재성', plain: '내가 극하는 기운', arrow: me + '→' + GEUK[me], el: GEUK[me] },
      { key: '관성', plain: '나를 극하는 기운', arrow: geuker + '→' + me, el: geuker },
      { key: '인성', plain: '나를 생하는 기운', arrow: gen + '→' + me, el: gen }
    ];
    list.forEach(function (x) { x.active = (x.el === todayOh); });
    return list;
  }

  /* ───── 클라이언트 안전 필터 (서버 lib/prompt.js 와 동일 규칙, 미리보기·복사용) ───── */
  var LITERAL_RE = /(임신|출산|혼전임신|성적\s*반응|성적\s*이끌림|성적\s*에너지|애액|성감대|자궁|난자|정자|성기|발기|오르가즘|육체적\s*친밀감|생식력|첫경험|임테기|태아|신생아|질병|질환|배란|월경)/;
  var ALLOW_CONTEXT_RE = /(임신|출산|아기|태명|임테기|둘째|첫째|산후|육아|성\s*관계|섹스|잠자리|첫경험|생리|월경|배란|부인과|산부인과|난임|시험관|태교|건강|질환|질병|치료|병원|약\s*|복용|몸\s*상태|친밀감)/;

  function questionAllowsLiteral(q) { return ALLOW_CONTEXT_RE.test(String(q || '')); }
  function scrubLiteral(input) {
    if (input == null) return '';
    var s = String(input);
    return s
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
  }
  function scrubMaybe(t, allow) { return allow ? String(t || '') : scrubLiteral(t); }
  function cleanCoreClient(core, allow) {
    if (allow) return String(core || '');
    var s = String(core || '');
    s = s.replace(/\s*\(([^()]*)\)\s*$/, function (m, inner) { return LITERAL_RE.test(inner) ? '' : m; });
    return scrubLiteral(s);
  }
  function safeKeywords(list, allow, fallbackCards, max) {
    var out = [];
    var arr = Array.isArray(list) ? list : (typeof list === 'string' ? list.split(/[,·\/|]/) : []);
    for (var i = 0; i < arr.length; i++) {
      var item = arr[i];
      var k = typeof item === 'string' ? item : (item && (item.keyword || item.k || item.text || item.name));
      k = String(k == null ? '' : k).replace(/^[-•·\s\d.]+/, '').trim().slice(0, 40);
      if (!k) continue;
      if (!allow && LITERAL_RE.test(k)) continue;
      if (!allow) k = scrubLiteral(k);
      if (!k) continue;
      var dup = false;
      for (var j = 0; j < out.length; j++) if (out[j].toLowerCase() === k.toLowerCase()) dup = true;
      if (dup) continue;
      out.push(k);
      if (out.length >= max) break;
    }
    if (out.length < 2 && Array.isArray(fallbackCards)) {
      for (var a = 0; a < fallbackCards.length && out.length < 2; a++) {
        var kws = fallbackCards[a].keywords || [];
        for (var b = 0; b < kws.length && out.length < 2; b++) {
          var raw = kws[b];
          if (!allow && LITERAL_RE.test(raw)) continue;
          var kk = allow ? String(raw) : scrubLiteral(raw);
          if (!kk) continue;
          if (!allow && LITERAL_RE.test(kk)) continue;
          var dup2 = false;
          for (var c = 0; c < out.length; c++) if (out[c].toLowerCase() === kk.toLowerCase()) dup2 = true;
          if (!dup2) out.push(kk.slice(0, 40));
        }
      }
    }
    return out.slice(0, max);
  }

  /* ───── 상태 ───── */
  var savedBirth = (function () { try { return JSON.parse(lsGet('sri:birth') || 'null'); } catch (e) { return null; } })();
  var state = {
    tab: 'today',
    step: 'ask',
    topic: topicValid(lsGet('sri:topic')) ? lsGet('sri:topic') : '연애',
    subtopic: lsGet('sri:subtopic') || '',
    mode: lsGet('sri:mode') === 'consult' ? 'consult' : 'self',
    question: lsGet('sri:question') || '',
    spread: 'one',
    picks: [],
    fanCards: [],
    rec: null,
    loading: false,
    loadingMode: null,
    error: null,
    reqSeq: 0,
    birth: (savedBirth && typeof savedBirth === 'object') ? { y: savedBirth.y || 0, m: savedBirth.m || 0, d: savedBirth.d || 0 } : { y: 0, m: 0, d: 0 },
    todayNum: 0,
    todayFlipped: false,
    todayMode: 'self',
    deckSearch: '',
    deckGroup: 'all',
    deckBacks: false,
    sheetN: 0,
    sheetBack: false,
    ticker: null,
    tickIdx: 0
  };
  if (state.topic !== '연애') state.subtopic = '';

  /* ───── 구매자 입장 게이트 (이름 + 전화번호 뒤 4자리) ───── */
  var AUTH_KEY = 'sri:auth';
  var authState = { token: lsGet(AUTH_KEY) || '', name: '', open: true, busy: false, pending: null };

  function authHeaders(extra) {
    var h = extra || {};
    if (authState.token) h['Authorization'] = 'Bearer ' + authState.token;
    return h;
  }
  function showGateError(msg) {
    var e = document.getElementById('gate-error');
    if (!e) return;
    e.textContent = msg || '';
    e.hidden = !msg;
  }
  function setWhoami() {
    var box = document.getElementById('whoami');
    var nm = document.getElementById('who-name');
    if (!box || !nm) return;
    if (authState.name) { nm.textContent = authState.name; box.hidden = false; }
    else { box.hidden = true; }
  }
  function gateBusy(on) {
    authState.busy = !!on;
    var btn = document.getElementById('gate-submit');
    if (btn) { btn.disabled = !!on; btn.textContent = on ? '확인 중…' : '입장하기'; }
  }
  function setGateOpen(open, msg, keepForm) {
    authState.open = !!open;
    var gate = document.getElementById('gate');
    var wrap = document.getElementById('app-wrap');
    document.body.classList.toggle('gate-open', !!open);
    if (gate) gate.hidden = !open;
    if (wrap) wrap.setAttribute('aria-hidden', open ? 'true' : 'false');
    var form = document.getElementById('gate-form');
    var checking = document.getElementById('gate-checking');
    if (open) {
      if (form) form.hidden = false;
      if (checking) checking.hidden = true;
      showGateError(msg || '');
      if (!keepForm) {
        var nameEl = document.getElementById('gate-name');
        if (nameEl && !nameEl.value) setTimeout(function () { try { nameEl.focus(); } catch (e) {} }, 30);
      }
    } else {
      showGateError('');
      if (form) { form.hidden = false; form.reset(); }
      if (checking) checking.hidden = true;
      gateBusy(false);
    }
  }
  function authEntered(name, token) {
    if (token) { authState.token = token; lsSet(AUTH_KEY, token); }
    authState.name = name || '';
    setWhoami();
    setGateOpen(false);
    setTimeout(function () { if (typeof pullRecords === 'function') pullRecords(); }, 300);
  }
  function authLost(msg) {
    authState.token = '';
    authState.name = '';
    lsDel(AUTH_KEY);
    setWhoami();
    setGateOpen(true, msg || '', true);
  }
  function initAuth() {
    var form = document.getElementById('gate-form');
    var checking = document.getElementById('gate-checking');
    var gate = document.getElementById('gate');
    if (gate) gate.hidden = false;
    document.body.classList.add('gate-open');
    if (form) form.hidden = true;
    if (checking) checking.hidden = false;
    var wrap = document.getElementById('app-wrap');
    if (wrap) wrap.setAttribute('aria-hidden', 'true');
    fetch('/api/verify', { method: 'GET', headers: authHeaders(), credentials: 'same-origin' })
      .then(function (res) {
        return res.json().then(function (j) { return { status: res.status, body: j }; }, function () { return { status: res.status, body: {} }; });
      })
      .then(function (r) {
        var b = r.body || {};
        if (r.status === 200 && b.ok) {
          authEntered(b.displayName || '구매자', '');
          return;
        }
        if (authState.token) { authState.token = ''; lsDel(AUTH_KEY); }
        setGateOpen(true, '', false);
      })
      .catch(function () {
        setGateOpen(true, '서버에 연결하지 못했어요. 연결을 확인하고 다시 시도해 주세요.', false);
      });
  }
  function handleGateSubmit(ev) {
    if (ev) ev.preventDefault();
    if (authState.busy) return;
    var nameEl = document.getElementById('gate-name');
    var l4El = document.getElementById('gate-last4');
    var name = String(nameEl ? nameEl.value : '').replace(/\s+/g, '');
    var last4 = String(l4El ? l4El.value : '').replace(/\D/g, '');
    if (!name) { showGateError('이름을 입력해 주세요.'); if (nameEl) nameEl.focus(); return; }
    if (last4.length !== 4) { showGateError('전화번호 뒤 4자리를 숫자 4자리로 입력해 주세요.'); if (l4El) l4El.focus(); return; }
    showGateError('');
    gateBusy(true);
    fetch('/api/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify({ name: name, last4: last4 })
    }).then(function (res) {
      return res.json().then(function (j) { return { status: res.status, body: j }; }, function () {
        return { status: res.status, body: { ok: false, message: '서버 응답을 읽지 못했어요. 잠시 후 다시 시도해 주세요.' } };
      });
    }).then(function (r) {
      gateBusy(false);
      var b = r.body || {};
      if (r.status === 200 && b.ok) {
        authEntered(b.displayName || name, b.token || '');
        flashToast((b.displayName || name) + '님, 환영합니다');
        var pending = authState.pending;
        authState.pending = null;
        if (pending && pending.rec) requestReading(pending.rec, pending.mode);
        return;
      }
      var msg = b.message || (r.status === 401 ? '구매자 명단에서 확인되지 않았어요. 주문 시 입력한 이름과 전화번호 뒤 4자리를 다시 확인해 주세요.' : '입장하지 못했어요. 잠시 후 다시 시도해 주세요.');
      showGateError(msg);
      if (l4El) { l4El.focus(); l4El.select(); }
    }).catch(function () {
      gateBusy(false);
      showGateError('서버에 연결하지 못했어요. 연결을 확인하고 다시 시도해 주세요.');
    });
  }
  function handleLogout() {
    fetch('/api/verify', { method: 'DELETE', credentials: 'same-origin', headers: authHeaders() }).catch(function () {});
    authState.pending = null;
    authLost('');
    flashToast('나왔습니다');
  }

  /* ───── 기록·뽑은 카드 저장소 ───── */
  function validRecShape(r) {
    return !!(r && typeof r === 'object' && typeof r.id === 'string' && typeof r.ts === 'number' && isFinite(r.ts) && Array.isArray(r.cards));
  }
  function histLoad() {
    try {
      var a = JSON.parse(lsGet('sri:history') || '[]');
      if (!Array.isArray(a)) return [];
      return a.filter(validRecShape).sort(function (x, y) { return y.ts - x.ts; });
    } catch (e) { return []; }
  }
  function histSave(arr) { lsSet('sri:history', JSON.stringify(arr.slice(0, 50))); pushRecords(); }
  var syncTimer = null, syncing = false;
  function pushRecords() {
    if (!authState.token && !document.cookie) return;
    clearTimeout(syncTimer);
    syncTimer = setTimeout(function () {
      fetch('/api/records', { method: 'PUT', headers: Object.assign({ 'Content-Type': 'application/json' }, authHeaders()), credentials: 'same-origin', body: JSON.stringify({ records: histLoad() }) }).catch(function () {});
    }, 800);
  }
  function pullRecords() {
    if (syncing) return; syncing = true;
    fetch('/api/records', { headers: authHeaders(), credentials: 'same-origin' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (j) {
        syncing = false;
        if (!j || !Array.isArray(j.records)) return;
        var byId = {};
        histLoad().concat(j.records.filter(validRecShape)).forEach(function (r) { byId[r.id] = r; });
        var merged = Object.keys(byId).map(function (k) { return byId[k]; }).sort(function (a, b) { return b.ts - a.ts; }).slice(0, 50);
        lsSet('sri:history', JSON.stringify(merged));
        pushRecords();
        if (state.tab === 'log') renderLog();
      })
      .catch(function () { syncing = false; });
  }
  function saveRecord(rec) {
    if (!rec || !rec.id) return;
    var arr = histLoad().filter(function (r) { return r && r.id !== rec.id; });
    arr.unshift(clone(rec));
    arr.sort(function (a, b) { return b.ts - a.ts; });
    histSave(arr);
  }
  function addSeen(n) {
    if (!byN[n]) return;
    var a = [];
    try { a = JSON.parse(lsGet('sri:seen') || '[]'); } catch (e) { a = []; }
    if (!Array.isArray(a)) a = [];
    if (a.indexOf(n) < 0) { a.push(n); lsSet('sri:seen', JSON.stringify(a)); }
  }
  function seenSet() {
    var set = {};
    try {
      var a = JSON.parse(lsGet('sri:seen') || '[]');
      if (Array.isArray(a)) a.forEach(function (n) { if (byN[n]) set[n] = true; });
    } catch (e) { /* ignore */ }
    histLoad().forEach(function (r) {
      (r.cards || []).forEach(function (c) { if (c && byN[c.num]) set[c.num] = true; });
    });
    return set;
  }

  /* ───── 토스트 · 복사 ───── */
  var toastTimer = null;
  function flashToast(msg) {
    var t = document.getElementById('toast');
    if (!t) return;
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove('show'); }, 2400);
  }
  function fallbackCopy(text) {
    try {
      var ta = document.createElement('textarea');
      ta.value = text; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.top = '-9999px'; ta.style.left = '0';
      document.body.appendChild(ta); ta.focus(); ta.select(); ta.setSelectionRange(0, text.length);
      var ok = document.execCommand('copy');
      document.body.removeChild(ta);
      return ok;
    } catch (e) { return false; }
  }
  function copyToClipboard(text) {
    return new Promise(function (resolve) {
      if (navigator.clipboard && window.isSecureContext) {
        navigator.clipboard.writeText(text).then(function () { resolve(true); }, function () { resolve(fallbackCopy(text)); });
      } else {
        resolve(fallbackCopy(text));
      }
    });
  }
  function doCopy(text, okMsg) {
    copyToClipboard(String(text || '')).then(function (ok) {
      flashToast(ok ? (okMsg || '복사되었습니다') : '복사에 실패했어요. 길게 눌러 직접 복사해 주세요.');
    });
  }

  /* ═══════════════════════════════════════════
     오늘의 오행 탭
     ═══════════════════════════════════════════ */
  function birthValue() {
    var b = state.birth;
    return (b && b.y && b.m && b.d) ? b : null;
  }
  function birthKey() {
    var b = birthValue();
    return b ? (b.y + '-' + pad2(b.m) + '-' + pad2(b.d)) : 'any';
  }
  function fillSelect(id, from, to, label, cur) {
    var sel = document.getElementById(id);
    if (!sel) return;
    var html = '<option value="">' + label + '</option>';
    for (var v = from; v <= to; v++) {
      html += '<option value="' + v + '">' + v + (id === 'sel-year' ? '년' : (id === 'sel-month' ? '월' : '일')) + '</option>';
    }
    sel.innerHTML = html;
    sel.value = cur ? String(cur) : '';
    sel.classList.toggle('empty', !sel.value);
  }
  function daysInMonth(y, m) {
    if (!m) return 31;
    if (!y) y = 2000;
    return new Date(y, m, 0).getDate();
  }
  function updateDaySelect() {
    var b = state.birth || {};
    var dim = daysInMonth(b.y || 2000, b.m || 0);
    if (b.d && b.d > dim) b.d = 0;
    fillSelect('sel-day', 1, dim, '일', b.d || 0);
  }
  function setupBirthSelects() {
    var b = state.birth || {};
    fillSelect('sel-year', 1930, 2026, '태어난 해', b.y || 0);
    fillSelect('sel-month', 1, 12, '월', b.m || 0);
    updateDaySelect();
  }
  function readBirthInputs() {
    var y = parseInt((document.getElementById('sel-year') || {}).value, 10) || 0;
    var m = parseInt((document.getElementById('sel-month') || {}).value, 10) || 0;
    var d = parseInt((document.getElementById('sel-day') || {}).value, 10) || 0;
    state.birth = { y: y, m: m, d: d };
    var dim = daysInMonth(y || 2000, m || 0);
    if (state.birth.d > dim) state.birth.d = 0;
    lsSet('sri:birth', JSON.stringify(state.birth));
    updateDaySelect();
    state.todayFlipped = false;
    renderBirth();
    renderToday();
    renderTodayCard();
  }
  function renderBirth() {
    var card = document.getElementById('birth-card');
    if (!card) return;
    var bv = birthValue();
    if (!bv) {
      card.className = 'birth-card empty';
      card.innerHTML = '<p class="hint" style="margin:0;">연·월·일을 모두 고르면 <b style="color:var(--pink)">타고난 일간(日干)</b>과 오행을 풀어 드려요.</p>';
      return;
    }
    var g = ganjiOf(bv.y, bv.m, bv.d);
    var oh = OHAENG[g.ohaeng];
    card.className = 'birth-card';
    card.innerHTML =
      '<div class="bc-top">' +
        '<span class="ohaeng-dot" style="background:' + oh.color + '; color:' + oh.color + ';"></span>' +
        '<span class="bc-title">' + g.hanja + ' · ' + g.stem + ({ '木': '목', '火': '화', '土': '토', '金': '금', '水': '수' }[g.ohaeng]) + ' 일간<small>오행 ' + oh.hanja + ' · ' + oh.name + '의 기운</small></span>' +
      '</div>' +
      '<p class="bc-desc">' + esc(oh.desc) + '</p>' +
      '<p class="hint" style="margin-top:6px;">' + bv.y + '년 ' + bv.m + '월 ' + bv.d + '일 일진 ' + g.hanja + '(' + g.kor + ') · 일간 ' + g.stemHanja + '(' + g.stem + ') ' + oh.hanja + '</p>';
  }
  function renderToday() {
    var g = ganjiOf(TODAY.y, TODAY.m, TODAY.d);
    var oh = OHAENG[g.ohaeng];
    var box = document.getElementById('today-box');
    var legend = document.getElementById('sipsin-legend');
    var bv = birthValue();
    var me = bv ? ganjiOf(bv.y, bv.m, bv.d).ohaeng : '';
    var rel = me ? relation(me, g.ohaeng) : null;

    if (box) {
      var html =
        '<div class="today-line">' +
          '<span class="today-date">' + TODAY.y + '년 ' + TODAY.m + '월 ' + TODAY.d + '일 ' + WEEK[TODAY.w] + '요일</span>' +
          '<span class="today-ganji"><span class="hanja">' + g.hanja + '</span> ' + g.kor + '일 · ' + oh.hanja + ' ' + oh.name + '</span>' +
        '</div>';
      if (rel) {
        html += '<span class="rel-badge">' + esc(rel.name) + '</span>' +
          '<p class="rel-text">' + esc(rel.text) + '</p>' +
          '<p class="rel-advice">' + esc(rel.advice) + '</p>';
      } else {
        html += '<p class="rel-text">생년월일을 넣으면 오늘의 기운(今)이 <b style="color:var(--pink)">나의 기운(我)</b>과 어떻게 만나는지 십성으로 함께 풀어 드려요. 오늘은 <b style="color:var(--pink)">' + oh.hanja + ' ' + oh.name + '</b>의 기운이 흐르는 날입니다.</p>';
      }
      box.innerHTML = html;
    }
    if (legend) {
      var items = me ? sipsinFive(me, g.ohaeng) : [
        { key: '비겁', plain: '나와 같은 기운', arrow: '', active: false },
        { key: '식상', plain: '내가 생하는 기운', arrow: '', active: false },
        { key: '재성', plain: '내가 극하는 기운', arrow: '', active: false },
        { key: '관성', plain: '나를 극하는 기운', arrow: '', active: false },
        { key: '인성', plain: '나를 생하는 기운', arrow: '', active: false }
      ];
      legend.innerHTML = items.map(function (it) {
        return '<div class="sipsin-item' + (it.active ? ' active' : '') + '"' + (it.active ? ' aria-current="true"' : '') + '>' +
          '<span class="ss-name">' + esc(it.key) + '</span>' +
          '<span class="ss-plain">' + esc(it.plain) + '</span>' +
          '<span class="ss-arrow">' + esc(it.arrow || '·') + '</span>' +
        '</div>';
      }).join('');
    }
  }
  function todayEnergyPayload() {
    var g = ganjiOf(TODAY.y, TODAY.m, TODAY.d);
    var out = { ganji: g.hanja + '(' + g.kor + ')', ohaeng: g.ohaeng, relation: '', advice: '' };
    var bv = birthValue();
    if (bv) {
      var me = ganjiOf(bv.y, bv.m, bv.d).ohaeng;
      var rel = relation(me, g.ohaeng);
      out.relation = rel.name;
      out.advice = rel.advice;
    } else {
      out.advice = OHAENG[g.ohaeng].desc.slice(0, 90);
    }
    return out;
  }

  /* 오늘의 카드 */
  function dailyCard() { return (hashStr('sinra:' + TK + '|' + birthKey()) % 57) + 1; }
  function drawStoreKey() { return 'sri:draw:' + TK + '|' + birthKey(); }
  function todayCardNum() {
    var raw = lsGet(drawStoreKey());
    if (raw) { var n = parseInt(raw, 10); if (byN[n]) return n; }
    return dailyCard();
  }
  function renderTodayCard() {
    var n = todayCardNum();
    state.todayNum = n;
    var c = byN[n];
    var cardEl = document.getElementById('oday-card');
    var inner = document.getElementById('oday-inner');
    var backImg = document.getElementById('oday-back');
    var frontImg = document.getElementById('oday-img');
    var cap = document.getElementById('oday-cap');
    var btns = document.getElementById('oday-btns');
    if (!cardEl || !c) return;
    cardEl.classList.toggle('ar-narrow', isNarrow(n));
    if (backImg) backImg.src = backSrc(n);
    if (frontImg) { frontImg.src = imgSrc(n); frontImg.alt = 'No.' + n + ' ' + c.name; }
    if (inner) inner.classList.toggle('flipped', !!state.todayFlipped);
    var assigned = !!lsGet(drawStoreKey());
    if (cap) {
      if (state.todayFlipped) cap.innerHTML = 'No.' + c.n + ' · ' + esc(c.name) + '<small>' + esc(shortCore(c.core)) + '</small>';
      else cap.textContent = assigned ? '오늘의 카드를 눌러 속삭임을 열어 보세요' : '카드를 눌러 오늘의 속삭임을 열어 보세요';
    }
    if (btns) {
      if (state.todayFlipped) btns.innerHTML = '';
      else btns.innerHTML = '<button type="button" class="btn primary" id="btn-draw" data-act="draw">' + (assigned ? '오늘의 카드 뒤집기' : '오늘의 카드 뽑기') + '</button>';
    }
  }
  function drawDaily() {
    var n = todayCardNum();
    if (!lsGet(drawStoreKey())) { lsSet(drawStoreKey(), String(n)); addSeen(n); }
    state.todayFlipped = true;
    renderTodayCard();
    renderTodayExplain();
  }
  function toggleTodayFlip() {
    if (!state.todayFlipped) drawDaily();
    else { state.todayFlipped = false; renderTodayCard(); renderTodayExplain(); }
  }
  function renderTodayExplain() {
    var box = document.getElementById('today-explain');
    if (!box) return;
    if (!state.todayFlipped || !state.todayNum) { box.innerHTML = ''; return; }
    var c = byN[state.todayNum];
    if (!c) { box.innerHTML = ''; return; }
    var md = (MODES[c.n] && MODES[c.n][state.todayMode]) || {};
    var allow = false;
    var kws = safeKeywords(c.keywords, allow, [c], 5);
    var line = scrubLiteral(md.line || shortCore(c.core));
    var extra = '';
    if (state.todayMode === 'consult') {
      if (md.point) extra = '<div class="take plain"><b>이어서 짚을 리딩 포인트</b><p>' + esc(scrubLiteral(md.point)) + '</p></div>';
    } else {
      if (md.ask) extra = '<div class="take question"><b>스스로에게 던질 질문</b><p>' + esc(scrubLiteral(md.ask)) + '</p></div>';
    }
    box.innerHTML =
      '<div class="panel ai-card fade-in">' +
        '<p class="oday-card-title">No.' + c.n + ' ' + esc(c.name) + '<small>' + esc(c.en) + '</small></p>' +
        '<div class="mode-mini" style="justify-content:center;margin-top:12px;">' +
          '<span class="mode-mini-lab">볼 때</span>' +
          '<button type="button" data-act="today-mode" data-id="self" aria-pressed="' + (state.todayMode === 'self') + '">자점 볼 때</button>' +
          '<button type="button" data-act="today-mode" data-id="consult" aria-pressed="' + (state.todayMode === 'consult') + '">상담 할 때</button>' +
        '</div>' +
        '<span class="ai-mode-label">' + (state.todayMode === 'consult' ? '상담 리딩 치트키 · 오늘 실전 쓸 때 한 줄' : '자점 리딩 치트키 · 오늘 내 시선') + '</span>' +
        '<div class="ai-headline" style="font-size:17.5px;">' + esc(line) + '</div>' +
        extra +
        (kws.length ? '<div class="kw-row" style="margin-top:10px;">' + kws.map(function (k) { return '<span class="kw-chip">' + esc(k) + '</span>'; }).join('') + '</div>' : '') +
        '<div class="preview-actions" style="margin-top:12px;"><button type="button" class="btn ghost small" data-act="open-card" data-n="' + c.n + '">도감에서 자세히 보기 →</button></div>' +
      '</div>';
  }

  /* ═══════════════════════════════════════════
     리딩 탭 — 질문 · 카드 선택 · 결과
     ═══════════════════════════════════════════ */
  function renderTopicChips() {
    var box = document.getElementById('topic-chips');
    if (!box) return;
    box.innerHTML = TOPICS.map(function (t) {
      return '<button type="button" class="chip" data-act="topic" data-id="' + t.id + '" aria-pressed="' + (state.topic === t.id) + '">' + esc(t.label) + '</button>';
    }).join('');
  }
  function renderSubtopicChips() {
    var box = document.getElementById('subtopic-chips');
    if (!box) return;
    box.innerHTML = SUBTOPICS.map(function (s) {
      return '<button type="button" class="chip subchip" data-act="subtopic" data-id="' + s.id + '" aria-pressed="' + (state.subtopic === s.id) + '">' + esc(s.label) + '</button>';
    }).join('');
  }
  function syncSubtopicRow() {
    var wrap = document.getElementById('subtopic-wrap');
    if (wrap) wrap.hidden = state.topic !== '연애';
  }
  function renderModeChips() {
    var box = document.getElementById('mode-chips');
    if (!box) return;
    box.innerHTML =
      '<button type="button" class="mode-chip" data-act="mode" data-id="self" aria-pressed="' + (state.mode === 'self') + '"><b>자점 볼 때</b><span>질문에 대한 ‘나의 시선 전개’ 치트키</span></button>' +
      '<button type="button" class="mode-chip" data-act="mode" data-id="consult" aria-pressed="' + (state.mode === 'consult') + '"><b>상담 할 때</b><span>질문에 대한 ‘근거와 접근법’ 멘트</span></button>';
  }
  function renderExampleChips() {
    var box = document.getElementById('example-chips');
    if (!box) return;
    box.innerHTML = EXAMPLES.map(function (ex) {
      return '<button type="button" class="chip" data-act="example" data-topic="' + ex.topic + '" data-q="' + esc(ex.q) + '">' + esc(ex.q) + '</button>';
    }).join('');
  }
  function updateQCount() {
    var el = document.getElementById('q-count');
    if (el) el.textContent = String((state.question || '').length) + ' / 500';
  }
  function syncSpreadButtons() {
    var btns = document.querySelectorAll('.spread[data-spread]');
    for (var i = 0; i < btns.length; i++) btns[i].setAttribute('aria-pressed', btns[i].getAttribute('data-spread') === state.spread ? 'true' : 'false');
  }
  function syncAskUI() {
    renderTopicChips();
    renderSubtopicChips();
    syncSubtopicRow();
    renderModeChips();
    var inp = document.getElementById('question-input');
    if (inp) inp.value = state.question || '';
    updateQCount();
    syncSpreadButtons();
  }
  function setTopic(id) {
    if (!topicValid(id)) return;
    state.topic = id;
    if (id !== '연애') state.subtopic = '';
    lsSet('sri:topic', state.topic);
    lsSet('sri:subtopic', state.subtopic);
    renderTopicChips();
    renderSubtopicChips();
    syncSubtopicRow();
  }
  function toggleSubtopic(id) {
    state.subtopic = state.subtopic === id ? '' : id;
    lsSet('sri:subtopic', state.subtopic);
    renderSubtopicChips();
  }
  function useExample(topic, q) {
    state.question = q || '';
    if (topic && topicValid(topic)) {
      state.topic = topic;
      if (topic !== '연애') state.subtopic = '';
    }
    lsSet('sri:question', state.question);
    lsSet('sri:topic', state.topic);
    lsSet('sri:subtopic', state.subtopic);
    syncAskUI();
    var inp = document.getElementById('question-input');
    if (inp) { inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); }
    flashToast('예시 질문을 채웠어요 — 자유롭게 고쳐 보세요');
  }
  function setMode(mode) {
    mode = mode === 'consult' ? 'consult' : 'self';
    state.mode = mode;
    lsSet('sri:mode', mode);
    renderModeChips();
    if (state.step === 'result' && state.rec) {
      state.rec.mode = mode;
      state.error = null;
      saveRecord(state.rec);
      var entry = state.rec.entries && state.rec.entries[mode];
      state.reqSeq++; state.loading = false; state.loadingMode = null;
      renderResultHead(false);
      renderAIBox();
      if (!entry) requestReading(state.rec, mode);
    }
  }
  function setSpread(sp) {
    state.spread = sp === 'three' ? 'three' : 'one';
    syncSpreadButtons();
  }
  function need() { return state.spread === 'three' ? 3 : 1; }
  function posLabels() { return state.spread === 'three' ? POS3 : POS1; }
  function showStep(step) {
    state.step = step;
    var a = document.getElementById('step-ask'), p = document.getElementById('step-pick'), r = document.getElementById('step-result');
    if (a) a.hidden = step !== 'ask';
    if (p) p.hidden = step !== 'pick';
    if (r) r.hidden = step !== 'result';
  }
  function goPick() {
    var inp = document.getElementById('question-input');
    if (inp) { state.question = String(inp.value || '').trim().slice(0, 500); lsSet('sri:question', state.question); }
    if (state.question.length > 500) state.question = state.question.slice(0, 500);
    state.picks = [];
    dealFan();
    showStep('pick');
    renderPick();
    window.scrollTo(0, 0);
  }
  function againNewCards() {
    var rec = state.rec;
    if (!rec) { showStep('ask'); return; }
    state.question = rec.question || '';
    state.topic = rec.topic || state.topic;
    state.subtopic = rec.subtopic || '';
    state.mode = rec.mode === 'consult' ? 'consult' : 'self';
    state.spread = rec.spread === 'three' ? 'three' : 'one';
    state.picks = [];
    dealFan();
    showStep('pick');
    renderPick();
    window.scrollTo(0, 0);
  }
  function fanCount() { return state.spread === 'three' ? 9 : 7; }
  function dealFan() {
    var nums = shuffle(CARDS.map(function (c) { return c.n; })).slice(0, fanCount());
    if (!nums.some(function (n) { return n >= 53; })) {
      var jokers = shuffle([53, 54, 55, 56, 57]);
      nums[Math.floor(Math.random() * nums.length)] = jokers[0];
    }
    state.fanCards = nums.map(function (n) { return { num: n, orientation: Math.random() < 0.10 ? 'reversed' : 'upright' }; });
    state.picks = [];
  }
  function renderPick() {
    var hint = document.getElementById('pick-hint');
    var row = document.getElementById('picked-row');
    var fan = document.getElementById('fan');
    var needN = need();
    var labels = posLabels();
    var left = needN - state.picks.length;
    if (hint) {
      hint.innerHTML = (state.spread === 'three' ? '과거 · 현재 · 미래 — 카드 3장을 차례로 골라 주세요' : '질문에 답할 카드 한 장을 골라 주세요') +
        '<small>' + (left > 0 ? left + '장 더 고르면 뒤집어 볼 수 있어요' : '✦ 다 골랐어요 — ‘뒤집어 보기’를 눌러 주세요') + '</small>';
    }
    if (row) {
      var rh = '';
      for (var i = 0; i < needN; i++) {
        var pk = state.picks[i];
        if (pk) {
          var bg = backSrc(pk.num);
          rh += '<div class="picked-slot"><div class="mini has" style="background-image:url(\'' + bg + '\')"></div><span class="pos">' + esc(labels[i]) + '</span></div>';
        } else {
          rh += '<div class="picked-slot"><div class="mini">' + (i + 1) + '</div><span class="pos">' + esc(labels[i]) + '</span></div>';
        }
      }
      row.innerHTML = rh;
    }
    if (fan) {
      var n = state.fanCards.length;
      var fh = '';
      for (var k = 0; k < n; k++) {
        var gone = false;
        for (var p = 0; p < state.picks.length; p++) if (state.picks[p].idx === k) gone = true;
        var off = k - (n - 1) / 2;
        var rot = off * (n === 9 ? 7.6 : 9.6);
        var dx = off * (n === 9 ? 31 : 36);
        var dy = Math.abs(off) * Math.abs(off) * 1.15;
        var z = k + 1;
        fh += '<button type="button" class="fan-back' + (gone ? ' gone' : '') + '" data-act="pick" data-idx="' + k + '" aria-label="카드 ' + (k + 1) + ' 고르기" style="--dx:' + dx.toFixed(1) + 'px;--dy:' + dy.toFixed(1) + 'px;--rot:' + rot.toFixed(1) + 'deg;--z:' + z + '"' + (gone ? ' tabindex="-1" aria-hidden="true"' : '') + '><span class="face" style="background-image:url(\'' + backSrc(state.fanCards[k].num) + '\')"></span></button>';
      }
      fan.innerHTML = fh;
    }
    var btn = document.getElementById('btn-reveal');
    if (btn) btn.disabled = state.picks.length < needN;
  }
  function shuffleDeal() {
    dealFan();
    renderPick();
    var fan = document.getElementById('fan');
    if (fan) {
      fan.classList.add('shuffling');
      setTimeout(function () { fan.classList.remove('shuffling'); }, 520);
    }
  }
  function pickCard(idx) {
    if (state.picks.length >= need()) return;
    for (var i = 0; i < state.picks.length; i++) if (state.picks[i].idx === idx) return;
    var fc = state.fanCards[idx];
    if (!fc) return;
    state.picks.push({ idx: idx, num: fc.num, orientation: fc.orientation });
    renderPick();
  }
  function reveal() {
    if (state.picks.length < need()) return;
    var ts = Date.now();
    var labels = posLabels();
    var rec = {
      id: 'r' + ts + '-' + Math.floor(Math.random() * 1e6),
      ts: ts,
      question: String(state.question || '').trim().slice(0, 500),
      topic: state.topic,
      subtopic: state.topic === '연애' ? (state.subtopic || '') : '',
      mode: state.mode === 'consult' ? 'consult' : 'self',
      spread: state.spread === 'three' ? 'three' : 'one',
      cards: state.picks.map(function (p, i) {
        return { num: p.num, orientation: p.orientation === 'reversed' ? 'reversed' : 'upright', position: labels[i] };
      }),
      entries: {}
    };
    state.rec = rec;
    state.error = null;
    state.loading = false;
    rec.cards.forEach(function (c) { addSeen(c.num); });
    showStep('result');
    renderResultHead(true);
    renderAIBox();
    window.scrollTo(0, 0);
    requestReading(rec, rec.mode);
  }

  function renderResultHead(animate) {
    var rec = state.rec;
    if (!rec) return;
    var echo = document.getElementById('q-echo');
    var mm = document.getElementById('result-mode');
    var rr = document.getElementById('reveal-row');
    if (echo) {
      var qHtml = rec.question ? esc(rec.question) : '<span class="none">질문 없이 — ' + esc(topicLabel(rec.topic)) + ' 흐름으로 리딩</span>';
      echo.innerHTML =
        '<div class="meta">' +
          '<span class="badge ai">' + (rec.mode === 'consult' ? '상담 할 때' : '자점 볼 때') + '</span>' +
          '<span class="badge">' + esc(topicLabel(rec.topic)) + (rec.subtopic ? ' · ' + esc(rec.subtopic) : '') + '</span>' +
          '<span class="badge">' + (rec.spread === 'three' ? '쓰리카드 · 과거 → 현재 → 미래' : '원카드') + '</span>' +
        '</div>' +
        '<p class="q' + (rec.question ? '' : ' none') + '">' + qHtml + '</p>';
    }
    if (mm) {
      mm.innerHTML =
        '<span class="mode-mini-lab">볼 때</span>' +
        '<button type="button" data-act="mode" data-id="self" aria-pressed="' + (rec.mode === 'self') + '">자점 볼 때</button>' +
        '<button type="button" data-act="mode" data-id="consult" aria-pressed="' + (rec.mode === 'consult') + '">상담 할 때</button>';
    }
    if (rr) {
      rr.className = 'reveal-row ' + (rec.cards.length === 1 ? 'one' : 'three');
      rr.innerHTML = rec.cards.map(function (c) {
        var card = byN[c.num];
        if (!card) return '';
        return '<div class="flip-wrap">' +
          '<div class="flip-card' + (isNarrow(c.num) ? ' ar-narrow' : '') + (animate ? '' : ' flipped') + '" data-act="open-card" data-n="' + c.num + '" role="button" tabindex="0" aria-label="No.' + c.num + ' ' + esc(card.name) + ' 상세 보기">' +
            '<div class="flip-inner">' +
              '<div class="flip-face flip-back"><img src="' + backSrc(c.num) + '" alt="카드 뒷면"></div>' +
              '<div class="flip-face flip-front"><img src="' + imgSrc(c.num) + '" alt="No.' + c.num + ' ' + esc(card.name) + '"></div>' +
            '</div>' +
          '</div>' +
          '<span class="pos-label' + (animate ? '' : ' on') + '">' + esc(c.position) + '</span>' +
          '<span class="card-mini-name">No.' + c.num + ' ' + esc(card.name) + '</span>' +
          (c.orientation === 'reversed' ? '<span class="ori-badge rev">역방향처럼 작용</span>' : '<span class="ori-badge">정방향</span>') +
        '</div>';
      }).join('');
      if (animate) {
        var id = rec.id;
        setTimeout(function () {
          if (!state.rec || state.rec.id !== id) return;
          var cards = document.querySelectorAll('#reveal-row .flip-card');
          for (var i = 0; i < cards.length; i++) cards[i].classList.add('flipped');
          var labels = document.querySelectorAll('#reveal-row .pos-label');
          for (var j = 0; j < labels.length; j++) labels[j].classList.add('on');
        }, 140);
      }
    }
  }

  /* ───── AI 호출 ───── */
  function requestReading(rec, mode) {
    if (!rec) return;
    var seq = ++state.reqSeq;
    state.loading = true;
    state.loadingMode = mode;
    state.error = null;
    renderAIBox();
    var payload = {
      question: rec.question || '',
      topic: topicValid(rec.topic) ? rec.topic : '상황 / 이미지',
      subTopic: rec.subtopic || '',
      mode: mode === 'consult' ? 'consult' : 'self',
      spread: rec.spread === 'three' ? 'three' : 'one',
      cards: rec.cards.map(function (c) { return { num: c.num, orientation: c.orientation }; }),
      todayEnergy: todayEnergyPayload()
    };
    fetch('/api/reading', {
      method: 'POST',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      credentials: 'same-origin',
      body: JSON.stringify(payload)
    }).then(function (res) {
      return res.json().then(function (j) { return { status: res.status, body: j }; }, function () {
        return { status: res.status, body: { ok: false, code: 'bad_response', message: '서버 응답을 읽지 못했어요.' } };
      });
    }).then(function (r) {
      if (state.reqSeq !== seq || state.rec !== rec) return;
      var body = r.body || {};
      if (r.status === 401 || body.code === 'unauthorized') {
        // 토큰이 만료·무효 → 게이트를 다시 띄우고, 입장하면 같은 요청을 이어서 보낸다
        authState.pending = { rec: rec, mode: mode };
        state.loading = false;
        state.loadingMode = null;
        state.error = null;
        authLost('다시 입장해 주세요. 이름과 전화번호 뒤 4자리를 확인해 주세요.');
        renderAIBox();
        return;
      }
      if (body.ok) {
        if (!rec.entries) rec.entries = {};
        rec.entries[mode] = { status: 'ok', provider: body.provider || 'ai', model: body.model || '', mock: !!body.mock, result: body.result, at: Date.now() };
        rec.mode = mode;
        state.error = null;
        saveRecord(rec);
      } else if (body.code === 'no_api_key') {
        if (!rec.entries) rec.entries = {};
        rec.entries[mode] = { status: 'preview', at: Date.now() };
        rec.mode = mode;
        state.error = null;
        saveRecord(rec);
      } else {
        state.error = { mode: mode, code: body.code || ('http_' + r.status), message: body.message || '리딩을 받아오지 못했어요. 잠시 후 다시 시도해 주세요.' };
      }
    }).catch(function () {
      if (state.reqSeq !== seq || state.rec !== rec) return;
      state.error = { mode: mode, code: 'network', message: '네트워크에 연결하지 못했어요. 연결을 확인하고 다시 시도해 주세요.' };
    }).then(function () {
      if (state.reqSeq !== seq || state.rec !== rec) return;
      state.loading = false;
      state.loadingMode = null;
      renderAIBox();
      if (state.tab === 'log') renderLog();
    });
  }

  var LOAD_MSGS = ['카드의 기운을 펼치는 중…', '질문과 카드의 상징을 잇는 중…', '전개의 흐름을 엮는 중…', '리딩의 문장을 다듬는 중…'];
  function stopTicker() {
    if (state.ticker) { clearInterval(state.ticker); state.ticker = null; }
  }
  function startTicker() {
    stopTicker();
    state.tickIdx = 0;
    state.ticker = setInterval(function () {
      var el = document.getElementById('ai-loading-text');
      if (!el) { stopTicker(); return; }
      state.tickIdx = (state.tickIdx + 1) % LOAD_MSGS.length;
      el.textContent = LOAD_MSGS[state.tickIdx];
    }, 1700);
  }
  function loadingHTML(rec) {
    return '<div class="ai-card ai-loading" aria-live="polite" data-state="loading">' +
      '<div class="ai-spinner" aria-hidden="true"></div>' +
      '<p class="ai-loading-text" id="ai-loading-text">' + LOAD_MSGS[0] + '</p>' +
      '<p class="ai-loading-sub">' + (rec.mode === 'consult' ? '손님께 건넬 근거와 상담 멘트를 쓰고 있어요' : '나의 시선으로 질문 전개를 쓰고 있어요') + ' · 보통 10~20초</p>' +
      '<div class="ai-skeleton" aria-hidden="true"><div class="sk-block"></div><div class="sk-line w90"></div><div class="sk-line w75"></div><div class="sk-block"></div><div class="sk-line w90"></div><div class="sk-line w60"></div></div>' +
    '</div>';
  }
  function errorHTML(err) {
    return '<div class="ai-card ai-error fade-in" data-state="error">' +
      '<h4>리딩을 받아오지 못했어요</h4>' +
      '<p>' + esc(err.message || '잠시 후 다시 시도해 주세요.') + '</p>' +
      '<div class="preview-actions" style="justify-content:center;"><button type="button" class="btn primary small" data-act="retry">다시 시도</button></div>' +
    '</div>';
  }
  function sampleRows(rec) {
    var mode = rec.mode;
    var three = rec.spread === 'three';
    var rows = [];
    if (mode === 'consult') {
      rows.push(['headline', '「질문」에 대한 손님용 근거형 핵심 결론 1~2문장 — “~한 기운 때문에 ~” 구조']);
      rows.push(['evidence', '왜 이 카드에서 이렇게 해석하는지 리더가 짚을 핵심 근거 2~3문장']);
      rows.push(['script', '따옴표 없이 그대로 읽는 존댓말 상담 멘트 3~4문장']);
      rows.push(['relevantKeywords', '질문 맥락과 실제로 어울리는 카드 키워드 2~4개']);
      rows.push(['followUp', '흐름을 더 깊게 여는 다음 질문 1개']);
      rows.push(['caution', '리더가 놓치기 쉬운 과잉해석 주의 한 줄']);
    } else {
      rows.push(['headline', '「질문」에 직접 응답하는 나의 시선 핵심 결론 1~2문장']);
      rows.push(['deepReading', '카드 상징과 질문 맥락을 실제로 엮은 심화 리딩 3~4문장']);
      rows.push(['flowSteps', '① 흐름 읽기 · ② 실제 상황 대입 · ③ 조심할 포인트 — 3단계 [{title, text}]']);
      rows.push(['relevantKeywords', '질문 맥락과 실제로 어울리는 카드 키워드 2~4개']);
      rows.push(['selfQuestion', '스스로에게 던질 핵심 질문 1개']);
    }
    if (three) {
      rows.push(['interaction', '과거→현재→미래 3장의 대비·연결·전환점을 엮은 종합 2~3문장']);
      rows.push(['cardRoles', '카드 3장 각각의 역할 한 줄 [{num, role}]']);
    }
    return rows.map(function (r) { return '<div class="sample-row"><span class="sample-key">' + esc(r[0]) + '</span><span class="sample-val">' + esc(r[1]) + '</span></div>'; }).join('');
  }
  function previewHTML(rec) {
    var allow = questionAllowsLiteral(rec.question);
    var h = '<div class="ai-card ai-preview fade-in" data-state="preview">';
    h += '<div class="ai-topbar"><div class="ai-badges"><span class="preview-badge">🔑 AI 키 미연결 — 미리보기 모드</span><span class="badge">' + (rec.mode === 'consult' ? '상담 할 때' : '자점 볼 때') + '</span></div><button type="button" class="ai-copy-btn" data-act="copy-all">복사</button></div>';
    h += '<p class="preview-text">이 서버에는 아직 AI 키(<code>GEMINI_API_KEY</code>)가 연결되지 않아 실시간 심화 리딩 대신 <b>카드의 공식 원형</b>과 <b>연결 시 출력될 구조</b>를 보여 드려요. 질문과 무관한 문장을 억지로 지어내지 않습니다.</p>';
    rec.cards.forEach(function (c) {
      var card = byN[c.num];
      if (!card) return;
      var oriKo = c.orientation === 'reversed' ? '역방향처럼 작용' : '정방향';
      var core = cleanCoreClient(card.core, allow);
      var kws = safeKeywords(card.keywords, allow, [card], 5);
      var meanings = ((c.orientation === 'reversed' ? card.reversed : card.upright) || []).slice(0, 3);
      var part = (MODES[c.num] && MODES[c.num][rec.mode]) || {};
      h += '<div class="preview-card">';
      h += '<div class="pc-head"><span class="pc-no">No.' + card.n + '</span><span class="pc-name">' + esc(card.name) + '</span>' +
        (rec.spread === 'three' ? '<span class="pc-pos">' + esc(c.position) + '</span>' : '') +
        '<span class="ori-badge' + (c.orientation === 'reversed' ? ' rev' : '') + '">' + oriKo + '</span></div>';
      h += '<p class="pc-core">' + esc(core) + '</p>';
      if (kws.length) h += '<div class="kw-row">' + kws.map(function (k) { return '<span class="kw-chip">' + esc(k) + '</span>'; }).join('') + '</div>';
      h += '<ul>' + meanings.map(function (m) { return '<li><b>' + esc(scrubMaybe(m.t, allow)) + '</b> — ' + esc(scrubMaybe(m.d, allow)) + '</li>'; }).join('') + '</ul>';
      if (part.line) {
        var extra = '';
        if (rec.mode === 'consult' && part.point) extra = '<br><span style="color:var(--mint);font-size:13px;">이어서 짚을 포인트: ' + esc(scrubLiteral(part.point)) + '</span>';
        else if (rec.mode === 'self' && part.ask) extra = '<br><span style="color:var(--mint);font-size:13px;">스스로에게: ' + esc(scrubLiteral(part.ask)) + '</span>';
        h += '<div class="pc-mode"><b>' + (rec.mode === 'consult' ? '상담 리딩 치트키 · 실전 쓸 때 한 줄' : '자점 리딩 치트키 · 오늘 내 시선') + '</b>' + esc(scrubLiteral(part.line)) + extra + '</div>';
      }
      h += '</div>';
    });
    h += '<div class="preview-sample"><h4>실제 AI 연결 시 출력될 예시 구조 (샘플)</h4>' +
      '<p class="sample-note">아래는 필드 이름과 역할 안내일 뿐, 실제 질문에 대한 리딩 문장이 아닙니다. 키를 연결하면 이 자리에 질문에 꼭 맞춘 심화 리딩이 실시간으로 나옵니다.</p>' +
      sampleRows(rec) + '</div>';
    h += '<p class="preview-deploy">배포 후 Vercel 환경변수에 <code>GEMINI_API_KEY</code> 하나만 넣으면 실시간 심화 리딩이 켜집니다 — <b>DEPLOY.md</b> 참고</p>';
    h += '<div class="preview-actions"><button type="button" class="btn primary small" data-act="retry">AI 연결 후 다시 받기</button><button type="button" class="btn ghost small" data-act="copy-all">복사</button></div>';
    h += '</div>';
    return h;
  }
  function aiResultHTML(rec, entry) {
    var r = entry.result || {};
    var mode = rec.mode;
    var kw = safeKeywords(r.relevantKeywords, questionAllowsLiteral(rec.question), rec.cards.map(function (x) { return byN[x.num]; }), 4);
    var providerLabel = entry.mock ? '🧪 Mock 응답 — 테스트용' : (entry.provider === 'gemini' ? '✨ Gemini · ' + entry.model : (entry.provider === 'openai' ? '🤖 OpenAI · ' + entry.model : 'AI 심화 리딩'));
    var h = '<div class="ai-card ai-result fade-in" data-state="ok">';
    h += '<div class="ai-topbar"><div class="ai-badges"><span class="badge ' + (entry.mock ? 'warn' : 'ai') + '">' + esc(providerLabel) + '</span><span class="badge gold">' + (mode === 'consult' ? '상담 할 때 · 근거와 접근법' : '자점 볼 때 · 나의 시선 전개') + '</span></div><button type="button" class="ai-copy-btn" data-act="copy-all">전체 복사</button></div>';
    if (rec.spread === 'three' && r.interaction) {
      h += '<div class="interaction-box"><span class="ai-sec-label">✦ 3장의 흐름 — 대비 · 연결 · 전환점</span><p>' + esc(r.interaction) + '</p></div>';
    }
    if (rec.spread === 'three' && Array.isArray(r.cardRoles) && r.cardRoles.length) {
      h += '<ul class="roles-list">' + r.cardRoles.map(function (x) {
        return '<li class="role-item"><img src="' + imgSrc(x.num) + '" alt=""><span class="role-no">No.' + x.num + '</span><span class="role-text"><b>' + esc(x.name || cardName(x.num)) + '</b> — ' + esc(x.role || '') + '</span></li>';
      }).join('') + '</ul>';
    }
    h += '<span class="ai-mode-label">' + (mode === 'consult' ? '「이러한 이유 때문에 이 질문은 이렇게 흘러갈 거예요」' : '「나의 시선으로 이 질문을 이렇게 전개한다」') + '</span>';
    h += '<div class="ai-headline">' + esc(r.headline || '') + '</div>';
    if (mode === 'consult') {
      if (r.evidence) h += '<div class="ai-section"><span class="ai-sec-label">왜 이 카드에서 이렇게 해석하나요</span><div class="take plain"><p>' + esc(r.evidence) + '</p></div></div>';
      h += '<div class="ai-section script-box"><span class="ai-sec-label">실전 상담 멘트 — 그대로 읽어 주세요</span><p class="script-text">' + esc(r.script || '') + '</p><div class="script-actions"><button type="button" class="script-copy" data-act="copy-script">상담 멘트만 복사</button></div></div>';
      if (r.followUp) h += '<div class="ai-section"><div class="take"><b>이어서 여는 다음 질문</b><p>' + esc(r.followUp) + '</p></div></div>';
      if (r.caution) h += '<div class="caution-box"><b>과잉해석 주의</b> ' + esc(r.caution) + '</div>';
    } else {
      if (r.deepReading) h += '<div class="ai-section"><span class="ai-sec-label">심화 리딩 — 카드 상징과 질문 맥락</span><p class="ai-deep">' + esc(r.deepReading) + '</p></div>';
      if (Array.isArray(r.flowSteps) && r.flowSteps.some(function (s) { return s && s.text; })) {
        h += '<div class="ai-section"><span class="ai-sec-label">전개 3단계</span>';
        r.flowSteps.forEach(function (s) {
          if (!s || !s.text) return;
          h += '<div class="take plain"><b>' + esc(s.title || '') + '</b><p>' + esc(s.text) + '</p></div>';
        });
        h += '</div>';
      }
      if (r.selfQuestion) h += '<div class="ai-section"><div class="take question"><b>스스로에게 던질 질문</b><p class="serif">' + esc(r.selfQuestion) + '</p></div></div>';
    }
    if (kw.length) h += '<div class="ai-section"><span class="ai-sec-label">질문에 어울리는 카드 키워드</span><div class="kw-row">' + kw.map(function (k) { return '<span class="kw-chip">' + esc(k) + '</span>'; }).join('') + '</div></div>';
    h += '</div>';
    return h;
  }
  function renderAIBox() {
    var box = document.getElementById('ai-box');
    if (!box) return;
    var rec = state.rec;
    if (!rec) { box.innerHTML = ''; stopTicker(); return; }
    if (state.loading && state.loadingMode === rec.mode) {
      box.innerHTML = loadingHTML(rec);
      startTicker();
      return;
    }
    stopTicker();
    if (state.error && state.error.mode === rec.mode) {
      box.innerHTML = errorHTML(state.error);
      return;
    }
    var entry = rec.entries && rec.entries[rec.mode];
    if (!entry) { box.innerHTML = loadingHTML(rec); return; }
    if (entry.status === 'preview') { box.innerHTML = previewHTML(rec); return; }
    if (entry.status === 'ok') { box.innerHTML = aiResultHTML(rec, entry); return; }
    box.innerHTML = '';
  }

  /* ───── 복사 텍스트 ───── */
  function buildCopyText(rec, entry) {
    var r = entry.result || {};
    var mode = rec.mode;
    var lines = [];
    lines.push('✦ 신라의 속삭임 · AI 실전 리딩');
    lines.push('질문: ' + (rec.question || '(질문 없음 — ' + topicLabel(rec.topic) + ' 흐름)'));
    lines.push('주제: ' + topicLabel(rec.topic) + (rec.subtopic ? ' · ' + rec.subtopic : '') + ' · ' + (mode === 'consult' ? '상담 할 때' : '자점 볼 때') + ' · ' + spreadLabel(rec.spread));
    lines.push('카드: ' + rec.cards.map(function (c) { return 'No.' + c.num + ' ' + cardName(c.num) + (c.orientation === 'reversed' ? '(역방향처럼 작용)' : ''); }).join(' / '));
    lines.push('');
    if (r.interaction) { lines.push('[3장의 흐름] ' + r.interaction); lines.push(''); }
    if (Array.isArray(r.cardRoles) && r.cardRoles.length) {
      lines.push('[카드별 역할]');
      r.cardRoles.forEach(function (x) { lines.push('- ' + (x.name || cardName(x.num)) + ' (No.' + x.num + '): ' + (x.role || '')); });
      lines.push('');
    }
    if (mode === 'consult') {
      lines.push('[핵심 결론]'); lines.push(r.headline || ''); lines.push('');
      if (r.evidence) { lines.push('[근거]'); lines.push(r.evidence); lines.push(''); }
      lines.push('[상담 멘트]'); lines.push(r.script || ''); lines.push('');
      if (r.followUp) { lines.push('[다음 질문]'); lines.push(r.followUp); lines.push(''); }
      if (r.caution) { lines.push('[과잉해석 주의]'); lines.push(r.caution); lines.push(''); }
    } else {
      lines.push('[핵심 결론]'); lines.push(r.headline || ''); lines.push('');
      if (r.deepReading) { lines.push('[심화 리딩]'); lines.push(r.deepReading); lines.push(''); }
      (r.flowSteps || []).forEach(function (s) { if (s && s.text) lines.push((s.title || '') + ': ' + s.text); });
      lines.push('');
      if (r.selfQuestion) { lines.push('[스스로에게]'); lines.push(r.selfQuestion); lines.push(''); }
    }
    if (r.relevantKeywords && r.relevantKeywords.length) lines.push('키워드: ' + r.relevantKeywords.join(', '));
    return lines.join('\n').trim();
  }
  function buildPreviewCopyText(rec) {
    var allow = questionAllowsLiteral(rec.question);
    var lines = ['✦ 신라의 속삭임 · 카드 원형 (미리보기 모드)', '질문: ' + (rec.question || '(질문 없음)'), ''];
    rec.cards.forEach(function (c) {
      var card = byN[c.num]; if (!card) return;
      lines.push('No.' + card.n + ' ' + card.name + ' (' + (c.orientation === 'reversed' ? '역방향처럼 작용' : '정방향') + (rec.spread === 'three' ? ' · ' + c.position : '') + ')');
      lines.push('· 핵심: ' + cleanCoreClient(card.core, allow));
      lines.push('· 키워드: ' + safeKeywords(card.keywords, allow, [card], 5).join(', '));
      var meanings = ((c.orientation === 'reversed' ? card.reversed : card.upright) || []).slice(0, 3);
      meanings.forEach(function (m) { lines.push('· ' + scrubMaybe(m.t, allow) + ': ' + scrubMaybe(m.d, allow)); });
      var part = (MODES[c.num] && MODES[c.num][rec.mode]) || {};
      if (part.line) lines.push('· ' + (rec.mode === 'consult' ? '상담 치트키' : '자점 치트키') + ': ' + scrubLiteral(part.line));
      lines.push('');
    });
    lines.push('※ AI 키 미연결 미리보기 모드 — 실시간 심화 리딩은 배포 후 GEMINI_API_KEY 연결 시 켜집니다.');
    return lines.join('\n').trim();
  }
  function handleCopyAll() {
    var rec = state.rec; if (!rec) return;
    var entry = rec.entries && rec.entries[rec.mode];
    if (entry && entry.status === 'ok') doCopy(buildCopyText(rec, entry), '리딩을 복사했습니다');
    else if (entry && entry.status === 'preview') doCopy(buildPreviewCopyText(rec), '카드 원형을 복사했습니다');
    else flashToast('복사할 리딩이 아직 없어요');
  }
  function handleCopyScript() {
    var rec = state.rec; if (!rec) return;
    var entry = rec.entries && rec.entries[rec.mode];
    if (entry && entry.status === 'ok' && entry.result && entry.result.script) doCopy(entry.result.script, '상담 멘트를 복사했습니다 — 카톡·상담창에 붙여넣기 좋아요');
    else flashToast('복사할 상담 멘트가 없어요');
  }

  /* ═══════════════════════════════════════════
     도감 (57장)
     ═══════════════════════════════════════════ */
  function fillDeckSelects() {
    var g = document.getElementById('deck-group');
    if (g) {
      g.innerHTML = GROUPS.map(function (x) { return '<option value="' + x.id + '">' + esc(x.label) + '</option>'; }).join('');
      g.value = state.deckGroup;
    }
    var j = document.getElementById('deck-jump');
    if (j) {
      var h = '<option value="">번호 점프</option>';
      CARDS.forEach(function (c) { h += '<option value="' + c.n + '">' + c.n + ' · ' + esc(c.name) + '</option>'; });
      j.innerHTML = h;
    }
  }
  function deckMatch(c, q) {
    if (!q) return true;
    var hay = ('no' + c.n + ' ' + c.n + ' ' + c.name + ' ' + c.en + ' ' + c.core + ' ' + (c.keywords || []).join(' ') + ' ' + (c.domains || []).map(function (d) { return d.k + ' ' + d.v; }).join(' ')).toLowerCase();
    return hay.indexOf(q) >= 0;
  }
  function deckCellHTML(c, seen) {
    var isBack = state.deckBacks;
    var img = isBack ? backSrc(c.n) : imgSrc(c.n);
    var ratioCls = isBack ? ' ar-back' : (isNarrow(c.n) ? ' ar-narrow' : '');
    return '<button type="button" class="deck-cell" data-act="open-card" data-n="' + c.n + '" aria-label="No.' + c.n + ' ' + esc(c.name) + ' 상세 보기" data-num="' + c.n + '">' +
      '<span class="cell-img' + ratioCls + '"><img loading="lazy" src="' + img + '" alt="' + esc(c.name) + (isBack ? ' 뒷면' : '') + '"></span>' +
      (seen[c.n] && !isBack ? '<span class="cell-drawn" aria-hidden="true"></span>' : '') +
      (c.n >= 53 ? '<span class="cell-joker">JOKER</span>' : '') +
      '<span class="cell-cap"><span class="cell-no">No.' + c.n + '</span><span class="cell-name">' + esc(c.name) + '</span></span>' +
    '</button>';
  }
  function renderDeck() {
    var list = document.getElementById('deck-list');
    var empty = document.getElementById('deck-empty');
    if (!list) return;
    var seen = seenSet();
    var seenCount = Object.keys(seen).length;
    var cc = document.getElementById('collect-count');
    var cf = document.getElementById('collect-fill');
    var ch = document.getElementById('collect-hint');
    var cb = document.getElementById('collect-bar');
    if (cc) cc.textContent = seenCount + ' / 57';
    if (cf) cf.style.width = ((seenCount / 57) * 100).toFixed(1) + '%';
    if (cb) cb.setAttribute('aria-valuenow', String(seenCount));
    if (ch) ch.textContent = seenCount === 0 ? '질문을 안고 카드를 뽑으면 여기에 연핑크 점이 찍혀요.' : '뽑아 본 카드 ' + seenCount + '장 · 연핑크 점은 내가 뽑아 본 카드예요.';
    var q = String(state.deckSearch || '').trim().toLowerCase();
    var html = '';
    function groupHTML(title, sub, arr) {
      if (!arr.length) return;
      html += '<div class="deck-group"><div class="group-head"><span class="group-title">' + esc(title) + '</span><span class="group-sub">' + esc(sub) + '</span></div>' +
        '<div class="deck-grid">' + arr.map(function (c) { return deckCellHTML(c, seen); }).join('') + '</div></div>';
    }
    if (state.deckGroup === 'all') {
      var main = CARDS.filter(function (c) { return c.n <= 52 && deckMatch(c, q); });
      var joker = CARDS.filter(function (c) { return c.n >= 53 && deckMatch(c, q); });
      groupHTML('신라의 속삭임', '1–52 · 앞면과 기본 뒷면(back)', main);
      groupHTML('조커 · 신령 카드', '53–57 · 전용 뒷면(back2) · ' + joker.length + '장', joker);
    } else {
      var g = null;
      for (var i = 0; i < GROUPS.length; i++) if (GROUPS[i].id === state.deckGroup) g = GROUPS[i];
      if (g && g.from) {
        var arr = CARDS.filter(function (c) { return c.n >= g.from && c.n <= g.to && deckMatch(c, q); });
        groupHTML(g.title, g.sub + ' · ' + arr.length + '장', arr);
      }
    }
    list.innerHTML = html;
    if (empty) empty.hidden = !!html;
    var bt = document.getElementById('deck-back-toggle');
    if (bt) { bt.setAttribute('aria-pressed', String(state.deckBacks)); bt.textContent = state.deckBacks ? '앞면 보기' : '뒷면 미리보기'; }
  }

  /* ───── 카드 상세 시트 ───── */
  function openCardSheet(n, opts) {
    var card = byN[n];
    if (!card) return;
    state.sheetN = n;
    state.sheetBack = !!(opts && opts.back);
    renderSheet();
    var mask = document.getElementById('sheet-mask');
    if (mask) mask.hidden = false;
    document.body.classList.add('sheet-open');
  }
  function closeSheet() {
    var mask = document.getElementById('sheet-mask');
    if (mask) mask.hidden = true;
    document.body.classList.remove('sheet-open');
    state.sheetN = 0;
  }
  function renderSheet() {
    var n = state.sheetN;
    var card = byN[n];
    var body = document.getElementById('sheet-body');
    if (!card || !body) return;
    var seen = seenSet();
    var isBack = state.sheetBack;
    var img = isBack ? backSrc(n) : imgSrc(n);
    var h = '';
    h += '<div class="sheet-top">' +
      '<div class="sheet-img-wrap"><img id="sheet-img" src="' + img + '" alt="' + esc(card.name) + (isBack ? ' 뒷면' : ' 앞면') + '"' + (isNarrow(n) && !isBack ? ' style="aspect-ratio:1612/2836; object-fit:contain; height:auto;"' : '') + '>' +
        '<div class="img-toggle" role="group" aria-label="앞면 뒷면 보기">' +
          '<button type="button" data-act="sheet-img" data-side="front" aria-pressed="' + (!isBack) + '">앞면</button>' +
          '<button type="button" data-act="sheet-img" data-side="back" aria-pressed="' + isBack + '">뒷면</button>' +
        '</div>' +
      '</div>' +
      '<div class="sheet-title"><span class="cr-no">No.' + card.n + ' / 57' + (isBack ? ' · ' + (n >= 53 ? '전용 뒷면 back2' : '뒷면 back') : '') + '</span>' +
        '<h3 class="cr-name">' + esc(card.name) + '</h3><span class="cr-en">' + esc(card.en) + '</span>' +
        '<p class="core-brief">' + esc(card.core) + '</p>' +
        (seen[n] ? '<span class="drawn-badge">✦ 뽑아 본 카드</span>' : '') +
        (n >= 53 ? '<span class="drawn-badge joker" style="margin-left:6px;">JOKER · 전용 뒷면 back2</span>' : '') +
      '</div>' +
    '</div>';
    h += '<div class="sheet-sec"><h4>공식 키워드</h4><div class="kw-row full">' + (card.keywords || []).map(function (k) { return '<span class="kw-chip">' + esc(k) + '</span>'; }).join('') + '</div></div>';
    h += '<div class="sheet-sec"><h4>정방향 의미</h4><ul class="kv-list">' + (card.upright || []).map(function (m) { return '<li class="kv-item"><b>' + esc(m.t) + '</b><p>' + esc(m.d) + '</p></li>'; }).join('') + '</ul></div>';
    h += '<div class="sheet-sec"><h4>역방향 의미</h4><ul class="kv-list">' + (card.reversed || []).map(function (m) { return '<li class="kv-item"><b>' + esc(m.t) + '</b><p>' + esc(m.d) + '</p></li>'; }).join('') + '</ul></div>';
    h += '<details class="sheet-details"><summary>4대 상징 — 그림과 설화 모티프</summary><div class="details-body"><div class="detail-grid">' + (card.symbols || []).map(function (s) { return '<div class="detail-row"><b>' + esc(s.t) + '</b> ' + esc(s.d) + '</div>'; }).join('') + '</div></div></details>';
    h += '<details class="sheet-details"><summary>주제별 11영역 해설</summary><div class="details-body"><div class="detail-grid">' + (card.domains || []).map(function (d) { return '<div class="detail-row"><b>' + esc(d.k) + '</b> ' + esc(d.v) + '</div>'; }).join('') + '</div></div></details>';
    h += '<details class="sheet-details"><summary>연애 · 썸 · 짝사랑 · 재회</summary><div class="details-body"><div class="detail-grid">' + (card.love || []).map(function (d) { return '<div class="detail-row"><b>' + esc(d.k) + '</b> ' + esc(d.v) + '</div>'; }).join('') + '</div></div></details>';
    h += '<details class="sheet-details"><summary>신화 배경 이야기</summary><div class="details-body"><p class="myth-text">' + esc(card.myth || '') + '</p></div></details>';
    body.innerHTML = h;
    var sheet = document.getElementById('sheet');
    if (sheet) sheet.scrollTop = 0;
  }
  function setSheetSide(side) {
    var n = state.sheetN;
    if (!n) return;
    state.sheetBack = side === 'back';
    var img = document.getElementById('sheet-img');
    if (img) {
      img.src = state.sheetBack ? backSrc(n) : imgSrc(n);
      img.alt = cardName(n) + (state.sheetBack ? ' 뒷면' : ' 앞면');
      if (isNarrow(n) && !state.sheetBack) { img.style.aspectRatio = '1612/2836'; img.style.objectFit = 'contain'; img.style.height = 'auto'; }
      else { img.style.aspectRatio = ''; img.style.objectFit = 'contain'; img.style.height = 'auto'; }
    }
    var no = document.querySelector('#sheet-body .cr-no');
    if (no) no.textContent = 'No.' + n + ' / 57' + (state.sheetBack ? ' · ' + (n >= 53 ? '전용 뒷면 back2' : '뒷면 back') : '');
    var btns = document.querySelectorAll('[data-act="sheet-img"]');
    for (var i = 0; i < btns.length; i++) btns[i].setAttribute('aria-pressed', String(btns[i].getAttribute('data-side') === side));
  }

  /* ═══════════════════════════════════════════
     기록
     ═══════════════════════════════════════════ */
  function sanitizeRecord(r) {
    if (!r || typeof r !== 'object') return null;
    if (typeof r.id !== 'string' || !r.id) return null;
    var ts = Number(r.ts);
    if (!isFinite(ts) || ts <= 0) ts = Date.now();
    var spread = r.spread === 'three' ? 'three' : 'one';
    if (!Array.isArray(r.cards)) return null;
    var needCards = spread === 'three' ? 3 : 1;
    if (r.cards.length !== needCards) return null;
    var posArr = spread === 'three' ? POS3 : POS1;
    var cards = [];
    for (var i = 0; i < r.cards.length; i++) {
      var c = r.cards[i];
      var n = c && Number(c.num);
      if (!Number.isInteger(n) || n < 1 || n > 57) return null;
      cards.push({ num: n, orientation: c.orientation === 'reversed' ? 'reversed' : 'upright', position: typeof c.position === 'string' ? c.position.slice(0, 12) : posArr[i] });
    }
    var entries = {};
    if (r.entries && typeof r.entries === 'object') {
      ['self', 'consult'].forEach(function (m) {
        var e = r.entries[m];
        if (!e || typeof e !== 'object') return;
        if (e.status === 'preview') entries[m] = { status: 'preview', at: Number(e.at) || ts };
        else if (e.status === 'ok' && e.result && typeof e.result === 'object' && typeof e.result.headline === 'string') {
          var res = {};
          Object.keys(e.result).forEach(function (k) { res[k] = e.result[k]; });
          res.mode = m;
          res.spread = spread;
          entries[m] = { status: 'ok', provider: String(e.provider || 'ai'), model: String(e.model || ''), mock: !!e.mock, result: res, at: Number(e.at) || ts };
        }
      });
    }
    var rec = {
      id: r.id.slice(0, 80), ts: ts,
      question: typeof r.question === 'string' ? r.question.slice(0, 500) : '',
      topic: topicValid(r.topic) ? r.topic : '상황 / 이미지',
      subtopic: typeof r.subtopic === 'string' ? r.subtopic.slice(0, 20) : '',
      mode: r.mode === 'consult' ? 'consult' : 'self',
      spread: spread, cards: cards, entries: entries
    };
    if (!rec.entries[rec.mode]) {
      var other = rec.entries.self ? 'self' : (rec.entries.consult ? 'consult' : null);
      if (!other) return null;
      rec.mode = other;
    }
    return rec;
  }
  function renderLog() {
    var list = document.getElementById('log-list');
    var empty = document.getElementById('log-empty');
    var hint = document.getElementById('log-count-hint');
    if (!list) return;
    var hist = histLoad();
    if (hint) hint.textContent = hist.length ? ('총 ' + hist.length + '개의 리딩 · 이 기기 저장소에만 남아 있어요 · 최대 50개') : '질문·카드·심화 리딩을 다시 보고 복사할 수 있어요.';
    if (!hist.length) {
      list.innerHTML = '';
      if (empty) empty.hidden = false;
      return;
    }
    if (empty) empty.hidden = true;
    list.innerHTML = hist.map(function (rec) {
      var entry = (rec.entries && rec.entries[rec.mode]) || null;
      var snippet = '아직 리딩 결과가 없어요.';
      var snippetCls = '';
      if (entry && entry.status === 'ok') snippet = entry.result.headline || '리딩';
      else if (entry && entry.status === 'preview') { snippet = '미리보기 모드 — AI 키 미연결 · 카드 원형만 저장됨'; snippetCls = ' preview'; }
      var qHtml = rec.question ? esc(rec.question) : '<span class="none" style="font-weight:500;">질문 없이</span>';
      var cardsHtml = rec.cards.map(function (c) {
        return '<span class="log-card"><img src="' + imgSrc(c.num) + '" alt=""><span>No.' + c.num + ' ' + esc(cardName(c.num)) + (c.orientation === 'reversed' ? ' <small style="color:var(--pink2);">역</small>' : '') + '</span></span>';
      }).join('');
      return '<div class="log-item" data-id="' + esc(rec.id) + '">' +
        '<div class="log-head">' +
          '<span class="badge ai">' + (rec.mode === 'consult' ? '상담 할 때' : '자점 볼 때') + '</span>' +
          '<span class="badge">' + esc(topicLabel(rec.topic)) + (rec.subtopic ? ' · ' + esc(rec.subtopic) : '') + '</span>' +
          '<span class="badge">' + spreadLabel(rec.spread) + '</span>' +
          '<time>' + esc(fmtShort(rec.ts)) + '</time>' +
        '</div>' +
        '<p class="log-q' + (rec.question ? '' : ' none') + '">' + qHtml + '</p>' +
        '<div class="log-cards">' + cardsHtml + '</div>' +
        '<p class="log-snippet' + snippetCls + '">' + esc(snippet) + '</p>' +
        '<div class="log-foot">' +
          '<button type="button" class="btn primary small" data-act="open-rec" data-id="' + esc(rec.id) + '">다시 보기</button>' +
          '<button type="button" class="btn ghost small" data-act="copy-rec" data-id="' + esc(rec.id) + '">복사</button>' +
          '<button type="button" class="btn danger small" data-act="del-rec" data-id="' + esc(rec.id) + '">삭제</button>' +
        '</div>' +
      '</div>';
    }).join('');
  }
  function findRecord(id) {
    var hist = histLoad();
    for (var i = 0; i < hist.length; i++) if (hist[i].id === id) return hist[i];
    return null;
  }
  function openRecordById(id) {
    var found = findRecord(id);
    if (!found) { flashToast('기록을 찾지 못했어요'); return; }
    var rec = clone(found);
    state.rec = rec;
    state.mode = rec.mode === 'consult' ? 'consult' : 'self';
    state.question = rec.question || '';
    state.topic = rec.topic || state.topic;
    state.subtopic = rec.subtopic || '';
    state.spread = rec.spread === 'three' ? 'three' : 'one';
    lsSet('sri:question', state.question);
    lsSet('sri:topic', state.topic);
    lsSet('sri:subtopic', state.subtopic);
    state.error = null;
    state.loading = false;
    state.reqSeq++;
    setTab('read');
    showStep('result');
    renderResultHead(false);
    renderAIBox();
    window.scrollTo(0, 0);
  }
  function copyRecordById(id) {
    var rec = clone(findRecord(id));
    if (!rec) return;
    var entry = rec.entries && rec.entries[rec.mode];
    if (entry && entry.status === 'ok') doCopy(buildCopyText(rec, entry), '리딩을 복사했습니다');
    else if (entry && entry.status === 'preview') doCopy(buildPreviewCopyText(rec), '카드 원형을 복사했습니다');
    else flashToast('복사할 리딩이 없어요');
  }
  function deleteRecordById(id) {
    var hist = histLoad().filter(function (r) { return r.id !== id; });
    histSave(hist);
    renderLog();
    flashToast('기록을 삭제했습니다');
  }
  function exportBackup() {
    var hist = histLoad();
    var data = { app: 'silla-ai-reading', version: 1, exportedAt: new Date().toISOString(), count: hist.length, history: hist };
    try {
      var blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      var d = new Date();
      a.href = url;
      a.download = 'silla-ai-reading-backup-' + d.getFullYear() + pad2(d.getMonth() + 1) + pad2(d.getDate()) + '.json';
      document.body.appendChild(a); a.click(); document.body.removeChild(a);
      setTimeout(function () { URL.revokeObjectURL(url); }, 3000);
      flashToast('기록 ' + hist.length + '개를 JSON으로 백업했어요');
    } catch (e) {
      flashToast('백업 파일을 만들지 못했어요');
    }
  }
  function handleRestoreFile(file) {
    if (!file) return;
    var reader = new FileReader();
    reader.onload = function () {
      var data;
      try { data = JSON.parse(String(reader.result || '')); } catch (e) { flashToast('백업 파일을 읽지 못했어요. JSON 파일인지 확인해 주세요.'); return; }
      var arr = Array.isArray(data) ? data : (data && Array.isArray(data.history) ? data.history : null);
      if (!arr) { flashToast('백업 파일 형식이 올바르지 않아요.'); return; }
      var cleaned = [];
      for (var i = 0; i < arr.length && cleaned.length < 200; i++) {
        var rec = sanitizeRecord(arr[i]);
        if (rec) cleaned.push(rec);
      }
      if (!cleaned.length) { flashToast('복원할 기록이 없어요.'); return; }
      var cur = histLoad();
      if (cur.length && !window.confirm('현재 기록 ' + cur.length + '개를 백업 파일의 ' + cleaned.length + '개로 복원할까요?')) return;
      cleaned.sort(function (a, b) { return b.ts - a.ts; });
      histSave(cleaned);
      renderLog();
      flashToast(cleaned.length + '개의 기록을 복원했어요');
    };
    reader.onerror = function () { flashToast('파일을 읽지 못했어요'); };
    reader.readAsText(file);
  }

  /* ═══════════════════════════════════════════
     탭 전환 · 초기화 · 이벤트
     ═══════════════════════════════════════════ */
  function setTab(tab) {
    if (['today', 'read', 'deck', 'log'].indexOf(tab) < 0) tab = 'today';
    var changed = state.tab !== tab;
    state.tab = tab;
    var views = { today: 'view-today', read: 'view-read', deck: 'view-deck', log: 'view-log' };
    Object.keys(views).forEach(function (k) {
      var el = document.getElementById(views[k]);
      if (el) el.hidden = (k !== tab);
    });
    var tabs = document.querySelectorAll('.tab[data-tab]');
    for (var i = 0; i < tabs.length; i++) tabs[i].setAttribute('aria-selected', tabs[i].getAttribute('data-tab') === tab ? 'true' : 'false');
    if (tab === 'today') { renderBirth(); renderToday(); renderTodayCard(); renderTodayExplain(); }
    if (tab === 'read') { syncAskUI(); if (state.step === 'result' && state.rec) { renderResultHead(false); renderAIBox(); } }
    if (tab === 'deck') renderDeck();
    if (tab === 'log') renderLog();
    if (changed) { try { history.replaceState(null, '', location.pathname + location.search + '#' + tab); } catch (e) { /* ignore */ } }
  }
  function syncStuck() {
    var w = document.getElementById('tabs-wrap');
    if (!w) return;
    var top = w.getBoundingClientRect().top;
    w.classList.toggle('stuck', top <= 0.5);
  }
  function syncWide() {
    document.documentElement.toggleAttribute('data-wide', window.innerWidth >= 1024);
  }

  function init() {
    setupBirthSelects();
    renderBirth();
    renderToday();
    renderTodayCard();
    syncAskUI();
    renderExampleChips();
    fillDeckSelects();
    renderDeck();
    renderLog();
    initAuth();

    var hash = (location.hash || '').replace('#', '');
    setTab(['today', 'read', 'deck', 'log'].indexOf(hash) >= 0 ? hash : 'today');

    window.addEventListener('scroll', syncStuck, { passive: true });
    window.addEventListener('resize', syncWide);
    syncStuck();
    syncWide();

    if (!/[?&]nosw=1/.test(location.search)) {
      if ('serviceWorker' in navigator) {
        window.addEventListener('load', function () {
          navigator.serviceWorker.register('/sw.js').catch(function () { /* ignore */ });
        });
      }
    }

    if (/[?&]test=1/.test(location.search)) {
      window.__sillaTest = {
        state: state,
        auth: authState,
        setTab: setTab,
        pickCardNum: function (num, orientation) {
          var idx = -1, i;
          for (i = 0; i < state.fanCards.length; i++) {
            if (state.fanCards[i].num === num && !state.picks.some(function (p) { return p.idx === i; })) { idx = i; break; }
          }
          if (idx < 0) {
            for (i = 0; i < state.fanCards.length; i++) {
              if (!state.picks.some(function (p) { return p.idx === i; })) { idx = i; break; }
            }
            if (idx < 0) return;
            state.fanCards[idx] = { num: num, orientation: orientation || 'upright' };
          } else if (orientation) {
            state.fanCards[idx].orientation = orientation;
          }
          pickCard(idx);
        },
        reveal: reveal,
        openRecord: openRecordById,
        scrollToCard: function (n) {
          var el = document.querySelector('.deck-cell[data-num="' + n + '"]');
          if (el) el.scrollIntoView({ block: 'center' });
        },
        deckInspect: function () {
          var cells = document.querySelectorAll('.deck-cell[data-num]');
          var out = [];
          for (var i = 0; i < cells.length; i++) {
            var img = cells[i].querySelector('img');
            out.push({ n: parseInt(cells[i].getAttribute('data-num'), 10), src: img ? img.getAttribute('src') : '' });
          }
          return out;
        }
      };
    }
  }

  /* ───── 이벤트 ───── */
  document.addEventListener('click', function (e) {
    var t = e.target;
    var tabEl = t.closest ? t.closest('[data-tab]') : null;
    if (tabEl && tabEl.classList.contains('tab')) { setTab(tabEl.getAttribute('data-tab')); return; }
    var spEl = t.closest ? t.closest('.spread[data-spread]') : null;
    if (spEl) { setSpread(spEl.getAttribute('data-spread')); return; }
    var actEl = t.closest ? t.closest('[data-act]') : null;
    if (!actEl) return;
    var act = actEl.getAttribute('data-act');
    if (act === 'draw') { drawDaily(); return; }
    if (act === 'today-mode') { state.todayMode = actEl.getAttribute('data-id') === 'consult' ? 'consult' : 'self'; renderTodayExplain(); return; }
    if (act === 'open-card') { var n = parseInt(actEl.getAttribute('data-n'), 10); if (byN[n]) openCardSheet(n); return; }
    if (act === 'mode') { setMode(actEl.getAttribute('data-id')); return; }
    if (act === 'topic') { setTopic(actEl.getAttribute('data-id')); return; }
    if (act === 'subtopic') { toggleSubtopic(actEl.getAttribute('data-id')); return; }
    if (act === 'example') { useExample(actEl.getAttribute('data-topic'), actEl.getAttribute('data-q')); return; }
    if (act === 'to-pick') { goPick(); return; }
    if (act === 'shuffle') { shuffleDeal(); return; }
    if (act === 'pick') { pickCard(parseInt(actEl.getAttribute('data-idx'), 10)); return; }
    if (act === 'reveal') { reveal(); return; }
    if (act === 'back-ask') { showStep('ask'); syncAskUI(); window.scrollTo(0, 0); return; }
    if (act === 'again') { againNewCards(); return; }
    if (act === 'to-ask') { showStep('ask'); syncAskUI(); window.scrollTo(0, 0); return; }
    if (act === 'retry') { if (state.rec) requestReading(state.rec, state.rec.mode || state.mode); return; }
    if (act === 'copy-all') { handleCopyAll(); return; }
    if (act === 'copy-script') { handleCopyScript(); return; }
    if (act === 'open-rec') { openRecordById(actEl.getAttribute('data-id')); return; }
    if (act === 'copy-rec') { copyRecordById(actEl.getAttribute('data-id')); return; }
    if (act === 'del-rec') { deleteRecordById(actEl.getAttribute('data-id')); return; }
    if (act === 'sheet-img') { setSheetSide(actEl.getAttribute('data-side')); return; }
  });

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && state.sheetN) closeSheet();
    if ((e.key === 'Enter' || e.key === ' ') && e.target && e.target.id === 'oday-card') { e.preventDefault(); toggleTodayFlip(); }
    if ((e.key === 'Enter' || e.key === ' ') && e.target && e.target.classList && e.target.classList.contains('flip-card')) { e.preventDefault(); var n = parseInt(e.target.getAttribute('data-n'), 10); if (byN[n]) openCardSheet(n); }
  });

  document.addEventListener('change', function (e) {
    var id = e.target && e.target.id;
    if (id === 'sel-year' || id === 'sel-month' || id === 'sel-day') { readBirthInputs(); return; }
    if (id === 'deck-group') { state.deckGroup = e.target.value; renderDeck(); return; }
    if (id === 'deck-jump') {
      var n = parseInt(e.target.value, 10);
      if (byN[n]) {
        state.deckSearch = ''; state.deckGroup = 'all';
        var s = document.getElementById('deck-search'); if (s) s.value = '';
        var g = document.getElementById('deck-group'); if (g) g.value = 'all';
        renderDeck();
        openCardSheet(n);
      }
      return;
    }
    if (id === 'restore-file') {
      handleRestoreFile(e.target.files && e.target.files[0]);
      e.target.value = '';
      return;
    }
  });

  document.addEventListener('input', function (e) {
    var id = e.target && e.target.id;
    if (id === 'question-input') {
      state.question = String(e.target.value || '').slice(0, 500);
      lsSet('sri:question', state.question);
      updateQCount();
      return;
    }
    if (id === 'deck-search') {
      state.deckSearch = e.target.value || '';
      renderDeck();
      return;
    }
    if (id === 'gate-last4') {
      var digits = String(e.target.value || '').replace(/\D/g, '').slice(0, 4);
      if (e.target.value !== digits) e.target.value = digits;
      return;
    }
  });

  document.addEventListener('submit', function (e) {
    if (e.target && e.target.id === 'gate-form') { handleGateSubmit(e); }
  });

  var _inited = false;
  function initOnce() { if (_inited) return; _inited = true; init(); }
  document.addEventListener('DOMContentLoaded', initOnce);
  if (document.readyState !== 'loading') { initOnce(); }

  document.addEventListener('click', function (e) {
    var t = e.target;
    if (!t || !t.closest) return;
    if (t.closest('#oday-card')) { toggleTodayFlip(); return; }
    if (t.closest('#sheet-close')) { closeSheet(); return; }
    if (t.id === 'sheet-mask') { closeSheet(); return; }
    if (t.closest('#deck-back-toggle')) { state.deckBacks = !state.deckBacks; renderDeck(); return; }
    if (t.closest('#btn-export')) { exportBackup(); return; }
    if (t.closest('#btn-restore')) { var f = document.getElementById('restore-file'); if (f) f.click(); return; }
    if (t.closest('#btn-logout')) { handleLogout(); return; }
  });
})();

/* 앱 설치 안내 — 이미 앱으로 열렸으면 숨김 */
(function () {
  var guide = document.getElementById('install-guide');
  if (!guide) return;
  var standalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone;
  if (standalone || localStorage.getItem('silla-install-guide-closed')) return;
  var isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent);
  var text = document.getElementById('install-text');
  var btn = document.getElementById('install-btn');
  if (isIOS) {
    text.textContent = '아이폰은 아래 공유 버튼(⬆)을 누르고 “홈 화면에 추가”를 고르면 앱처럼 열려요.';
    guide.hidden = false;
  }
  var deferred = null;
  window.addEventListener('beforeinstallprompt', function (e) {
    e.preventDefault(); deferred = e;
    text.textContent = '버튼 한 번이면 홈 화면에 앱으로 설치돼요.';
    btn.hidden = false; guide.hidden = false;
  });
  btn.addEventListener('click', function () {
    if (!deferred) return;
    deferred.prompt();
    deferred.userChoice.then(function () { guide.hidden = true; deferred = null; });
  });
  document.getElementById('install-close').addEventListener('click', function () {
    guide.hidden = true;
    try { localStorage.setItem('silla-install-guide-closed', '1'); } catch (e) {}
  });
})();
