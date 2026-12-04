"""Draw a quick stick-figure contact sheet of a Mixamo FBX clip (front + side)
so the motion can be identified without opening Blender.

    python3 tools/preview_fbx.py out.png Boxing.fbx [Boxing2.fbx ...]
"""
import os
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFont

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from fbx2clips import Clip, qrot  # noqa: E402

FW, FH = 260, 400
PAD = 26
STEPS = 4

COL = {
    "spine": (250, 245, 235),
    "left": (90, 170, 255),
    "right": (255, 120, 95),
    "head": (255, 215, 120),
}


def draw_pose(draw, clip, t, ox, oy, view, scale):
    wt, wq = clip.pose_at(t)
    pts = {}
    for name, p in wt.items():
        if name == "mixamorig:Hips":
            p = p.copy()
        if view == "front":
            sx, sy = p[0], -p[1]
        else:  # side from the fighter's left; +Z is forward
            sx, sy = -p[2], -p[1]
        pts[name] = (ox + FW / 2 + sx * scale, oy + FH - 26 + sy * scale)

    def line(a, b, col):
        if a in pts and b in pts:
            draw.line([pts[a], pts[b]], fill=col, width=3)
            draw.ellipse([pts[b][0] - 2.5, pts[b][1] - 2.5, pts[b][0] + 2.5, pts[b][1] + 2.5], fill=col)

    spine = ["mixamorig:Hips", "mixamorig:Spine", "mixamorig:Spine1", "mixamorig:Spine2",
             "mixamorig:Neck", "mixamorig:Head"]
    for a, b in zip(spine, spine[1:]):
        line(a, b, COL["spine"])
    for side, col in (("Left", COL["left"]), ("Right", COL["right"])):
        chain = ["mixamorig:Spine2", f"mixamorig:{side}Shoulder", f"mixamorig:{side}Arm",
                 f"mixamorig:{side}ForeArm", f"mixamorig:{side}Hand"]
        for a, b in zip(chain, chain[1:]):
            line(a, b, col)
        leg = ["mixamorig:Hips", f"mixamorig:{side}UpLeg", f"mixamorig:{side}Leg",
               f"mixamorig:{side}Foot", f"mixamorig:{side}ToeBase"]
        for a, b in zip(leg, leg[1:]):
            line(a, b, col)
        # fingertips
        hand = f"mixamorig:{side}Hand"
        tip = f"mixamorig:{side}HandMiddle3"
        line(hand, tip, col)
    draw.ellipse([pts["mixamorig:Head"][0] - 8, pts["mixamorig:Head"][1] - 16,
                  pts["mixamorig:Head"][0] + 8, pts["mixamorig:Head"][1]], outline=COL["head"], width=3)


def sheet(paths, out, both=True):
    cols = STEPS * (2 if both else 1)
    rows = len(paths)
    img = Image.new("RGB", (cols * FW, rows * (FH + PAD)), (18, 22, 34))
    d = ImageDraw.Draw(img)
    try:
        font = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf", 15)
    except Exception:
        font = ImageFont.load_default()
    for r, path in enumerate(paths):
        clip = Clip(path)
        scale = (FH - 60) / 185.0
        oy = r * (FH + PAD)
        d.text((8, oy + 4), os.path.basename(path)[:52], fill=(255, 255, 255), font=font)
        for i in range(STEPS):
            t = clip.duration * i / (STEPS - 1) if STEPS > 1 else 0
            draw_pose(d, clip, t, (i * (2 if both else 1)) * FW, oy + PAD, "front", scale)
            if both:
                draw_pose(d, clip, t, (i * 2 + 1) * FW, oy + PAD, "side", scale)
            d.text((i * (2 if both else 1) * FW + 6, oy + PAD + 2), "%.2fs" % t, fill=(150, 200, 255), font=font)
    img.save(out)
    print("wrote", out, img.size)


if __name__ == "__main__":
    sheet(sys.argv[2:], sys.argv[1])
