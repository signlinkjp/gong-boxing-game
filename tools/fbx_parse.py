"""Minimal binary FBX (Kaydara FBX Binary) reader.

Only what the animation conversion needs: the node tree with typed
properties (including zlib-compressed arrays), so the module can pull out
Model nodes, AnimationCurveNodes, AnimationCurves and the OO/OP
connections between them.

Mixamo exports version 7400 / 7500 files; both are supported.
"""
import struct
import zlib


class FBXNode:
    __slots__ = ("name", "props", "children")

    def __init__(self, name, props, children):
        self.name = name
        self.props = props
        self.children = children

    def find(self, name):
        return [c for c in self.children if c.name == name]

    def first(self, name):
        for c in self.children:
            if c.name == name:
                return c
        return None

    def __repr__(self):
        return "<FBXNode %s props=%r children=%d>" % (self.name, self.props[:3], len(self.children))


def _read_prop(buf, pos):
    t = buf[pos:pos + 1]
    pos += 1
    if t == b"Y":
        return struct.unpack_from("<h", buf, pos)[0], pos + 2
    if t == b"C":
        return buf[pos:pos + 1] == b"\x01", pos + 1
    if t == b"I":
        return struct.unpack_from("<i", buf, pos)[0], pos + 4
    if t == b"F":
        return struct.unpack_from("<f", buf, pos)[0], pos + 4
    if t == b"D":
        return struct.unpack_from("<d", buf, pos)[0], pos + 8
    if t == b"L":
        return struct.unpack_from("<q", buf, pos)[0], pos + 8
    if t in b"fdlib":
        n, enc, clen = struct.unpack_from("<III", buf, pos)
        pos += 12
        raw = buf[pos:pos + clen]
        pos += clen
        if enc == 1:
            raw = zlib.decompress(raw)
        fmt = {"f": "<f", "d": "<d", "l": "<q", "i": "<i", "b": "<b"}[t.decode()]
        return list(struct.unpack_from("<%d%s" % (n, fmt[1]), raw)), pos
    if t == b"S":
        n = struct.unpack_from("<I", buf, pos)[0]
        pos += 4
        s = buf[pos:pos + n]
        return s.decode("utf-8", "replace"), pos + n
    if t == b"R":
        n = struct.unpack_from("<I", buf, pos)[0]
        pos += 4
        return bytes(buf[pos:pos + n]), pos + n
    raise ValueError("unknown property type %r at %d" % (t, pos - 1))


def _read_node(buf, pos, wide):
    if wide:
        end, nprops, plen = struct.unpack_from("<QQQ", buf, pos)
        pos += 24
        name_len = buf[pos]
        pos += 1
    else:
        end, nprops, plen = struct.unpack_from("<III", buf, pos)
        pos += 12
        name_len = buf[pos]
        pos += 1
    if end == 0:
        return None, 0
    name = buf[pos:pos + name_len].decode("ascii", "replace")
    pos += name_len
    props = []
    for _ in range(nprops):
        v, pos = _read_prop(buf, pos)
        props.append(v)
    children = []
    while pos < end:
        try:
            child, npos = _read_node(buf, pos, wide)
        except (struct.error, ValueError):
            # cut-short file: keep the children read so far
            pos = len(buf)
            break
        if child is None:
            pos = npos
            break
        children.append(child)
        pos = npos
    return FBXNode(name, props, children), end


def load(path):
    buf = open(path, "rb").read()
    if not buf.startswith(b"Kaydara FBX Binary"):
        raise ValueError("not a binary FBX: %s" % path)
    version = struct.unpack_from("<I", buf, 23)[0]
    wide = version >= 7500
    pos = 27
    nodes = []
    truncated = False
    while pos < len(buf):
        try:
            node, pos = _read_node(buf, pos, wide)
        except (struct.error, ValueError):
            # A file that was cut short while uploading still carries most of
            # its Objects block; keep every node that parsed cleanly.
            truncated = True
            break
        if node is None:
            break
        nodes.append(node)
    return {"version": version, "nodes": nodes, "path": path, "truncated": truncated}
