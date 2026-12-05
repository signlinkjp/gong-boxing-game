"""The punch as it plays: sample the world in-page through a real exchange.

    python3 tools/b116-live.py <pair> <hand L|R> <out_dir>

Five punches of one hand are played through the real exchange loop (no frozen
still). A timer inside the page records the fighter roots, the punching glove
and the smallest body gap every 25 ms, and the run is read back once at the
end — the software-rendered page here runs at a handful of frames a second,
so a round-trip per sample would miss the punch entirely.
"""
import json
import subprocess
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

import b114_look
from b114_look import ARENA, HIDE, ROOT, open_game

b114_look.LAUNCH = {"args": ["--no-sandbox", "--enable-unsafe-swiftshader",
                             "--single-process", "--no-zygote",
                             "--disable-dev-shm-usage", "--renderer-process-limit=1"]}

START = r"""
(hand)=>{
  window.__TRACE = [];
  const R={head:0.115,chest:0.175,hips:0.175}, keys=['head','chest','hips'];
  let t0 = performance.now();
  window.__TRACE_TIMER = setInterval(()=>{
    let a;
    try { a = FP3D.anatomy(); } catch(e) { return; }
    if(!a || !a.left || !a.right) return;
    let worst=9;
    for(const k of keys) for(const l of keys){
      const A=a.left[k], B=a.right[l];
      if(!A||!B) continue;
      const d=Math.hypot(A.x-B.x,A.y-B.y,A.z-B.z)-R[k]-R[l];
      if(d<worst) worst=d;
    }
    const atkLeft = a.left.root.x < a.right.root.x;
    const glove = atkLeft ? a.left[hand] : a.right[hand];
    const head  = atkLeft ? a.right.head : a.left.head;
    const dHead = Math.hypot(glove.x-head.x, glove.y-head.y, glove.z-head.z);
    window.__TRACE.push({t:Math.round(performance.now()-t0),
      lroot:+a.left.root.x.toFixed(3), rroot:+a.right.root.x.toFixed(3),
      gloveHead:+dHead.toFixed(3), bodyGap:+worst.toFixed(3),
      kind: (window.match && match.visual) ? match.visual.kind : '?'});
  }, 25);
  for(let i=0;i<5;i++)document.querySelector('[data-i="'+i+'"][data-s="'+hand+'"]').click();
  document.getElementById('confirm').click();
}
"""

STOP = "()=>{clearInterval(window.__TRACE_TIMER); return window.__TRACE||[]}"


def main():
    pair, hand, out = sys.argv[1], sys.argv[2], Path(sys.argv[3])
    out.mkdir(parents=True, exist_ok=True)
    pl, cpu = [int(x) for x in pair.split(":")]
    subprocess.run(["node", "tools/make-www.mjs"], cwd=ROOT, check=True)
    with sync_playwright() as p:
        browser, page, httpd = open_game(p, pl, cpu)
        page.evaluate("FP3D.resume&&FP3D.resume()")
        page.evaluate(HIDE)
        page.evaluate(ARENA)
        page.evaluate(START, hand)
        page.wait_for_timeout(9000)
        rows = page.evaluate(STOP)
        punches = [r for r in rows if r["kind"] == "punch"]
        print("samples", len(rows), "punch samples", len(punches))
        if punches:
            best = min(punches, key=lambda r: r["gloveHead"])
            print("closest glove to chin: %.3f m at %d ms (bodyGap %+.3f)"
                  % (best["gloveHead"], best["t"], best["bodyGap"]))
            print("smallest body gap in punch frames: %+.3f"
                  % min(r["bodyGap"] for r in punches))
            print("root x range: L %.2f..%.2f  R %.2f..%.2f"
                  % (min(r["lroot"] for r in punches), max(r["lroot"] for r in punches),
                     min(r["rroot"] for r in punches), max(r["rroot"] for r in punches)))
        (out / "live-trace.json").write_text(json.dumps(rows, indent=1))
        browser.close()
        httpd.shutdown()


if __name__ == "__main__":
    main()
