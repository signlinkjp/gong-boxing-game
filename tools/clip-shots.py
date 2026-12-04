"""Screenshot the Grab3D boxer on exact frames of the baked Mixamo clips.

    python3 tools/clip-shots.py /path/out_dir

Serves the repo, opens the real game page, and calls FP3D.poseClip() for each
(role, time) so the stills are deterministic on a software GL box.
"""
import functools
import http.server
import os
import socketserver
import subprocess
import sys
import threading
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
LAUNCH = {"args": ["--no-sandbox", "--enable-unsafe-swiftshader"]}

SHOTS = [
    ("jab_L", [0.2, 0.35, 0.5, 0.62, 0.8]),
    ("jab_R", [0.2, 0.35, 0.5, 0.62, 0.8]),
    ("straight_L", [0.1, 0.3, 0.45, 0.6, 0.8]),
    ("straight_R", [0.3, 0.5, 0.65, 0.8, 1.0]),
    ("hook_L", [0.15, 0.3, 0.45, 0.6, 0.8]),
    ("hook_R", [0.35, 0.5, 0.65, 0.8, 1.0]),
    ("upper_L", [0.35, 0.5, 0.65, 0.8, 1.0]),
    ("upper_R", [0.35, 0.5, 0.65, 0.8, 1.0]),
    ("special_LR", [0.35, 0.5, 0.65, 0.8, 1.0]),
    ("knockdown", [0.0, 0.5, 1.0, 1.5, 2.3]),
]


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def serve():
    handler = functools.partial(Quiet, directory=str(ROOT))
    socketserver.TCPServer.allow_reuse_address = True
    httpd = socketserver.TCPServer(("127.0.0.1", 0), handler)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    return httpd, "http://127.0.0.1:%d/index.html?capture=1" % httpd.server_address[1]


def main():
    out = Path(sys.argv[1] if len(sys.argv) > 1 else "/workspace/downloads/five-punch-mixamo-preview")
    out.mkdir(parents=True, exist_ok=True)
    subprocess.run(["node", "tools/make-www.mjs"], cwd=ROOT, check=True)
    httpd, url = serve()
    with sync_playwright() as p:
        browser = p.chromium.launch(**LAUNCH)
        page = browser.new_page(viewport={"width": 560, "height": 620}, device_scale_factor=2)
        page.on("pageerror", lambda e: print("PAGEERROR", e))
        page.goto(url)
        page.wait_for_timeout(300)
        page.evaluate("document.getElementById('splashTap').click()")
        page.evaluate("start({mode:'cpu',rounds:3})")
        page.wait_for_function("window.FP3D&&FP3D.ready", timeout=60000, polling=50)
        page.wait_for_function("window.FPBOXER&&FPBOXER.clipsReady()", timeout=30000, polling=50)
        page.evaluate("FP3D.pause()")
        page.evaluate("(document.getElementById('banner')||{}).style&&(document.getElementById('banner').style.display='none')")
        page.evaluate("document.getElementById('punches')&&(document.getElementById('punches').style.visibility='hidden')")
        page.evaluate("[...document.querySelectorAll('.hud,.topbar,.rail,.handbar,#roundbar')].forEach(e=>e.style.display='none')")
        page.wait_for_timeout(300)
        for view in (0, 45, 90, 135):
            page.evaluate("([v])=>FP3D.poseClip('jab_L',0.62,v)", [view])
            page.wait_for_timeout(80)
            page.locator("#canvas").screenshot(path=str(out / ("orient-%03d.png" % view)))
        for role, times in SHOTS:
            for t in times:
                ok = page.evaluate("([r,t])=>FP3D.poseClip(r,t)", [role, t])
                if not ok:
                    print("skip", role, t)
                    continue
                page.wait_for_timeout(60)
                page.locator("#canvas").screenshot(path=str(out / ("%s-%04.2f.png" % (role, t))))
            print("shot", role)
        # per-role contact stills for the report
        browser.close()
    httpd.shutdown()
    print("done ->", out)


if __name__ == "__main__":
    main()
