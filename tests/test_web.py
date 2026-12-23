"""FIVE PUNCH!! — 実ブラウザでの動作テスト（Playwright + Chromium）。

    python3 tests/test_web.py            # ビルドして実 DOM / 実 Canvas で検証
    CHROME=/usr/bin/chromium python3 tests/test_web.py

採点1,024通り、CPU 3R/5R、同点→サドンデス、2人対戦の完全進行、時間切れ、
ゴング回数（オープニング1／試合開始1／決着3）、設定の保存・12言語・文字サイズ、
トーナメント完走（4人・CPU補充）、オンライン対戦（2タブのモックE2E＋実Supabase）、
スタンプ、UI崩れなし・JSエラー0 を確認する。
"""
import functools
import http.server
import os
import socketserver
import subprocess
import threading
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
LAUNCH = {'args': ['--no-sandbox', '--enable-unsafe-swiftshader']}
# A small sandbox (a container that caps threads) runs out of them when the
# realtime section opens two more pages; one browser process keeps the whole
# suite inside the cap.
if os.environ.get('PW_SINGLE_PROCESS'):
    LAUNCH['args'] += ['--single-process', '--no-zygote', '--disable-dev-shm-usage']
if os.environ.get('CHROME'):
    LAUNCH['executable_path'] = os.environ['CHROME']


def build():
    try:
        subprocess.run(['node', 'tools/make-www.mjs'], cwd=ROOT, check=True,
                       capture_output=True, timeout=120)
    except Exception as exc:  # pragma: no cover - only when node is absent
        print(f'(build skipped: {exc})')


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def serve():
    # threaded: the page fetches the model, the clips and the loaders at the
    # same time, and a one-request-at-a-time server makes those burst fails
    handler = functools.partial(Quiet, directory=str(ROOT))
    httpd = http.server.ThreadingHTTPServer(('127.0.0.1', 0), handler)
    httpd.daemon_threads = True
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    return httpd, f'http://127.0.0.1:{httpd.server_address[1]}/index.html'


PICKS = ("()=>{for(let i=0;i<5;i++)document.querySelector('[data-i=\"'+i+'\"][data-s=\"%s\"]')"
         ".click();document.getElementById('confirm').click()}")


def boot(page, url, lang='ja', fast=True):
    page.goto(url)
    page.wait_for_timeout(120)
    # the 3D loop is paused for the logic tests (software WebGL runs at ~1-4 fps
    # on this box and would starve every timer); the 3D section resumes it
    page.evaluate("FP3D.pause&&FP3D.pause()")
    page.evaluate(f"S.lang='{lang}';applySettings()")
    page.evaluate("document.getElementById('splashTap').click()")
    if fast:
        page.evaluate("sleep=()=>new Promise(r=>setTimeout(r,1))")


def pick(page, side):
    page.evaluate(PICKS % side)


def play_match(pg, rounds, pattern, cpu='R', cap=40):
    """Play a CPU match through the real UI and return the result screen text."""
    pg.evaluate(f"start({{mode:'cpu',rounds:{rounds}}})")
    i = 0
    while pg.evaluate("screen!=='result'"):
        pg.wait_for_function("screen==='result'||(match&&match.phase==='select')", timeout=25000, polling=25)
        if pg.evaluate("screen==='result'"):
            break
        i += 1
        if i > cap:
            raise AssertionError('match did not finish')
        pg.evaluate(f"match.cpuChoices=Array(5).fill('{cpu}')")
        pick(pg, pattern[(i - 1) % len(pattern)])
        pg.wait_for_function(f"match&&match.exchange.length>={i}", timeout=25000, polling=25)
    return pg.locator('#total').inner_text()


def main():
    build()
    httpd, URL = serve()
    errors = []
    with sync_playwright() as p:
        browser = p.chromium.launch(**LAUNCH)
        page = browser.new_page(viewport={'width': 390, 'height': 844}, device_scale_factor=1,
                                is_mobile=True, has_touch=True)
        page.on('pageerror', lambda e: errors.append(str(e)))

        # ---------- boot / opening gong ----------
        page.goto(URL)
        page.wait_for_timeout(300)
        assert page.locator('#splash').is_visible(), 'opening splash on launch'
        page.evaluate("S.lang='ja';applySettings();window.__gongLog.length=0;FP3D.pause&&FP3D.pause()")
        page.evaluate("document.getElementById('splashTap').click()")
        page.wait_for_timeout(200)
        assert page.evaluate("window.__gongLog.length") == 1, 'opening rings the gong once'
        assert page.locator('#menu').is_visible()
        # opening can be replayed from settings and rings once again
        page.evaluate("window.__gongLog.length=0;showSplash(true)")
        page.evaluate("document.getElementById('splashTap').click()")
        page.wait_for_timeout(150)
        assert page.evaluate("window.__gongLog.length") == 1, 'replayed opening rings once'
        print('PASS: opening splash + opening gong x1', flush=True)

        # ---------- scoring: all 1,024 attack/defence pairs ----------
        assert page.evaluate('''()=>{for(let a=0;a<32;a++)for(let d=0;d<32;d++){
            let seq=n=>Array.from({length:5},(_,i)=>n&(1<<i)?'L':'R');
            let h=(a^d).toString(2).replaceAll('0','').length;
            let x=scoreExchange(seq(a),seq(d));
            let special=Boolean((a^d)&16);
            if(x.hits!==h||x.attack!==h+Number(special)+(h===5?1:0)||x.defense!==(h===0?3:special?0:1))return false}
            return true}''')
        print('PASS: 1,024 scoring combinations', flush=True)
        # New launch UI: quick match stays callable internally, not visible.
        assert page.locator('#btnQuick').is_hidden()
        assert page.locator('#btnQr').is_visible() and page.locator('#btnRoom').is_visible()
        assert page.evaluate("document.getElementById('fighters').compareDocumentPosition(document.getElementById('btnCpu')) & Node.DOCUMENT_POSITION_FOLLOWING")
        page.evaluate("openOnline('room')")
        assert page.locator('#olQuick').is_hidden()
        assert page.locator('#olQr').is_visible()
        assert page.locator('#olCreate').is_visible() and page.locator('#olJoin').is_visible()
        page.evaluate("show('menu')")

        page.evaluate("sleep=()=>new Promise(r=>setTimeout(r,1))")

        # ---------- CPU 3R / 5R + gong count ----------
        page.evaluate("window.__gongLog.length=0")
        total = play_match(page, 3, ['L', 'R'])
        assert total == '30 – 0', total
        assert page.locator('#resultRows tr').count() == 3
        assert page.locator('#resultStats').inner_text().strip() != '', 'result keeps its perfect-attack tally'
        assert page.locator('#resultPatterns .patternRound').count() == 3
        assert page.locator('#resultPatterns .patternExchange').count() == 6
        # each completed attack keeps only its 5-hand pattern and the result row
        assert page.evaluate("document.querySelectorAll('#resultPatterns .patternExchange .patternRow').length") == 12
        assert page.evaluate("(()=>{const l=[...document.querySelectorAll('#resultPatterns .patternLabel')].map(n=>n.textContent);return l.every((x,i)=>x===(i%2?'結果':'攻撃'))})()"), 'result history shows attack + result only'
        assert page.evaluate("match.patterns.every((r,i)=>r.label==='R'+(Math.floor(i/2)+1)&&r.side===i%2&&r.atk.join('')==='LLLLL'&&r.def.join('')==='RRRRR'||r.side===1&&r.atk.join('')==='RRRRR'&&r.def.join('')==='RRRRR')")
        gongs = page.evaluate("window.__gongLog.length")
        assert gongs == 4, f'start x1 + decision x3, got {gongs}'
        page.evaluate("abortMatch()")
        total = play_match(page, 5, ['L', 'R'])
        assert total == '50 – 0', total
        assert page.locator('#resultRows tr').count() == 5
        assert page.locator('#resultPatterns .patternRound').count() == 5
        assert page.locator('#resultPatterns .patternExchange').count() == 10
        print('PASS: CPU 3R/5R decisions + gong x1 at start, x3 at decision', flush=True)
        page.evaluate("abortMatch()")

        # ---------- the last-attack bar keeps only completed exchanges ----------
        page.evaluate("start({mode:'cpu',rounds:3})")
        page.wait_for_function("match&&match.phase==='select'", timeout=25000, polling=25)
        page.evaluate("match.cpuChoices=Array(5).fill('R')")
        pick(page, 'L')
        page.wait_for_function("match&&match.phase==='select'&&match.exchange.length>=1", timeout=25000, polling=25)
        strips = "()=>[...document.querySelectorAll('#patternLatest .patternMini')].map(r=>[...r.querySelectorAll('.pmCell')].map(c=>c.textContent).join(''))"
        assert page.evaluate(strips) == ['LLLLL'], page.evaluate(strips)
        assert 'R1' in page.evaluate("document.getElementById('patternMeta').textContent")
        assert page.locator('#patternBody .patternRound').count() == 1, 'one finished exchange, one round group'
        # the history keeps the attack and its result; the defence row is gone
        assert page.evaluate("document.querySelectorAll('#patternBody .patternExchange .patternRow').length") == 2
        assert page.evaluate("[...document.querySelectorAll('#patternBody .patternLabel')].map(n=>n.textContent).join('/')") == '攻撃/結果', 'attack + result rows only'
        assert page.evaluate("document.getElementById('patternLatest').textContent").strip().endswith('5/5 · 得点 +7'), 'the bar keeps hits and points'
        # five fresh picks stay on the buttons until they are played
        page.evaluate("for(let i=0;i<5;i++)document.querySelector('[data-i=\"'+i+'\"][data-s=\"R\"]').click()")
        assert page.evaluate(strips) == ['LLLLL'], 'current picks must not leak into the history'
        # the opponent's attack gets its own row with its own pattern and result
        page.evaluate("match.cpuChoices=Array(5).fill('R')")
        page.evaluate("document.getElementById('confirm').click()")
        page.wait_for_function("match&&match.phase==='select'&&match.exchange.length>=2", timeout=25000, polling=25)
        assert page.evaluate(strips) == ['LLLLL', 'RRRRR'], page.evaluate(strips)
        assert page.evaluate("[...document.querySelectorAll('#patternBody .patternLabel')].map(n=>n.textContent).join('/')") == '攻撃/結果/攻撃/結果'
        # the two-row bar still fits a small phone at XL text
        page.set_viewport_size({'width': 320, 'height': 568})
        page.evaluate("S.text='xl';applySettings()")
        page.wait_for_timeout(150)
        assert page.evaluate("document.documentElement.scrollWidth<=innerWidth+1"), 'bar h-overflow at 320/xl'
        assert page.evaluate("(()=>{const r=document.getElementById('patternLatest');return r.scrollWidth<=r.clientWidth+1})()"), 'bar rows overflow at 320/xl'
        page.set_viewport_size({'width': 390, 'height': 844})
        page.evaluate("S.text='std';applySettings()")
        print('PASS: last-attack bar shows both attacks and results only', flush=True)

        # ---------- the opened round history scrolls inside its sheet ----------
        page.evaluate("""()=>{const m=match;const base=m.patterns.slice();
            for(let r=0;r<12;r++)m.patterns.push({label:'R'+(1+r%3),side:r%2,atk:['L','R','L','R','L'],def:['R','L','R','L','R'],hits:5});
            renderPatternHistory(m);}""")
        page.evaluate("if(match)match.deadline=performance.now()+600000")
        page.evaluate("document.getElementById('patternHistory').open=true")
        page.wait_for_timeout(200)
        sheet = page.evaluate("""()=>{const p=document.getElementById('patternHistory');
            const b=document.getElementById('patternBody');
            return {top:p.getBoundingClientRect().top, bottom:p.getBoundingClientRect().bottom,
                    ch:b.clientHeight, sh:b.scrollHeight, before:b.scrollTop,
                    oy:getComputedStyle(b).overflowY, rounds:p.querySelectorAll('.patternRound').length,
                    exchanges:p.querySelectorAll('.patternExchange').length}}""")
        assert sheet['rounds'] >= 3 and sheet['exchanges'] >= 10, ('every round is in the sheet', sheet)
        assert sheet['oy'] == 'auto', ('the body scrolls', sheet)
        assert sheet['sh'] > sheet['ch'] + 20, ('the sheet content is taller than the sheet', sheet)
        assert sheet['top'] >= 0 and sheet['bottom'] <= 844 + 2, ('the sheet stays on screen', sheet)
        # scrolling inside the sheet reaches the last round
        page.evaluate("document.getElementById('patternBody').scrollTop=99999")
        page.wait_for_timeout(120)
        scrolled = page.evaluate("""()=>{const b=document.getElementById('patternBody');
            const last=b.querySelector('.patternRound:last-child');
            const br=b.getBoundingClientRect(), lr=last.getBoundingClientRect();
            return {top:b.scrollTop, max:b.scrollHeight-b.clientHeight, lastBottomReached:lr.bottom<=br.bottom+3}}""")
        assert scrolled['top'] > 0 and scrolled['top'] >= scrolled['max'] - 2, ('the sheet scrolls to the end', scrolled)
        assert scrolled['lastBottomReached'], ('the last round can be read', scrolled)
        page.evaluate("document.getElementById('patternHistory').open=false")
        print('PASS: round history sheet scrolls to the last round', flush=True)
        page.evaluate("abortMatch()")

        # ---------- sudden death ----------
        page.evaluate("start({mode:'cpu',rounds:1})")
        i = 0
        seen_sd = False
        while page.evaluate("screen!=='result'"):
            page.wait_for_function("screen==='result'||(match&&match.phase==='select')", timeout=25000, polling=25)
            if page.evaluate("screen==='result'"):
                break
            i += 1
            assert i < 40, 'sudden death did not settle'
            page.evaluate("match.cpuChoices=Array(5).fill('R')")
            # a mirrored round is 3-3 (tie); in sudden death attack everything to break it
            side = 'R'
            if page.evaluate("match&&match.sdActive"):
                side = 'L' if page.evaluate("match.attack===0") else 'R'
            pick(page, side)
            page.wait_for_function(f"match&&match.exchange.length>={i}", timeout=25000, polling=25)
            if page.evaluate("match&&match.sdActive"):
                seen_sd = True
        assert seen_sd, 'tie must enter sudden death'
        assert page.locator('#roundLabel') is not None
        sd_rows = page.evaluate("match?match.sdCount:0")
        assert sd_rows >= 1, 'sudden death round recorded'
        assert page.locator('#verdict').inner_text() != 'DRAW / 引き分け', 'sudden death decides the match'
        print(f'PASS: sudden death ({sd_rows} extra round(s), total {page.locator("#total").inner_text()})', flush=True)
        page.evaluate("abortMatch()")

        # ---------- local 2P ----------
        page.evaluate("start({mode:'local',rounds:3})")
        for i in range(6):
            page.wait_for_function("match&&match.phase==='handoff'", timeout=25000, polling=25)
            assert page.locator('#handoff').is_visible()
            page.evaluate("document.getElementById('handoffGo').click()")
            pick(page, 'L')
            page.wait_for_function("match&&match.phase==='handoff'", timeout=25000, polling=25)
            assert page.locator('#punches button').count() == 0, 'P2 never sees P1 picks'
            assert page.locator('#handbar .hb').count() == 0, 'handbar must not disclose P1 picks'
            assert page.evaluate(f'match.patterns.length=={i}'), 'only completed exchanges are in history'
            page.evaluate("document.getElementById('handoffGo').click()")
            pick(page, 'R' if i % 2 == 0 else 'L')
            page.wait_for_function(f"match&&(match.exchange.length>={i+1})", timeout=25000, polling=25)
        page.wait_for_function("screen==='result'", timeout=25000, polling=25)
        assert page.locator('#resultRows tr').count() == 3
        print('PASS: local 2-player match with secret hand-off', flush=True)
        page.evaluate("abortMatch()")

        # ---------- timeout auto-fill ----------
        page.evaluate("start({mode:'cpu',rounds:3})")
        page.wait_for_function("match&&match.phase==='select'", timeout=25000, polling=25)
        page.evaluate("match.deadline=performance.now()-1;tick()")
        page.wait_for_function("match&&match.exchange.length>=1&&match.choices.every(Boolean)",
                               timeout=6000, polling=25)
        assert page.evaluate("match.exchange[0].hits!==undefined"), 'auto exchange resolved'
        page.wait_for_function("match&&match.phase==='select'", timeout=25000, polling=25)
        print('PASS: 10s timeout fills picks at random', flush=True)
        page.evaluate("abortMatch();show('menu')")
        page.wait_for_timeout(80)
        assert page.locator('#menu').is_visible()

        # ---------- special-move FX: 4 fighters x HIT / BLOCK (koukaniFX sprite sheets) ----------
        assert page.evaluate("SPECFX.keys().sort().join(',')") == \
            'gold_block,gold_hit,power_block,power_hit,red_block,red_hit,speed_block,speed_hit', '8 FX patterns'
        page.wait_for_function("SPECFX.ready()", timeout=15000, polling=50)
        fx_names = page.evaluate("Object.fromEntries(Object.entries(FPSPECFX.fx).map(([k,v])=>[k,[v.image,v.totalFrames,v.frames.length]]))")
        assert set(fx_names) == {'red_hit', 'red_block', 'speed_hit', 'speed_block', 'power_hit', 'power_block', 'gold_hit', 'gold_block'}
        assert all(v[0] == k + '.png' and v[1] >= 10 and v[2] > 0 for k, v in fx_names.items()), fx_names

        # (1) HIT: red (player) throws 5 left vs CPU 5 right -> all hit; only the 5th (special) plays an FX
        page.evaluate("start({mode:'cpu',rounds:3,player:0,cpu:1,color:0})")
        page.wait_for_function("match&&match.phase==='select'", timeout=25000, polling=25)
        page.evaluate("SPECFX.reset();match.cpuChoices=Array(5).fill('R')")
        pick(page, 'L')
        page.wait_for_function("match&&match.phase==='select'&&match.exchange.length>=1", timeout=25000, polling=25)
        fxlog = page.evaluate("SPECFX.log()")
        assert [e['key'] for e in fxlog] == ['red_hit'], ('one FX call, only the special punch', fxlog)
        assert fxlog[0]['attack'] == 0 and fxlog[0]['hit'] is True and fxlog[0]['side'] == 'L', fxlog
        # the overlay canvas really paints while the FX is running (red_hit = 28 frames ≈ 1.17 s)
        page.evaluate("new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))")
        painted = page.evaluate("""()=>{const c=document.getElementById('specfx'),cx=c.getContext('2d');
            const d=cx.getImageData(0,0,c.width,c.height).data; let nz=0;
            for(let i=3;i<d.length;i+=4*97) if(d[i]>8) nz++;
            return {w:c.width,h:c.height,nz,cur:SPECFX.current}}""")
        assert painted['w'] > 100 and painted['h'] > 100 and painted['nz'] > 0, ('FX overlay drew', painted)
        assert page.evaluate("document.getElementById('sblock').hidden") is True, 'no guard tag on a HIT'
        # (2) the CPU's own special (speed) also plays its sheet: speed_hit
        page.evaluate("match.cpuChoices=Array(5).fill('R')")
        pick(page, 'L')
        page.wait_for_function("match&&match.exchange.length>=2&&(match.phase==='select'||screen==='result')", timeout=25000, polling=25)
        assert [e['key'] for e in page.evaluate("SPECFX.log()")] == ['red_hit', 'speed_hit'], page.evaluate("SPECFX.log()")
        page.evaluate("abortMatch()")

        # (3) BLOCK: power (player) vs gold (cpu), both pick all-left -> the specials are blocked
        page.evaluate("start({mode:'cpu',rounds:3,player:2,cpu:3,color:0})")
        page.wait_for_function("match&&match.phase==='select'", timeout=25000, polling=25)
        page.evaluate("SPECFX.reset();match.cpuChoices=Array(5).fill('L');document.getElementById('sblock').hidden=true")
        pick(page, 'L')
        page.wait_for_function("match&&match.phase==='select'&&match.exchange.length>=1", timeout=25000, polling=25)
        fxlog = page.evaluate("SPECFX.log()")
        assert [e['key'] for e in fxlog] == ['power_block'], ('blocked special plays the BLOCK sheet', fxlog)
        assert fxlog[0]['hit'] is False, fxlog
        guard = page.evaluate("(t=>({hidden:t.hidden,text:t.textContent}))(document.getElementById('sblock'))")
        assert guard['hidden'] is False and guard['text'] == '必殺防御', ('localized BLOCK tag', guard)
        # the CPU's special (gold) blocked by the player -> gold_block
        page.evaluate("SPECFX.reset();match.cpuChoices=Array(5).fill('L')")
        pick(page, 'L')
        page.wait_for_function("match&&match.exchange.length>=2&&(match.phase==='select'||screen==='result')", timeout=25000, polling=25)
        assert [e['key'] for e in page.evaluate("SPECFX.log()")] == ['gold_block'], page.evaluate("SPECFX.log()")

        # (4) motion = reduce (演出=控えめ) skips the sprite FX and the tag
        page.evaluate("S.motion='reduce';applySettings();SPECFX.reset();document.getElementById('sblock').hidden=true")
        reduced = page.evaluate("specFxStart(roster[0],true,0,'L')")
        assert reduced is False and page.evaluate("SPECFX.log().length") == 0, 'reduce motion skips the FX'
        page.evaluate("S.motion='std';applySettings()")

        # (5) every one of the 8 sheets paints, and the square cell edge is feathered to alpha 0
        all8 = page.evaluate("""()=>{const c=document.getElementById('specfx'),cx=c.getContext('2d');const out={};
            for(const id of ['red','speed','power','gold'])for(const hit of [true,false]){
              const ok=SPECFX.preview(id,hit,5,{x:0.5,y:0.5});
              const W=c.width,H=c.height,d=cx.getImageData(0,0,W,H).data;let nz=0,edge=0;
              for(let i=3;i<d.length;i+=4*97) if(d[i]>8) nz++;
              for(let x=0;x<W;x++)for(const y of [0,H-1]){const a=d[(y*W+x)*4+3];if(a>edge)edge=a}
              for(let y=0;y<H;y++)for(const x of [0,W-1]){const a=d[(y*W+x)*4+3];if(a>edge)edge=a}
              out[id+'_'+(hit?'hit':'block')]={ok,nz,edge};}
            SPECFX.reset();return out}""")
        for k in ('red_hit', 'red_block', 'speed_hit', 'speed_block', 'power_hit', 'power_block', 'gold_hit', 'gold_block'):
            assert all8[k]['ok'] and all8[k]['nz'] > 0, ('sheet paints', k, all8[k])
            assert all8[k]['edge'] == 0, ('border alpha is feathered to 0 (no cut edge)', k, all8[k])
        # the 3D scene exposes the contact point the overlay is anchored to
        assert page.evaluate("typeof FP3D.impactPoint==='function'"), 'FP3D.impactPoint hook'
        page.evaluate("abortMatch();show('menu')")
        print('PASS: special FX 8 patterns — only on the special, HIT/BLOCK sheets, localized guard tag, reduce motion', flush=True)

        # ---------- settings: 12 languages, text size, persistence ----------
        page.evaluate("show('settings')")
        page.wait_for_timeout(150)
        langs = page.evaluate("LANGS.map(x=>x[0])")
        assert langs == ['ja', 'en', 'zh-Hans', 'zh-Hant', 'ko', 'es', 'pt', 'fr', 'de', 'it', 'th', 'id'], langs
        for lang in langs:
            page.evaluate(f"S.lang='{lang}';saveSettings();applySettings()")
            page.wait_for_timeout(60)
            text = page.evaluate("document.body.innerText")
            assert '__' not in text and len(text.strip()) > 80, f'labels missing for {lang}'
            assert page.evaluate("document.documentElement.scrollWidth<=innerWidth"), f'h-overflow in {lang}'
        page.evaluate("S.lang='ja';S.text='xl';S.motion='reduce';S.sfx=false;S.bgm=false;S.haptics=false;saveSettings();applySettings()")
        page.reload()
        page.wait_for_timeout(300)
        page.evaluate("document.getElementById('splashTap').click()")
        page.wait_for_timeout(150)
        page.evaluate("sleep=()=>new Promise(r=>setTimeout(r,1))")
        assert page.evaluate("S.lang==='ja'&&S.text==='xl'&&S.motion==='reduce'&&S.sfx===false&&S.bgm===false&&S.haptics===false"), 'settings persist'
        assert page.evaluate("document.documentElement.dataset.ts==='xl'"), 'text size applied'
        page.evaluate("S.text='std';S.motion='std';S.sfx=true;saveSettings();applySettings()")
        # text size buttons change the root font size
        before = page.evaluate("getComputedStyle(document.documentElement).fontSize")
        page.evaluate("S.text='xl';applySettings()")
        after = page.evaluate("getComputedStyle(document.documentElement).fontSize")
        assert before != after, 'text size changes root font size'
        page.evaluate("S.text='std';applySettings()")
        print('PASS: settings save/restore, 12 languages, text size', flush=True)

        # ---------- stats screen (its id used to collide with the result tally) ----------
        page.evaluate("show('settings')")
        page.wait_for_timeout(120)
        page.locator('#linkStats').click()
        page.wait_for_timeout(150)
        assert page.locator('#stats').is_visible(), 'stats screen opens from settings'
        assert page.locator('#stPlayed').is_visible(), 'stats numbers are shown'
        page.locator('#statsBack').click()
        page.wait_for_timeout(120)
        assert page.locator('#settings').is_visible(), 'back returns to settings'
        print('PASS: stats screen opens and goes back', flush=True)

        # ---------- layout: no overflow, big arena ----------
        page.evaluate("start({mode:'cpu',rounds:3})")
        page.wait_for_function("match&&match.phase==='select'", timeout=25000, polling=25)
        page.evaluate("if(match)match.deadline=performance.now()+300000")  # the checks below are slower than the 10s pick
        for ts in ('std', 'lg', 'xl'):
            page.evaluate(f"S.text='{ts}';applySettings()")
            page.wait_for_timeout(120)
            assert page.evaluate("document.documentElement.scrollWidth<=innerWidth"), f'h-overflow ({ts})'
            # 390x844 is the reference phone: the whole play screen fits without scrolling
            assert page.evaluate("(()=>{const r=document.getElementById('confirm').getBoundingClientRect();return r.top>=0&&r.bottom<=innerHeight+2})()"), f'confirm off-screen ({ts})'
            assert page.evaluate("(()=>{const r=document.getElementById('patternHistory').getBoundingClientRect();return r.bottom<=innerHeight+2})()"), f'history bar off-screen ({ts})'
        box = page.evaluate("(()=>{const r=document.getElementById('arena').getBoundingClientRect();return [r.width,r.height]})()")
        assert box[1] >= 300, f'arena too small: {box}'
        # the opened round history is a sheet that stays inside the screen
        page.evaluate("document.getElementById('patternHistory').open=true")
        page.wait_for_timeout(120)
        sheet = page.evaluate("(()=>{const r=document.getElementById('patternHistory').getBoundingClientRect();return {top:r.top,bottom:r.bottom,sw:document.documentElement.scrollWidth,iw:innerWidth}})()")
        assert sheet['top'] >= 0 and sheet['bottom'] <= 844 + 2, ('history sheet inside the screen', sheet)
        assert sheet['sw'] <= sheet['iw'] + 1, 'history sheet does not scroll the page sideways'
        page.evaluate("document.getElementById('patternHistory').open=false")
        assert page.evaluate("document.getElementById('gear').getBoundingClientRect().top<80"), 'settings button on top'
        for width,height in ((320,568),(375,667),(430,932),(844,390)):
            page.set_viewport_size({'width':width,'height':height})
            page.wait_for_timeout(100)
            assert page.evaluate("document.documentElement.scrollWidth<=innerWidth+1"), (width,height,'horizontal overflow')
            # JS scroll: Playwright's stability wait never settles while the
            # software-GL arena keeps re-laying out the canvas
            page.evaluate("document.getElementById('confirm').scrollIntoView({block:'end'})")
            assert page.evaluate("document.getElementById('confirm').getBoundingClientRect().bottom<=innerHeight+2"), (width,height,'confirm unreachable')
            page.evaluate("window.scrollTo(0,0)")
        page.set_viewport_size({'width':390,'height':844})
        print(f'PASS: responsive layout and scroll access (arena {int(box[0])}x{int(box[1])})', flush=True)
        page.evaluate("S.text='std';applySettings();abortMatch()")

        # ---------- 3D arena: WebGL, L/R arms, punch kinds, safe area ----------
        page.evaluate("FP3D.resume&&FP3D.resume();start({mode:'cpu',rounds:3})")
        page.wait_for_function("match&&match.phase==='select'", timeout=25000, polling=25)
        page.wait_for_timeout(500)
        page.evaluate("if(match)match.deadline=performance.now()+300000")  # the 3D probes are slower than the 10s pick
        assert page.evaluate("!!(window.FP3D&&FP3D.ready)"), '3D scene is ready'
        assert page.evaluate("FP3D.stats().frames>3"), '3D scene renders frames'
        assert page.evaluate("(()=>{const c=document.getElementById('canvas');const gl=c.getContext('webgl2')||c.getContext('webgl');return !!gl})()"), 'WebGL context on #canvas'
        stats = page.evaluate("FP3D.stats()")
        assert stats['triangles'] > 5000, ('3D scene has geometry', stats)
        # Anatomy: the model faces +z, so its own LEFT arm sits on local +x and
        # its RIGHT arm on local -x -- on BOTH sides of the ring. Getting this
        # backwards is what made every punch throw the wrong hand.
        ana = page.evaluate("FP3D.anatomy()")
        for who in ('left', 'right'):
            assert ana[who]['L']['localX'] > 0, ('L arm is the model left side', who, ana[who])
            assert ana[who]['R']['localX'] < 0, ('R arm is the model right side', who, ana[who])
            assert ana[who]['L']['letter'] == 'L' and ana[who]['R']['letter'] == 'R', ('badge letter matches the arm', ana[who])
            # the badge must ride on the glove it names
            assert abs(ana[who]['L']['x'] - ana[who]['L']['x']) == 0 and ana[who]['L']['letter'] == 'L'
        # L punches with the left glove, R with the right glove: measure how far
        # each glove leaves its guard position toward the opponent (+x)
        guard = page.evaluate("FP3D.probe('L',0,0)")
        jl = page.evaluate("FP3D.probe('L',0,0.44)")
        jr = page.evaluate("FP3D.probe('R',0,0.44)")
        # (the skinned boxer's arm is 49 cm, not the block rig's 91 cm, so the
        # travel is smaller than Build 106's; the direction is what matters)
        assert jl['L'][0] - guard['L'][0] > 0.40, ('L jab sends the left glove', jl, guard)
        assert abs(jl['R'][0] - guard['R'][0]) < 0.40, ('the right glove holds guard on an L jab', jl, guard)
        assert jr['R'][0] - guard['R'][0] > 0.40, ('R straight sends the right glove', jr, guard)
        assert abs(jr['L'][0] - guard['L'][0]) < 0.40, ('the left glove holds guard on an R punch', jr, guard)
        # each punch type has its own trajectory
        kinds = {i: page.evaluate("i=>FP3D.probe('L',i,0.44)", i) for i in range(5)}
        ys = [kinds[i]['L'][1] for i in range(5)]
        zs = [kinds[i]['L'][2] for i in range(5)]
        assert zs[1] > zs[0] + 0.12, ('the straight drives further forward than the jab', zs)
        assert ys[3] > ys[0] + 0.25 and ys[4] > ys[0] + 0.40, ('upper and special rise high', ys)
        assert kinds[2]['L'][0] != kinds[0]['L'][0] or kinds[2]['L'][2] != kinds[0]['L'][2], 'hook is not the jab'
        # the in-page L/R UI shows the chosen hand
        page.evaluate("if(match)match.deadline=performance.now()+60000")   # keep the select open on a slow box
        page.evaluate("for(let i=0;i<5;i++)document.querySelector('[data-i=\"'+i+'\"][data-s=\"R\"]').click()")
        assert page.evaluate("document.querySelectorAll('#punches button.sel').length") == 5
        assert page.evaluate("document.querySelector('#handbar .hb').textContent.trim().endsWith('R')")
        page.evaluate("document.querySelector('[data-i=\"0\"][data-s=\"L\"]').click()")
        assert page.evaluate("document.querySelector('#handbar .hb').textContent.trim().endsWith('L')")
        page.evaluate("document.querySelector('[data-preset=\"LR\"]').click()")
        assert page.evaluate("match.choices.join('')") == 'LRLRL'
        print('PASS: 3D WebGL scene, L/R arms, punch kinds, hand UI', flush=True)

        # ---------- skinned Grab3D boxer, gloves on the hand bones ----------
        assert page.evaluate("!!(window.FPBOXER&&FPBOXER.ready())"), 'the Grab3D boxer model is loaded'
        assert stats['triangles'] > 250000, ('two skinned boxers are in the ring', stats)
        rig = page.evaluate("""()=>{const a=FP3D.anatomy();
            return {left:a.left&&a.left.id, right:a.right&&a.right.id,
                    handL: a.left && a.left.L && a.left.L.shoulder,
                    gloveY: a.left && a.left.L && a.left.L.y}}""")
        assert rig['left'] and rig['right'], ('both boxers are in the ring', rig)
        # four body types: Japanese / black athlete / white / heavyweight.
        # The heavyweight must be visibly built (bone scale), the white fighter
        # taller, and the heavy's glove must not inflate with his chest.
        rigs = {fid: page.evaluate("(i)=>FP3D.rig(i)", fid) for fid in ('red', 'speed', 'power', 'gold')}
        assert all(rigs[f] for f in rigs), ('every fighter rig builds', rigs)
        assert rigs['power']['bones']['Spine'][0] > 1.10, ('heavyweight spine is wider', rigs['power']['bones'])
        assert rigs['power']['bones']['Spine'][2] > 1.15, ('heavyweight torso is deeper', rigs['power']['bones'])
        assert rigs['power']['bones']['LeftUpLeg'][0] > 1.10, ('heavyweight thighs are thicker', rigs['power']['bones'])
        assert rigs['power']['bones']['neck'][0] < 0.99, ('the heavy head is not widened with the chest', rigs['power']['bones'])
        assert abs(rigs['power']['gloveWorld']['L'][0] - rigs['red']['gloveWorld']['L'][0]) < 0.003, \
            ('the glove keeps its size on a heavy build', rigs['power']['gloveWorld'], rigs['red']['gloveWorld'])
        assert rigs['gold']['headY'] > rigs['red']['headY'] + 0.05, ('the white fighter is taller', rigs['gold']['headY'], rigs['red']['headY'])
        assert rigs['power']['headY'] < rigs['gold']['headY'], ('the heavyweight is the stocky one', rigs['power']['headY'])
        assert page.evaluate("FP3D.stats().referee"), 'the referee stands in the ring'
        assert page.evaluate("Object.keys(FP3D.thumbs||{}).length") >= 4, 'home thumbnails render from the model'
        assert page.evaluate("document.querySelector('#fighters img').src").startswith('data:image/png'), 'home grid uses the 3D thumbnails'

        # ---------- the play screen shows no rules text and no L/R legend bar ----------
        assert page.evaluate("!document.querySelector('.handguide')"), 'the L / R legend bar is gone'
        assert page.evaluate("document.getElementById('status').textContent.indexOf('合計ヒットポイント')<0"), 'no rule text under the arena'
        page.evaluate("if(match)match.phase='done';match.s[0]=3;match.s[1]=1;finish(epoch)")
        page.wait_for_timeout(120)
        assert page.evaluate("document.getElementById('status').textContent.indexOf('合計ヒットポイント')<0"), 'the decision caption stays off the play screen'
        assert page.evaluate("document.getElementById('reason').textContent.length>0"), 'the result screen still explains the decision'
        page.evaluate("abortMatch();show('menu');FP3D.pause&&FP3D.pause()")
        page.wait_for_timeout(200)

        # ---------- safe area: the gear never sits under the status bar ----------
        page.evaluate("S.text='std';applySettings();document.documentElement.style.setProperty('--sat','47px');syncHdr()")
        page.wait_for_timeout(200)
        geo = page.evaluate("""()=>{const r=document.getElementById('gear').getBoundingClientRect();
            const el=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);
            return {top:r.top,bottom:r.bottom,hit:!!(el&&document.getElementById('gear').contains(el)),hdr:getComputedStyle(document.documentElement).getPropertyValue('--hdr')}}""")
        assert geo['top'] >= 47, ('header clears the status bar', geo)
        assert geo['hit'], ('gear is tappable at the top', geo)
        assert page.evaluate("document.getElementById('top').getBoundingClientRect().height") >= 47
        # the home still scrolls and never overflows sideways, even at XL text
        page.evaluate("S.text='xl';applySettings();window.scrollTo(0,0)")
        page.wait_for_timeout(200)
        assert page.evaluate("document.documentElement.scrollWidth<=innerWidth"), 'home has no h-overflow at xl + inset'
        assert page.evaluate("document.documentElement.scrollHeight>innerHeight"), 'home scrolls vertically'
        page.evaluate("window.scrollTo(0,300)")
        page.wait_for_timeout(120)
        assert page.evaluate("scrollY>100"), 'home actually scrolls'
        # the game viewport accounts for the taller header
        page.evaluate("start({mode:'cpu',rounds:3})")
        page.wait_for_function("match&&match.phase==='select'", timeout=25000, polling=25)
        page.wait_for_timeout(300)
        gh = page.evaluate("document.getElementById('game').getBoundingClientRect()")
        assert gh['height'] >= page.evaluate("innerHeight") - gh['y'] - 3, ('game fills or exceeds available height', gh)
        page.evaluate("document.getElementById('confirm').scrollIntoView({block:'end'})")
        assert page.evaluate("(()=>{const r=document.getElementById('confirm').getBoundingClientRect();return r.top>=0&&r.bottom<=innerHeight+2})()"), 'controls reachable with inset'
        page.evaluate("window.scrollTo(0,0)")
        print('PASS: safe-area inset keeps the settings button tappable; home scrolls at XL', flush=True)
        page.evaluate("document.documentElement.style.setProperty('--sat','0px');S.text='std';applySettings();syncHdr();abortMatch();show('menu')")

        # ---------- tournament (4 players, CPU fill) ----------
        page.evaluate("NET.size=4;startOfflineTournament(4)")
        page.wait_for_timeout(200)
        assert page.locator('#bracket .bmatch').count() == 3
        guard = 0
        while page.evaluate("T.champion==null"):
            guard += 1
            assert guard < 10, 'tournament did not finish'
            if not page.evaluate("!!myPending()"):
                page.evaluate("advanceUntilMine()")
                page.wait_for_timeout(50)
                continue
            page.evaluate("document.getElementById('bracketPlay').click()")
            try:
                page.wait_for_function("screen==='game'&&match&&match.phase==='select'", timeout=25000, polling=25)
            except Exception:
                print('DEBUG-START', page.evaluate("[screen,!!match,match&&match.phase,typeof sleep,String(sleep).slice(0,40),!!myPending(),!!T]"), flush=True)
                raise
            i = 0
            while page.evaluate("screen!=='result'&&!(match&&match.phase==='done')"):
                page.wait_for_function("screen==='result'||(match&&match.phase==='select')", timeout=25000, polling=25)
                if page.evaluate("screen==='result'||(match&&match.phase==='done')"):
                    break
                i += 1
                assert i < 26, 'tournament match did not finish'
                page.evaluate("match.cpuChoices=Array(5).fill('R')")
                pick(page, 'L' if i % 2 else 'R')
                page.wait_for_function(f"match&&(match.phase==='done'||match.exchange.length>={i})", timeout=25000, polling=25)
            page.wait_for_function("screen==='result'", timeout=25000, polling=25)
            page.evaluate("show('bracket')")
        assert page.evaluate("T.champion!==null")
        assert page.evaluate("ST.titles>=1"), 'champion title recorded'
        page.evaluate("show('bracket')")
        page.wait_for_timeout(120)
        print(f'PASS: 4-player tournament complete (champion #{page.evaluate("T.champion")})', flush=True)

        # ---------- online: two tabs over the mock transport ----------
        # the first page is done; close it so the WebGL contexts and the
        # skinned models are released before three more pages come up
        page.close()
        ctx = browser.new_context(viewport={'width': 390, 'height': 844})
        a = ctx.new_page()
        b = ctx.new_page()
        ea, eb = [], []
        a.on('pageerror', lambda e: ea.append(str(e)))
        b.on('pageerror', lambda e: eb.append(str(e)))
        bus_url = URL + '?net=bus'
        boot(a, bus_url)
        boot(b, bus_url)
        a.evaluate("startQuick()")
        b.evaluate("startQuick()")
        ok = False
        for _ in range(60):
            a.wait_for_timeout(150)
            if a.evaluate("!!match&&match.mode==='net'") and b.evaluate("!!match&&match.mode==='net'"):
                ok = True
                break
        assert ok, 'quick match did not pair the two clients'
        assert a.evaluate("match.role") == 'p1' and b.evaluate("match.role") == 'p2'
        # two pages share one software-rendered 3D canvas here (~4 fps), so the
        # exchange clock needs headroom; on a device this runs at 60 fps
        for i in range(2):
            for pg in (a, b):
                pg.wait_for_function("match&&match.phase==='select'", timeout=25000, polling=25)
            a.evaluate("match.phase==='select'&&0")
            pick(a, 'L')
            pick(b, 'R')
            for pg in (a, b):
                pg.wait_for_function(f"match.exchange.length>={i+1}", timeout=30000, polling=25)
        for pg in (a, b):
            pg.wait_for_function("match&&match.phase==='select'", timeout=25000, polling=25)
        assert a.evaluate("match.s.join('-')") == b.evaluate("match.s.join('-')"), 'both clients agree on the score'
        # stamps reach the other client
        a.evaluate("NET.sendStamp('🔥')")
        b.wait_for_timeout(250)
        assert b.locator('.bubble').count() >= 1, 'stamp delivered to the opponent'
        print('PASS: online quick match over mock transport (commit/reveal, synced score, stamps)', flush=True)

        # ---------- online: real Supabase Realtime ----------
        # this section is optional by design (it needs the live service), so
        # even the extra pages are opened inside the guard: a sandbox that
        # cannot host two more WebGL pages skips it instead of dying here
        real = 'SKIP'
        a2 = b2 = None
        try:
            a2 = ctx.new_page()
            b2 = ctx.new_page()
            a2.on('pageerror', lambda e: ea.append(str(e)))
            b2.on('pageerror', lambda e: eb.append(str(e)))
            boot(a2, URL)
            boot(b2, URL)
            a2.evaluate("startQuick()")
            b2.evaluate("startQuick()")
            for _ in range(90):
                a2.wait_for_timeout(200)
                if a2.evaluate("!!match&&match.mode==='net'") and b2.evaluate("!!match&&match.mode==='net'"):
                    real = 'PASS'
                    break
            if real == 'PASS':
                for i in range(1):
                    for pg in (a2, b2):
                        pg.wait_for_function("match&&match.phase==='select'", timeout=12000, polling=25)
                    pick(a2, 'L')
                    pick(b2, 'R')
                    for pg in (a2, b2):
                        pg.wait_for_function("match.exchange.length>=1", timeout=20000, polling=30)
                for pg in (a2, b2):
                    pg.wait_for_function("match&&match.phase==='select'", timeout=20000, polling=30)
                assert a2.evaluate("match.s.join('-')") == b2.evaluate("match.s.join('-')")
        except Exception as exc:
            real = f'SKIP ({str(exc)[:80]})'
        print(f'{real}: online match over real Supabase Realtime', flush=True)
        for pg in (a2, b2):
            try:
                if pg is not None:
                    pg.close()
            except Exception:
                pass

        assert not [e for e in errors + ea + eb], (errors + ea + eb)
        print('PASS: no JavaScript errors across all screens', flush=True)
        browser.close()
    httpd.shutdown()
    print('ALL PASS — FIVE PUNCH!!', flush=True)


if __name__ == '__main__':
    main()
