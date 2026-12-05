"""FIVE PUNCH!! Build 114 — face-off / L-R / four-fighter look book.

    python3 tools/b114-look.py <out_dir> [pair ...]

The page is the real game with the HUD hidden and the ring canvas parked at
the phone's wide arena aspect (about 4:3), so a still matches what the player
sees. Punches are frozen on the clip's own contact frame plus the contact
reach, which is the frame play shows.
"""
import functools
import http.server
import json
import subprocess
import sys
import threading
import time
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
LAUNCH = {"args": ["--no-sandbox", "--enable-unsafe-swiftshader",
                   # one browser process: the sandbox these tools run in caps
                   # threads, and a multi-process chromium dies part way
                   # through a long capture
                   "--single-process", "--no-zygote",
                   "--disable-dev-shm-usage", "--renderer-process-limit=1"]}
HIDE = ("document.querySelectorAll('.hud,.topbar,.rail,.handbar,#roundbar,#banner,#punches')"
        ".forEach(e=>e.style.display='none')")
CONTACT = {"jab_L": 0.567, "jab_R": 0.567, "straight_L": 0.433, "straight_R": 0.667,
           "hook_L": 0.483, "hook_R": 0.700, "upper_L": 0.700, "upper_R": 0.700,
           "special_LR": 0.667}


class Quiet(http.server.SimpleHTTPRequestHandler):
    protocol_version = "HTTP/1.0"

    def log_message(self, *a):
        pass


class Capped(http.server.ThreadingHTTPServer):
    daemon_threads = True

    def __init__(self, *a, **kw):
        super().__init__(*a, **kw)
        self._slots = threading.BoundedSemaphore(5)

    def process_request(self, request, client_address):
        self._slots.acquire()
        try:
            super().process_request(request, client_address)
        except RuntimeError:
            self._slots.release()
            raise

    def shutdown_request(self, request):
        try:
            super().shutdown_request(request)
        finally:
            self._slots.release()


def serve():
    handler = functools.partial(Quiet, directory=str(ROOT))
    httpd = Capped(("127.0.0.1", 0), handler)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    return httpd, "http://127.0.0.1:%d/index.html?capture=1" % httpd.server_address[1]


ARENA = """
()=>{const c=document.getElementById('canvas');const h=c.parentNode;
 h.style.cssText='position:fixed;left:0;top:0;width:810px;height:600px;z-index:99999;overflow:hidden';
 c.style.cssText='width:810px;height:600px;display:block';}
"""


def shot(page, path):
    page.evaluate("FP3D.render&&FP3D.render()")
    page.wait_for_timeout(100)
    page.screenshot(path=str(path), clip={"x": 0, "y": 0, "width": 810, "height": 600})


def open_game(p, player, cpu):
    httpd, url = serve()
    browser = page = None
    for attempt in range(3):
        browser = p.chromium.launch(**LAUNCH)
        page = browser.new_page(viewport={"width": 900, "height": 700}, device_scale_factor=1)
        page.on("pageerror", lambda e: print("PAGEERROR", e))
        try:
            page.goto(url, wait_until="domcontentloaded", timeout=180000)
            break
        except Exception as exc:
            print("load attempt", attempt, "failed:", str(exc)[:100])
            browser.close()
            page = None
            time.sleep(3)
    if page is None:
        raise SystemExit("could not load the page")
    page.wait_for_timeout(400)
    page.evaluate("document.getElementById('splashTap').click()")
    page.wait_for_function("window.FP3D&&FP3D.ready", timeout=180000, polling=50)
    page.evaluate("FP3D.pause()")
    page.wait_for_function("window.FPBOXER&&FPBOXER.clipsReady()", timeout=90000, polling=50)
    page.evaluate("([pl,cpu])=>start({mode:'cpu',rounds:3,player:pl,cpu:cpu,color:0,cpuColor:1})",
                  [player, cpu])
    page.wait_for_function("match&&match.phase==='select'", timeout=60000, polling=25)
    page.evaluate("match.deadline=performance.now()+3600000")
    page.evaluate(HIDE)
    page.evaluate(ARENA)
    page.wait_for_timeout(300)
    return browser, page, httpd


def idle(page, wait=650):
    page.evaluate("FP3D.still&&FP3D.still()")
    page.evaluate("FP3D.unfreeze();FP3D.resume()")
    page.wait_for_timeout(wait)
    page.evaluate("FP3D.pause()")


def freeze_punch(page, attack, side, idx, clip):
    page.evaluate(
        "([attack,side,idx,clip])=>{"
        "const v={kind:'punch',attack:attack,side:side,idx:idx,hit:true,t:0,d:1,hsMs:0,"
        "shakeMag:0,shakeUntil:0,zoomMag:0,zoomUntil:0};"
        "v.__clipT=clip; v.__p=0.38; v.__noFx=true; FP3D.freeze(v)}",
        [attack, side, idx, clip])


def punch_clip(idx, side):
    role = ["jab", "straight", "hook", "upper", "special"][idx]
    if idx == 4:
        return "special_LR", CONTACT["special_LR"]
    key = role + "_" + side
    return key, CONTACT[key]


PUNCH = ["jab", "straight", "hook", "upper", "special"]


def tune(page, t):
    return page.evaluate("(t)=>FP3D.tune(t)", t)


