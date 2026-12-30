/* ════════════════════════════════════════════════════════════════════
   Whispers of Silla — English front-end (/en/app-en.js, zero-build vanilla JS)
   · 4 tabs: Today · Reading (AI live reading) · Deck (57 cards) · Journal
   · Access: one-time activation (code + email) → unlimited return (email)
   · Card art: original files from /cards/ untouched, object-fit: contain
     (card 14 has its own 1612/2836 ratio; Joker 53–57 use back2.webp)
   · AI reading: POST /api/en-reading  ·  access: /api/en-verify
   · Journal & "cards drawn" stay in this browser's localStorage only.
   ════════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';

  /* ───── Data ───── */
  var CARDS = window.SINRA_EN_CARDS || [];
  var byN = {};
  CARDS.forEach(function (c) { byN[c.n] = c; });

  var TODAY_D = new Date();
  var TODAY = { y: TODAY_D.getFullYear(), m: TODAY_D.getMonth() + 1, d: TODAY_D.getDate(), w: TODAY_D.getDay() };
  var TK = TODAY.y * 10000 + TODAY.m * 100 + TODAY.d;
  var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  var WEEK = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

  var TOPICS = [
    { id: 'love', label: 'Love & Reunion' },
    { id: 'work', label: 'Career & Business' },
    { id: 'money', label: 'Wealth' },
    { id: 'people', label: 'Relationships' },
    { id: 'study', label: 'Study & Direction' },
    { id: 'mind', label: 'General & Today' }
  ];
  var SUBTOPICS = [
    { id: 'talking', label: 'Talking Stage' },
    { id: 'partner', label: 'In a Relationship' },
    { id: 'unrequited', label: 'Unrequited Love' },
    { id: 'reunion', label: 'Reunion' }
  ];
  var EXAMPLES = [
    { topic: 'work', q: 'Is it a good time to change jobs?' },
    { topic: 'money', q: 'Will my income flow be okay this month?' },
    { topic: 'love', q: 'Could we find our way back to each other?' },
    { topic: 'work', q: 'Should I push my new idea now?' },
    { topic: 'mind', q: 'What should I watch for this week?' }
  ];
  var POS1 = ['Today\'s Card'];
  var POS3 = ['Past', 'Present', 'Future'];
  var GROUPS = [
    { id: 'all', label: 'All 57 cards' },
    { id: 'g1', label: '1–12 · Beginnings', title: 'Beginnings & Royalty', sub: '1–12 · the birth of the kingdom', from: 1, to: 12 },
    { id: 'g2', label: '13–21 · Hwarang', title: 'Flower Knights & Court Culture', sub: '13–21 · Hwarang and palace culture', from: 13, to: 21 },
    { id: 'g3', label: '22–30 · Art', title: 'Art & Protection', sub: '22–30 · art, music and guardians', from: 22, to: 30 },
    { id: 'g4', label: '31–42 · Legends', title: 'Legends & Faith', sub: '31–42 · sea, legend and Buddhism', from: 31, to: 42 },
    { id: 'g5', label: '43–52 · Sacred', title: 'Sacred Places & Prayer', sub: '43–52 · shrines, bells and prayer', from: 43, to: 52 },
    { id: 'g6', label: '53–57 · Joker', title: 'Joker · Wildcard', sub: '53–57 · the five Joker cards · their own back design', from: 53, to: 57 }
  ];

  /* ───── Small helpers ───── */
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
  function isJokerNum(n) { return n >= 53 && n <= 57; }
  function cardName(n) { return byN[n] ? byN[n].name : ('No.' + n); }
  function shortCore(core) { return String(core || '').replace(/\s*\([^()]*\)\s*$/, '').trim(); }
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
    return MONTHS[d.getMonth()].slice(0, 3) + ' ' + d.getDate() + ' (' + WEEK[d.getDay()].slice(0, 3) + ') ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  }
  function fmtShort(ts) {
    var d = new Date(ts);
    return MONTHS[d.getMonth()].slice(0, 3) + ' ' + d.getDate() + ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  }
  function topicLabel(id) { for (var i = 0; i < TOPICS.length; i++) if (TOPICS[i].id === id) return TOPICS[i].label; return 'General & Today'; }
  function topicValid(id) { for (var i = 0; i < TOPICS.length; i++) if (TOPICS[i].id === id) return true; return false; }
  function subLabel(id) { for (var i = 0; i < SUBTOPICS.length; i++) if (SUBTOPICS[i].id === id) return SUBTOPICS[i].label; return ''; }
  function subValid(id) { for (var i = 0; i < SUBTOPICS.length; i++) if (SUBTOPICS[i].id === id) return true; return false; }
  function spreadLabel(sp) { return sp === 'three' ? 'Three Cards' : 'One Card'; }
  function modeLabel(m) { return m === 'consult' ? 'Read for a Client' : 'Read for Myself'; }
  function oriLabel(o) { return o === 'reversed' ? 'Reversed' : 'Upright'; }

  /* ───── Client-side literal-word filter (same rule as server lib/en-prompt.js; for preview & today card) ───── */
  var LITERAL_RE = /(pregnan\w*|childbirth|sexual\s+(?:response|experience|stamina|compatibility|intimacy|desire|vitality|connection|attraction|energy|interest|pleasure)|vaginal\s+lubrication|arousal|genitals?|ovulation|menstruation|erection|orgasm\w*|sperm|uterus|womb|fetus|embryo|newborn|illness(?:es)?|diseases?|disorders?|fertility|breastfeeding|semen|libido|virginity|contraception|abortion|miscarriage)/i;
  var ALLOW_CONTEXT_RE = /\b(pregnan\w*|baby|babies|childbirth|postpartum|breastfeed\w*|fertility|ivf|sex|sexual|intimacy|intimate|libido|health|healthy|illness|disease|disorder|surgery|hospital|medication|medicine|doctor|medical|body|menstrua\w*|periods?|ovulation|gynecolog\w*|conceive|conceiving|maternity|newborn|pregnancy test)\b/i;
  var LITERAL_RULES = [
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
    var c = original[0];
    if (c >= 'A' && c <= 'Z') return replacement.charAt(0).toUpperCase() + replacement.slice(1);
    return replacement;
  }
  function scrubLiteral(input) {
    if (input == null) return '';
    var s = String(input);
    for (var i = 0; i < LITERAL_RULES.length; i++) {
      (function (rule) {
        s = s.replace(rule[0], function (m, offset, whole) {
          var before = String(whole).slice(0, offset);
          var startsSentence = offset === 0 || /(^|[.!?:\n])\s*$/.test(before);
          return matchCase(m, rule[1], startsSentence);
        });
      })(LITERAL_RULES[i]);
    }
    s = s
      .replace(/\b(a new beginning|a new chapter|magnetic vitality|life force|health setback)\b(?:\s*(?:and|or|,|\/|·)\s*\1\b)+/gi, '$1')
      .replace(/\s{2,}/g, ' ')
      .trim();
    return s;
  }
  function questionAllowsLiteral(q) { return ALLOW_CONTEXT_RE.test(String(q || '')); }
  function scrubMaybe(t, allow) { return allow ? String(t || '') : scrubLiteral(t); }
  function cleanCoreClient(core, allow) {
    if (allow) return String(core || '');
    var s = String(core || '');
    s = s.replace(/\s*\(([^()]*)\)\s*$/, function (m, inner) { return LITERAL_RE.test(inner) ? '' : m; });
    return scrubLiteral(s);
  }
  function safeKeywords(list, allow, fallbackCards, max) {
    var out = [];
    var arr = Array.isArray(list) ? list : (typeof list === 'string' ? list.split(/[,·/|]/) : []);
    for (var i = 0; i < arr.length; i++) {
      var item = arr[i];
      var k = typeof item === 'string' ? item : (item && (item.keyword || item.k || item.text || item.name));
      k = String(k == null ? '' : k).replace(/^[-•·\s\d.]+/, '').trim().slice(0, 60);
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
        var kws = (fallbackCards[a] && fallbackCards[a].keywords) || [];
        for (var b = 0; b < kws.length && out.length < 2; b++) {
          var raw = kws[b];
          if (!allow && LITERAL_RE.test(raw)) continue;
          var kk = allow ? String(raw) : scrubLiteral(raw);
          if (!kk) continue;
          if (!allow && LITERAL_RE.test(kk)) continue;
          var dup2 = false;
          for (var c = 0; c < out.length; c++) if (out[c].toLowerCase() === kk.toLowerCase()) dup2 = true;
          if (!dup2) out.push(kk.slice(0, 60));
        }
      }
    }
    return out.slice(0, max);
  }

  /* ───── State ───── */
  var savedTopic = lsGet('sre:topic');
  var savedSub = lsGet('sre:subtopic');
  var state = {
    tab: 'today',
    step: 'ask',
    topic: topicValid(savedTopic) ? savedTopic : 'love',
    subtopic: subValid(savedSub) ? savedSub : '',
    mode: lsGet('sre:mode') === 'consult' ? 'consult' : 'self',
    question: lsGet('sre:question') || '',
    spread: 'one',
    picks: [],
    fanCards: [],
    rec: null,
    loading: false,
    loadingMode: null,
    error: null,
    reqSeq: 0,
    todayNum: 0,
    todayFlipped: false,
    deckSearch: '',
    deckGroup: 'all',
    deckBacks: false,
    sheetN: 0,
    sheetBack: false,
    ticker: null,
    tickIdx: 0
  };
  if (state.topic !== 'love') state.subtopic = '';

  /* ───── Access gate: one-time activation (code + email) / returning reader (email) ───── */
  var AUTH_KEY = 'sre:auth';
  var authState = { token: lsGet(AUTH_KEY) || '', email: '', maskedEmail: '', code: '', open: true, busy: false, tab: 'activate', pending: null };

  function authHeaders(extra) {
    var h = extra || {};
    if (authState.token) h['Authorization'] = 'Bearer ' + authState.token;
    return h;
  }
  function maskEmailClient(e) {
    e = String(e || '').trim().toLowerCase();
    var at = e.indexOf('@');
    if (at <= 0) return '***';
    var local = e.slice(0, at), dom = e.slice(at + 1);
    var keep = local.length <= 2 ? local.slice(0, 1) : local.slice(0, 2);
    return keep + '***@' + dom;
  }
  function normalizeCodeClient(input) {
    var s = String(input == null ? '' : input).toUpperCase().replace(/[\s\u2010-\u2015\u2212_]/g, '-').replace(/[^A-Z0-9-]/g, '');
    s = s.replace(/-+/g, '-').replace(/^-+|-+$/g, '');
    if (/^[A-Z0-9]{8}$/.test(s)) s = s.slice(0, 4) + '-' + s.slice(4);
    return s;
  }
  function emailLooksValid(e) { return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(e || '').trim()); }

  function gateErrorEl(tab) { return document.getElementById(tab === 'login' ? 'gate-error-login' : 'gate-error-activate'); }
  function showGateError(tab, msg) {
    var ids = ['activate', 'login'];
    ids.forEach(function (t) {
      var el = gateErrorEl(t);
      if (!el) return;
      if (t === tab) { el.textContent = msg || ''; el.hidden = !msg; }
      else if (!msg) { el.hidden = true; }
    });
  }
  function setGateTab(tab) {
    authState.tab = tab === 'login' ? 'login' : 'activate';
    var tabs = document.querySelectorAll('.gate-tab[data-gate-tab]');
    for (var i = 0; i < tabs.length; i++) tabs[i].setAttribute('aria-selected', tabs[i].getAttribute('data-gate-tab') === authState.tab ? 'true' : 'false');
    var fa = document.getElementById('gate-form-activate');
    var fl = document.getElementById('gate-form-login');
    if (fa) fa.hidden = authState.tab !== 'activate';
    if (fl) fl.hidden = authState.tab !== 'login';
    showGateError(authState.tab, '');
    var focusEl = document.getElementById(authState.tab === 'login' ? 'gate-login-email' : (document.getElementById('gate-code') && document.getElementById('gate-code').value ? 'gate-email' : 'gate-code'));
    if (focusEl && authState.open) setTimeout(function () { try { focusEl.focus(); } catch (e) { /* ignore */ } }, 30);
  }
  function setWhoami() {
    var box = document.getElementById('whoami');
    var nm = document.getElementById('who-name');
    if (!box || !nm) return;
    if (authState.maskedEmail) { nm.textContent = 'Signed in as ' + authState.maskedEmail; box.hidden = false; }
    else { box.hidden = true; }
  }
  function gateBusy(on, tab) {
    authState.busy = !!on;
    var btn = document.getElementById(tab === 'login' ? 'gate-submit-login' : 'gate-submit-activate');
    if (btn) { btn.disabled = !!on; btn.textContent = on ? 'Checking…' : (tab === 'login' ? 'Sign In' : 'Activate & Enter'); }
  }
  function setGateOpen(open, opts) {
    var o = opts || {};
    authState.open = !!open;
    var gate = document.getElementById('gate');
    var wrap = document.getElementById('app-wrap');
    var checking = document.getElementById('gate-checking');
    document.body.classList.toggle('gate-open', !!open);
    if (gate) gate.hidden = !open;
    if (wrap) wrap.setAttribute('aria-hidden', open ? 'true' : 'false');
    if (checking) checking.hidden = true;
    if (open) {
      setGateTab(o.tab || authState.tab || 'activate');
      if (o.msg) showGateError(authState.tab, o.msg);
      if (!o.keepFocus) {
        if (authState.tab === 'activate' && !(document.getElementById('gate-code') || {}).value) {
          var c = document.getElementById('gate-code');
          if (c) setTimeout(function () { try { c.focus(); } catch (e) { /* ignore */ } }, 40);
        }
      }
    } else {
      showGateError('activate', ''); showGateError('login', '');
      gateBusy(false, 'activate'); gateBusy(false, 'login');
    }
  }
  function authEntered(data) {
    if (data.token) { authState.token = data.token; lsSet(AUTH_KEY, data.token); }
    authState.email = data.email || '';
    authState.maskedEmail = data.maskedEmail || maskEmailClient(data.email || '');
    authState.code = data.code || '';
    setWhoami();
    setGateOpen(false);
    var pending = authState.pending;
    authState.pending = null;
    if (pending && pending.rec) requestReading(pending.rec, pending.mode);
  }
  function authLost(msg, tab) {
    authState.token = '';
    authState.email = '';
    authState.maskedEmail = '';
    authState.code = '';
    lsDel(AUTH_KEY);
    setWhoami();
    setGateOpen(true, { tab: tab || 'login', msg: msg || '' });
  }
  function initAuth() {
    var gate = document.getElementById('gate');
    if (gate) gate.hidden = false;
    document.body.classList.add('gate-open');
    var wrap = document.getElementById('app-wrap');
    if (wrap) wrap.setAttribute('aria-hidden', 'true');
    var checking = document.getElementById('gate-checking');
    if (checking) checking.hidden = false;
    var fa = document.getElementById('gate-form-activate');
    var fl = document.getElementById('gate-form-login');
    if (fa) fa.hidden = true;
    if (fl) fl.hidden = true;

    fetch('/api/en-verify', { method: 'GET', headers: authHeaders(), credentials: 'same-origin' })
      .then(function (res) { return res.json().then(function (j) { return { status: res.status, body: j }; }, function () { return { status: res.status, body: {} }; }); })
      .then(function (r) {
        var b = r.body || {};
        if (r.status === 200 && b.ok) {
          authEntered(b);
          return;
        }
        if (authState.token) { authState.token = ''; lsDel(AUTH_KEY); }
        setGateOpen(true, { tab: authState.tab || 'activate' });
      })
      .catch(function () {
        if (authState.token) { authState.token = ''; lsDel(AUTH_KEY); }
        setGateOpen(true, { tab: authState.tab || 'activate', msg: '' });
        var err = document.getElementById('gate-checking');
        if (err) { err.hidden = true; }
        showGateError(authState.tab || 'activate', 'We could not reach the server. Check your connection and try again.');
      });
  }
  function handleActivateSubmit(ev) {
    if (ev) ev.preventDefault();
    if (authState.busy) return;
    var codeEl = document.getElementById('gate-code');
    var emailEl = document.getElementById('gate-email');
    var code = normalizeCodeClient(codeEl ? codeEl.value : '');
    var email = String(emailEl ? emailEl.value : '').trim();
    if (code.length < 6) { showGateError('activate', 'Please enter the access code from your card\'s QR sticker (e.g. ABCD-EFGH).'); if (codeEl) codeEl.focus(); return; }
    if (!emailLooksValid(email)) { showGateError('activate', 'Please enter a valid email address.'); if (emailEl) emailEl.focus(); return; }
    showGateError('activate', '');
    gateBusy(true, 'activate');
    fetch('/api/en-verify', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin',
      body: JSON.stringify({ mode: 'activate', code: code, email: email })
    }).then(function (res) {
      return res.json().then(function (j) { return { status: res.status, body: j }; }, function () { return { status: res.status, body: { ok: false, message: 'The server response could not be read. Please try again.' } }; });
    }).then(function (r) {
      gateBusy(false, 'activate');
      var b = r.body || {};
      if (r.status === 200 && b.ok) {
        stripCodeFromUrl();
        authEntered(b);
        flashToast(b.alreadyActivated ? 'Welcome back — your code was already linked to this email' : 'Welcome! Your code is now linked to your email');
        return;
      }
      showGateError('activate', b.message || 'We could not activate this code. Please try again.');
    }).catch(function () {
      gateBusy(false, 'activate');
      showGateError('activate', 'We could not reach the server. Check your connection and try again.');
    });
  }
  function handleLoginSubmit(ev) {
    if (ev) ev.preventDefault();
    if (authState.busy) return;
    var emailEl = document.getElementById('gate-login-email');
    var email = String(emailEl ? emailEl.value : '').trim();
    if (!emailLooksValid(email)) { showGateError('login', 'Please enter the email you registered.'); if (emailEl) emailEl.focus(); return; }
    showGateError('login', '');
    gateBusy(true, 'login');
    fetch('/api/en-verify', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin',
      body: JSON.stringify({ mode: 'login', email: email })
    }).then(function (res) {
      return res.json().then(function (j) { return { status: res.status, body: j }; }, function () { return { status: res.status, body: { ok: false, message: 'The server response could not be read. Please try again.' } }; });
    }).then(function (r) {
      gateBusy(false, 'login');
      var b = r.body || {};
      if (r.status === 200 && b.ok) {
        authEntered(b);
        flashToast('Welcome back!');
        return;
      }
      showGateError('login', b.message || 'We could not sign you in. Please check your email and try again.');
    }).catch(function () {
      gateBusy(false, 'login');
      showGateError('login', 'We could not reach the server. Check your connection and try again.');
    });
  }
  function handleLogout() {
    fetch('/api/en-verify', { method: 'DELETE', credentials: 'same-origin', headers: authHeaders() }).catch(function () {});
    authState.pending = null;
    authLost('', 'login');
    flashToast('Signed out');
  }
  function stripCodeFromUrl() {
    try {
      var u = new URL(location.href);
      if (u.searchParams.has('code')) {
        u.searchParams.delete('code');
        history.replaceState(null, '', u.pathname + (u.search ? u.search : '') + (u.hash || ''));
      }
    } catch (e) { /* ignore */ }
  }

  /* ───── Journal & seen-cards storage (this device only) ───── */
  function validRecShape(r) {
    return !!(r && typeof r === 'object' && typeof r.id === 'string' && typeof r.ts === 'number' && isFinite(r.ts) && Array.isArray(r.cards));
  }
  function histLoad() {
    try {
      var a = JSON.parse(lsGet('sre:journal') || '[]');
      if (!Array.isArray(a)) return [];
      return a.filter(validRecShape).sort(function (x, y) { return y.ts - x.ts; });
    } catch (e) { return []; }
  }
  function histSave(arr) { lsSet('sre:journal', JSON.stringify(arr.slice(0, 50))); }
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
    try { a = JSON.parse(lsGet('sre:seen') || '[]'); } catch (e) { a = []; }
    if (!Array.isArray(a)) a = [];
    if (a.indexOf(n) < 0) { a.push(n); lsSet('sre:seen', JSON.stringify(a)); }
  }
  function seenSet() {
    var set = {};
    try {
      var a = JSON.parse(lsGet('sre:seen') || '[]');
      if (Array.isArray(a)) a.forEach(function (n) { if (byN[n]) set[n] = true; });
    } catch (e) { /* ignore */ }
    histLoad().forEach(function (r) {
      (r.cards || []).forEach(function (c) { if (c && byN[c.num]) set[c.num] = true; });
    });
    return set;
  }

  /* ───── Toast · clipboard ───── */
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
      flashToast(ok ? (okMsg || 'Copied') : 'Copy failed. Press and hold to copy manually.');
    });
  }

  /* ═══════════════════════════════════════════
     TODAY — Card of the Day
     ═══════════════════════════════════════════ */
  function dailyCard() { return (hashStr('ws-en-card:' + TK) % 57) + 1; }
  function dailyOrientation() { return (hashStr('ws-en-ori:' + TK) % 100) < 20 ? 'reversed' : 'upright'; }
  function drawStoreKey() { return 'sre:draw:' + TK; }
  function todayPick() {
    var raw = lsGet(drawStoreKey());
    if (raw) {
      var parts = String(raw).split('|');
      var n = parseInt(parts[0], 10);
      if (byN[n]) return { num: n, orientation: parts[1] === 'reversed' ? 'reversed' : 'upright', assigned: true };
    }
    return { num: dailyCard(), orientation: dailyOrientation(), assigned: false };
  }
  function renderTodayHead() {
    var el = document.getElementById('today-date');
    if (el) el.textContent = MONTHS[TODAY.m - 1] + ' ' + TODAY.d + ', ' + TODAY.y;
  }
  function renderTodayCard() {
    var pick = todayPick();
    state.todayNum = pick.num;
    state.todayOri = pick.orientation;
    var c = byN[pick.num];
    var cardEl = document.getElementById('oday-card');
    var inner = document.getElementById('oday-inner');
    var backImg = document.getElementById('oday-back');
    var frontImg = document.getElementById('oday-img');
    var cap = document.getElementById('oday-cap');
    var btns = document.getElementById('oday-btns');
    if (!cardEl || !c) return;
    cardEl.classList.toggle('ar-narrow', isNarrow(pick.num));
    if (backImg) backImg.src = backSrc(pick.num);
    if (frontImg) { frontImg.src = imgSrc(pick.num); frontImg.alt = 'No.' + pick.num + ' ' + c.name; }
    if (inner) inner.classList.toggle('flipped', !!state.todayFlipped);
    if (cap) {
      if (state.todayFlipped) {
        cap.innerHTML = 'No.' + c.n + ' · ' + esc(c.name) + ' <span class="ori-badge' + (pick.orientation === 'reversed' ? ' rev' : '') + '" style="vertical-align:middle;">' + oriLabel(pick.orientation) + '</span><small>' + esc(scrubLiteral(shortCore(c.core))) + '</small>';
      } else {
        cap.textContent = pick.assigned ? 'Tap to turn today\'s card over' : 'Tap the card to hear today\'s whisper';
      }
    }
    if (btns) {
      if (state.todayFlipped) btns.innerHTML = '';
      else btns.innerHTML = '<button type="button" class="btn primary" id="btn-draw" data-act="draw">' + (pick.assigned ? 'Turn today\'s card' : 'Draw today\'s card') + '</button>';
    }
  }
  function drawDaily() {
    var pick = todayPick();
    if (!pick.assigned) { lsSet(drawStoreKey(), pick.num + '|' + pick.orientation); addSeen(pick.num); }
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
    var allow = false;
    var kws = safeKeywords(c.keywords, allow, [c], 5);
    var meanings = ((state.todayOri === 'reversed' ? c.reversed : c.upright) || []).slice(0, 3);
    box.innerHTML =
      '<div class="panel ai-card fade-in">' +
        '<p class="oday-card-title">No.' + c.n + ' ' + esc(c.name) + '<small>' + esc(scrubLiteral(c.sub || '')) + '</small></p>' +
        '<div class="kw-row" style="justify-content:center;margin-top:10px;">' +
          '<span class="ori-badge' + (state.todayOri === 'reversed' ? ' rev' : '') + '">' + oriLabel(state.todayOri) + '</span>' +
          (isJokerNum(c.n) ? '<span class="joker-flag" style="margin-top:0;">Joker · Wildcard</span>' : '') +
        '</div>' +
        '<span class="ai-mode-label" style="display:block; margin-top:12px;">Core theme</span>' +
        '<div class="ai-headline" style="font-size:18px;">' + esc(cleanCoreClient(c.core, allow)) + '</div>' +
        meanings.map(function (m) { return '<div class="take plain"><b>' + esc(scrubMaybe(m.t, allow)) + '</b><p>' + esc(scrubMaybe(m.d, allow)) + '</p></div>'; }).join('') +
        (kws.length ? '<div class="kw-row" style="margin-top:10px;">' + kws.map(function (k) { return '<span class="kw-chip">' + esc(k) + '</span>'; }).join('') + '</div>' : '') +
        '<div class="preview-actions" style="margin-top:12px;"><button type="button" class="btn ghost small" data-act="open-card" data-n="' + c.n + '">Open the full guide in the Deck →</button></div>' +
      '</div>';
  }

  /* ═══════════════════════════════════════════
     READING — question · lens · spread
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
    if (wrap) wrap.hidden = state.topic !== 'love';
  }
  function renderModeChips() {
    var box = document.getElementById('mode-chips');
    if (!box) return;
    box.innerHTML =
      '<button type="button" class="mode-chip" data-act="mode" data-id="self" aria-pressed="' + (state.mode === 'self') + '"><b>Read for Myself</b><span>A personal lens to act on today</span></button>' +
      '<button type="button" class="mode-chip" data-act="mode" data-id="consult" aria-pressed="' + (state.mode === 'consult') + '"><b>Read for a Client</b><span>Evidence and a script to say aloud</span></button>';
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
    if (id !== 'love') state.subtopic = '';
    lsSet('sre:topic', state.topic);
    lsSet('sre:subtopic', state.subtopic);
    renderTopicChips();
    renderSubtopicChips();
    syncSubtopicRow();
  }
  function toggleSubtopic(id) {
    if (!subValid(id)) return;
    state.subtopic = state.subtopic === id ? '' : id;
    lsSet('sre:subtopic', state.subtopic);
    renderSubtopicChips();
  }
  function useExample(topic, q) {
    state.question = q || '';
    if (topic && topicValid(topic)) {
      state.topic = topic;
      if (topic !== 'love') state.subtopic = '';
    }
    lsSet('sre:question', state.question);
    lsSet('sre:topic', state.topic);
    lsSet('sre:subtopic', state.subtopic);
    syncAskUI();
    var inp = document.getElementById('question-input');
    if (inp) { inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); }
    flashToast('Example question added — feel free to edit it');
  }
  function setMode(mode) {
    mode = mode === 'consult' ? 'consult' : 'self';
    state.mode = mode;
    lsSet('sre:mode', mode);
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
    if (inp) { state.question = String(inp.value || '').trim().slice(0, 500); lsSet('sre:question', state.question); }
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
    var count = fanCount();
    var chosen = shuffle(CARDS.map(function (c) { return c.n; })).slice(0, count);
    // Each shuffle keeps at least one Joker card (53–57) in the fan so its own back (back2) shows.
    if (!chosen.some(isJokerNum)) {
      var jokers = [53, 54, 55, 56, 57];
      chosen[Math.floor(Math.random() * chosen.length)] = jokers[Math.floor(Math.random() * jokers.length)];
    }
    state.fanCards = shuffle(chosen).map(function (n) { return { num: n, orientation: Math.random() < 0.22 ? 'reversed' : 'upright' }; });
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
      hint.innerHTML = (state.spread === 'three' ? 'Past · Present · Future — pick three cards in order' : 'Pick the one card that answers your question') +
        '<small>' + (left > 0 ? (left === 1 ? '1 more card to go' : left + ' more cards to go') : '✦ All set — tap \'Turn them over\'') + '</small>';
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
        var bgUrl = backSrc(state.fanCards[k].num);
        fh += '<button type="button" class="fan-back' + (gone ? ' gone' : '') + '" data-act="pick" data-idx="' + k + '" aria-label="Choose card ' + (k + 1) + '" style="--dx:' + dx.toFixed(1) + 'px;--dy:' + dy.toFixed(1) + 'px;--rot:' + rot.toFixed(1) + 'deg;--z:' + z + '"' + (gone ? ' tabindex="-1" aria-hidden="true"' : '') + '><span class="face" style="background-image:url(\'' + bgUrl + '\')"></span></button>';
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
      subtopic: state.topic === 'love' ? (state.subtopic || '') : '',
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
      var qHtml = rec.question ? esc(rec.question) : '<span class="none">No question — reading the flow of ' + esc(topicLabel(rec.topic)) + '</span>';
      echo.innerHTML =
        '<div class="meta">' +
          '<span class="badge ai">' + modeLabel(rec.mode) + '</span>' +
          '<span class="badge">' + esc(topicLabel(rec.topic)) + (rec.subtopic ? ' · ' + esc(subLabel(rec.subtopic) || rec.subtopic) : '') + '</span>' +
          '<span class="badge">' + (rec.spread === 'three' ? 'Three Cards · Past → Present → Future' : 'One Card') + '</span>' +
          (rec.cards.some(function (c) { return isJokerNum(c.num); }) ? '<span class="badge gold">Joker · Wildcard</span>' : '') +
        '</div>' +
        '<p class="q' + (rec.question ? '' : ' none') + '">' + qHtml + '</p>';
    }
    if (mm) {
      mm.innerHTML =
        '<span class="mode-mini-lab">Lens</span>' +
        '<button type="button" data-act="mode" data-id="self" aria-pressed="' + (rec.mode === 'self') + '">Read for Myself</button>' +
        '<button type="button" data-act="mode" data-id="consult" aria-pressed="' + (rec.mode === 'consult') + '">Read for a Client</button>';
    }
    if (rr) {
      rr.className = 'reveal-row ' + (rec.cards.length === 1 ? 'one' : 'three');
      rr.innerHTML = rec.cards.map(function (c) {
        var card = byN[c.num];
        if (!card) return '';
        return '<div class="flip-wrap">' +
          '<div class="flip-card' + (isNarrow(c.num) ? ' ar-narrow' : '') + (animate ? '' : ' flipped') + '" data-act="open-card" data-n="' + c.num + '" role="button" tabindex="0" aria-label="No.' + c.num + ' ' + esc(card.name) + ' — open details">' +
            '<div class="flip-inner">' +
              '<div class="flip-face flip-back"><img src="' + backSrc(c.num) + '" alt="Card back"></div>' +
              '<div class="flip-face flip-front"><img src="' + imgSrc(c.num) + '" alt="No.' + c.num + ' ' + esc(card.name) + '"></div>' +
            '</div>' +
          '</div>' +
          '<span class="pos-label' + (animate ? '' : ' on') + '">' + esc(c.position) + '</span>' +
          '<span class="card-mini-name">No.' + c.num + ' ' + esc(card.name) + '</span>' +
          (c.orientation === 'reversed' ? '<span class="ori-badge rev">Reversed</span>' : '<span class="ori-badge">Upright</span>') +
          (isJokerNum(c.num) ? '<span class="joker-flag">Joker · Wildcard</span>' : '') +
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

  /* ───── AI call ───── */
  function requestReading(rec, mode) {
    if (!rec) return;
    var seq = ++state.reqSeq;
    state.loading = true;
    state.loadingMode = mode;
    state.error = null;
    renderAIBox();
    var payload = {
      question: rec.question || '',
      topic: rec.topic || 'mind',
      subTopic: rec.subtopic || '',
      mode: mode === 'consult' ? 'consult' : 'self',
      spread: rec.spread === 'three' ? 'three' : 'one',
      cards: rec.cards.map(function (c) { return { num: c.num, orientation: c.orientation }; })
    };
    fetch('/api/en-reading', {
      method: 'POST',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      credentials: 'same-origin',
      body: JSON.stringify(payload)
    }).then(function (res) {
      return res.json().then(function (j) { return { status: res.status, body: j }; }, function () {
        return { status: res.status, body: { ok: false, code: 'bad_response', message: 'The server response could not be read.' } };
      });
    }).then(function (r) {
      if (state.reqSeq !== seq || state.rec !== rec) return;
      var body = r.body || {};
      if (r.status === 401 || body.code === 'unauthorized') {
        authState.pending = { rec: rec, mode: mode };
        state.loading = false;
        state.loadingMode = null;
        state.error = null;
        authLost('Your session ended. Sign in again with your registered email — your reading will continue automatically.', 'login');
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
        state.error = { mode: mode, code: body.code || ('http_' + r.status), message: body.message || 'We could not get the reading. Please try again in a moment.' };
      }
    }).catch(function () {
      if (state.reqSeq !== seq || state.rec !== rec) return;
      state.error = { mode: mode, code: 'network', message: 'We could not reach the server. Check your connection and try again.' };
    }).then(function () {
      if (state.reqSeq !== seq || state.rec !== rec) return;
      state.loading = false;
      state.loadingMode = null;
      renderAIBox();
      if (state.tab === 'journal') renderLog();
    });
  }

  var LOAD_MSGS = ['Fanning out the energy of the cards…', 'Linking the symbols to your question…', 'Weaving the flow of the reading…', 'Polishing the last lines…'];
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
      '<p class="ai-loading-sub">' + (rec.mode === 'consult' ? 'Writing the evidence and a client script' : 'Writing the reading from your own lens') + ' · usually 10–20 seconds</p>' +
      '<div class="ai-skeleton" aria-hidden="true"><div class="sk-block"></div><div class="sk-line w90"></div><div class="sk-line w75"></div><div class="sk-block"></div><div class="sk-line w90"></div><div class="sk-line w60"></div></div>' +
    '</div>';
  }
  function errorHTML(err) {
    return '<div class="ai-card ai-error fade-in" data-state="error">' +
      '<h4>We could not get the reading</h4>' +
      '<p>' + esc(err.message || 'Please try again in a moment.') + '</p>' +
      '<div class="preview-actions" style="justify-content:center;"><button type="button" class="btn primary small" data-act="retry">Try again</button></div>' +
    '</div>';
  }
  function sampleRows(rec) {
    var mode = rec.mode;
    var three = rec.spread === 'three';
    var rows = [];
    if (mode === 'consult') {
      rows.push(['headline', 'Client-facing grounded conclusion, 1–2 sentences ("Because ~ energy is at work, ~ will unfold this way")']);
      rows.push(['evidence', '2–3 sentences on why this card reads this way — the key evidence for the reader']);
      rows.push(['script', '3–4 sentences of a consultation script to read aloud, no quotation marks']);
      rows.push(['relevantKeywords', '2–4 card keywords that genuinely fit the question']);
      rows.push(['followUp', 'One next question to open the reading deeper']);
      rows.push(['caution', 'One line on over-reading or jumping to conclusions']);
    } else {
      rows.push(['headline', '1–2 sentences that answer the question directly, in your own voice']);
      rows.push(['deepReading', '3–4 sentences weaving the card\'s symbols with your real situation']);
      rows.push(['flowSteps', '① Reading the Flow · ② Into Your Real Situation · ③ Watch Out for — 3 steps [{title, text}]']);
      rows.push(['relevantKeywords', '2–4 card keywords that genuinely fit the question']);
      rows.push(['selfQuestion', 'One sharp question to ask yourself']);
    }
    if (three) {
      rows.push(['interaction', '2–3 sentences weaving the three cards\' contrast, link and turning point']);
      rows.push(['cardRoles', 'One line for each of the three cards [{num, role}]']);
    }
    return rows.map(function (r) { return '<div class="sample-row"><span class="sample-key">' + esc(r[0]) + '</span><span class="sample-val">' + esc(r[1]) + '</span></div>'; }).join('');
  }
  function previewHTML(rec) {
    var allow = questionAllowsLiteral(rec.question);
    var h = '<div class="ai-card ai-preview fade-in" data-state="preview">';
    h += '<div class="ai-topbar"><div class="ai-badges"><span class="preview-badge">🔑 AI key not connected — preview mode</span><span class="badge">' + modeLabel(rec.mode) + '</span></div><button type="button" class="ai-copy-btn" data-act="copy-all">Copy</button></div>';
    h += '<p class="preview-text">The AI key (<code>GEMINI_API_KEY</code>) is not connected on this server yet, so instead of a live reading you are seeing the <b>official card meanings</b> and the <b>structure that will appear</b>. Nothing is made up.</p>';
    rec.cards.forEach(function (c) {
      var card = byN[c.num];
      if (!card) return;
      var core = cleanCoreClient(card.core, allow);
      var kws = safeKeywords(card.keywords, allow, [card], 5);
      var meanings = ((c.orientation === 'reversed' ? card.reversed : card.upright) || []).slice(0, 3);
      h += '<div class="preview-card">';
      h += '<div class="pc-head"><span class="pc-no">No.' + card.n + '</span><span class="pc-name">' + esc(card.name) + '</span>' +
        (rec.spread === 'three' ? '<span class="pc-pos">' + esc(c.position) + '</span>' : '') +
        '<span class="ori-badge' + (c.orientation === 'reversed' ? ' rev' : '') + '">' + oriLabel(c.orientation) + '</span>' +
        (isJokerNum(c.num) ? '<span class="joker-flag" style="margin-top:0;">Joker · Wildcard</span>' : '') + '</div>';
      h += '<p class="pc-core">' + esc(core) + '</p>';
      if (kws.length) h += '<div class="kw-row">' + kws.map(function (k) { return '<span class="kw-chip">' + esc(k) + '</span>'; }).join('') + '</div>';
      h += '<ul>' + meanings.map(function (m) { return '<li><b>' + esc(scrubMaybe(m.t, allow)) + '</b> — ' + esc(scrubMaybe(m.d, allow)) + '</li>'; }).join('') + '</ul>';
      h += '</div>';
    });
    h += '<div class="preview-sample"><h4>What the live reading will look like (structure)</h4>' +
      '<p class="sample-note">These are field names and their roles only — not sentences about your question. With a key connected, a reading written for your exact question appears here.</p>' +
      sampleRows(rec) + '</div>';
    h += '<p class="preview-deploy">Add <code>GEMINI_API_KEY</code> to the Vercel environment variables and the live reading turns on — see <b>DEPLOY_EN.md</b></p>';
    h += '<div class="preview-actions"><button type="button" class="btn primary small" data-act="retry">Try again after connecting AI</button><button type="button" class="btn ghost small" data-act="copy-all">Copy</button></div>';
    h += '</div>';
    return h;
  }
  function aiResultHTML(rec, entry) {
    var r = entry.result || {};
    var mode = rec.mode;
    var kw = safeKeywords(r.relevantKeywords, questionAllowsLiteral(rec.question), rec.cards.map(function (x) { return byN[x.num]; }), 4);
    var providerLabel = entry.mock ? '🧪 Mock response — test only' : (entry.provider === 'gemini' ? '✨ Gemini · ' + entry.model : (entry.provider === 'openai' ? '🤖 OpenAI · ' + entry.model : 'AI reading'));
    var hasJoker = rec.cards.some(function (c) { return isJokerNum(c.num); });
    var h = '<div class="ai-card ai-result fade-in" data-state="ok">';
    h += '<div class="ai-topbar"><div class="ai-badges"><span class="badge ' + (entry.mock ? 'warn' : 'ai') + '">' + esc(providerLabel) + '</span><span class="badge gold">' + (mode === 'consult' ? 'Read for a Client · Evidence & script' : 'Read for Myself · Personal lens') + '</span></div><button type="button" class="ai-copy-btn" data-act="copy-all">Copy all</button></div>';
    if (hasJoker) {
      h += '<div class="joker-callout"><b>✧ Joker · Wildcard in this reading</b> — read it as an extraordinary reversal, sudden variable or destined turning point that shifts the whole spread, not an ordinary card.</div>';
    }
    if (rec.spread === 'three' && r.interaction) {
      h += '<div class="interaction-box"><span class="ai-sec-label">✦ The three-card thread — contrast · link · turning point</span><p>' + esc(r.interaction) + '</p></div>';
    }
    if (rec.spread === 'three' && Array.isArray(r.cardRoles) && r.cardRoles.length) {
      h += '<ul class="roles-list">' + r.cardRoles.map(function (x) {
        return '<li class="role-item"><img src="' + imgSrc(x.num) + '" alt=""><span class="role-no">No.' + x.num + '</span><span class="role-text"><b>' + esc(x.name || cardName(x.num)) + '</b>' + (isJokerNum(x.num) ? ' <span class="joker-flag" style="margin-top:0;">Joker · Wildcard</span>' : '') + ' — ' + esc(x.role || '') + '</span></li>';
      }).join('') + '</ul>';
    }
    h += '<span class="ai-mode-label">' + (mode === 'consult' ? '“BECAUSE OF THIS, YOUR QUESTION IS FLOWING THIS WAY”' : '“IN MY OWN WORDS, THIS IS HOW IT UNFOLDS”') + '</span>';
    h += '<div class="ai-headline">' + esc(r.headline || '') + '</div>';
    if (mode === 'consult') {
      if (r.evidence) h += '<div class="ai-section"><span class="ai-sec-label">Why this card reads this way</span><div class="take plain"><p>' + esc(r.evidence) + '</p></div></div>';
      h += '<div class="ai-section script-box"><span class="ai-sec-label">Client script — say it as written</span><p class="script-text">' + esc(r.script || '') + '</p><div class="script-actions"><button type="button" class="script-copy" data-act="copy-script">Copy script only</button></div></div>';
      if (r.followUp) h += '<div class="ai-section"><div class="take"><b>Next question to open it deeper</b><p>' + esc(r.followUp) + '</p></div></div>';
      if (r.caution) h += '<div class="caution-box"><b>Watch for over-reading</b> ' + esc(r.caution) + '</div>';
    } else {
      if (r.deepReading) h += '<div class="ai-section"><span class="ai-sec-label">Deep reading — symbol meets your situation</span><p class="ai-deep">' + esc(r.deepReading) + '</p></div>';
      if (Array.isArray(r.flowSteps) && r.flowSteps.some(function (s) { return s && s.text; })) {
        h += '<div class="ai-section"><span class="ai-sec-label">Three steps</span>';
        r.flowSteps.forEach(function (s) {
          if (!s || !s.text) return;
          h += '<div class="take plain"><b>' + esc(s.title || '') + '</b><p>' + esc(s.text) + '</p></div>';
        });
        h += '</div>';
      }
      if (r.selfQuestion) h += '<div class="ai-section"><div class="take question"><b>A question to ask yourself</b><p class="serif">' + esc(r.selfQuestion) + '</p></div></div>';
    }
    if (kw.length) h += '<div class="ai-section"><span class="ai-sec-label">Card keywords that fit your question</span><div class="kw-row">' + kw.map(function (k) { return '<span class="kw-chip">' + esc(k) + '</span>'; }).join('') + '</div></div>';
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

  /* ───── Copy text ───── */
  function buildCopyText(rec, entry) {
    var r = entry.result || {};
    var mode = rec.mode;
    var lines = [];
    lines.push('✦ Whispers of Silla · AI-assisted reading companion');
    lines.push('Question: ' + (rec.question || '(no question — flow of ' + topicLabel(rec.topic) + ')'));
    lines.push('Topic: ' + topicLabel(rec.topic) + (rec.subtopic ? ' · ' + (subLabel(rec.subtopic) || rec.subtopic) : '') + ' · ' + modeLabel(mode) + ' · ' + spreadLabel(rec.spread));
    lines.push('Cards: ' + rec.cards.map(function (c) { return 'No.' + c.num + ' ' + cardName(c.num) + (isJokerNum(c.num) ? ' [Joker · Wildcard]' : '') + (c.orientation === 'reversed' ? ' (reversed)' : ''); }).join(' / '));
    lines.push('');
    if (r.interaction) { lines.push('[Three-card thread] ' + r.interaction); lines.push(''); }
    if (Array.isArray(r.cardRoles) && r.cardRoles.length) {
      lines.push('[Card roles]');
      r.cardRoles.forEach(function (x) { lines.push('- ' + (x.name || cardName(x.num)) + ' (No.' + x.num + '): ' + (x.role || '')); });
      lines.push('');
    }
    if (mode === 'consult') {
      lines.push('[Headline]'); lines.push(r.headline || ''); lines.push('');
      if (r.evidence) { lines.push('[Evidence]'); lines.push(r.evidence); lines.push(''); }
      lines.push('[Client script]'); lines.push(r.script || ''); lines.push('');
      if (r.followUp) { lines.push('[Next question]'); lines.push(r.followUp); lines.push(''); }
      if (r.caution) { lines.push('[Watch for over-reading]'); lines.push(r.caution); lines.push(''); }
    } else {
      lines.push('[Headline]'); lines.push(r.headline || ''); lines.push('');
      if (r.deepReading) { lines.push('[Deep reading]'); lines.push(r.deepReading); lines.push(''); }
      (r.flowSteps || []).forEach(function (s) { if (s && s.text) lines.push((s.title || '') + ': ' + s.text); });
      lines.push('');
      if (r.selfQuestion) { lines.push('[Ask yourself]'); lines.push(r.selfQuestion); lines.push(''); }
    }
    if (r.relevantKeywords && r.relevantKeywords.length) lines.push('Keywords: ' + r.relevantKeywords.join(', '));
    lines.push('');
    lines.push('— AI-assisted reading companion · for reflection and insight, not professional advice.');
    return lines.join('\n').trim();
  }
  function buildPreviewCopyText(rec) {
    var allow = questionAllowsLiteral(rec.question);
    var lines = ['✦ Whispers of Silla · official card meanings (preview mode)', 'Question: ' + (rec.question || '(none)'), ''];
    rec.cards.forEach(function (c) {
      var card = byN[c.num]; if (!card) return;
      lines.push('No.' + card.n + ' ' + card.name + ' (' + oriLabel(c.orientation) + (rec.spread === 'three' ? ' · ' + c.position : '') + (isJokerNum(c.num) ? ' · Joker · Wildcard' : '') + ')');
      lines.push('· Core: ' + cleanCoreClient(card.core, allow));
      lines.push('· Keywords: ' + safeKeywords(card.keywords, allow, [card], 5).join(', '));
      var meanings = ((c.orientation === 'reversed' ? card.reversed : card.upright) || []).slice(0, 3);
      meanings.forEach(function (m) { lines.push('· ' + scrubMaybe(m.t, allow) + ': ' + scrubMaybe(m.d, allow)); });
      lines.push('');
    });
    lines.push('※ AI key not connected — preview mode. Live readings turn on with GEMINI_API_KEY.');
    return lines.join('\n').trim();
  }
  function handleCopyAll() {
    var rec = state.rec; if (!rec) return;
    var entry = rec.entries && rec.entries[rec.mode];
    if (entry && entry.status === 'ok') doCopy(buildCopyText(rec, entry), 'Reading copied');
    else if (entry && entry.status === 'preview') doCopy(buildPreviewCopyText(rec), 'Card meanings copied');
    else flashToast('There is no reading to copy yet');
  }
  function handleCopyScript() {
    var rec = state.rec; if (!rec) return;
    var entry = rec.entries && rec.entries[rec.mode];
    if (entry && entry.status === 'ok' && entry.result && entry.result.script) doCopy(entry.result.script, 'Client script copied');
    else flashToast('There is no client script to copy yet');
  }

  /* ═══════════════════════════════════════════
     DECK — the 57 cards
     ═══════════════════════════════════════════ */
  function fillDeckSelects() {
    var g = document.getElementById('deck-group');
    if (g) {
      g.innerHTML = GROUPS.map(function (x) { return '<option value="' + x.id + '">' + esc(x.label) + '</option>'; }).join('');
      g.value = state.deckGroup;
    }
    var j = document.getElementById('deck-jump');
    if (j) {
      var h = '<option value="">Jump to No.</option>';
      CARDS.forEach(function (c) { h += '<option value="' + c.n + '">' + c.n + ' · ' + esc(c.name) + '</option>'; });
      j.innerHTML = h;
    }
  }
  function deckMatch(c, q) {
    if (!q) return true;
    var hay = ('no' + c.n + ' ' + c.n + ' ' + c.name + ' ' + (c.sub || '') + ' ' + c.core + ' ' + (c.keywords || []).join(' ') + ' ' + (c.domains || []).map(function (d) { return d.k + ' ' + d.v; }).join(' ')).toLowerCase();
    return hay.indexOf(q) >= 0;
  }
  function deckCellHTML(c, seen) {
    var isBack = state.deckBacks;
    var img = isBack ? backSrc(c.n) : imgSrc(c.n);
    var ratioCls = isBack ? ' ar-back' : (isNarrow(c.n) ? ' ar-narrow' : '');
    return '<button type="button" class="deck-cell" data-act="open-card" data-n="' + c.n + '" aria-label="No.' + c.n + ' ' + esc(c.name) + ' — open details" data-num="' + c.n + '">' +
      '<span class="cell-img' + ratioCls + '"><img loading="lazy" src="' + img + '" alt="' + esc(c.name) + (isBack ? ' back' : '') + '"></span>' +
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
    if (ch) ch.textContent = seenCount === 0 ? 'Cards you draw get a soft pink dot here.' : seenCount + ' card' + (seenCount === 1 ? '' : 's') + ' drawn so far · the soft pink dot marks the cards you have met.';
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
      groupHTML('Whispers of Silla', '1–52 · front and standard back', main);
      groupHTML('Joker · Wildcard', '53–57 · the five Joker cards · own back design · ' + joker.length + ' cards', joker);
    } else {
      var g = null;
      for (var i = 0; i < GROUPS.length; i++) if (GROUPS[i].id === state.deckGroup) g = GROUPS[i];
      if (g && g.from) {
        var arr = CARDS.filter(function (c) { return c.n >= g.from && c.n <= g.to && deckMatch(c, q); });
        groupHTML(g.title, g.sub + ' · ' + arr.length + ' cards', arr);
      }
    }
    list.innerHTML = html;
    if (empty) empty.hidden = !!html;
    var bt = document.getElementById('deck-back-toggle');
    if (bt) { bt.setAttribute('aria-pressed', String(state.deckBacks)); bt.textContent = state.deckBacks ? 'Show card fronts' : 'Show card backs'; }
  }

  /* ───── Card detail sheet ───── */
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
      '<div class="sheet-img-wrap"><img id="sheet-img" src="' + img + '" alt="' + esc(card.name) + (isBack ? ' back' : ' front') + '"' + (isNarrow(n) && !isBack ? ' style="aspect-ratio:1612/2836; object-fit:contain; height:auto;"' : '') + '>' +
        '<div class="img-toggle" role="group" aria-label="Front or back">' +
          '<button type="button" data-act="sheet-img" data-side="front" aria-pressed="' + (!isBack) + '">Front</button>' +
          '<button type="button" data-act="sheet-img" data-side="back" aria-pressed="' + isBack + '">Back</button>' +
        '</div>' +
      '</div>' +
      '<div class="sheet-title"><span class="cr-no">No.' + card.n + ' / 57' + (isBack ? ' · card back' : '') + '</span>' +
        '<h3 class="cr-name">' + esc(card.name) + '</h3><span class="sheet-sub">' + esc(card.sub || '') + '</span>' +
        '<p class="core-brief">' + esc(card.core) + '</p>' +
        (seen[n] ? '<span class="drawn-badge">✦ Drawn before</span>' : '') +
        (n >= 53 ? '<span class="drawn-badge joker" style="margin-left:6px;">Joker · Wildcard</span>' : '') +
      '</div>' +
    '</div>';
    h += '<div class="sheet-sec"><h4>OFFICIAL KEYWORDS</h4><div class="kw-row full">' + (card.keywords || []).map(function (k) { return '<span class="kw-chip">' + esc(k) + '</span>'; }).join('') + '</div></div>';
    h += '<div class="sheet-sec"><h4>UPRIGHT</h4><ul class="kv-list">' + (card.upright || []).map(function (m) { return '<li class="kv-item"><b>' + esc(m.t) + '</b><p>' + esc(m.d) + '</p></li>'; }).join('') + '</ul></div>';
    h += '<div class="sheet-sec"><h4>REVERSED</h4><ul class="kv-list">' + (card.reversed || []).map(function (m) { return '<li class="kv-item"><b>' + esc(m.t) + '</b><p>' + esc(m.d) + '</p></li>'; }).join('') + '</ul></div>';
    h += '<details class="sheet-details"><summary>Four symbols — imagery &amp; legend motifs</summary><div class="details-body"><div class="detail-grid">' + (card.symbols || []).map(function (s) { return '<div class="detail-row"><b>' + esc(s.t) + '</b> ' + esc(s.d) + '</div>'; }).join('') + '</div></div></details>';
    h += '<details class="sheet-details"><summary>Eleven life areas</summary><div class="details-body"><div class="detail-grid">' + (card.domains || []).map(function (d) { return '<div class="detail-row"><b>' + esc(d.k) + '</b> ' + esc(d.v) + '</div>'; }).join('') + '</div></div></details>';
    h += '<details class="sheet-details"><summary>Love &amp; relationship readings</summary><div class="details-body"><div class="detail-grid">' + (card.love || []).map(function (d) { return '<div class="detail-row"><b>' + esc(d.k) + '</b> ' + esc(d.v) + '</div>'; }).join('') + '</div></div></details>';
    h += '<details class="sheet-details"><summary>Mythological origins</summary><div class="details-body"><p class="myth-text">' + esc(card.myth || '').replace(/\n\n/g, '<br><br>') + '</p></div></details>';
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
      img.alt = cardName(n) + (state.sheetBack ? ' back' : ' front');
      if (isNarrow(n) && !state.sheetBack) { img.style.aspectRatio = '1612/2836'; img.style.objectFit = 'contain'; img.style.height = 'auto'; }
      else { img.style.aspectRatio = ''; img.style.objectFit = 'contain'; img.style.height = 'auto'; }
    }
    var no = document.querySelector('#sheet-body .cr-no');
    if (no) no.textContent = 'No.' + n + ' / 57' + (state.sheetBack ? ' · card back' : '');
    var btns = document.querySelectorAll('[data-act="sheet-img"]');
    for (var i = 0; i < btns.length; i++) btns[i].setAttribute('aria-pressed', String(btns[i].getAttribute('data-side') === side));
  }

  /* ═══════════════════════════════════════════
     JOURNAL — saved on this device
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
      cards.push({ num: n, orientation: c.orientation === 'reversed' ? 'reversed' : 'upright', position: typeof c.position === 'string' ? c.position.slice(0, 16) : posArr[i] });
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
      topic: topicValid(r.topic) ? r.topic : 'mind',
      subtopic: subValid(r.subtopic) ? r.subtopic : '',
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
    if (hint) hint.textContent = hist.length ? (hist.length + ' reading' + (hist.length === 1 ? '' : 's') + ' · stored on this device only · up to 50') : 'Questions, cards and readings you can reopen and copy anytime.';
    if (!hist.length) {
      list.innerHTML = '';
      if (empty) empty.hidden = false;
      return;
    }
    if (empty) empty.hidden = true;
    list.innerHTML = hist.map(function (rec) {
      var entry = (rec.entries && rec.entries[rec.mode]) || null;
      var snippet = 'No reading result yet.';
      var snippetCls = '';
      if (entry && entry.status === 'ok') snippet = entry.result.headline || 'Reading';
      else if (entry && entry.status === 'preview') { snippet = 'Preview mode — AI key not connected · card meanings only'; snippetCls = ' preview'; }
      var qHtml = rec.question ? esc(rec.question) : '<span class="none" style="font-weight:500;">No question</span>';
      var cardsHtml = rec.cards.map(function (c) {
        return '<span class="log-card"><img src="' + imgSrc(c.num) + '" alt=""><span>No.' + c.num + ' ' + esc(cardName(c.num)) + (c.orientation === 'reversed' ? ' <small style="color:var(--pink2);">Rev</small>' : '') + (isJokerNum(c.num) ? ' <small style="color:var(--gold);">Joker</small>' : '') + '</span></span>';
      }).join('');
      return '<div class="log-item" data-id="' + esc(rec.id) + '">' +
        '<div class="log-head">' +
          '<span class="badge ai">' + modeLabel(rec.mode) + '</span>' +
          '<span class="badge">' + esc(topicLabel(rec.topic)) + (rec.subtopic ? ' · ' + esc(subLabel(rec.subtopic) || rec.subtopic) : '') + '</span>' +
          '<span class="badge">' + spreadLabel(rec.spread) + '</span>' +
          '<time>' + esc(fmtShort(rec.ts)) + '</time>' +
        '</div>' +
        '<p class="log-q' + (rec.question ? '' : ' none') + '">' + qHtml + '</p>' +
        '<div class="log-cards">' + cardsHtml + '</div>' +
        '<p class="log-snippet' + snippetCls + '">' + esc(snippet) + '</p>' +
        '<div class="log-foot">' +
          '<button type="button" class="btn primary small" data-act="open-rec" data-id="' + esc(rec.id) + '">Open</button>' +
          '<button type="button" class="btn ghost small" data-act="copy-rec" data-id="' + esc(rec.id) + '">Copy</button>' +
          '<button type="button" class="btn danger small" data-act="del-rec" data-id="' + esc(rec.id) + '">Delete</button>' +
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
    if (!found) { flashToast('That reading could not be found'); return; }
    var rec = clone(found);
    state.rec = rec;
    state.mode = rec.mode === 'consult' ? 'consult' : 'self';
    state.question = rec.question || '';
    state.topic = rec.topic || state.topic;
    state.subtopic = rec.subtopic || '';
    state.spread = rec.spread === 'three' ? 'three' : 'one';
    lsSet('sre:question', state.question);
    lsSet('sre:topic', state.topic);
    lsSet('sre:subtopic', state.subtopic);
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
    if (entry && entry.status === 'ok') doCopy(buildCopyText(rec, entry), 'Reading copied');
    else if (entry && entry.status === 'preview') doCopy(buildPreviewCopyText(rec), 'Card meanings copied');
    else flashToast('There is no reading to copy');
  }
  function deleteRecordById(id) {
    var hist = histLoad().filter(function (r) { return r.id !== id; });
    histSave(hist);
    renderLog();
    flashToast('Reading deleted');
  }
  function exportBackup() {
    var hist = histLoad();
    var data = { app: 'whispers-of-silla-en', version: 1, exportedAt: new Date().toISOString(), count: hist.length, history: hist };
    try {
      var blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      var d = new Date();
      a.href = url;
      a.download = 'whispers-of-silla-journal-' + d.getFullYear() + pad2(d.getMonth() + 1) + pad2(d.getDate()) + '.json';
      document.body.appendChild(a); a.click(); document.body.removeChild(a);
      setTimeout(function () { URL.revokeObjectURL(url); }, 3000);
      flashToast('Saved ' + hist.length + ' reading' + (hist.length === 1 ? '' : 's') + ' as a JSON file');
    } catch (e) {
      flashToast('The journal file could not be created');
    }
  }
  function handleRestoreFile(file) {
    if (!file) return;
    var reader = new FileReader();
    reader.onload = function () {
      var data;
      try { data = JSON.parse(String(reader.result || '')); } catch (e) { flashToast('That file could not be read. Please check it is a JSON file.'); return; }
      var arr = Array.isArray(data) ? data : (data && Array.isArray(data.history) ? data.history : null);
      if (!arr) { flashToast('That journal file has an unexpected format.'); return; }
      var cleaned = [];
      for (var i = 0; i < arr.length && cleaned.length < 200; i++) {
        var rec = sanitizeRecord(arr[i]);
        if (rec) cleaned.push(rec);
      }
      if (!cleaned.length) { flashToast('No readings to load from that file.'); return; }
      var cur = histLoad();
      if (cur.length && !window.confirm('Replace your current ' + cur.length + ' reading' + (cur.length === 1 ? '' : 's') + ' with the ' + cleaned.length + ' in this file?')) return;
      cleaned.sort(function (a, b) { return b.ts - a.ts; });
      histSave(cleaned);
      renderLog();
      flashToast('Loaded ' + cleaned.length + ' reading' + (cleaned.length === 1 ? '' : 's'));
    };
    reader.onerror = function () { flashToast('That file could not be read'); };
    reader.readAsText(file);
  }

  /* ═══════════════════════════════════════════
     Tabs · install note · init · events
     ═══════════════════════════════════════════ */
  function setTab(tab) {
    if (['today', 'read', 'deck', 'journal'].indexOf(tab) < 0) tab = 'today';
    var changed = state.tab !== tab;
    state.tab = tab;
    var views = { today: 'view-today', read: 'view-read', deck: 'view-deck', journal: 'view-journal' };
    Object.keys(views).forEach(function (k) {
      var el = document.getElementById(views[k]);
      if (el) el.hidden = (k !== tab);
    });
    var tabs = document.querySelectorAll('.tab[data-tab]');
    for (var i = 0; i < tabs.length; i++) tabs[i].setAttribute('aria-selected', tabs[i].getAttribute('data-tab') === tab ? 'true' : 'false');
    if (tab === 'today') { renderTodayHead(); renderTodayCard(); renderTodayExplain(); }
    if (tab === 'read') { syncAskUI(); if (state.step === 'result' && state.rec) { renderResultHead(false); renderAIBox(); } }
    if (tab === 'deck') renderDeck();
    if (tab === 'journal') renderLog();
    if (changed) { try { history.replaceState(null, '', location.pathname + (location.search || '') + '#' + tab); } catch (e) { /* ignore */ } }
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
  function initInstallNote() {
    var panel = document.getElementById('install-panel');
    if (!panel) return;
    var standalone = false;
    try { standalone = (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true; } catch (e) { /* ignore */ }
    if (standalone || lsGet('sre:installHidden')) { panel.hidden = true; return; }
    panel.hidden = false;
    var btn = document.getElementById('install-dismiss');
    if (btn) btn.addEventListener('click', function () { lsSet('sre:installHidden', '1'); panel.hidden = true; });
  }

  function init() {
    renderTodayHead();
    renderTodayCard();
    renderTodayExplain();
    syncAskUI();
    renderExampleChips();
    fillDeckSelects();
    renderDeck();
    renderLog();
    initInstallNote();

    // ?code=XXXX-XXXX (from the QR sticker) → prefill & open First-time Activation
    var urlCode = '';
    try { urlCode = new URLSearchParams(location.search).get('code') || ''; } catch (e) { urlCode = ''; }
    var normUrlCode = normalizeCodeClient(urlCode);
    if (normUrlCode.length >= 4) {
      var codeEl = document.getElementById('gate-code');
      if (codeEl) codeEl.value = normUrlCode;
      var pf = document.getElementById('gate-prefilled');
      if (pf) { pf.textContent = 'Your access code ' + normUrlCode + ' is filled in. Add your email below to activate this deck once.'; pf.hidden = false; }
      authState.tab = 'activate';
    } else {
      authState.tab = 'activate';
    }
    initAuth();

    var hash = (location.hash || '').replace('#', '');
    setTab(['today', 'read', 'deck', 'journal'].indexOf(hash) >= 0 ? hash : 'today');

    window.addEventListener('scroll', syncStuck, { passive: true });
    window.addEventListener('resize', syncWide);
    syncStuck();
    syncWide();

    if (!/[?&]nosw=1/.test(location.search)) {
      if ('serviceWorker' in navigator) {
        window.addEventListener('load', function () {
          navigator.serviceWorker.register('/en/sw-en.js', { scope: '/en/' }).catch(function () { /* ignore */ });
        });
      }
    }

    if (/[?&]test=1/.test(location.search)) {
      window.__sillaEnTest = {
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
        openCard: openCardSheet,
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

  /* ───── Events ───── */
  document.addEventListener('click', function (e) {
    var t = e.target;
    if (!t || !t.closest) return;

    var gtEl = t.closest('.gate-tab[data-gate-tab]');
    if (gtEl) { setGateTab(gtEl.getAttribute('data-gate-tab')); return; }

    var tabEl = t.closest('[data-tab]');
    if (tabEl && tabEl.classList.contains('tab')) { setTab(tabEl.getAttribute('data-tab')); return; }

    var spEl = t.closest('.spread[data-spread]');
    if (spEl) { setSpread(spEl.getAttribute('data-spread')); return; }

    if (t.closest('#oday-card')) { toggleTodayFlip(); return; }
    if (t.closest('#sheet-close')) { closeSheet(); return; }
    if (t.id === 'sheet-mask') { closeSheet(); return; }
    if (t.closest('#deck-back-toggle')) { state.deckBacks = !state.deckBacks; renderDeck(); return; }
    if (t.closest('#btn-export')) { exportBackup(); return; }
    if (t.closest('#btn-restore')) { var f = document.getElementById('restore-file'); if (f) f.click(); return; }
    if (t.closest('#btn-logout')) { handleLogout(); return; }

    var actEl = t.closest('[data-act]');
    if (!actEl) return;
    var act = actEl.getAttribute('data-act');
    if (act === 'draw') { drawDaily(); return; }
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
      e.target.value = '';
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
      lsSet('sre:question', state.question);
      updateQCount();
      return;
    }
    if (id === 'deck-search') {
      state.deckSearch = e.target.value || '';
      renderDeck();
      return;
    }
    if (id === 'gate-code') {
      var el = e.target;
      var pos = el.selectionStart;
      var next = normalizeCodeClient(el.value);
      // only reformat lightly while typing: uppercase & strip junk, keep partial input usable
      var light = String(el.value || '').toUpperCase().replace(/[^A-Z0-9-]/g, '');
      if (light !== el.value) { el.value = light; try { el.setSelectionRange(Math.min(pos, light.length), Math.min(pos, light.length)); } catch (err) { /* ignore */ } }
      return;
    }
  });

  document.addEventListener('submit', function (e) {
    if (!e.target) return;
    if (e.target.id === 'gate-form-activate') { handleActivateSubmit(e); return; }
    if (e.target.id === 'gate-form-login') { handleLoginSubmit(e); return; }
  });

  /* Enter in the access-code field moves to the email field instead of submitting early */
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Enter' || !e.target || e.target.id !== 'gate-code') return;
    e.preventDefault();
    var em = document.getElementById('gate-email');
    if (em) em.focus();
  });

  var _inited = false;
  function initOnce() { if (_inited) return; _inited = true; init(); }
  document.addEventListener('DOMContentLoaded', initOnce);
  if (document.readyState !== 'loading') { initOnce(); }
})();
