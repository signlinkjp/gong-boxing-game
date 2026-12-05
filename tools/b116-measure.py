"""Numeric spacing / reach probe for FIVE PUNCH!! — wide guard build.

    python3 tools/b116-measure.py [pair, ...]

Each pair is `player:cpu` roster indices. For both sides of the ring, every
punch and both hands, the scene is frozen on the contact beat and the actual
world geometry is read:

  * how far apart the two men stand (roots, heads, chests)
  * how far the punching glove is from the defender's chin
  * the smallest gap between the two bodies, joints treated as spheres
    (negative = the bodies overlap, which is the fault this build fixes)

Also reads the idle face-off spacing and the idle head/chest spacing.
"""
import json
import subprocess
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

from b114_look import HIDE, ROOT, freeze_punch, idle, open_game, punch_clip
import b114_look

# the sandbox this runs in allows only a few hundred threads per session; a
# multi-process chromium plus the threaded test server runs out of them part
# way through a long capture, so the browser is kept to one process.
b114_look.LAUNCH = {"args": ["--no-sandbox", "--enable-unsafe-swiftshader",
                             "--single-process", "--no-zygote",
                             "--disable-dev-shm-usage", "--renderer-process-limit=1"]}

RAD = {"head": 0.115, "chest": 0.175, "hips": 0.175, "glove": 0.115}

PROBE = r"""
()=>{
  const a=window.FP3D.anatomy();
  const g=(o)=>({x:+o.x.toFixed(3), y:+o.y.toFixed(3), z:+o.z.toFixed(3)});
  return a;
}
"""


def measure(page):
    """Read the frozen frame: joint positions plus the smallest body gap."""
    return page.evaluate(r"""
    (RAD)=>{
      const a=window.FP3D.anatomy();
      const dist=(p,q)=>Math.hypot(p.x-q.x,p.y-q.y,p.z-q.z);
      const g=(o)=>({x:+o.x.toFixed(3), y:+o.y.toFixed(3), z:+o.z.toFixed(3)});
      const body=(m)=>({head:m.head, chest:m.chest, hips:m.hips});
      let worst={gap:9, pair:''};
      const A=body(a.left), B=body(a.right);
      for(const k of Object.keys(A)) for(const l of Object.keys(B)){
        const gap=dist(A[k],B[l])-RAD[k]-RAD[l];
        if(gap<worst.gap) worst={gap:+gap.toFixed(3), pair:k+'/'+l};
      }
      /* the punching hand against the defender's body (hand inside the face /
         chest is the other way a punch reads as buried) */
      return {left:{head:g(a.left.head), chest:g(a.left.chest), hips:g(a.left.hips),
                    root:g(a.left.root), L:g(a.left.L), R:g(a.left.R)},
              right:{head:g(a.right.head), chest:g(a.right.chest), hips:g(a.right.hips),
                     root:g(a.right.root), L:g(a.right.L), R:g(a.right.R)},
              worst:worst};
    }
    """, RAD)


def main():
    pairs = sys.argv[1:] or ["0:1"]
    out_dir = Path("/workspace/downloads/five-punch-b114-wide")
    out_dir.mkdir(parents=True, exist_ok=True)
    subprocess.run(["node", "tools/make-www.mjs"], cwd=ROOT, check=True)
    out = {}
    with sync_playwright() as p:
        for pair in pairs:
            pl, cpu = [int(x) for x in pair.split(":")]
            browser, page, httpd = open_game(p, pl, cpu)
            idle(page, 500)
            m = measure(page)
            out[pair] = {"idle": m, "punches": []}
            gapx = abs(m["left"]["root"]["x"] - m["right"]["root"]["x"])
            headgap = page.evaluate(
                "()=>{const a=FP3D.anatomy();"
                "return Math.hypot(a.left.head.x-a.right.head.x,a.left.head.y-a.right.head.y,a.left.head.z-a.right.head.z)}")
            print("== pair", pair, "idle rootX %.3f headGap %.3f bodyGap %.3f (%s)"
                  % (gapx, headgap, m["worst"]["gap"], m["worst"]["pair"]))
            for attack in (0, 1):
                for idx in range(5):
                    for side in ("L", "R"):
                        role, clip = punch_clip(idx, side)
                        # let the previous punch's clip fade out completely, so
                        # the freeze shows the contact and not a blend of two
                        idle(page, 350)
                        page.evaluate("FP3D.still&&FP3D.still()")
                        freeze_punch(page, attack, side, idx, clip)
                        page.wait_for_timeout(40)
                        m = measure(page)
                        att = m["left"] if attack == 0 else m["right"]
                        dfn = m["right"] if attack == 0 else m["left"]
                        glove = att[side]
                        face = page.evaluate("([a,s])=>FP3D.faceGap(a,s)", [attack, side]) or {"gap": 9, "wristToHead": 9}
                        hand = abs(glove["x"] - dfn["head"]["x"]) + abs(glove["y"] - dfn["head"]["y"])
                        d = ((glove["x"] - dfn["head"]["x"]) ** 2 + (glove["y"] - dfn["head"]["y"]) ** 2
                             + (glove["z"] - dfn["head"]["z"]) ** 2) ** 0.5
                        headgap = ((att["head"]["x"] - dfn["head"]["x"]) ** 2
                                   + (att["head"]["y"] - dfn["head"]["y"]) ** 2
                                   + (att["head"]["z"] - dfn["head"]["z"]) ** 2) ** 0.5
                        row = {"attack": attack, "idx": idx, "side": side, "gloveToHead": round(d, 3),
                               "faceGap": face["gap"], "wristToHead": face["wristToHead"],
                               "headGap": round(headgap, 3), "bodyGap": m["worst"]["gap"],
                               "pair": m["worst"]["pair"],
                               "attRootX": att["root"]["x"], "defRootX": dfn["root"]["x"],
                               "attHead": att["head"], "defHead": dfn["head"],
                               "attChest": att["chest"], "defChest": dfn["chest"],
                               "glove": glove}
                        out[pair]["punches"].append(row)
                        print("a%d %d %s gloveToHead %.3f face %+.3f headGap %.3f bodyGap %+.3f (%-11s) "
                              "root %.2f/%.2f"
                              % (attack, idx, side, d, face["gap"], headgap, m["worst"]["gap"],
                                 m["worst"]["pair"], att["root"]["x"], dfn["root"]["x"]))
            browser.close()
            httpd.shutdown()
    (out_dir / "measure.json").write_text(json.dumps(out, indent=1))
    print("wrote", out_dir / "measure.json")


if __name__ == "__main__":
    main()
