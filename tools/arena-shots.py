"""Screenshots for the FIVE PUNCH!! arena / referee / KO / victory / roster work.

    python3 tools/arena-shots.py arena   # hall, referee, four fighters
    python3 tools/arena-shots.py end     # a KO replay and a decision replay

Two parts because a software-GL box burns about five CPU-minutes on one page
load with three skinned characters, and the sandbox caps a process at five.

Writes PNGs into the output directory (first argument after the part, or
/workspace/downloads/five-punch-arena-preview).
"""
import functools
import http.server
import os
import subprocess
import sys
import threading
import time
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
LAUNCH = {"args": ["--no-sandbox", "--enable-unsafe-swiftshader"]}
HIDE = "[...document.querySelectorAll('.hud,.topbar,.rail,.handbar,#roundbar,#banner,#punches')].forEach(e=>e.style.display='none')"


class Quiet(http.server.SimpleHTTPRequestHandler):
    protocol_version = "HTTP/1.0"      # close after each file: no stuck threads

    def log_message(self, *args):
        pass


class Capped(http.server.ThreadingHTTPServer):
    """The sandbox caps a process at 256 threads; a handful of connections is
    all the page needs, so extra ones wait instead of failing."""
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
    # threaded: the page pulls the model, the clips and the loaders in parallel
    # and a one-request-at-a-time server stalls the load
    handler = functools.partial(Quiet, directory=str(ROOT))
    httpd = Capped(("127.0.0.1", 0), handler)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    return httpd, "http://127.0.0.1:%d/index.html?capture=1" % httpd.server_address[1]


def shot_canvas(page, path):
    """Capture just the arena canvas. The renderer is paused first: on a
    software GL box a live 500k-triangle frame keeps the screenshot waiting."""
    page.evaluate("FP3D.pause&&FP3D.pause()")
    page.evaluate("FP3D.render&&FP3D.render()")
    page.wait_for_timeout(150)
    rect = page.evaluate(
        "()=>{const c=document.getElementById('canvas');const b=c.getBoundingClientRect();"
        "return {x:Math.max(0,b.x),y:Math.max(0,b.y),width:b.width,height:b.height}}")
    if rect["width"] < 2 or rect["height"] < 2:
        print("canvas rect empty", rect)
        page.screenshot(path=str(path))
        return
    page.screenshot(path=str(path), clip={k: rect[k] for k in ("x", "y", "width", "height")})


def open_game(p, out):
    httpd, url = serve()
    browser = page = None
    for attempt in range(3):
        browser = p.chromium.launch(**LAUNCH)
        page = browser.new_page(viewport={"width": 520, "height": 620}, device_scale_factor=1)
        page.on("pageerror", lambda e: print("PAGEERROR", e))
        try:
            page.goto(url, wait_until="domcontentloaded", timeout=150000)
            break
        except Exception as exc:
            print("load attempt", attempt, "failed:", str(exc)[:80])
            browser.close()
            page = None
            time.sleep(3)
    if page is None:
        raise SystemExit("could not load the page")
    page.wait_for_timeout(400)
    page.evaluate("document.getElementById('splashTap').click()")
    page.wait_for_function("window.FP3D&&FP3D.ready", timeout=180000, polling=50)
    # stop drawing while the clips arrive: a software GL frame costs ~0.3 s and
    # would starve the fetch on this box
    page.evaluate("FP3D.pause()")
    page.wait_for_function("window.FPBOXER&&FPBOXER.clipsReady()", timeout=90000, polling=50)
    page.evaluate("start({mode:'cpu',rounds:3})")
    page.wait_for_function("match&&match.phase==='select'", timeout=40000, polling=25)
    page.evaluate("match.deadline=performance.now()+900000")
    page.evaluate(HIDE)
    page.evaluate("FP3D.resume()")
    page.wait_for_timeout(700)
    print("stats", page.evaluate("FP3D.stats()"))
    return browser, page, httpd


def part_arena(page, out):
    for name, pos, look, fov in [
        ("arena-wide", [0, 3.5, 9.6], [0, 1.05, -0.7], 52),
        ("arena-ref", [0.35, 1.5, 0.4], [0, 1.0, -2.55], 34),
        ("arena-top", [4.6, 4.2, 7.2], [0, 0.9, -0.4], 55),
    ]:
        page.evaluate("([p,l,f])=>FP3D.view(p,l,f)", [pos, look, fov])
        page.wait_for_timeout(60)
        shot_canvas(page, out / (name + ".png"))
        print("shot", name)
    page.evaluate("FP3D.lineup()")
    page.evaluate("([p,l,f])=>FP3D.view(p,l,f)", [[0, 1.42, 3.0], [0, 1.02, -0.8], 42])
    page.wait_for_timeout(80)
    shot_canvas(page, out / "lineup.png")
    page.evaluate("FP3D.lineupHide();FP3D.resume()")
    print("shot lineup")


def part_end(page, out, tags):
    for tag, ko in (("ko", True), ("win", False)):
        if tag not in tags:
            continue
        page.evaluate(
            "([ko])=>{const v={kind:'end',winner:0,ko:ko,t:0,d:2,shakeMag:0,shakeUntil:0,"
            "zoomMag:0,zoomUntil:0};v.__t0=performance.now();window.__endv=v;"
            "FP3D.unfreeze();FP3D.resume();FP3D.freeze(v)}", [ko])
        for i in range(4):
            page.wait_for_timeout(180)
            page.evaluate("(t)=>FP3D.freeze(Object.assign(window.__endv,{__clipT:t}))",
                          0.30 + i * 0.42)
            shot_canvas(page, out / ("%s-%02d.png" % (tag, i)))
            page.evaluate("FP3D.resume()")
        print("shot", tag)


def main():
    part = sys.argv[1] if len(sys.argv) > 1 else "arena"
    out = Path(sys.argv[2] if len(sys.argv) > 2 else "/workspace/downloads/five-punch-arena-preview")
    out.mkdir(parents=True, exist_ok=True)
    subprocess.run(["node", "tools/make-www.mjs"], cwd=ROOT, check=True)
    with sync_playwright() as p:
        browser, page, httpd = open_game(p, out)
        if part == "end":
            part_end(page, out, sys.argv[3:] or ["ko", "win"])
        else:
            part_arena(page, out)
        browser.close()
    httpd.shutdown()
    print("done ->", out)


if __name__ == "__main__":
    main()
