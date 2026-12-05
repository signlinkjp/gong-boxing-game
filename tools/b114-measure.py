"""Numeric reach / spacing probe for FIVE PUNCH!! Build 114.

    python3 tools/b114-measure.py [pair, ...]

Each pair is `player:cpu` roster indices. For both sides of the ring, every
punch and both hands, the scene is frozen on the contact beat and the glove
position is read against the defender's head, plus the root spacing and the
head-to-head gap. Also reads the idle face-off spacing.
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
LAUNCH = {"args": ["--no-sandbox", "--enable-unsafe-swiftshader"]}
HIDE = ("[...document.querySelectorAll('.hud,.topbar,.rail,.handbar,#roundbar,#banner,#punches')]"
        ".forEach(e=>e.style.display='none')")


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


def open_game(p, player, cpu, viewport=(900, 700)):
    httpd, url = serve()
    browser = page = None
    for attempt in range(3):
        browser = p.chromium.launch(**LAUNCH)
        page = browser.new_page(viewport={"width": viewport[0], "height": viewport[1]},
                                device_scale_factor=1)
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
    page.wait_for_timeout(300)
    return browser, page, httpd


CONTACT = {"jab": 0.567, "straight": 0.433, "hook": 0.483, "upper": 0.700, "special": 0.667}

PROBE = r"""
([attack,side,idx,phase,clip])=>{
  const v={kind:'punch',attack:attack,side:side,idx:idx,hit:true,t:0,d:1,hsMs:0};
  v.__p=phase; v.__clipT=clip; v.__noFx=true; FP3D.freeze(v);
  const a=FP3D.anatomy();
  const att = attack===0 ? a.left : a.right;
  const def = attack===0 ? a.right : a.left;
  const g = att[side];
  const dx=g.x-def.head.x, dy=g.y-def.head.y, dz=g.z-def.head.z;
  const heads = Math.hypot(a.left.head.x-a.right.head.x, a.left.head.y-a.right.head.y, a.left.head.z-a.right.head.z);
  // which way the punching fighter's chest points, from his shoulder line
  const sl=att.L.shoulder, sr=att.R.shoulder;
  const vx=sl[0]-sr[0], vy=sl[1]-sr[1], vz=sl[2]-sr[2];
  const fx=vz*1-0*vy, fz=0*vy-vx*1;   // cross(v, up=(0,1,0))
  const facing=Math.round(Math.atan2(fx,fz)*180/Math.PI);
  const guard = att[side==='L'?'R':'L'];
  const gd = Math.hypot(guard.x-def.head.x, guard.y-def.head.y, guard.z-def.head.z);
  const sh = g.shoulder;
  const reachLen = Math.hypot(g.elbow[0]-sh[0],g.elbow[1]-sh[1],g.elbow[2]-sh[2]) +
                   Math.hypot(g.x-g.elbow[0],g.y-g.elbow[1],g.z-g.elbow[2]);
  const span = Math.hypot(g.x-sh[0],g.y-sh[1],g.z-sh[2]);
  return {glove:[g.x,g.y,g.z], head:def.head, dist:Math.round(Math.hypot(dx,dy,dz)*1000)/1000,
          dxyz:[Math.round(dx*1000)/1000,Math.round(dy*1000)/1000,Math.round(dz*1000)/1000],
          headGap:Math.round(heads*1000)/1000, facing:facing, chestYaw:att.chestForward.yawDeg,
          shoulder:sh, span:Math.round(span*1000)/1000, armLen:Math.round(reachLen*1000)/1000,
          attHead:att.head, defHead:def.head,
          rearToHead:Math.round(gd*1000)/1000,
          gloveL:[att.L.x,att.L.y,att.L.z], gloveR:[att.R.x,att.R.y,att.R.z]};
}
"""

IDLE = r"""
async ()=>{ FP3D.unfreeze(); FP3D.resume(); await new Promise(r=>setTimeout(r,500)); FP3D.pause();
  const a=FP3D.anatomy();
  const gap=Math.hypot(a.left.head.x-a.right.head.x,a.left.head.y-a.right.head.y,a.left.head.z-a.right.head.z);
  const g=(s)=>({x:Math.round(s.x*100)/100,y:Math.round(s.y*100)/100,z:Math.round(s.z*100)/100});
  return {headGap:Math.round(gap*1000)/1000,
          chestL:a.left.chestForward, chestR:a.right.chestForward,
          left:{L:g(a.left.L), R:g(a.left.R), head:g(a.left.head)},
          right:{L:g(a.right.L), R:g(a.right.R), head:g(a.right.head)}};
}
"""


def main():
    pairs = sys.argv[1:] or ["0:2"]
    subprocess.run(["node", "tools/make-www.mjs"], cwd=ROOT, check=True)
    out = {}
    with sync_playwright() as p:
        for pair in pairs:
            pl, cpu = [int(x) for x in pair.split(":")]
            browser, page, httpd = open_game(p, pl, cpu)
            rows = []
            page.evaluate("FP3D.still&&FP3D.still()")
            idle = page.evaluate(IDLE)
            for attack in (0, 1):
                for idx in range(5):
                    for side in ("L", "R"):
                        page.evaluate("FP3D.still&&FP3D.still()")
                        role = ["jab", "straight", "hook", "upper", "special"][idx]
                        ct = CONTACT[role]
                        if role != "special" and not (role == "jab" and side == "L"):
                            ct = {"jab": 0.567, "straight": {"L": 0.433, "R": 0.667},
                                  "hook": {"L": 0.483, "R": 0.700},
                                  "upper": 0.700}[role]
                        if isinstance(ct, dict):
                            ct = ct[side]
                        r = page.evaluate(PROBE, [attack, side, idx, 0.38, ct])
                        r["attack"], r["idx"], r["side"] = attack, idx, side
                        rows.append(r)
            out[pair] = {"idle": idle, "punches": rows}
            print("== pair", pair)
            print("idle", json.dumps(idle))
            for r in rows:
                print("a%d %d %s dist=%.3f chest=%4d headGap=%.3f span=%.2f/arm=%.2f"
                      % (r["attack"], r["idx"], r["side"], r["dist"], r["chestYaw"],
                         r["headGap"], r["span"], r["armLen"]))
            browser.close()
            httpd.shutdown()
    Path("/workspace/downloads/five-punch-b114-preview/measure.json").write_text(json.dumps(out, indent=1))
    print("wrote measure.json")


if __name__ == "__main__":
    main()
