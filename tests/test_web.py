"""FIVE PUNCH!! — 実ブラウザでの動作テスト（Playwright + Chromium）。

    python3 tests/test_web.py            # www/index.html を読み込んで検証
    CHROME=/usr/bin/chromium python3 tests/test_web.py

採点 1,024 通りの整合、CPU 3R/5R、引き分け、2人対戦の完全進行、時間切れ、
中断までを実 DOM で通す。
"""
import os
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
LAUNCH = {'args': ['--no-sandbox']}
if os.environ.get('CHROME'):
    LAUNCH['executable_path'] = os.environ['CHROME']

with sync_playwright() as p:
    b = p.chromium.launch(**LAUNCH)
    page = b.new_page(viewport={'width': 390, 'height': 844}, device_scale_factor=1, is_mobile=True, has_touch=True)
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.set_content((ROOT / 'index.html').read_text())
    page.wait_for_timeout(400)
    assert not errors, errors
    assert page.locator('.fighter').count() == 4 and page.locator('.swatch').count() == 6

    # 採点ロジック: 攻撃・防御の全 1,024 通り
    assert page.evaluate('''()=>{for(let a=0;a<32;a++)for(let d=0;d<32;d++){let seq=n=>Array.from({length:5},(_,i)=>n&(1<<i)?'L':'R');let h=(a^d).toString(2).replaceAll('0','').length;let x=scoreExchange(seq(a),seq(d));if(x.hits!==h||x.attack!==h+(h===5?1:0)||x.defense!==(h===0?2:0))return false}return true}''')

    # 実 DOM・状態遷移を使い、待ち時間だけテスト用に短縮する
    page.evaluate('window.requestAnimationFrame=()=>0; sleep=()=>new Promise(r=>setTimeout(r,1)); muted=true; reduced=true;')

    def begin(rounds, mode):
        page.evaluate(f"rounds={rounds};mode='{mode}';start()")
        page.wait_for_function("match && ['select','handoff'].includes(match.phase)", polling=20)

    def pick(side):
        page.evaluate(f"()=>{{for(let i=0;i<5;i++)document.querySelector('[data-i=\\\"'+i+'\\\"][data-s=\\\"{side}\\\"]').click();document.getElementById('confirm').click()}}")

    def finish(rounds, expected, pattern):
        begin(rounds, 'cpu')
        for i in range(rounds * 2):
            page.evaluate("match.cpuChoices=Array(5).fill('R')")
            pick(pattern[i % 2])
            page.wait_for_function(f"match.exchange.length=={i+1} && (match.phase==='select'||screen==='result')", polling=20)
        assert page.locator('#total').inner_text() == expected
        assert page.locator('#resultRows tr').count() == rounds
        page.evaluate('stop()')
        print(rounds, expected, 'PASS', flush=True)

    finish(3, '24 – 0', ['L', 'R'])
    finish(5, '0 – 40', ['R', 'L'])
    finish(3, '18 – 18', ['L', 'L'])

    begin(3, 'local')
    for i in range(6):
        page.evaluate("document.getElementById('handoffGo').click()")
        pick('L')
        assert page.locator('#handoff').is_visible()
        assert page.locator('#punches button').count() == 0
        page.evaluate("document.getElementById('handoffGo').click()")
        pick('R')
        page.wait_for_function(f"match.exchange.length=={i+1} && (match.phase==='handoff'||screen==='result')", polling=20)
    assert page.locator('#total').inner_text() == '18 – 18'
    page.evaluate('stop()')
    print('local 3R complete PASS', flush=True)

    begin(3, 'cpu')
    page.evaluate('match.deadline=performance.now()-1;tick()')
    assert '時間切れ' in page.locator('#status').inner_text()
    page.evaluate('stop()')
    page.wait_for_timeout(150)
    assert page.locator('#menu').is_visible()
    assert not errors, errors
    print('PASS: 1024 scoring combinations; CPU 3R/5R, draw, local complete, timeout, abort; no JS errors', flush=True)
    b.close()
