"""Rig walk-through: the four roster fighters' arm lengths and idle geometry.

    python3 tools/b116-rig.py
"""
from playwright.sync_api import sync_playwright

from b114_look import ROOT, open_game, idle

import subprocess


def main():
    subprocess.run(["node", "tools/make-www.mjs"], cwd=ROOT, check=True)
    with sync_playwright() as p:
        for pair in ("0:1", "2:0", "2:1"):
            pl, cpu = [int(x) for x in pair.split(":")]
            browser, page, httpd = open_game(p, pl, cpu)
            idle(page, 400)
            a = page.evaluate("()=>FP3D.anatomy()")
            for k in ("left", "right"):
                m = a[k]
                print("%s %-6s armLen L %.3f R %.3f  rootX %+.3f headX %+.3f chestX %+.3f"
                      % (pair, m["id"], m["armLen"]["L"], m["armLen"]["R"],
                         m["root"]["x"], m["head"]["x"], m["chest"]["x"]))
            browser.close()
            httpd.shutdown()


if __name__ == "__main__":
    main()
