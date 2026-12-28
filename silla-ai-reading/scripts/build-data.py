#!/usr/bin/env python3
"""
public/readings.js (공식 57장 데이터) 에서
  · lib/cards-data.js  — 서버 프롬프트 주입용 (Vercel 함수가 require)
  · public/modes.js    — SINRA_MODES (자점/상담 한 줄 치트키)만 정리
를 다시 만듭니다. 카드 해설 원문을 고친 뒤 실행하세요.

실행: python3 scripts/build-data.py
"""
import json, os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC_CARDS = os.path.join(ROOT, 'public', 'readings.js')
SRC_MODES = os.path.join(ROOT, 'public', 'modes.js')
OUT_DATA = os.path.join(ROOT, 'lib', 'cards-data.js')
FIELDS = ['n', 'name', 'en', 'core', 'keywords', 'upright', 'reversed', 'symbols', 'domains', 'love']

def main():
    raw = open(SRC_CARDS, encoding='utf-8').read()
    cards = json.loads(raw[raw.index('['): raw.rindex(']') + 1])
    assert len(cards) == 57, f'카드 수가 57장이 아닙니다: {len(cards)}'
    reduced = [{k: c[k] for k in FIELDS} for c in cards]
    js = (
        "/* 『신라의 속삭임』 57장 공식 데이터 — 서버 프롬프트 주입용 (public/readings.js 와 동일 원본)\n"
        "   자동 생성 파일: scripts/build-data.py 로 재생성합니다. */\n"
        "'use strict';\n"
        "const CARDS = " + json.dumps(reduced, ensure_ascii=False, separators=(',', ':')) + ";\n"
        "const BY_NUM = {};\n"
        "for (const c of CARDS) BY_NUM[c.n] = c;\n"
        "module.exports = { CARDS, BY_NUM, getCard: (n) => BY_NUM[Number(n)] || null, TOTAL: CARDS.length };\n"
    )
    open(OUT_DATA, 'w', encoding='utf-8').write(js)
    print('written', OUT_DATA, len(js), 'chars /', len(cards), 'cards')

    # modes.js 가 SINRA_CHEAT 을 포함하고 있으면 SINRA_MODES 부분만 남깁니다.
    m = open(SRC_MODES, encoding='utf-8').read()
    if 'window.SINRA_CHEAT' in m:
        head = m[: m.index('window.SINRA_CHEAT')].rstrip()
        cut = head.rfind('/* ════')
        if cut > 0:
            head = head[:cut].rstrip()
        m = head + '\n'
        open(SRC_MODES, 'w', encoding='utf-8').write(m)
        print('trimmed', SRC_MODES, 'to SINRA_MODES only')
    else:
        print('modes.js already SINRA_MODES only')

if __name__ == '__main__':
    main()
