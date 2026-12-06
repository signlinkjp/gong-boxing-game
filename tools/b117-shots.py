"""FIVE PUNCH!! — the Mixamo v2 look book (Build 117 candidate).

    python3 tools/b117-shots.py <out_dir> [miai|lr|hits|guard|ko|all]

Freezes the real match on the beats the brief asks to see and writes one
still each: the face-off, the new lead jab with each hand, the four graded hit
reactions, the set guard and the slip, and the knockout with the body measured
against the canvas. Uses the same frozen-visual hook as b114/b116.
"""
import json
import subprocess
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

import b114_look
from b114_look import ARENA, HIDE, ROOT, idle, open_game

# the beats each take reads at (models/clips.json contact / trimmed end)
JAB = {"L": 0.37, "R": 0.37}
REACT = {"hit_head": 0.15, "hit_head_hard": 0.18, "hit_face": 0.12, "hit_body": 0.22,
         "block": 0.50, "dodge": 0.45}
# the frame each take reads on: the impact beat for the punch alignment above,
# the readable beat (head thrown, body folded, guard set) for the still
STILL = {"hit_head": 0.32, "hit_head_hard": 0.38, "hit_face": 0.30, "hit_body": 0.48,
         "block": 0.50, "dodge": 0.45}


def shot(page, path):
    """The software renderer here paints at a few frames a second; give the
    capture its own (longer) budget than the shared helper does."""
    page.evaluate("FP3D.render&&FP3D.render()")
    page.wait_for_timeout(120)
    page.screenshot(path=str(path), clip={"x": 0, "y": 0, "width": 810, "height": 600},
                    timeout=90000)


def start_pair(page, player, cpu):
    page.evaluate("([pl,cpu])=>start({mode:'cpu',rounds:3,player:pl,cpu:cpu,color:0,cpuColor:1})",
                  [player, cpu])
    page.wait_for_function("match&&match.phase==='select'", timeout=60000, polling=25)
    page.evaluate("match.deadline=performance.now()+3600000")
    page.evaluate(HIDE)
    page.evaluate(ARENA)
    page.evaluate("FP3D.pause&&FP3D.pause()")
    page.wait_for_timeout(250)


def freeze(page, v):
    page.evaluate("(v)=>FP3D.freeze(v)", v)
    page.wait_for_timeout(80)
    return page.evaluate("FP3D.clipState()")


def freeze_punch(page, attack, side, idx, hit, clip_t, react_t):
    v = {"kind": "punch", "attack": attack, "side": side, "idx": idx, "hit": hit,
         "t": 0, "d": 1, "hsMs": 0, "shakeMag": 0, "shakeUntil": 0,
         "zoomMag": 0, "zoomUntil": 0, "p": 0, "__p": 0.38, "__noFx": True,
         "__clipT": clip_t}
    if react_t is not None:
        v.pop("__clipT")
        v["__clipTL" if attack == 0 else "__clipTR"] = clip_t
        v["__clipTR" if attack == 0 else "__clipTL"] = react_t
    return freeze(page, v)


def gap(page):
    a = page.evaluate("FP3D.anatomy()")
    R = {"head": 0.115, "chest": 0.175, "hips": 0.175}
    worst = 9
    for k in R:
        for l in R:
            A, B = a["left"][k], a["right"][k]
            d = ((A["x"] - B["x"]) ** 2 + (A["y"] - B["y"]) ** 2 + (A["z"] - B["z"]) ** 2) ** 0.5 - R[k] - R[l]
            worst = min(worst, d)
    return {"gap": round(worst, 3),
            "rootDist": round(abs(a["left"]["root"]["x"] - a["right"]["root"]["x"]) , 3),
            "roots": [round(a["left"]["root"]["x"], 3), round(a["right"]["root"]["x"], 3)]}


def glove_to_chin(page, attack, side):
    """Distance from the punching glove's centre to the defender's head centre."""
    a = page.evaluate("FP3D.anatomy()")
    atk, dfd = (a["left"], a["right"]) if attack == 0 else (a["right"], a["left"])
    g, h = atk[side], dfd["head"]
    return round(((g["x"] - h["x"]) ** 2 + (g["y"] - h["y"]) ** 2 + (g["z"] - h["z"]) ** 2) ** 0.5, 3)


def main():
    out = Path(sys.argv[1] if len(sys.argv) > 1 else "/workspace/downloads/five-punch-mixamo-v2")
    part = sys.argv[2] if len(sys.argv) > 2 else "all"
    out.mkdir(parents=True, exist_ok=True)
    subprocess.run(["node", "tools/make-www.mjs"], cwd=ROOT, check=True)
    report = {}
    with sync_playwright() as p:
        browser, page, httpd = open_game(p, 0, 2)
        if part in ("all", "miai"):
            idle(page, 700)
            g = gap(page)
            shot(page, out / "01-miai.png")
            report["miai"] = g
            print("miai", json.dumps(g))
            page.evaluate("FP3D.resume&&FP3D.resume()")
        if part in ("all", "lr"):
            start_pair(page, 0, 2)
            for attack in (0, 1):
                for side in ("L", "R"):
                    st = freeze_punch(page, attack, side, 0, True, JAB[side], STILL["hit_head"])
                    shot(page, out / ("02-jab-a%d-%s.png" % (attack, side)))
                    g = gap(page)
                    g["gloveToHeadBone"] = glove_to_chin(page, attack, side)
                    report["jab-a%d-%s" % (attack, side)] = {"clips": st, **g}
                    print("jab", attack, side, st, g)
        if part in ("all", "hits"):
            start_pair(page, 0, 2)
            cases = [
                ("hook-hard", 0, "L", 2, "hit_head_hard", 0.48),
                ("upper-face", 0, "L", 3, "hit_face", 0.70),
                ("upper-face-R", 1, "R", 3, "hit_face", 0.70),
            ]
            for name, attack, side, idx, role, ct in cases:
                st = freeze_punch(page, attack, side, idx, True, ct, STILL[role])
                shot(page, out / ("03-%s.png" % name))
                g = gap(page)
                report[name] = {"clips": st, **g}
                print(name, st, g)
            # the heavyweight's smash folds the body
            start_pair(page, 2, 0)
            st = freeze_punch(page, 0, "L", 4, True, 0.67, STILL["hit_body"])
            shot(page, out / "03-special-body.png")
            g = gap(page)
            report["special-body"] = {"clips": st, **g}
            print("special-body", st, g)
        if part in ("all", "guard"):
            start_pair(page, 0, 2)
            st = freeze_punch(page, 0, "L", 0, False, 0.37, STILL["block"])
            shot(page, out / "04-block.png")
            report["block"] = st
            print("block", st)
            st = freeze_punch(page, 0, "R", 1, False, 0.60, STILL["dodge"])
            shot(page, out / "04-dodge.png")
            report["dodge"] = st
            print("dodge", st)
        if part in ("all", "ko"):
            start_pair(page, 0, 2)
            v = {"kind": "end", "winner": 1, "ko": True, "t": 0, "d": 2, "p": 0,
                 "shakeMag": 0, "shakeUntil": 0, "zoomMag": 0, "zoomUntil": 0,
                 "__noFx": True, "__p": 0.92}
            for t in (0.6, 1.1, 1.6):
                v["__clipTL"] = t      # the fallen man is the left fighter
                freeze(page, v)
                shot(page, out / ("05-ko-t%.1f.png" % t))
                g = page.evaluate("FP3D.ground()")
                report["ko-t%.1f" % t] = g["left"]
                print("ko", t, json.dumps(g["left"]))
        browser.close()
        httpd.shutdown()
    # each part runs in its own browser session (a long one starves here), so
    # the measurements accumulate across parts instead of overwriting
    path = out / "measurements.json"
    merged = {}
    if path.exists():
        try:
            merged = json.loads(path.read_text())
        except ValueError:
            merged = {}
    merged.update(report)
    path.write_text(json.dumps(merged, indent=1, ensure_ascii=False))
    print("done ->", out)


if __name__ == "__main__":
    main()
