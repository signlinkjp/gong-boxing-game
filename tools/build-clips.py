"""Build models/clips.json for FIVE PUNCH!! from the Mixamo FBX takes.

    python3 tools/build-clips.py /path/to/attachments/2026-12-05[:dir...]

Each clip is retargeted to the Grab3D boxer (see fbx2clips.py), given the
guard/contact timing the game needs, and written as 30 fps quaternion tracks.
A mirrored copy of the quick jab covers the right hand.

Several folders can be given, separated by ":", because the takes arrived in
batches: 2026-12-05 has the nine punches plus KO and victory, 2026-12-06 the
idle/guard/slip set and 2026-12-07 the lead jab, the hit reactions and the
livershot fall. Only the takes named in ROLES are baked; everything else in
those folders (sword takes, duplicate skin exports) is skipped.
"""
import glob
import json
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from fbx2clips import Clip, bake, target_rest, qmul, qconj, qrot  # noqa: E402

ROLES = {
    # attacks: one take per hand, except the jab, whose right side is mirrored
    # at runtime and the 1-2 special, which throws both hands itself
    "Lead Jab": "jab_L",
    "Boxing 2": "straight_L",
    "Boxing 8": "straight_R",
    "Boxing 5": "hook_L",
    "Boxing 3": "hook_R",
    "Boxing 6": "upper_L",
    "Boxing 4": "upper_R",
    "Boxing": "special_LR",
    # the defender: a set guard, a slip, and four reactions graded by where the
    # punch lands and how hard (head light / head hard / face uppercut / body)
    "Right Block": "block",
    "Dodging": "dodge",
    "Head Hit": "hit_head",
    "Head Hit 2": "hit_head_hard",
    "Receive Uppercut To The Face": "hit_face",
    "Receive Stomach Uppercut 2": "hit_body",
    # the result screen
    "Knocked Out": "knockdown",
    "Victory": "victory",
    "Victory Idle": "victory_idle",
}
MIRROR_OF = {}  # jab_R is mirrored at runtime by boxer.js

# The game shows the fall for about two seconds and the celebration for two,
# so each take is cut to the part that reads on screen. `root` keeps only a
# fraction of the take's horizontal travel: Mixamo walks the knocked-out man
# 1.2 m across the floor, which would leave the ring before the count.
TRIM = {
    "knockdown": {"start": 0.95, "end": 2.72, "contact": 1.20, "root": 0.35, "rate": 1.35},
    "victory": {"start": 0.80, "end": 2.75, "contact": 1.20, "root": 1.00},
    "victory_idle": {"start": 0.00, "end": 1.80, "contact": 0.45, "root": 1.00},
    # The defender's takes: `contact` is where the take itself reads (head
    # thrown back, guard set, slip at its deepest) so the choreography can line
    # that beat up with the glove's arrival. Each is cut to that beat plus the
    # recovery; the tails of the source takes turn the man around, which the
    # arena does not want.
    "hit_head": {"start": 0.00, "end": 0.86, "contact": 0.15, "root": 1.00},
    "hit_head_hard": {"start": 0.00, "end": 1.15, "contact": 0.18, "root": 1.00},
    "hit_face": {"start": 0.00, "end": 1.10, "contact": 0.12, "root": 1.00},
    "hit_body": {"start": 0.00, "end": 1.28, "contact": 0.22, "root": 1.00},
    "block": {"start": 0.00, "end": 0.92, "contact": 0.50, "root": 1.00},
    # Mixamo slips half a metre out of its own frame and back; the arena has
    # 1.8 m between the men, so only the lean and a step's worth of it remain
    "dodge": {"start": 0.00, "end": 0.88, "contact": 0.45, "root": 0.30},
}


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


def resample(data, start, end, fps=30):
    """Cut a baked clip to [start, end] and re-base its time to zero."""
    times = np.array(data["times"], dtype=float)
    n = max(2, int(round((end - start) * fps)) + 1)
    out_t = np.linspace(start, end, n)
    bones = {}
    for name, qs in data["bones"].items():
        q = np.array(qs, dtype=float)
        res = np.stack([np.interp(out_t, times, q[:, i]) for i in range(4)], axis=1)
        res /= np.linalg.norm(res, axis=1, keepdims=True)
        bones[name] = res.tolist()
    hips = np.array(data["hips"], dtype=float)
    out_h = np.stack([np.interp(out_t, times, hips[:, i]) for i in range(3)], axis=1)
    data = dict(data)
    data["times"] = [round(float(t - start), 4) for t in out_t]
    data["bones"] = bones
    data["hips"] = out_h.tolist()
    data["duration"] = round(float(end - start), 3)
    data["sourceStart"] = round(float(start), 3)
    return data


def limit_root(data, keep):
    """Keep only `keep` of the hips' horizontal travel (the vertical drop is
    what makes the fall read; the sideways walk is Mixamo's root motion)."""
    hips = np.array(data["hips"], dtype=float)
    base = hips[0].copy()
    hips[:, 0] = base[0] + (hips[:, 0] - base[0]) * keep
    hips[:, 2] = base[2] + (hips[:, 2] - base[2]) * keep
    data["hips"] = hips.tolist()
    return data


def main():
    src_dirs = (sys.argv[1] if len(sys.argv) > 1 else "/workspace/attachments/2026-12-05").split(":")
    root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    dest = os.path.join(root, "models", "clips.json")
    only = sys.argv[2] if len(sys.argv) > 2 else None
    if only:
        dest = only
    skeleton = target_rest(os.path.join(root, "models", "boxer.glb"))
    files = []
    for d in src_dirs:
        files.extend(sorted(glob.glob(os.path.join(d, "*.fbx"))))
    out = []
    for path in files:
        base = os.path.basename(path)
        key = base.split("-")[0].strip()
        role = ROLES.get(key)
        print("%-42s -> %s" % (base[:42], role))
        if not role:
            continue
        clip = Clip(path)
        meta = motion_meta(clip)
        data = bake(clip, skeleton)
        trim = TRIM.get(role)
        if trim:
            data = resample(data, trim["start"], min(trim["end"], clip.duration))
            data = limit_root(data, trim["root"])
            meta.update({"hand": None, "contact": trim["contact"],
                         "start": 0.0, "end": data["duration"]})
            data["rate"] = trim.get("rate", 1.0)
        data.update({"role": role, "source": base, "hand": meta["hand"],
                     "contact": meta["contact"], "start": meta["start"], "end": meta["end"]})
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
    with open(dest, "w") as f:
        json.dump(payload, f, separators=(",", ":"))
    print("wrote %s (%.0f KB, %d clips)" % (dest, os.path.getsize(dest) / 1024, len(out)))
    for c in out:
        print("  %-12s %5.2fs  hand %s  contact %.2f  start %.2f end %.2f"
              % (c["role"], c["duration"], c["hand"], c["contact"], c["start"], c["end"]))


if __name__ == "__main__":
    main()
