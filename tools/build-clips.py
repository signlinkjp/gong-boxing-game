"""Build models/clips.json for FIVE PUNCH!! from the nine Mixamo FBX files.

    python3 tools/build-clips.py /path/to/attachments/2026-12-05

Each clip is retargeted to the Grab3D boxer (see fbx2clips.py), given the
guard/contact timing the game needs, and written as 30 fps quaternion tracks.
A mirrored copy of the quick jab covers the right hand.
"""
import glob
import json
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from fbx2clips import Clip, bake, target_rest, qmul, qconj, qrot  # noqa: E402

ROLES = {
    "Punching": "jab_L",
    "Boxing 2": "straight_L",
    "Boxing 8": "straight_R",
    "Boxing 5": "hook_L",
    "Boxing 3": "hook_R",
    "Boxing 6": "upper_L",
    "Boxing 4": "upper_R",
    "Boxing": "special_LR",
    "Boxing 7": "knockdown",
}
MIRROR_OF = {}  # jab_R is mirrored at runtime by boxer.js


class MirroredClip:
    """A left/right mirror of a clip: x flips, L and R swap."""

    def __init__(self, clip):
        self.src = clip
        self.name = clip.name + "_mirror"
        self.duration = clip.duration
        self.channels = clip.channels
        self.rest = clip.rest
        self.parent = clip.parent
        self.models = clip.models
        self.truncated = clip.truncated
        self.linked_curves = clip.linked_curves
        self.curve_nodes_used = clip.curve_nodes_used

    @staticmethod
    def swap(name):
        if "Left" in name:
            return name.replace("Left", "Right")
        if "Right" in name:
            return name.replace("Right", "Left")
        return name

    def pose_at(self, t):
        wt, wq = self.src.pose_at(t)
        pos = {}
        quat = {}
        for name in wt:
            p = wt[name]
            q = wq[name]
            n = self.swap(name)
            pos[n] = np.array([-p[0], p[1], p[2]])
            # mirror a rotation across x=0: (w, x, -y, -z)
            quat[n] = np.array([q[0], -q[1], -q[2], q[3]])
        return pos, quat


def motion_meta(clip):
    """Striking hand, contact time, guard start, trim end."""
    n = max(2, int(clip.duration * 60) + 1)
    ts = np.linspace(0, clip.duration, n)
    hands = {"L": [], "R": []}
    hips = []
    for t in ts:
        wt, _ = clip.pose_at(float(t))
        hips.append(wt["mixamorig:Hips"].copy())
        for s, side in (("L", "Left"), ("R", "Right")):
            hands[s].append(wt["mixamorig:%sHand" % side].copy() - wt["mixamorig:Hips"])
    hips = np.array(hips)
    best = None
    for s in "LR":
        h = np.array(hands[s])
        v = np.linalg.norm(np.diff(h, axis=0), axis=1) * 60
        score = float(v.max())
        if best is None or score > best[1]:
            best = (s, score)
    hand = best[0]
    h = np.array(hands[hand])
    # contact = furthest forward the striking glove gets (in the first 1.4s)
    window = ts <= min(clip.duration, 1.4)
    idx = int(np.where(window)[0][np.argmax(h[window, 2])])
    contact = float(ts[idx])
    start = max(0.0, round(contact - 0.36, 3))
    end = round(min(clip.duration, contact + 0.72), 3)
    return {"hand": hand, "contact": round(contact, 3), "start": start, "end": end,
            "hipLow": float(hips[:, 1].min())}


def main():
    src_dir = sys.argv[1] if len(sys.argv) > 1 else "/workspace/attachments/2026-12-05"
    root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    skeleton = target_rest(os.path.join(root, "models", "boxer.glb"))
    out = []
    for path in sorted(glob.glob(os.path.join(src_dir, "*.fbx"))):
        base = os.path.basename(path)
        stem = base.split("-")[0] if base.startswith(("Boxing-", "Punching")) else base.split("-")[0].strip()
        key = stem if stem in ROLES else base.split("-")[0].strip()
        role = ROLES.get(key) or ROLES.get(base.split("-")[0].strip())
        print("%-42s -> %s" % (base[:42], role))
        if not role:
            continue
        clip = Clip(path)
        meta = motion_meta(clip)
        if role == "knockdown":
            # only the fall and the time on the canvas; the built-in get-up is
            # left out so the loser stays down until the result screen
            meta["hand"] = None
            meta["contact"] = 1.2
            meta["start"] = 0.0
            meta["end"] = 2.6
        data = bake(clip, skeleton)
        data.update({"role": role, "source": base, "hand": meta["hand"],
                     "contact": meta["contact"], "start": meta["start"], "end": meta["end"]})
        if role == "knockdown":
            data["duration"] = 2.6
            keep = [i for i, t in enumerate(data["times"]) if t <= 2.6]
            data["times"] = data["times"][:len(keep)]
            data["bones"] = {k: v[:len(keep)] for k, v in data["bones"].items()}
            data["hips"] = data["hips"][:len(keep)]
        out.append(data)
        mname = MIRROR_OF.get(role)
        if mname:
            mdata = bake(MirroredClip(clip), skeleton)
            mdata.update({"role": mname, "source": base + " (mirrored)", "hand": "R",
                          "contact": meta["contact"], "start": meta["start"], "end": meta["end"]})
            out.append(mdata)
    # keep the bundle small: 3 decimals is plenty at 30 fps, and a bone that
    # barely moves in a clip is left to the analytic stance instead of being
    # written out frame by frame
    for c in out:
        bones = {}
        for name, qs in c["bones"].items():
            base = np.array(qs[0], dtype=float)
            dev = 0.0
            for q in qs:
                d = abs(float(np.dot(base, q)))
                dev = max(dev, 2 * np.degrees(np.arccos(min(1.0, d))))
            if dev < 1.5:
                continue
            bones[name] = [[round(float(x), 3) for x in q] for q in qs]
        c["bones"] = bones
    payload = {"fps": 30, "clips": out}
    dest = os.path.join(root, "models", "clips.json")
    with open(dest, "w") as f:
        json.dump(payload, f, separators=(",", ":"))
    print("wrote %s (%.0f KB, %d clips)" % (dest, os.path.getsize(dest) / 1024, len(out)))
    for c in out:
        print("  %-12s %5.2fs  hand %s  contact %.2f  start %.2f end %.2f"
              % (c["role"], c["duration"], c["hand"], c["contact"], c["start"], c["end"]))


if __name__ == "__main__":
    main()
