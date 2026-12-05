"""FIVE PUNCH!! Build 114 look book (see b114_look.py for the helpers).

    python3 tools/b114-look.py <out_dir> [pair ...]
"""
import json
import subprocess
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

from b114_look import CONTACT, ROOT, freeze_punch, idle, open_game, punch_clip, shot


def part_faceoff(page, out, tag=""):
    idle(page)
    shot(page, out / ("%sfaceoff-game.png" % tag))
    page.evaluate("([p,l,f])=>FP3D.view(p,l,f)", [[0, 1.45, 4.9], [0, 1.15, 0.3], 48])
    shot(page, out / ("%sfaceoff-wide.png" % tag))
    page.evaluate("([p,l,f])=>FP3D.view(p,l,f)", [[4.2, 1.5, 2.6], [0, 1.1, 0.4], 50])
    shot(page, out / ("%sfaceoff-side.png" % tag))
    page.evaluate("([p,l,f])=>FP3D.view(p,l,f)", [[0, 5.2, 2.4], [0, 0.9, 0.3], 55])
    shot(page, out / ("%sfaceoff-top.png" % tag))
    print("shot", tag or "faceoff")


def part_lr(page, out):
    idle(page, 350)
    for attack in (0, 1):
        for side in ("L", "R"):
            for idx in (0, 1, 2, 3, 4):
                role, clip = punch_clip(idx, side)
                page.evaluate("FP3D.still&&FP3D.still()")
                freeze_punch(page, attack, side, idx, clip)
                page.wait_for_timeout(60)
                shot(page, out / ("lr-a%d-%s.png" % (attack, role)))
                page.evaluate("([p,l,f])=>FP3D.view(p,l,f)", [[0, 2.05, 5.0], [0, 1.15, 0.35], 42])
                shot(page, out / ("lr-a%d-%s-review.png" % (attack, role)))
            print("lr", attack, side)


def main():
    out = Path(sys.argv[1] if len(sys.argv) > 1 else "/workspace/downloads/five-punch-b114-preview")
    out.mkdir(parents=True, exist_ok=True)
    pairs = sys.argv[2:] or ["0:1"]
    parts = ["faceoff", "lr"]
    subprocess.run(["node", "tools/make-www.mjs"], cwd=ROOT, check=True)
    with sync_playwright() as p:
        for pair in pairs:
            pl, cpu = [int(x) for x in pair.split(":")]
            browser, page, httpd = open_game(p, pl, cpu)
            tag = "p%d%d-" % (pl, cpu)
            if "faceoff" in parts:
                part_faceoff(page, out, tag)
            if "lr" in parts and pair == pairs[0]:
                part_lr(page, out)
            print("tune", json.dumps(page.evaluate("FP3D.tune()")))
            browser.close()
            httpd.shutdown()
    print("done ->", out)


if __name__ == "__main__":
    main()
