"""KO on the canvas: the lowest skinned vertex of each fallen fighter.

    python3 tools/b114-ko.py
"""
import json
import subprocess
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

from b114_look import ROOT, HIDE, ARENA, open_game, shot

NAMES = ["red", "speed", "power", "gold"]


def main():
    out = Path(sys.argv[1] if len(sys.argv) > 1 else "/workspace/downloads/five-punch-b114-preview/ko")
    out.mkdir(parents=True, exist_ok=True)
    subprocess.run(["node", "tools/make-www.mjs"], cwd=ROOT, check=True)
    with sync_playwright() as p:
        browser, page, httpd = open_game(p, 0, 1)
        rows = {}
        for loser in range(4):
            page.evaluate("([pl,cpu])=>start({mode:'cpu',rounds:3,player:pl,cpu:cpu,color:0,cpuColor:1})",
                          [loser, (loser + 2) % 4])
            page.wait_for_function("match&&match.phase==='select'", timeout=60000, polling=25)
            page.evaluate("match.deadline=performance.now()+3600000")
            page.evaluate(HIDE)
            page.evaluate(ARENA)
            page.wait_for_timeout(500)
            page.evaluate(
                "()=>{const v={kind:'end',winner:1,ko:true,t:0,d:2,shakeMag:0,shakeUntil:0,"
                "zoomMag:0,zoomUntil:0};v.__noFx=true;v.__p=0.95;window.__ko=v;FP3D.freeze(v)}")
            for t in (0.5, 0.9, 1.3, 1.62):
                page.wait_for_timeout(160)
                page.evaluate("(t)=>FP3D.freeze(Object.assign(window.__ko,{__clipT:t}))", t)
            page.wait_for_timeout(120)
            g = page.evaluate("FP3D.ground()")
            rows[NAMES[loser]] = g["left"]           # winner 1 -> the left man is the loser
            shot(page, out / ("ko-%s.png" % NAMES[loser]))
            print(NAMES[loser], json.dumps(g["left"]))
        Path(out / "ground.json").write_text(json.dumps(rows, indent=1))
        browser.close()
        httpd.shutdown()


if __name__ == "__main__":
    main()
