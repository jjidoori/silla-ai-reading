#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
『신라의 속삭임 · AI 실전 리딩』 헤드리스 Chromium 실캡처 E2E 검증
  · 서버 2대: MOCK_AI=1 서버(리딩 UI 프리뷰) / 키 미연결 서버(정직한 503 미리보기)
  · 두 서버 모두 BUYERS_JSON + AUTH_SECRET 로 구매자 인증 게이트를 켜 둔다
  · 모바일 390×844 DPR2 + 데스크톱 1280×800
  · 구매자 입장 게이트(오류·입장·로그아웃·401 재입장), 4탭 전환, 오늘의 오행(1990-01-28 → 재성 · 내가 극하는 기운 (水→火)), 리딩(자점/상담/쓰리카드),
    키 미연결 미리보기, 도감(조커 back2·14번 비율·검색/그룹/점프), 기록(다시보기/복사/삭제/백업/복원),
    상단 탭 바 불투명 스크롤 검증, 콘솔 에러·404 0건
실행: LD_LIBRARY_PATH=/workspace/.tmp/libs/usr/lib/x86_64-linux-gnu python3 tests/e2e_check.py
"""
import json, os, re, shutil, socket, subprocess, sys, time, urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'tests', 'out')
SHOTS = '/workspace/downloads/silla-ai-reading-shots'
NODE = os.environ.get('NODE_BIN', '/workspace/.local/node/bin/node')
CHROME = os.environ.get('CHROME_PATH', '/workspace/.pw/chromium_headless_shell-1260/chrome-headless-shell-linux64/chrome-headless-shell')
LIBS = '/workspace/.tmp/libs/usr/lib/x86_64-linux-gnu'
os.environ['LD_LIBRARY_PATH'] = LIBS + (':' + os.environ.get('LD_LIBRARY_PATH', '') if os.environ.get('LD_LIBRARY_PATH') else '')
os.makedirs(OUT, exist_ok=True)
os.makedirs(SHOTS, exist_ok=True)

BANNED_RE = re.compile(r'임신|출산|성적\s*반응|애액|혼전임신|질환|질병')
E2E_NAME = '테스트구매자'
E2E_LAST4 = '4821'
E2E_Q = '이직을 준비해도 괜찮을까요?'
fails = []
passes = []

def check(label, cond, extra=''):
    (passes if cond else fails).append(label)
    print(('PASS ' if cond else 'FAIL ') + label + ((' | ' + str(extra)) if extra != '' else ''))

def free_port():
    s = socket.socket(); s.bind(('127.0.0.1', 0)); p = s.getsockname()[1]; s.close(); return p

def start_server(port, mock=False):
    env = os.environ.copy()
    env['PORT'] = str(port); env['HOST'] = '127.0.0.1'
    env['PATH'] = os.path.dirname(NODE) + os.pathsep + env.get('PATH', '')
    for k in ['GEMINI_API_KEY', 'OPENAI_API_KEY', 'GEMINI_MODEL', 'OPENAI_MODEL', 'MOCK_AI', 'ALLOWED_ORIGINS',
              'AUTH_DISABLED', 'AUTH_SECRET', 'BUYER_SHEET_CSV_URL', 'BUYERS_JSON', 'VERIFY_RATE_LIMIT_MAX']:
        env.pop(k, None)
    env['RATE_LIMIT_MAX'] = '10000'
    env['AUTH_SECRET'] = 'e2e-auth-secret-not-for-production'
    env['BUYERS_JSON'] = json.dumps([{'name': E2E_NAME, 'last4': E2E_LAST4}, '김철수:5678'], ensure_ascii=False)
    if mock:
        env['MOCK_AI'] = '1'
    p = subprocess.Popen([NODE, 'server.js'], cwd=ROOT, env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
    deadline = time.time() + 15
    while time.time() < deadline:
        try:
            with urllib.request.urlopen(f'http://127.0.0.1:{port}/manifest.webmanifest', timeout=1) as r:
                if r.status == 200:
                    return p
        except Exception:
            time.sleep(0.15)
    out = p.stdout.read() if p.stdout else ''
    raise RuntimeError(f'server did not start on {port}: {out}')

class Mon:
    def __init__(self, name, allow_503=False, allow_401=False):
        self.name = name; self.allow_503 = allow_503; self.allow_401 = allow_401
        self.console = []; self.pageerr = []; self.reqfail = []; self.responses = []
    def attach(self, page):
        page.on('console', lambda m: self.console.append(m.text) if m.type == 'error' else None)
        page.on('pageerror', lambda e: self.pageerr.append(str(e)))
        page.on('requestfailed', lambda r: self.reqfail.append((r.url, r.failure)))
        page.on('response', lambda r: self.responses.append((r.status, r.url)))
    def report(self):
        def ok_console(c):
            if self.allow_503 and 'status of 503' in c: return True
            if self.allow_401 and 'status of 401' in c: return True
            return False
        unexpected_console = [c for c in self.console if not ok_console(c)]
        def ok_bad(s, u):
            if self.allow_503 and s == 503 and '/api/reading' in u: return True
            if self.allow_401 and s == 401 and ('/api/verify' in u or '/api/reading' in u): return True
            return False
        unexpected_bad = [(s, u) for (s, u) in self.responses if s >= 400 and not ok_bad(s, u)]
        n404 = [x for x in self.responses if x[0] == 404]
        check(f'[{self.name}] 콘솔 에러 0건 (pageerror 0)', len(unexpected_console) == 0 and len(self.pageerr) == 0, (unexpected_console[:3], self.pageerr[:3]))
        check(f'[{self.name}] 404 0건 · 예기치 않은 4xx/5xx 0건', len(n404) == 0 and len(unexpected_bad) == 0, (n404[:3], unexpected_bad[:3]))
        check(f'[{self.name}] 요청 실패 0건', len(self.reqfail) == 0, self.reqfail[:3])
        if self.allow_503:
            n503 = len([1 for (s, u) in self.responses if s == 503 and '/api/reading' in u])
            check(f'[{self.name}] 키 미연결 503 응답 수신', n503 >= 1, n503)

def shot(page, name, full=False):
    p = os.path.join(OUT, name)
    page.screenshot(path=p, full_page=full)
    return p

def wait_text(page, sel, text, timeout=8000):
    page.wait_for_function("([s,t]) => { const e=document.querySelector(s); return !!(e && e.textContent.includes(t)); }", arg=[sel, text], timeout=timeout)

def login(page, name=E2E_NAME, last4=E2E_LAST4):
    """구매자 입장 게이트에 이름 + 전화번호 뒤 4자리를 넣고 통과"""
    page.wait_for_selector('#gate-form:not([hidden])', timeout=8000)
    page.fill('#gate-name', name)
    page.fill('#gate-last4', last4)
    page.click('#gate-submit')
    page.wait_for_selector('#gate', state='hidden', timeout=8000)
    page.wait_for_timeout(200)

def main():
    port_mock = free_port(); port_nokey = free_port()
    srv_mock = start_server(port_mock, mock=True)
    srv_nokey = start_server(port_nokey, mock=False)
    base_mock = f'http://127.0.0.1:{port_mock}'
    base_nokey = f'http://127.0.0.1:{port_nokey}'
    print(f'servers: mock={base_mock} nokey={base_nokey}')

    from playwright.sync_api import sync_playwright
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=CHROME, args=['--no-sandbox'])

        # ════════════════ 모바일 — MOCK 서버 ════════════════
        ctx = browser.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, is_mobile=True, has_touch=True)
        try:
            ctx.grant_permissions(['clipboard-read', 'clipboard-write'], origin=base_mock)
        except Exception as e:
            print('clipboard permission:', e)
        page = ctx.new_page()
        mon1 = Mon('모바일-Mock', allow_503=False, allow_401=True); mon1.attach(page)
        page.goto(base_mock + '/index.html?test=1&nosw=1', wait_until='load')
        page.wait_for_selector('#gate-form:not([hidden])', timeout=8000)
        page.wait_for_timeout(300)

        # ── 구매자 입장 게이트 ──
        check('입장 게이트: 첫 방문 시 게이트 표시 + 이름/뒤4자리 입력 폼 + 앱 본문 가림(aria-hidden)',
              page.locator('#gate').is_visible() and page.locator('#gate-last4').get_attribute('maxlength') == '4' and page.locator('#app-wrap').get_attribute('aria-hidden') == 'true' and page.evaluate("document.body.classList.contains('gate-open')"))
        shot(page, '00-gate-mobile.png')
        page.fill('#gate-name', E2E_NAME)
        page.fill('#gate-last4', '0000')
        page.click('#gate-submit')
        page.wait_for_selector('#gate-error:not([hidden])', timeout=8000)
        gate_err = page.locator('#gate-error').inner_text()
        check('게이트: 명단에 없는 뒤 4자리 → 401 안내 문구 표시 + 게이트 유지', '구매자 명단에서 확인되지 않았어요' in gate_err and page.locator('#gate').is_visible(), gate_err)
        page.fill('#gate-last4', '12')
        page.click('#gate-submit')
        page.wait_for_timeout(150)
        check('게이트: 뒤 4자리가 4자리 숫자가 아니면 클라이언트에서 먼저 안내', '숫자 4자리' in page.locator('#gate-error').inner_text() and page.locator('#gate-last4').input_value() == '12')
        n401 = len([1 for (st, u) in mon1.responses if st == 401 and '/api/verify' in u])
        check('게이트: 미인증 상태 GET /api/verify → 401 응답', n401 >= 1, n401)
        page.fill('#gate-last4', E2E_LAST4)
        page.click('#gate-submit')
        page.wait_for_selector('#gate', state='hidden', timeout=8000)
        page.wait_for_timeout(250)
        tok = page.evaluate("localStorage.getItem('sri:auth') || ''")
        who = page.locator('#whoami').inner_text()
        check('게이트 통과: 게이트 숨김 + 서명 토큰 저장(localStorage) + 하단 입장 표시(이름)', page.locator('#gate').is_hidden() and tok.count('.') == 1 and E2E_NAME in who and page.locator('#whoami').is_visible(), who)
        check('게이트 통과: body.gate-open 해제 + 앱 본문 aria-hidden=false', not page.evaluate("document.body.classList.contains('gate-open')") and page.locator('#app-wrap').get_attribute('aria-hidden') == 'false')

        check('제목 · lang=ko · PWA manifest 연결', page.title().startswith('신라의 속삭임') and page.evaluate("document.documentElement.lang") == 'ko' and page.locator('link[rel="manifest"]').count() == 1)
        tabs = page.locator('.tabs .tab').all_inner_texts()
        check('4탭 구성: 오늘의 오행·리딩·도감·기록', tabs == ['오늘의 오행', '리딩', '도감', '기록'], tabs)
        shot(page, '01-today-initial-mobile.png')

        # ── 오늘의 오행: 1990-01-28 ──
        page.select_option('#sel-year', '1990')
        page.select_option('#sel-month', '1')
        page.wait_for_function("() => !!document.querySelector('#sel-day option[value=\"28\"]')")
        page.select_option('#sel-day', '28')
        wait_text(page, '#today-box', '재성 · 내가 극하는 기운 (水→火)')
        rel = page.locator('#today-box .rel-badge').inner_text()
        check('오늘의 오행: 1990-01-28 → 일간 癸(계수)·오행 水 · 오늘 丙子(火)', '癸巳' in page.locator('#birth-card').inner_text() and '계수 일간' in page.locator('#birth-card').inner_text() and '丙子' in page.locator('#today-box').inner_text())
        check('십성 배지: 재성 · 내가 극하는 기운 (水→火)', '재성 · 내가 극하는 기운 (水→火)' in rel, rel)
        legend_items = page.locator('.sipsin-legend .sipsin-item').count()
        legend_texts = page.locator('.sipsin-legend').inner_text()
        check('십성 5종 범례(비겁·식상·재성·관성·인성) + 쉬운 한글 의미', legend_items == 5 and all(x in legend_texts for x in ['비겁', '식상', '재성', '관성', '인성', '나와 같은 기운', '내가 생하는 기운', '내가 극하는 기운', '나를 극하는 기운', '나를 생하는 기운']))
        active_ss = page.locator('.sipsin-legend .sipsin-item.active .ss-name').inner_text()
        check('오늘 십성 범례에서 재성 활성', active_ss == '재성', active_ss)
        shot(page, '02-today-ohaeng-mobile.png')

        # ── 오늘의 카드 3D 뒤집기 ──
        back_src_before = page.locator('#oday-back').get_attribute('src')
        page.click('#btn-draw')
        page.wait_for_timeout(1350)
        front_src = page.locator('#oday-img').get_attribute('src')
        n_today = int(re.search(r'/(\d+)\.webp', front_src).group(1))
        check('오늘의 카드 뒤집기(3D flip) + 앞면 이미지 적용', 'flipped' in (page.locator('#oday-inner').get_attribute('class') or '') and front_src == f'/cards/{n_today:02d}.webp', f'No.{n_today}')
        expected_back = '/cards/back2.webp' if n_today >= 53 else '/cards/back.webp'
        check('오늘의 카드 뒷면 분리(조커 53–57 → back2)', back_src_before == expected_back and page.locator('#oday-back').get_attribute('src') == expected_back, (n_today, back_src_before))
        ex_text = page.locator('#today-explain').inner_text()
        check('오늘의 카드 자점/상담 치트키 + 키워드 표시 · 금지어 0', page.locator('#today-explain .ai-headline').count() == 1 and page.locator('#today-explain .kw-chip').count() >= 2 and not BANNED_RE.search(ex_text))
        page.click('#today-explain [data-act="today-mode"][data-id="consult"]')
        check('오늘의 카드 상담 치트키 전환', page.locator('#today-explain [data-act="today-mode"][data-id="consult"]').get_attribute('aria-pressed') == 'true' and page.locator('#today-explain .take').count() == 1 and not BANNED_RE.search(page.locator('#today-explain').inner_text()))
        page.click('#today-explain [data-act="today-mode"][data-id="self"]')
        shot(page, '03-today-card-flipped-mobile.png')

        # ── 상단 탭 바 완전 불투명 · 스크롤 비침 0 ──
        page.evaluate("window.scrollTo(0, 700)")
        page.wait_for_timeout(400)
        bar_info = page.evaluate("""() => {
          const w = document.getElementById('tabs-wrap');
          const cs = getComputedStyle(w);
          const r = w.getBoundingClientRect();
          const topEl = document.elementFromPoint(195, Math.max(12, r.top + 20));
          return { top: r.top, bg: cs.backgroundColor, img: cs.backgroundImage, opacity: cs.opacity, sticky: cs.position,
                   inside: !!(topEl && topEl.closest && topEl.closest('#tabs-wrap')), textLen: w.innerText.length };
        }""")
        opaque = bar_info['bg'] == 'rgb(10, 53, 47)' and 'rgba(10, 53, 47, 0.' not in bar_info['img'] and bar_info['opacity'] == '1'
        check('상단 탭 바: sticky + 완전 불투명(#0A352F, alpha=1)', bar_info['sticky'] == 'sticky' and opaque and bar_info['inside'] and abs(bar_info['top']) < 1, bar_info)
        shot(page, '04-tabbar-opaque-scroll-mobile.png')
        page.evaluate("window.scrollTo(0, 0)")

        # ── 리딩 탭: 질문 입력 + 자점 + 원카드 No.35 ──
        page.click('.tab[data-tab="read"]')
        page.wait_for_selector('#view-read:not([hidden])')
        topic_labels = page.locator('#topic-chips .chip').all_inner_texts()
        check('주제 6칩: 연애·일·사업·재물·인간관계·학업/진로·마음·운세', topic_labels == ['연애', '일·사업', '재물', '인간관계', '학업/진로', '마음·운세'], topic_labels)
        page.click('#example-chips .chip >> nth=0')
        q_val = page.input_value('#question-input')
        check('예시 칩 클릭 → 질문 입력 + 주제 자동 선택(일·사업)', q_val == E2E_Q and page.locator('#topic-chips [data-id="work"]').get_attribute('aria-pressed') == 'true', q_val)
        page.click('#topic-chips [data-id="love"]')
        check('연애 주제 선택 시 세부 상황 칩(썸·연인·짝사랑·재회) 표시', page.locator('#subtopic-wrap').is_visible() and page.locator('#subtopic-chips .chip').all_inner_texts() == ['썸', '연인', '짝사랑', '재회'])
        page.click('#topic-chips [data-id="work"]')
        check('비연애 주제에서 세부 상황 칩 숨김', not page.locator('#subtopic-wrap').is_visible())
        check('볼 때 토글: 자점 볼 때 / 상담 할 때', page.locator('#mode-chips .mode-chip').all_inner_texts()[0].startswith('자점 볼 때') and page.locator('#mode-chips .mode-chip').all_inner_texts()[1].startswith('상담 할 때'))

        page.click('#btn-to-pick')
        page.wait_for_selector('#step-pick:not([hidden])')
        fan_count = page.locator('#fan .fan-back').count()
        check('원카드: 부채꼴 카드 7장 펼침 · 1장 선택 대기', fan_count == 7 and page.locator('#picked-row .picked-slot').count() == 1 and page.locator('#btn-reveal').is_disabled(), fan_count)
        shot(page, '05a-reading-fan-mobile.png')
        page.evaluate("window.__sillaTest.pickCardNum(35, 'upright')")
        page.wait_for_timeout(200)
        check('카드 선택 → 슬롯 채워짐 + 뒤집어 보기 활성화', page.locator('#picked-row .mini.has').count() == 1 and not page.locator('#btn-reveal').is_disabled())
        page.click('#btn-reveal')
        page.wait_for_selector('#step-result:not([hidden])')
        page.wait_for_selector('.ai-result', timeout=15000)
        page.wait_for_timeout(1250)

        ai_text = page.locator('.ai-result').inner_text()
        check('자점 Mock 심화 리딩 UI: headline이 질문(이직)·카드(선도성모)에 직접 호응', E2E_Q in page.locator('.ai-result .ai-headline').inner_text() and '선도성모' in page.locator('.ai-result .ai-headline').inner_text(), page.locator('.ai-result .ai-headline').inner_text()[:90])
        check('자점 응답 구조: deepReading + flowSteps 3단계 + selfQuestion + 키워드 2~4개', page.locator('.ai-result .ai-deep').count() == 1 and page.locator('.ai-result .ai-section .take.plain').count() == 3 and page.locator('.ai-result .take.question').count() == 1 and 2 <= page.locator('.ai-result .kw-chip').count() <= 4)
        step_titles = page.locator('.ai-result .ai-section .take.plain b').all_inner_texts()
        check('전개 3단계 제목: ① 흐름 읽기 · ② 실제 상황 대입 · ③ 조심할 포인트', step_titles == ['① 흐름 읽기', '② 실제 상황 대입', '③ 조심할 포인트'], step_titles)
        check('Mock 응답 배지 표시(테스트용) · 금지어 0건', 'Mock 응답' in ai_text and not BANNED_RE.search(ai_text))
        check('결과 카드 3D 플립 완료 + No.35 선도성모 + 정방향', page.locator('.reveal-row .flip-card.flipped').count() == 1 and 'No.35 선도성모' in page.locator('.reveal-row').inner_text() and '정방향' in page.locator('.reveal-row').inner_text())
        check('카드 이미지 object-fit: contain (원본 통째)', page.evaluate("getComputedStyle(document.querySelector('.reveal-row .flip-front img')).objectFit") == 'contain')

        # Copied text (자점)
        page.click('.ai-result [data-act="copy-all"] >> nth=0')
        wait_text(page, '#toast', '복사', timeout=4000)
        toast1 = page.locator('#toast').inner_text()
        check('원클릭 복사(전체) → 토스트 표시', '복사' in toast1, toast1)
        shot(page, '05b-reading-self-mock-mobile.png')
        shot(page, '05c-reading-self-mock-mobile-full.png', full=True)

        # ── 상담 모드 전환 ──
        page.click('#result-mode button[data-id="consult"]')
        page.wait_for_function("() => !!document.querySelector('.ai-result .script-text')", timeout=15000)
        page.wait_for_timeout(500)
        cons_text = page.locator('.ai-result').inner_text()
        check('상담 응답 구조: evidence + script + followUp + caution + 키워드', page.locator('.ai-result .script-box .script-text').count() == 1 and '왜 이 카드에서 이렇게 해석하나요' in cons_text and '이어서 여는 다음 질문' in cons_text and '과잉해석 주의' in cons_text and 2 <= page.locator('.ai-result .kw-chip').count() <= 4)
        script_text = page.locator('.ai-result .script-text').inner_text()
        check('상담 멘트가 질문 대상(이직)을 직접 언급 · 금지어 0', E2E_Q in script_text and not BANNED_RE.search(cons_text), script_text[:80])
        page.click('.ai-result .script-copy')
        page.wait_for_timeout(400)
        try:
            clip = page.evaluate("navigator.clipboard.readText()")
        except Exception:
            clip = ''
        if clip:
            check('상담 멘트만 복사 → 클립보드에 script 원문', clip.strip() == script_text.strip(), clip[:40])
        else:
            check('상담 멘트만 복사 → 토스트 확인', '상담 멘트' in page.locator('#toast').inner_text())
        shot(page, '06-reading-consult-mock-mobile.png')
        shot(page, '06b-reading-consult-mock-mobile-full.png', full=True)

        # 자점으로 되돌리기 (캐시 — 재요청 없이 즉시)
        req_before = len([1 for (s, u) in mon1.responses if '/api/reading' in u])
        page.click('#result-mode button[data-id="self"]')
        page.wait_for_function("() => !!document.querySelector('.ai-result .ai-deep')", timeout=5000)
        req_after = len([1 for (s, u) in mon1.responses if '/api/reading' in u])
        check('자점 ↔ 상담 전환: 이미 받은 모드 결과는 캐시로 즉시 표시', req_after == req_before)

        # ── 쓰리카드 ──
        page.click('#step-result [data-act="to-ask"]')
        page.wait_for_selector('#step-ask:not([hidden])')
        page.click('.spread[data-spread="three"]')
        page.click('#btn-to-pick')
        page.wait_for_selector('#step-pick:not([hidden])')
        slot_text = page.locator('#picked-row').inner_text()
        check('쓰리카드: 부채꼴 9장 · 슬롯 3개(과거·현재·미래)', page.locator('#fan .fan-back').count() == 9 and page.locator('#picked-row .picked-slot').count() == 3 and all(x in slot_text for x in ['과거', '현재', '미래']), slot_text.split())
        page.evaluate("window.__sillaTest.pickCardNum(1, 'upright')")
        page.evaluate("window.__sillaTest.pickCardNum(35, 'upright')")
        page.evaluate("window.__sillaTest.pickCardNum(57, 'upright')")
        page.wait_for_timeout(200)
        check('쓰리카드 3장 선택 완료', page.locator('#picked-row .mini.has').count() == 3 and not page.locator('#btn-reveal').is_disabled())
        page.click('#btn-reveal')
        page.wait_for_selector('.ai-result .interaction-box', timeout=15000)
        page.wait_for_timeout(1200)
        three_text = page.locator('.ai-result').inner_text()
        roles = page.locator('.ai-result .roles-list .role-item').count()
        check('쓰리카드: 3장 상호작용(interaction) + 카드별 역할 3개 + 카드 3장 플립', page.locator('.ai-result .interaction-box').count() == 1 and roles == 3 and page.locator('.reveal-row .flip-wrap').count() == 3 and '과거' in three_text and '미래' in three_text)
        check('쓰리카드 결과 금지어 0건', not BANNED_RE.search(three_text))
        shot(page, '07-reading-three-mock-mobile.png')
        shot(page, '07b-reading-three-mock-mobile-full.png', full=True)

        # ── 기록 ──
        page.click('.tab[data-tab="log"]')
        page.wait_for_selector('#view-log:not([hidden])')
        page.wait_for_timeout(300)
        log_count0 = page.locator('#log-list .log-item').count()
        check('기록 탭: 리딩 2건 저장(원카드 자점+상담 / 쓰리카드)', log_count0 == 2 and page.locator('#log-empty').is_hidden(), log_count0)
        first_q = page.locator('#log-list .log-item .log-q').first.inner_text()
        check('기록 항목에 질문·카드·결과 요약 표시', E2E_Q in first_q and page.locator('#log-list .log-item .log-card img').count() >= 4 and '선도성모' in page.locator('#log-list .log-item').first.inner_text())
        shot(page, '08-log-mobile.png')

        # 다시 보기
        page.click('#log-list .log-item >> nth=1 >> [data-act="open-rec"]')
        page.wait_for_selector('#view-read:not([hidden]) #step-result:not([hidden])')
        page.wait_for_selector('.ai-result', timeout=5000)
        check('기록 "다시 보기" → 리딩 결과 뷰 복원', page.locator('.tab[data-tab="read"]').get_attribute('aria-selected') == 'true' and E2E_Q in page.locator('#q-echo').inner_text() and page.locator('.ai-result .ai-headline').count() == 1)

        # 기록 복사
        page.click('.tab[data-tab="log"]')
        page.wait_for_selector('#view-log:not([hidden])')
        page.click('#log-list .log-item >> nth=0 >> [data-act="copy-rec"]')
        wait_text(page, '#toast', '복사', timeout=4000)
        check('기록 항목 복사 버튼 → 토스트', '복사' in page.locator('#toast').inner_text())

        # JSON 백업
        backup_path = os.path.join(OUT, 'backup.json')
        with page.expect_download(timeout=8000) as dl:
            page.click('#btn-export')
        download = dl.value
        download.save_as(backup_path)
        backup = json.load(open(backup_path, encoding='utf-8'))
        check('JSON 백업 다운로드: history 2건 포함', download.suggested_filename.startswith('silla-ai-reading-backup-') and deposit_ok(backup, 2), download.suggested_filename)

        # 삭제 → 복원
        page.click('#log-list .log-item >> nth=0 >> [data-act="del-rec"]')
        page.wait_for_timeout(250)
        check('기록 삭제 → 1건으로 감소', page.locator('#log-list .log-item').count() == 1)
        page.on('dialog', lambda d: d.accept())
        page.set_input_files('#restore-file', backup_path)
        page.wait_for_function("() => document.querySelectorAll('#log-list .log-item').length === 2", timeout=5000)
        check('JSON 복원 → 2건으로 복원', page.locator('#log-list .log-item').count() == 2 and '복원' in page.locator('#toast').inner_text())

        # ── 도감 ──
        page.click('.tab[data-tab="deck"]')
        page.wait_for_selector('#view-deck:not([hidden])')
        page.wait_for_timeout(400)
        cells = page.locator('#deck-list .deck-cell').count()
        heads = page.locator('#deck-list .group-title').all_inner_texts()
        check('도감: 57장 전체 + 신라 카드(1–52)/조커(53–57) 분리 헤더', cells == 57 and heads == ['신라의 속삭임', '조커 · 신령 카드'], heads)
        check('도감: 뽑아 본 카드 표시(연핑크 점) + 수집 진행바', page.locator('#deck-list .cell-drawn').count() >= 3 and '4 / 57' in page.locator('#collect-count').inner_text(), page.locator('#collect-count').inner_text())
        shot(page, '12-deck-mobile.png')

        page.fill('#deck-search', '선도')
        page.wait_for_timeout(250)
        check('도감 검색 "선도" → 선도성모 1장', page.locator('#deck-list .deck-cell').count() == 1 and '선도성모' in page.locator('#deck-list').inner_text())
        page.fill('#deck-search', '')
        page.wait_for_timeout(200)

        page.select_option('#deck-group', 'g6')
        page.wait_for_timeout(250)
        g6_cells = page.locator('#deck-list .deck-cell').count()
        g6_jokers = page.locator('#deck-list .cell-joker').count()
        check('도감 그룹 필터(조커 53–57) → 5장 · JOKER 배지', g6_cells == 5 and g6_jokers == 5)
        page.click('#deck-back-toggle')
        page.wait_for_timeout(250)
        joker_back_srcs = page.eval_on_selector_all('#deck-list .deck-cell img', 'els => els.map(e => e.getAttribute("src"))')
        check('도감 뒷면 미리보기: 조커 5장 모두 back2.webp', joker_back_srcs == ['/cards/back2.webp'] * 5, joker_back_srcs)
        shot(page, '12b-deck-joker-backs-mobile.png')
        page.select_option('#deck-group', 'g1')
        page.wait_for_timeout(250)
        g1_back_srcs = page.eval_on_selector_all('#deck-list .deck-cell img', 'els => els.map(e => e.getAttribute("src"))')
        check('도감 뒷면 미리보기: 1–12 일반 카드 12장은 back.webp', len(g1_back_srcs) == 12 and all(s == '/cards/back.webp' for s in g1_back_srcs))
        page.click('#deck-back-toggle')
        page.select_option('#deck-group', 'all')
        page.wait_for_timeout(250)

        # 조커 시트 뒷면 토글
        page.click('#deck-list .deck-cell[data-num="53"]')
        page.wait_for_selector('#sheet-mask:not([hidden])')
        page.wait_for_timeout(250)
        check('조커 카드(No.53 금돼지) 상세 시트 열림 · 앞면 53.webp', page.locator('#sheet-body .cr-name').inner_text() == '금돼지' and page.locator('#sheet-img').get_attribute('src') == '/cards/53.webp')
        page.click('#sheet-body [data-act="sheet-img"][data-side="back"]')
        page.wait_for_timeout(250)
        check('시트 앞면/뒷면 토글: 조커 뒷면 → back2.webp + 전용 뒷면 배지', page.locator('#sheet-img').get_attribute('src') == '/cards/back2.webp' and '전용 뒷면 back2' in page.locator('#sheet-body').inner_text())
        shot(page, '11-deck-joker-sheet-back-mobile.png')
        page.click('#sheet-close')
        page.wait_for_selector('#sheet-mask', state='hidden')

        # 번호 점프 → 14번 화랑 시트 + 전용 비율
        page.select_option('#deck-jump', '14')
        page.wait_for_selector('#sheet-mask:not([hidden])')
        page.wait_for_timeout(250)
        style14 = page.locator('#sheet-img').get_attribute('style') or ''
        check('번호 점프 → No.14 화랑 시트 + 전용 비율 1612/2836', page.locator('#sheet-body .cr-name').inner_text() == '화랑' and page.locator('#sheet-img').get_attribute('src') == '/cards/14.webp' and '1612' in style14 and '2836' in style14, style14)
        check('도감 상세 시트: 공식 원형 의미(정방향·역방향·4대 상징·11영역·신화)', all(x in page.locator('#sheet-body').inner_text() for x in ['정방향 의미', '역방향 의미', '공식 키워드', '신화 배경 이야기']))
        page.click('#sheet-close')

        mon1.report()
        ctx.close()

        # ════════════════ 모바일 — 키 미연결 서버 (미리보기 모드) ════════════════
        ctx2 = browser.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, is_mobile=True, has_touch=True)
        page2 = ctx2.new_page()
        mon2 = Mon('모바일-키미연결', allow_503=True, allow_401=True); mon2.attach(page2)
        page2.goto(base_nokey + '/index.html?test=1&nosw=1', wait_until='load')
        login(page2)
        page2.wait_for_timeout(300)
        page2.click('.tab[data-tab="read"]')
        page2.click('#topic-chips [data-id="work"]')
        page2.fill('#question-input', E2E_Q)
        page2.click('#btn-to-pick')
        page2.wait_for_selector('#step-pick:not([hidden])')
        page2.evaluate("window.__sillaTest.pickCardNum(35, 'upright')")
        page2.click('#btn-reveal')
        page2.wait_for_selector('.ai-preview', timeout=10000)
        page2.wait_for_timeout(500)
        prev_text = page2.locator('.ai-preview').inner_text()
        check('키 미연결: 🔑 AI 키 미연결 — 미리보기 모드 배지 + 정직 안내', 'AI 키 미연결 — 미리보기 모드' in prev_text and '억지로 지어내지 않습니다' in prev_text)
        check('미리보기: 공식 카드 원형(선도성모·생명의 근원·정방향 의미·치트키) 표시', '선도성모' in prev_text and '생명의 근원' in prev_text and page2.locator('.ai-preview .preview-card').count() == 1 and page2.locator('.ai-preview .preview-card .pc-mode').count() == 1)
        sample_text = page2.locator('.ai-preview .preview-sample').inner_text()
        check('미리보기: 실제 연결 시 출력될 예시 구조(샘플) — headline·deepReading·flowSteps·relevantKeywords·selfQuestion', '실제 AI 연결 시 출력될 예시 구조 (샘플)' in sample_text and all(x in sample_text for x in ['headline', 'deepReading', 'flowSteps', 'relevantKeywords', 'selfQuestion']))
        check('미리보기 샘플은 질문에 대한 가짜 리딩을 지어내지 않음', E2E_Q not in sample_text and page2.locator('.ai-preview .ai-headline').count() == 0)
        check('미리보기 전체에 금지어(임신·성적 반응 등) 0건 (자점 라인 포함)', not BANNED_RE.search(prev_text))
        check('미리보기 DEPLOY 안내 표시', 'DEPLOY.md' in prev_text and 'GEMINI_API_KEY' in prev_text)
        shot(page2, '09-reading-preview-nokey-mobile.png')
        shot(page2, '09b-reading-preview-nokey-mobile-full.png', full=True)

        page2.click('#result-mode button[data-id="consult"]')
        page2.wait_for_function("() => Array.from(document.querySelectorAll('.ai-preview .sample-key')).some(e => e.textContent === 'script')", timeout=10000)
        page2.wait_for_timeout(400)
        prev2_text = page2.locator('.ai-preview').inner_text()
        check('키 미연결 상담 모드: 예시 구조에 evidence·script·followUp·caution + 금지어 0건', all(x in prev2_text for x in ['evidence', 'script', 'followUp', 'caution']) and not BANNED_RE.search(prev2_text))
        shot(page2, '10-reading-preview-consult-mobile.png')
        mon2.report()
        ctx2.close()

        # ════════════════ 데스크톱 1280×800 ════════════════
        ctx3 = browser.new_context(viewport={'width': 1280, 'height': 800}, device_scale_factor=1)
        page3 = ctx3.new_page()
        mon3 = Mon('데스크톱-1280', allow_503=False, allow_401=True); mon3.attach(page3)
        page3.goto(base_mock + '/index.html?test=1&nosw=1', wait_until='load')
        login(page3)
        page3.wait_for_timeout(300)
        check('데스크톱: data-wide 중앙 레이아웃 적용', page3.evaluate("document.documentElement.hasAttribute('data-wide')") and page3.evaluate("getComputedStyle(document.querySelector('.wrap')).maxWidth") == '860px')
        shot(page3, '14-desktop-today.png')
        page3.click('.tab[data-tab="read"]')
        page3.click('#example-chips .chip >> nth=0')
        page3.click('#btn-to-pick')
        page3.wait_for_selector('#step-pick:not([hidden])')
        page3.evaluate("window.__sillaTest.pickCardNum(35, 'upright')")
        page3.click('#btn-reveal')
        page3.wait_for_selector('.ai-result', timeout=15000)
        page3.wait_for_timeout(1400)
        check('데스크톱: 리딩 결과 렌더 + 결과 카드 object-fit contain', page3.locator('.ai-result .ai-headline').count() == 1 and page3.evaluate("getComputedStyle(document.querySelector('.reveal-row .flip-front img')).objectFit") == 'contain')
        page3.evaluate("() => { const el = document.querySelector('.ai-result'); window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - 84); }")
        page3.wait_for_timeout(350)
        shot(page3, '13-desktop-reading.png')
        shot(page3, '13b-desktop-reading-full.png', full=True)
        mon3.report()
        ctx3.close()

        # ════════════════ 구매자 인증 게이트 상세 — 로그아웃 · 401 재입장 ════════════════
        ctx5 = browser.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, is_mobile=True, has_touch=True)
        page5 = ctx5.new_page()
        mon5 = Mon('인증-상세', allow_401=True); mon5.attach(page5)
        page5.goto(base_mock + '/index.html?test=1&nosw=1', wait_until='load')
        r401 = ctx5.request.get(base_mock + '/api/verify')
        check('인증 API: 쿠키·토큰 없이 GET /api/verify → 401 unauthorized', r401.status == 401 and r401.json().get('error') == 'unauthorized', r401.status)
        login(page5)
        check('로그인 후 하단 "나가기" 버튼 표시', page5.locator('#btn-logout').is_visible() and E2E_NAME in page5.locator('#whoami').inner_text())
        page5.click('#btn-logout')
        page5.wait_for_selector('#gate-form:not([hidden])', timeout=8000)
        check('나가기 → 게이트 다시 표시 + 저장 토큰 삭제', page5.locator('#gate').is_visible() and (page5.evaluate("localStorage.getItem('sri:auth') || ''") == '') and page5.locator('#whoami').is_hidden())
        # 재입장 후 토큰·쿠키를 모두 지워 401을 만들고 리딩을 요청 → 게이트가 뜨고, 다시 입장하면 같은 요청이 이어진다
        login(page5)
        ctx5.clear_cookies()
        page5.evaluate("window.__sillaTest.auth.token = ''; localStorage.removeItem('sri:auth')")
        page5.click('.tab[data-tab="read"]')
        page5.click('#example-chips .chip >> nth=0')
        page5.click('#btn-to-pick')
        page5.wait_for_selector('#step-pick:not([hidden])')
        page5.evaluate("window.__sillaTest.pickCardNum(35, 'upright')")
        page5.click('#btn-reveal')
        page5.wait_for_selector('#gate-form:not([hidden])', timeout=8000)
        re_err = page5.locator('#gate-error').inner_text()
        check('만료·무효 토큰으로 /api/reading 401 → 게이트 재표시 + 재입장 안내', page5.locator('#gate').is_visible() and '다시 입장해 주세요' in re_err, re_err)
        page5.fill('#gate-name', E2E_NAME)
        page5.fill('#gate-last4', E2E_LAST4)
        page5.click('#gate-submit')
        page5.wait_for_selector('#gate', state='hidden', timeout=8000)
        page5.wait_for_selector('.ai-result', timeout=15000)
        check('재입장 성공 → 대기 중이던 리딩 요청이 자동으로 이어져 결과 표시', page5.locator('.ai-result .ai-headline').count() == 1 and '선도성모' in page5.locator('.ai-result').inner_text())
        mon5.report()
        ctx5.close()

        # ════════════════ PWA manifest / SW 등록 ════════════════
        ctx4 = browser.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, is_mobile=True, has_touch=True)
        page4 = ctx4.new_page()
        mon4 = Mon('PWA', allow_503=False, allow_401=True); mon4.attach(page4)
        resp = ctx4.request.get(base_mock + '/manifest.webmanifest')
        man = resp.json()
        icon_statuses = [ctx4.request.get(base_mock + ic['src']).status for ic in man['icons']]
        check('PWA manifest 200 · name/lang/display/start_url · 아이콘 3종 200', resp.status == 200 and man.get('lang') == 'ko' and man.get('display') == 'standalone' and man.get('start_url') == '/' and icon_statuses == [200, 200, 200], icon_statuses)
        og_status = ctx4.request.get(base_mock + '/icons/og-cover.png').status
        check('OG 커버 이미지 200', og_status == 200)
        page4.goto(base_mock + '/', wait_until='load')
        login(page4)
        sw_ok = page4.evaluate("() => ('serviceWorker' in navigator) ? Promise.race([navigator.serviceWorker.ready.then(r => !!(r && r.active)), new Promise(res => setTimeout(() => res(false), 6000))]) : Promise.resolve(false)")
        check('서비스 워커 등록·활성화 (PWA 설치 요건)', bool(sw_ok))
        mon4.report()
        ctx4.close()

        browser.close()

    srv_mock.terminate(); srv_nokey.terminate()

    # 핵심 캡처 복사
    core = ['00-gate-mobile.png', '01-today-initial-mobile.png', '02-today-ohaeng-mobile.png', '03-today-card-flipped-mobile.png',
            '04-tabbar-opaque-scroll-mobile.png', '05b-reading-self-mock-mobile.png', '06-reading-consult-mock-mobile.png',
            '07-reading-three-mock-mobile.png', '09-reading-preview-nokey-mobile.png', '11-deck-joker-sheet-back-mobile.png',
            '12b-deck-joker-backs-mobile.png', '13-desktop-reading.png', '14-desktop-today.png']
    for f in core:
        src = os.path.join(OUT, f)
        if os.path.exists(src):
            shutil.copy2(src, os.path.join(SHOTS, f))

    print('\n──────────────────────────────────────────────')
    print(f'결과: {len(passes)} PASS / {len(fails)} FAIL')
    if fails:
        print('실패 목록:')
        for f in fails: print('  - ' + f)
        sys.exit(1)

def deposit_ok(backup, n):
    try:
        return backup.get('app') == 'silla-ai-reading' and backup.get('version') == 1 and isinstance(backup.get('history'), list) and len(backup['history']) == n and all('cards' in r and 'entries' in r for r in backup['history'])
    except Exception:
        return False

if __name__ == '__main__':
    main()
