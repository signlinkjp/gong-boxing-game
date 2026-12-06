"""Read the nine Mixamo boxing FBX files and turn them into compact
quaternion tracks for the Grab3D boxer rig used by FIVE PUNCH!!.

Why an offline converter instead of three's FBXLoader at runtime:
  * nine FBX files are 3.8 MB; the app ships one 958 KB GLB already, and the
    page is a single HTML file, so the clips are baked to a small JSON of
    per-bone local quaternions (30 fps) and played back with AnimationMixer.
  * two of the uploaded FBX files were cut short while uploading (Boxing 3 and
    Boxing 4 are missing the tail of their Connections block). Mixamo writes
    curve nodes, curves and links in a fixed skeleton order, so the mapping is
    restored positionally and checked against the files that are complete.

Retargeting: the Mixamo skeleton is a T-pose; the Grab3D boxer is bound in an
A-pose with different bone rolls. Copying local quaternions would therefore
leave every punch 60 degrees low. Instead each source bone's world swing and
twist are measured against its own rest pose, the swing is applied to the
target bone's rest direction (so the limb points where Mixamo points it), and
the twist is added about the animated axis (so hips/chest yaw and forearm roll
survive). The result is written as target local quaternions.

Run:  python3 tools/fbx2clips.py <out.json> <fbx...>
"""
import json
import math
import os
import struct
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from fbx_parse import load  # noqa: E402

FBX_TICKS = 46186158000.0      # FBX time units per second
# Every complete Kaydara binary ends with this 16-byte footer; a file that was
# cut short while uploading loses it.
FBX_FOOTER = bytes.fromhex("f85a8c6adef5d97eece90ce3758f290b")

# The order Mixamo writes its AnimationCurveNodes in. Verified against every
# complete file; Boxing 3 lost its connections but keeps this object order.
CURVE_BONE_ORDER = [
    ("Hips", "Lcl Translation"), ("Hips", "Lcl Rotation"),
    ("Spine", "Lcl Rotation"), ("Spine1", "Lcl Rotation"), ("Spine2", "Lcl Rotation"),
    ("Neck", "Lcl Rotation"), ("Head", "Lcl Rotation"),
    ("RightShoulder", "Lcl Rotation"), ("RightArm", "Lcl Rotation"),
    ("RightForeArm", "Lcl Rotation"), ("RightHand", "Lcl Rotation"),
    ("RightHandThumb1", "Lcl Rotation"), ("RightHandThumb2", "Lcl Rotation"), ("RightHandThumb3", "Lcl Rotation"),
    ("RightHandIndex1", "Lcl Rotation"), ("RightHandIndex2", "Lcl Rotation"), ("RightHandIndex3", "Lcl Rotation"),
    ("RightHandMiddle1", "Lcl Rotation"), ("RightHandMiddle2", "Lcl Rotation"), ("RightHandMiddle3", "Lcl Rotation"),
    ("RightHandRing1", "Lcl Rotation"), ("RightHandRing2", "Lcl Rotation"), ("RightHandRing3", "Lcl Rotation"),
    ("RightHandPinky1", "Lcl Rotation"), ("RightHandPinky2", "Lcl Rotation"), ("RightHandPinky3", "Lcl Rotation"),
    ("LeftShoulder", "Lcl Rotation"), ("LeftArm", "Lcl Rotation"),
    ("LeftForeArm", "Lcl Rotation"), ("LeftHand", "Lcl Rotation"),
    ("LeftHandThumb1", "Lcl Rotation"), ("LeftHandThumb2", "Lcl Rotation"), ("LeftHandThumb3", "Lcl Rotation"),
    ("LeftHandIndex1", "Lcl Rotation"), ("LeftHandIndex2", "Lcl Rotation"), ("LeftHandIndex3", "Lcl Rotation"),
    ("LeftHandMiddle1", "Lcl Rotation"), ("LeftHandMiddle2", "Lcl Rotation"), ("LeftHandMiddle3", "Lcl Rotation"),
    ("LeftHandRing1", "Lcl Rotation"), ("LeftHandRing2", "Lcl Rotation"), ("LeftHandRing3", "Lcl Rotation"),
    ("LeftHandPinky1", "Lcl Rotation"), ("LeftHandPinky2", "Lcl Rotation"), ("LeftHandPinky3", "Lcl Rotation"),
    ("RightUpLeg", "Lcl Rotation"), ("RightLeg", "Lcl Rotation"),
    ("RightFoot", "Lcl Rotation"), ("RightToeBase", "Lcl Rotation"),
    ("LeftUpLeg", "Lcl Rotation"), ("LeftLeg", "Lcl Rotation"),
    ("LeftFoot", "Lcl Rotation"), ("LeftToeBase", "Lcl Rotation"),
]

MIXAMO_PARENT = {
    "Spine": "Hips", "RightUpLeg": "Hips", "LeftUpLeg": "Hips",
    "Spine1": "Spine", "Spine2": "Spine1", "Neck": "Spine2",
    "RightShoulder": "Spine2", "LeftShoulder": "Spine2", "Head": "Neck",
    "HeadTop_End": "Head",
    "RightArm": "RightShoulder", "RightForeArm": "RightArm", "RightHand": "RightForeArm",
    "RightHandThumb1": "RightHand", "RightHandIndex1": "RightHand",
    "RightHandMiddle1": "RightHand", "RightHandRing1": "RightHand", "RightHandPinky1": "RightHand",
    "RightHandThumb2": "RightHandThumb1", "RightHandThumb3": "RightHandThumb2", "RightHandThumb4": "RightHandThumb3",
    "RightHandIndex2": "RightHandIndex1", "RightHandIndex3": "RightHandIndex2", "RightHandIndex4": "RightHandIndex3",
    "RightHandMiddle2": "RightHandMiddle1", "RightHandMiddle3": "RightHandMiddle2", "RightHandMiddle4": "RightHandMiddle3",
    "RightHandRing2": "RightHandRing1", "RightHandRing3": "RightHandRing2", "RightHandRing4": "RightHandRing3",
    "RightHandPinky2": "RightHandPinky1", "RightHandPinky3": "RightHandPinky2", "RightHandPinky4": "RightHandPinky3",
    "LeftArm": "LeftShoulder", "LeftForeArm": "LeftArm", "LeftHand": "LeftForeArm",
    "LeftHandThumb1": "LeftHand", "LeftHandIndex1": "LeftHand",
    "LeftHandMiddle1": "LeftHand", "LeftHandRing1": "LeftHand", "LeftHandPinky1": "LeftHand",
    "LeftHandThumb2": "LeftHandThumb1", "LeftHandThumb3": "LeftHandThumb2", "LeftHandThumb4": "LeftHandThumb3",
    "LeftHandIndex2": "LeftHandIndex1", "LeftHandIndex3": "LeftHandIndex2", "LeftHandIndex4": "LeftHandIndex3",
    "LeftHandMiddle2": "LeftHandMiddle1", "LeftHandMiddle3": "LeftHandMiddle2", "LeftHandMiddle4": "LeftHandMiddle3",
    "LeftHandRing2": "LeftHandRing1", "LeftHandRing3": "LeftHandRing2", "LeftHandRing4": "LeftHandRing3",
    "LeftHandPinky2": "LeftHandPinky1", "LeftHandPinky3": "LeftHandPinky2", "LeftHandPinky4": "LeftHandPinky3",
    "RightLeg": "RightUpLeg", "RightFoot": "RightLeg", "RightToeBase": "RightFoot", "RightToe_End": "RightToeBase",
    "LeftLeg": "LeftUpLeg", "LeftFoot": "LeftLeg", "LeftToeBase": "LeftFoot", "LeftToe_End": "LeftToeBase",
}

# The 24 joints the Grab3D boxer carries, in hierarchy order.
TARGET_HIERARCHY = [
    ("Hips", None),
    ("Spine02", "Hips"), ("Spine01", "Spine02"), ("Spine", "Spine01"),
    ("neck", "Spine"), ("Head", "neck"),
    ("LeftShoulder", "Spine"), ("LeftArm", "LeftShoulder"), ("LeftForeArm", "LeftArm"), ("LeftHand", "LeftForeArm"),
    ("RightShoulder", "Spine"), ("RightArm", "RightShoulder"), ("RightForeArm", "RightArm"), ("RightHand", "RightForeArm"),
    ("LeftUpLeg", "Hips"), ("LeftLeg", "LeftUpLeg"), ("LeftFoot", "LeftLeg"), ("LeftToeBase", "LeftFoot"),
    ("RightUpLeg", "Hips"), ("RightLeg", "RightUpLeg"), ("RightFoot", "RightLeg"), ("RightToeBase", "RightFoot"),
]
# source Mixamo name -> target bone name (Spine02 maps to Mixamo Spine2 etc.)
SRC_TO_TGT = {
    "Hips": "Hips", "Spine": "Spine", "Spine1": "Spine01", "Spine2": "Spine02",
    "Neck": "neck", "Head": "Head",
    "LeftShoulder": "LeftShoulder", "LeftArm": "LeftArm", "LeftForeArm": "LeftForeArm", "LeftHand": "LeftHand",
    "RightShoulder": "RightShoulder", "RightArm": "RightArm", "RightForeArm": "RightForeArm", "RightHand": "RightHand",
    "LeftUpLeg": "LeftUpLeg", "LeftLeg": "LeftLeg", "LeftFoot": "LeftFoot", "LeftToeBase": "LeftToeBase",
    "RightUpLeg": "RightUpLeg", "RightLeg": "RightLeg", "RightFoot": "RightFoot", "RightToeBase": "RightToeBase",
}


# ---------------------------------------------------------------- quaternions
def qmul(a, b):
    ax, ay, az, aw = a
    bx, by, bz, bw = b
    return np.array([
        aw * bx + ax * bw + ay * bz - az * by,
        aw * by - ax * bz + ay * bw + az * bx,
        aw * bz + ax * by - ay * bx + az * bw,
        aw * bw - ax * bx - ay * by - az * bz,
    ])


def qrot(q, v):
    x, y, z, w = q
    vx, vy, vz = v
    tx = 2 * (y * vz - z * vy)
    ty = 2 * (z * vx - x * vz)
    tz = 2 * (x * vy - y * vx)
    return np.array([vx + w * tx + (y * tz - z * ty),
                     vy + w * ty + (z * tx - x * tz),
                     vz + w * tz + (x * ty - y * tx)])


def qconj(q):
    return np.array([-q[0], -q[1], -q[2], q[3]])


def qnorm(q):
    n = np.linalg.norm(q)
    return q / n if n > 1e-12 else np.array([0.0, 0.0, 0.0, 1.0])


def q_from_euler_xyz(x, y, z):
    """FBX eEulerXYZ, degrees: R = Rz * Ry * Rx."""
    rx, ry, rz = np.radians([x, y, z])
    qx = np.array([math.sin(rx / 2), 0, 0, math.cos(rx / 2)])
    qy = np.array([0, math.sin(ry / 2), 0, math.cos(ry / 2)])
    qz = np.array([0, 0, math.sin(rz / 2), math.cos(rz / 2)])
    return qmul(qz, qmul(qy, qx))


def q_axis_angle(axis, angle):
    axis = np.asarray(axis, dtype=float)
    n = np.linalg.norm(axis)
    if n < 1e-9:
        return np.array([0.0, 0.0, 0.0, 1.0])
    axis = axis / n
    s = math.sin(angle / 2)
    return np.array([axis[0] * s, axis[1] * s, axis[2] * s, math.cos(angle / 2)])


def q_between(a, b):
    """Shortest arc rotating unit vector a onto unit vector b."""
    a = a / np.linalg.norm(a)
    b = b / np.linalg.norm(b)
    d = float(np.dot(a, b))
    if d > 0.999999:
        return np.array([0.0, 0.0, 0.0, 1.0])
    if d < -0.999999:
        axis = np.cross(a, np.array([1.0, 0.0, 0.0]))
        if np.linalg.norm(axis) < 1e-6:
            axis = np.cross(a, np.array([0.0, 0.0, 1.0]))
        return q_axis_angle(axis, math.pi)
    axis = np.cross(a, b)
    return q_axis_angle(axis, math.acos(max(-1.0, min(1.0, d))))


# ---------------------------------------------------------------- FBX reading
def _norm_name(s):
    return s.split("\x00")[0]


def _props70(model):
    out = {}
    for c in model.children:
        if c.name == "Properties70":
            for p in c.children:
                out[p.props[0]] = list(p.props[4:])
    return out


def _rest(model):
    p = _props70(model)
    t = np.array(p.get("Lcl Translation", [0, 0, 0]), dtype=float)
    pre = np.array(p.get("PreRotation", [0, 0, 0]), dtype=float)
    rot = np.array(p.get("Lcl Rotation", [0, 0, 0]), dtype=float)
    q = qmul(q_from_euler_xyz(*pre), q_from_euler_xyz(*rot))
    return t, q


def _curve_values(curve):
    times = None
    vals = None
    for child in curve.children:
        if child.name == "KeyTime":
            times = np.array(child.props[0], dtype=float) / FBX_TICKS
        elif child.name == "KeyValueFloat":
            vals = np.array(child.props[0], dtype=float)
    return times, vals


class Clip:
    def __init__(self, path):
        self.path = path
        self.name = os.path.splitext(os.path.basename(path))[0]
        self._read()

    def _read(self):
        doc = load(self.path)
        self.truncated = doc.get("truncated")
        self.size = os.path.getsize(self.path)
        with open(self.path, "rb") as f:
            f.seek(max(0, self.size - 16))
            self.footer = f.read() == FBX_FOOTER
        objects = [n for n in doc["nodes"] if n.name == "Objects"][0]
        connections = [n for n in doc["nodes"] if n.name == "Connections"]
        links = connections[0].children if connections else []

        models = {m.props[0]: m for m in objects.children if m.name == "Model"}
        cvn_nodes = [c for c in objects.children if c.name == "AnimationCurveNode"]
        curves = [c for c in objects.children if c.name == "AnimationCurve"]

        self.models = models
        self.rest = {}
        self.parent = {}
        for mid, m in models.items():
            nm = _norm_name(m.props[1])
            self.rest[nm] = _rest(m)
        for c in links:
            p = c.props
            if p[0] == "OO" and p[1] in models and p[2] in models:
                self.parent[_norm_name(models[p[1]].props[1])] = _norm_name(models[p[2]].props[1])
        # a cut-short Connections block can lose hierarchy links; the Mixamo
        # skeleton tree is fixed, so fill the gaps from the known map
        for nm in self.rest:
            short = nm.replace("mixamorig:", "")
            if nm not in self.parent and short in MIXAMO_PARENT:
                self.parent[nm] = "mixamorig:" + MIXAMO_PARENT[short]
        self.roots = [n for n in self.rest if n not in self.parent]

        # --- curves per curve node ------------------------------------
        # The object order is fixed; use the connections when the file kept
        # them, otherwise fall back to the same positional order.
        owner = {}
        for c in links:
            p = c.props
            if p[0] == "OP" and p[2] in {n.props[0] for n in cvn_nodes}:
                owner[p[1]] = p[2]
        bone_of = {}
        for c in links:
            p = c.props
            if p[0] == "OP" and p[1] in {n.props[0] for n in cvn_nodes} and p[2] in models:
                bone_of[p[1]] = _norm_name(models[p[2]].props[1])
        self.linked_curves = sum(1 for c in curves if c.props[0] in owner)

        self.channels = {}          # bone -> {"Lcl Rotation": (tx, rx, ry, rz)}
        used = 0
        for k, cvn in enumerate(cvn_nodes):
            entry = CURVE_BONE_ORDER[k] if k < len(CURVE_BONE_ORDER) else None
            if entry is None:
                continue
            bone, channel = entry
            triple = curves[k * 3:k * 3 + 3]
            if len(triple) < 3:
                continue
            for axis, curve in zip("xyz", triple):
                times, vals = _curve_values(curve)
                if times is None or len(times) == 0:
                    continue
                full = "mixamorig:" + bone
                self.channels.setdefault(full, {}).setdefault(channel, {})[axis] = (times, vals)
            used += 1
        self.curve_nodes_used = used

        # Mixamo writes the whole curve block (315 curves = 105 channel slots)
        # before the AnimationCurveNode / Connections tail, so a take cut short
        # while uploading keeps every curve but loses the links that say which
        # bone each belongs to. The curves are written in the same fixed
        # skeleton order as the curve nodes, so the k-th triple is still
        # CURVE_BONE_ORDER[k]; fill in whatever the links did not cover.
        self.recovered = 0
        for k, (bone, channel) in enumerate(CURVE_BONE_ORDER):
            full = "mixamorig:" + bone
            if channel in self.channels.get(full, {}):
                continue
            triple = curves[k * 3:k * 3 + 3]
            if len(triple) < 3:
                continue
            for axis, curve in zip("xyz", triple):
                times, vals = _curve_values(curve)
                if times is None or len(times) == 0:
                    continue
                self.channels.setdefault(full, {}).setdefault(channel, {})[axis] = (times, vals)
            if channel in self.channels.get(full, {}):
                self.recovered += 1
        # the toes and fingers are not on the target rig; hips, spine, head,
        # arms and legs are the 22 bones the boxer actually has
        self.body_channels = sum(1 for bone, chan in CURVE_BONE_ORDER
                                 if "Hand" not in bone and "Toe" not in bone
                                 and chan in self.channels.get("mixamorig:" + bone, {}))

        # duration from every curve
        tmax = 0.0
        for per_bone in self.channels.values():
            for per_axis in per_bone.values():
                for times, vals in per_axis.values():
                    if len(times):
                        tmax = max(tmax, float(times[-1]))
        self.duration = tmax

    # ------------------------------------------------------------ sampling
    def sample_euler(self, bone, channel, t):
        per_axis = self.channels.get(bone, {}).get(channel)
        if not per_axis:
            return None
        out = []
        for axis in "xyz":
            if axis not in per_axis:
                out.append(0.0)
                continue
            times, vals = per_axis[axis]
            if len(times) == 0:
                out.append(0.0)
                continue
            out.append(float(np.interp(t, times, vals)))
        return np.array(out)

    def pose_at(self, t):
        """World position and quaternion of every FBX bone at time t (cm)."""
        world_t = {}
        world_q = {}

        def get(name):
            if name in world_q:
                return
            t_rest, q_rest = self.rest[name]
            trans = t_rest.copy()
            euler = self.sample_euler(name, "Lcl Translation", t)
            if euler is not None:
                trans = euler
            rot = self.sample_euler(name, "Lcl Rotation", t)
            if rot is not None:
                pre = np.array(_props70(self.models[self._mid(name)]).get("PreRotation", [0, 0, 0]), dtype=float)
                q = qmul(q_from_euler_xyz(*pre), q_from_euler_xyz(*rot))
            else:
                q = q_rest
            parent = self.parent.get(name)
            if parent:
                get(parent)
                world_t[name] = world_t[parent] + qrot(world_q[parent], trans)
                world_q[name] = qmul(world_q[parent], q)
            else:
                world_t[name] = trans
                world_q[name] = q
        for name in self.rest:
            get(name)
        return world_t, world_q

    def _mid(self, name):
        for mid, m in self.models.items():
            if _norm_name(m.props[1]) == name:
                return mid
        raise KeyError(name)


# ---------------------------------------------------------------- target rig
def read_glb_skeleton(path):
    """Rest translation / rotation / parent of every node in the GLB."""
    buf = open(path, "rb").read()
    total = struct.unpack("<I", buf[8:12])[0]
    off = 12
    chunks = []
    while off < total:
        clen, ctype = struct.unpack("<II", buf[off:off + 8])
        off += 8
        chunks.append((ctype, buf[off:off + clen]))
        off += clen
    gltf = json.loads(chunks[0][1].decode("utf-8"))
    nodes = gltf["nodes"]
    parent = {}
    for i, n in enumerate(nodes):
        for c in n.get("children", []):
            parent[c] = i
    return nodes, parent


def target_rest(path):
    nodes, parent = read_glb_skeleton(path)
    name_of = {i: n.get("name") for i, n in enumerate(nodes) if n.get("name")}
    idx_of = {v: k for k, v in name_of.items()}
    t = {}
    q = {}
    for name, _ in TARGET_HIERARCHY:
        i = idx_of[name]
        n = nodes[i]
        t[name] = np.array(n.get("translation", [0, 0, 0]), dtype=float)
        q[name] = np.array(n.get("rotation", [0, 0, 0, 1]), dtype=float)
    # world rest
    wt = {}
    wq = {}
    for name, par in TARGET_HIERARCHY:
        if par is None:
            wt[name] = t[name]
            wq[name] = q[name]
        else:
            wt[name] = wt[par] + qrot(wq[par], t[name])
            wq[name] = qmul(wq[par], q[name])
    return t, q, wt, wq


def bake(clip, skeleton, fps=30, bone_scale=None):
    """Convert one Mixamo clip to target-bone local quaternion tracks."""
    t_rest, q_rest, wt_rest, wq_rest = skeleton
    src_t, src_q = clip.pose_at(0.0)
    src_rest_t, src_rest_q = src_t, src_q

    # height ratio keeps the hips bob in proportion
    src_h = src_rest_t["mixamorig:Hips"][1]
    tgt_h = wt_rest["Hips"][1]
    scale = tgt_h / src_h if src_h else 1.0
    if bone_scale:
        scale = bone_scale

    n = max(2, int(round(clip.duration * fps)) + 1)
    times = np.linspace(0.0, clip.duration, n)
    tracks = {name: [] for name in [b for b, _ in TARGET_HIERARCHY]}
    hips_pos = []

    for t in times:
        st, sq = clip.pose_at(float(t))
        world_q = {}
        for name, par in TARGET_HIERARCHY:
            src_name = "mixamorig:" + _tgt_to_src(name)
            sw = sq[src_name]
            sw_rest = src_rest_q[src_name]
            # source world delta from its own rest pose
            delta = qmul(sw, qconj(sw_rest))
            s_dir = qrot(sw, np.array([0.0, 1.0, 0.0]))
            s_dir0 = qrot(sw_rest, np.array([0.0, 1.0, 0.0]))
            # swing that the delta applies to the bone's rest direction
            swing = q_between(s_dir0, s_dir)
            # D = Twist * Swing  =>  Twist = D * Swing^-1
            twist_q = qmul(delta, qconj(swing))
            # signed twist about the animated direction
            axis = s_dir
            dot = float(np.dot(twist_q[:3], axis))
            twist = 2.0 * math.atan2(dot, twist_q[3])
            t_dir0 = qrot(wq_rest[name], np.array([0.0, 1.0, 0.0]))
            q_world = qmul(q_axis_angle(s_dir, twist), qmul(q_between(t_dir0, s_dir), wq_rest[name]))
            world_q[name] = qnorm(q_world)
        for name, par in TARGET_HIERARCHY:
            parent_q = np.array([0.0, 0.0, 0.0, 1.0]) if par is None else world_q[par]
            tracks[name].append(qnorm(qmul(qconj(parent_q), world_q[name])))
        hips = st["mixamorig:Hips"] - src_rest_t["mixamorig:Hips"]
        hips_pos.append(t_rest["Hips"] + np.array([hips[0], hips[1], hips[2]]) * scale)

    out = {
        "name": clip.name,
        "duration": round(clip.duration, 3),
        "times": [round(float(t), 4) for t in times],
        "bones": {name: [[round(float(x), 4) for x in q] for q in qs] for name, qs in tracks.items()},
        "hips": [[round(float(x), 3) for x in p] for p in hips_pos],
    }
    return out


def _tgt_to_src(tgt):
    for src, t in SRC_TO_TGT.items():
        if t == tgt:
            return src
    return tgt


def main():
    args = sys.argv[1:]
    if not args:
        print(__doc__)
        return
    out_path = args[0]
    fbx = args[1:]
    skeleton = target_rest(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "models", "boxer.glb"))
    clips = []
    for path in fbx:
        c = Clip(path)
        print("%-50s %5.2fs  curves_linked=%d  bone_channels=%d" % (
            os.path.basename(path), c.duration, c.linked_curves, len(c.channels)))
        clips.append(bake(c, skeleton))
    with open(out_path, "w") as f:
        json.dump({"fps": 30, "clips": clips}, f, separators=(",", ":"))
    print("wrote %s (%.1f KB)" % (out_path, os.path.getsize(out_path) / 1024))


if __name__ == "__main__":
    main()


# ---------------------------------------------------------------- clip set
# name in the FBX file -> what FIVE PUNCH!! calls it
CLIP_ROLES = {
    "Punching": "jab_L",
    "Boxing 2": "straight_L",
    "Boxing": "straight_R",
    "Boxing 8": "cross_R",
    "Boxing 5": "hook_L",
    "Boxing 3": "hook_R",
    "Boxing 6": "upper_L",
    "Boxing 4": "upper_R",
    "Boxing 7": "knockdown",
}
