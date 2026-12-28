#!/usr/bin/env python3
"""PWA 아이콘(192/512/maskable)과 OG 커버(1200×630)를 Chromium으로 렌더링합니다."""
import base64, os, sys
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ICONS = os.path.join(ROOT, 'public', 'icons')
CHROME = os.environ.get('CHROME_PATH', '/workspace/.pw/chromium_headless_shell-1260/chrome-headless-shell-linux64/chrome-headless-shell')
# 이 환경에서는 LD_LIBRARY_PATH=/workspace/.tmp/libs/usr/lib/x86_64-linux-gnu 가 필요합니다.
svg = open(os.path.join(ICONS, 'icon.svg'), encoding='utf-8').read()

def page_html(size, maskable=False):
    inner = svg
    if maskable:
        # maskable: full-bleed background, safe zone(80%) 안에 로고
        inner = svg.replace('rx="112"', 'rx="0"').replace('x="22" y="22" width="468" height="468" rx="94"', 'x="0" y="0" width="0" height="0"')
        inner = inner.replace('<g transform="translate(256 264) scale(5.4) translate(-32 -32)"', '<g transform="translate(256 264) scale(4.3) translate(-32 -32)"')
    return f"""<!DOCTYPE html><html><head><meta charset="utf-8"><style>
html,body{{margin:0;padding:0;background:transparent;width:{size}px;height:{size}px;overflow:hidden}}
svg{{width:{size}px;height:{size}px;display:block}}
</style></head><body>{inner}</body></html>"""

def og_html():
    b64 = base64.b64encode(svg.encode('utf-8')).decode()
    return f"""<!DOCTYPE html><html><head><meta charset="utf-8"><style>
@import url('https://fonts.googleapis.com/css2?family=Hahmlet:wght@600;800&display=swap');
html,body{{margin:0;padding:0;width:1200px;height:630px;overflow:hidden;background:
 radial-gradient(90% 80% at 88% -10%, rgba(235,174,192,.30), rgba(235,174,192,0) 60%),
 radial-gradient(80% 70% at -5% 110%, rgba(31,138,120,.5), rgba(31,138,120,0) 62%),
 linear-gradient(160deg,#0B3833 0%,#0E4D45 48%,#072B27 100%); font-family:'Hahmlet',serif; color:#F6F1E7;}}
.wrap{{display:flex;align-items:center;gap:54px;height:630px;padding:0 84px;box-sizing:border-box}}
.icon{{width:230px;height:230px;flex:0 0 230px;filter:drop-shadow(0 18px 40px rgba(0,0,0,.45))}}
h1{{margin:0;font-size:78px;font-weight:800;letter-spacing:-.01em;line-height:1.12}}
.sub{{margin:18px 0 0;font-size:31px;color:#F2C6D2;letter-spacing:.04em;font-weight:600}}
.chips{{display:flex;gap:12px;margin-top:26px;flex-wrap:wrap}}
.chip{{padding:9px 20px;border-radius:999px;border:1px solid rgba(235,217,174,.5);background:rgba(235,217,174,.10);color:#EBD9AE;font-family:sans-serif;font-size:22px;font-weight:700}}
.line{{width:100%;height:1px;background:linear-gradient(90deg,rgba(235,217,174,0),rgba(235,217,174,.6),rgba(235,217,174,0));margin-top:30px}}
.tag{{margin-top:18px;font-family:sans-serif;font-size:21px;color:#C9DFD8;letter-spacing:.02em}}
</style></head><body><div class="wrap">
<img class="icon" src="data:image/svg+xml;base64,{b64}">
<div><h1>신라의 속삭임</h1><div class="sub">천년의 이야기 · AI 실전 리딩 치트키</div>
<div class="chips"><span class="chip">자점 볼 때 · 나의 시선 전개</span><span class="chip">상담 할 때 · 근거형 멘트</span></div>
<div class="line"></div><div class="tag">57장 신라 오라클 카드 × AI — 이 카드가 내 질문에 얼마나 잘 어우러질까</div></div>
</div></body></html>"""

def main():
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=CHROME, args=['--no-sandbox'])
        for name, size, mask in [('icon-512.png', 512, False), ('icon-192.png', 192, False), ('icon-maskable-512.png', 512, True)]:
            page = browser.new_page(viewport={'width': size, 'height': size}, device_scale_factor=1)
            page.set_content(page_html(size, mask))
            page.wait_for_timeout(150)
            page.screenshot(path=os.path.join(ICONS, name), omit_background=False)
            page.close()
        page = browser.new_page(viewport={'width': 1200, 'height': 630}, device_scale_factor=1)
        page.set_content(og_html())
        page.wait_for_timeout(1600)
        page.screenshot(path=os.path.join(ICONS, 'og-cover.png'))
        page.close()
        browser.close()
    print('icons generated:', sorted(os.listdir(ICONS)))

if __name__ == '__main__':
    main()
