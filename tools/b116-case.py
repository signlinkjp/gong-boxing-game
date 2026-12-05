"""One contact frame, captured: `pair attack idx side` in, a png out.

    python3 tools/b116-case.py <pair> <attack> <idx> <side> <out.png> [...]

Each case is `player:cpu attack idx L|R` so a single suspect punch can be
looked at on its own, next to the numbers from b116-measure.py.
"""
import subprocess
import sys

from playwright.sync_api import sync_playwright

import b114_look
from b114_look import ROOT, freeze_punch, idle, open_game, punch_clip, shot

b114_look.LAUNCH = {"args": ["--no-sandbox", "--enable-unsafe-swiftshader",
                             "--single-process", "--no-zygote",
                             "--disable-dev-shm-usage", "--renderer-process-limit=1"]}


def main():
    args = sys.argv[1:]
    cases = [args[i:i + 5] for i in range(0, len(args), 5)]
    subprocess.run(["node", "tools/make-www.mjs"], cwd=ROOT, check=True)
    with sync_playwright() as p:
        pages = {}
        for pair, attack, idx, side, out in cases:
            pl, cpu = [int(x) for x in pair.split(":")]
            key = pair
            if key not in pages:
                pages[key] = open_game(p, pl, cpu)
            browser, page, httpd = pages[key]
            idle(page, 400)
            role, clip = punch_clip(int(idx), side)
            page.evaluate("FP3D.still&&FP3D.still()")
            freeze_punch(page, int(attack), side, int(idx), clip)
            page.wait_for_timeout(60)
            face = page.evaluate("([a,s])=>FP3D.faceGap(a,s)", [int(attack), side])
            shot(page, out)
            print("saved", out, "face", face)
        for browser, page, httpd in pages.values():
            browser.close()
            httpd.shutdown()


if __name__ == "__main__":
    main()
