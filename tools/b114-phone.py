"""Phone-aspect stills (the real arena box is nearly square): 376x385."""
import subprocess
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

import b114_look
from b114_look import ROOT, freeze_punch, idle, open_game, punch_clip
b114_look.LAUNCH = {"args": ["--no-sandbox", "--enable-unsafe-swiftshader",
                             "--single-process", "--no-zygote",
                             "--disable-dev-shm-usage", "--renderer-process-limit=1"]}

SIZE = (376, 385)


def main():
    out = Path(sys.argv[1] if len(sys.argv) > 1 else "/workspace/downloads/five-punch-b114-final")
    out.mkdir(parents=True, exist_ok=True)
    subprocess.run(["node", "tools/make-www.mjs"], cwd=ROOT, check=True)
    with sync_playwright() as p:
        browser, page, httpd = open_game(p, 0, 1)
        page.evaluate(
            "([w,h])=>{const c=document.getElementById('canvas'),p=c.parentNode;"
            "p.style.cssText='position:fixed;left:0;top:0;width:'+w+'px;height:'+h+'px;"
            "z-index:99999;overflow:hidden';c.style.cssText='width:'+w+'px;height:'+h+'px;display:block'}",
            list(SIZE))
        page.wait_for_timeout(400)

        def shotp(path):
            page.evaluate("FP3D.render&&FP3D.render()")
            page.wait_for_timeout(120)
            page.screenshot(path=str(path), clip={"x": 0, "y": 0, "width": SIZE[0], "height": SIZE[1]})

        idle(page, 600)
        shotp(out / "04-phone-miai.png")
        for side in ("L", "R"):
            role, clip = punch_clip(1, side)
            page.evaluate("FP3D.still&&FP3D.still()")
            freeze_punch(page, 0, side, 1, clip)
            page.wait_for_timeout(60)
            shotp(out / ("04-phone-straight_%s.png" % side))
        browser.close()
        httpd.shutdown()
    print("done ->", out)


if __name__ == "__main__":
    main()
