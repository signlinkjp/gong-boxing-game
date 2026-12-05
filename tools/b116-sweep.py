"""One punch, frame by frame: the approach as the player sees it.

    python3 tools/b116-sweep.py <pair> <attack> <idx> <side>

Freezes the same punch at ten beats from the wind-up to the follow-through and
prints how far the attacker has stepped, where his glove is against the chin
and how much air is left between the bodies. A smooth, monotone curve here is
what "no snapping into the punch" looks like without a video.
"""
import json
import subprocess
import sys

from pathlib import Path

from playwright.sync_api import sync_playwright

import b114_look
from b114_look import ROOT, open_game, punch_clip

b114_look.LAUNCH = {"args": ["--no-sandbox", "--enable-unsafe-swiftshader",
                             "--single-process", "--no-zygote",
                             "--disable-dev-shm-usage", "--renderer-process-limit=1"]}

FREEZE = r"""
([attack, side, idx, p])=>{
  const v={kind:'punch',attack:attack,side:side,idx:idx,hit:true,t:0,d:1,hsMs:0,
           shakeMag:0,shakeUntil:0,zoomMag:0,zoomUntil:0};
  v.__p=p; v.__noFx=true; FP3D.freeze(v);
  const a=FP3D.anatomy();
  const att = attack===0 ? a.left : a.right, dfn = attack===0 ? a.right : a.left;
  const g = att[side], h = dfn.head;
  let worst=9, R={head:0.115,chest:0.175,hips:0.175};
  for(const k of ['head','chest','hips']) for(const l of ['head','chest','hips']){
    const A=a.left[k], B=a.right[l];
    const d=Math.hypot(A.x-B.x,A.y-B.y,A.z-B.z)-R[k]-R[l];
    if(d<worst) worst=d;
  }
  return {step:+(att.root.x*-Math.sign(attack*2-1)).toFixed(3),
          glove:+(Math.hypot(g.x-h.x,g.y-h.y,g.z-h.z)).toFixed(3),
          bodyGap:+worst.toFixed(3)};
}
"""


def main():
    pair, attack, idx, side = sys.argv[1], int(sys.argv[2]), int(sys.argv[3]), sys.argv[4]
    pl, cpu = [int(x) for x in pair.split(":")]
    subprocess.run(["node", "tools/make-www.mjs"], cwd=ROOT, check=True)
    role, clip = punch_clip(idx, side)
    clips = json.loads((ROOT / "models/clips.json").read_text())["clips"]
    spec = next(d for d in clips if d.get("role") == role)
    with sync_playwright() as p:
        browser, page, httpd = open_game(p, pl, cpu)
        page.evaluate("FP3D.still&&FP3D.still()")
        print("pair", pair, role, "attack", attack)
        for beat in (0.10, 0.18, 0.24, 0.30, 0.34, 0.38, 0.44, 0.52, 0.62, 0.72):
            # the take is pinned where it would be at this beat of the punch,
            # so the sweep shows the same approach play shows
            frac = min(1.0, max(0.0, beat / 0.38))
            ct = spec["start"] + (spec["contact"] - spec["start"]) * frac
            page.evaluate("([a,s,i,c,t])=>{const v={kind:'punch',attack:a,side:s,idx:i,hit:true,"
                          "t:0,d:1,hsMs:0,__p:c,__clipT:t,__t0:0,__noFx:true};FP3D.freeze(v)}",
                          [attack, side, idx, beat, ct])
            r = page.evaluate(FREEZE, [attack, side, idx, beat])
            face = page.evaluate("([a,s])=>FP3D.faceGap(a,s)", [attack, side])
            print("p %.2f  rootX %+.3f  gloveToChin %.3f  gloveFace %+.3f  bodyGap %+.3f"
                  % (beat, r["step"], r["glove"], face["gap"], r["bodyGap"]))
        browser.close()
        httpd.shutdown()


if __name__ == "__main__":
    main()
