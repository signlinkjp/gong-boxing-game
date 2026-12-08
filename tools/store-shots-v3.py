"""FIVE PUNCH!! (Build 116) App Store screenshots — the real UI at store sizes.

    python3 tools/store-shots-v3.py iphone-ja [iphone-en ipad-ja ipad-en ...]

Sizes: iPhone 6.7" 1290x2796 (430x932 @3), iPad 13" 2048x2732 (1024x1366 @2).
Screens: 01 home / 02 offense / 03 punch / 04 defense / 05 result / 06 PRO.

The store answer is stubbed (`STUB`) exactly where the iOS plugin would answer:
PRO stays closed for the play screens, and the PRO sheet shows the price the
App Store returns. Nothing else is changed — every pixel is the real page.
"""
import functools
import http.server
import sys
import threading
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path('/workspace/tmp-fp-sub')
OUT = Path('/workspace/work/fivepunch-store')
OUT.mkdir(parents=True, exist_ok=True)
LAUNCH = {"args": ["--no-sandbox", "--enable-unsafe-swiftshader", "--single-process",
                   "--no-zygote", "--disable-dev-shm-usage", "--renderer-process-limit=1"]}

STUB = """window.Capacitor = {
  isNativePlatform(){ return true; },
  Plugins: { GongBoxingPro: {
    getProducts: async () => ({ products: [{ id: 'jp.signlink.GongBoxing.pro',
      displayName: 'FIVE PUNCH!! PRO', displayPrice: '\\u00a5300', price: '300', currencyCode: 'JPY' }] }),
    entitlement: async () => ({ purchased: false, entitled: false, source: 'none', fresh: true }),
    purchase: async () => ({ status: 'cancelled', purchased: false, entitled: false }),
    restore: async () => ({ purchased: false, entitled: false })
  } }
};"""


class Quiet(http.server.SimpleHTTPRequestHandler):
    protocol_version = "HTTP/1.0"

    def log_message(self, *a):
        pass


httpd = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=str(ROOT)))
threading.Thread(target=httpd.serve_forever, daemon=True).start()
URL = 'http://127.0.0.1:%d/index.html' % httpd.server_address[1]


def new_page(browser, w, h, dsf, lang):
    c = browser.new_context(viewport={'width': w, 'height': h}, device_scale_factor=dsf,
                            is_mobile=True, has_touch=True,
                            locale='ja-JP' if lang == 'ja' else 'en-US')
    c.add_init_script(STUB)
    pg = c.new_page()
    pg.on('pageerror', lambda e: print('PAGEERROR', e, flush=True))
    return c, pg


def boot(pg, lang):
    pg.goto(URL, wait_until='domcontentloaded', timeout=180000)
    pg.wait_for_timeout(700)
    try:
        pg.click('#splashTap', timeout=4000)
    except Exception:
        pg.evaluate("()=>{const s=document.getElementById('splash');if(s)s.hidden=true}")
    pg.wait_for_function('window.FP3D&&FP3D.ready', timeout=180000, polling=100)
    pg.wait_for_function('window.FPBOXER&&FPBOXER.clipsReady()', timeout=120000, polling=100)
    if lang != 'ja':
        pg.evaluate("(l)=>{S.lang=l;applyLang();}", lang)
    pg.wait_for_timeout(1200)


def shot(pg, name):
    pg.wait_for_timeout(120)
    pg.screenshot(path=str(OUT / name))
    print('shot', name, flush=True)


def start_match(pg):
    pg.evaluate("()=>start({mode:'cpu',rounds:3,player:0,cpu:2,color:0,cpuColor:1})")
    pg.wait_for_function("()=>match&&match.phase==='select'", timeout=90000, polling=50)
    pg.evaluate("()=>{match.deadline=performance.now()+60000}")   # no auto-fill while the 3D warms up


def pick(pg, choices):
    """Pick the five hands and put the countdown back to 9s so the shot is a
    real selection screen and not the time-up auto-fill."""
    pg.evaluate("(c)=>{match.choices=c.slice();renderChoices();match.deadline=performance.now()+9000;}", choices)
    pg.wait_for_timeout(300)


def freeze_clock(pg, remain=8.0):
    """Stop the pick countdown where it stands (a 2048px canvas takes seconds to
    capture, and the 10-second clock would otherwise run out mid-shot)."""
    pg.evaluate("""(r)=>{clearClock();
      const t=document.getElementById('timer'); t.textContent=r.toFixed(1);
      t.classList.remove('urgent');
      const b=document.getElementById('bar'); if(b) b.style.width=(r/100*1000/10)+'%';}""", remain)


def confirm(pg):
    pg.evaluate("()=>document.getElementById('confirm').click()")


def freeze_contact(pg, want=1):
    return pg.evaluate("""(want)=>{
      const v=visual;
      if(!v||v.kind!=='punch'||!v.hit)return null;
      if(performance.now()-v.t>200)return null;
      if(v.idx<want)return null;
      const f={kind:'punch',attack:v.attack,side:v.side,idx:v.idx,hit:v.hit,t:0,d:1,hsMs:0,
               shakeMag:0,shakeUntil:0,zoomMag:0,zoomUntil:0};
      f.__p=0.55; FP3D.freeze(f); return {idx:v.idx,side:v.side};}""", want)


def perfect_play(pg):
    """Finish the match with perfect picks (10 points a round) and wait for the card."""
    for _ in range(80):
        if pg.evaluate("()=>screen") == 'result':
            return True
        if pg.evaluate("()=>match&&match.phase") == 'select':
            pg.evaluate("""()=>{const cpu=match.cpuChoices.slice(),flip=s=>s==='L'?'R':'L';
              match.choices=(match.attack===0)?cpu.map(flip):cpu.slice();renderChoices();
              match.deadline=performance.now()+1200;}""")
            pg.wait_for_timeout(120)
            confirm(pg)
        pg.wait_for_timeout(350)
    return False


def scene_play(browser, prefix, lang, w, h, dsf):
    """01 home / 02 offense / 03 punch / 04 defense, one page in one browser."""
    c, pg = new_page(browser, w, h, dsf, lang)
    boot(pg, lang)
    pg.evaluate("()=>window.scrollTo(0,0)")
    shot(pg, f'{prefix}-01-home.png')

    start_match(pg)
    pick(pg, ['L', 'R', 'R', 'L', 'L'])
    freeze_clock(pg, 8.0)
    shot(pg, f'{prefix}-02-offense.png')

    confirm(pg)
    pg.wait_for_function("()=>match&&match.phase==='replay'", timeout=30000, polling=20)
    hit = None
    for _ in range(200):
        hit = freeze_contact(pg, 1)
        if hit:
            break
        pg.wait_for_timeout(35)
    print('froze', hit, flush=True)
    shot(pg, f'{prefix}-03-punch.png')
    pg.evaluate("()=>FP3D.unfreeze()")

    pg.wait_for_function("()=>match&&match.phase==='select'&&match.attack===1",
                         timeout=90000, polling=50)
    pick(pg, ['R', 'L', 'R', 'R', 'L'])
    freeze_clock(pg, 6.5)
    shot(pg, f'{prefix}-04-defense.png')


RESULT_STATE = """()=>{
  const rows=[['R1',10,4],['R2',10,3],['R3',10,2]];
  match.round=3; match.s=[30,9]; match.roundStart=[30,9];
  match.roundRows=rows.map(([l,a,b])=>({label:l,score:[a,b]}));
  match.history=rows.map(([l,a,b])=>(l+' '+a+'\u2013'+b));
  match.exchange=[]; match.patterns=[];
  for(const [l,a,b] of rows){
    const r=+l[1];
    match.exchange.push({round:r,side:0,hits:5,attack:7,defense:0});
    match.exchange.push({round:r,side:1,hits:0,attack:7,defense:3});
    match.patterns.push({label:l,side:0,atk:['L','R','R','L','L'],def:['R','L','L','R','R'],hits:5});
    match.patterns.push({label:l,side:1,atk:['R','R','L','R','R'],def:['R','R','L','R','R'],hits:0});
  }
  hud(); finish(epoch);
}"""


def scene_result(browser, prefix, lang, w, h, dsf):
    """05 the decision card (the round sheet of a 3R KO win)."""
    c, pg = new_page(browser, w, h, dsf, lang)
    boot(pg, lang)
    start_match(pg)
    pg.evaluate(RESULT_STATE)
    pg.wait_for_function("()=>screen==='result'", timeout=30000, polling=100)
    pg.wait_for_timeout(2200)
    shot(pg, f'{prefix}-05-result.png')


def scene_pro(browser, prefix, lang, w, h, dsf):
    """06 the PRO sheet, as the iOS StoreKit answer draws it."""
    c, pg = new_page(browser, w, h, dsf, lang)
    boot(pg, lang)
    pg.evaluate("()=>document.getElementById('btnRoom').click()")
    pg.wait_for_timeout(1500)
    shot(pg, f'{prefix}-06-pro.png')


GROUPS = {'play': scene_play, 'result': scene_result, 'pro': scene_pro}


def main():
    # one browser per process: this sandbox kills a second chromium once the
    # first has rendered the 3D page
    todo = sys.argv[1:] or ['iphone-ja:play']
    sizes = {'iphone': (430, 932, 3), 'ipad': (1024, 1366, 2)}
    for item in todo:
        tag, _, group = item.partition(':')
        group = group or 'play'
        name, lang = tag.split('-')
        w, h, dsf = sizes[name]
        with sync_playwright() as p:
            b = p.chromium.launch(**LAUNCH)
            GROUPS[group](b, tag, lang, w, h, dsf)
            b.close()
    httpd.shutdown()


if __name__ == '__main__':
    main()
