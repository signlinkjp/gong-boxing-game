"""Final look book: face-off, L/R punches, heavyweight contact, KO.

    python3 tools/b114-final.py <out_dir> [miai|lr|heavy|all]

The parts are separate so a small, fragile sandbox can capture them one run at
a time (a single long browser session dies part way here).
"""
import subprocess
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

from b114_look import ARENA, HIDE, ROOT, freeze_punch, idle, open_game, punch_clip, shot

COMBOS = [(0, 1), (1, 2), (2, 0), (3, 0)]


def start_pair(page, player, cpu):
    page.evaluate("([pl,cpu])=>start({mode:'cpu',rounds:3,player:pl,cpu:cpu,color:0,cpuColor:1})",
                  [player, cpu])
    page.wait_for_function("match&&match.phase==='select'", timeout=60000, polling=25)
    page.evaluate("match.deadline=performance.now()+3600000")
    page.evaluate(HIDE)
    page.evaluate(ARENA)
    page.wait_for_timeout(250)


def main():
    out = Path(sys.argv[1] if len(sys.argv) > 1 else "/workspace/downloads/five-punch-b114-preview")
    part = sys.argv[2] if len(sys.argv) > 2 else "all"
    out.mkdir(parents=True, exist_ok=True)
    subprocess.run(["node", "tools/make-www.mjs"], cwd=ROOT, check=True)
    with sync_playwright() as p:
        browser, page, httpd = open_game(p, 0, 1)
        if part in ("all", "miai"):
            for i, (pl, cpu) in enumerate(COMBOS):
                start_pair(page, pl, cpu)
                idle(page, 600)
                shot(page, out / ("01-miai-%d%d.png" % (pl, cpu)))
                print("miai", pl, cpu)
        if part in ("all", "lr"):
            # L / R for both sides of the ring, every punch
            start_pair(page, 0, 1)
            idle(page, 400)
            for attack in (0, 1):
                for side in ("L", "R"):
                    for idx in range(5):
                        role, clip = punch_clip(idx, side)
                        page.evaluate("FP3D.still&&FP3D.still()")
                        idle(page, 350)
                        freeze_punch(page, attack, side, idx, clip)
                        page.wait_for_timeout(60)
                        shot(page, out / ("02-lr-a%d-%s.png" % (attack, role)))
                print("lr", attack)
        if part in ("all", "heavy"):
            # the heavyweight: punches from and against the green rig
            start_pair(page, 2, 0)
            idle(page, 400)
            for attack in (0, 1):
                for side in ("L", "R"):
                    for idx in (0, 1, 2, 3, 4):
                        role, clip = punch_clip(idx, side)
                        page.evaluate("FP3D.still&&FP3D.still()")
                        idle(page, 350)
                        freeze_punch(page, attack, side, idx, clip)
                        page.wait_for_timeout(60)
                        shot(page, out / ("03-heavy-a%d-%s.png" % (attack, role)))
            print("heavy done")
        browser.close()
        httpd.shutdown()
    print("done ->", out)


if __name__ == "__main__":
    main()
