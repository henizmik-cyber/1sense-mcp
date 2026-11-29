"""Minimal Mapbox Vector Tile decoder (polygons only) — enough to read zone
outlines from a WMS that serves application/vnd.mapbox-vector-tile."""
from __future__ import annotations

import math


def _varint(b: bytes, i: int) -> tuple[int, int]:
    r = s = 0
    while True:
        c = b[i]
        i += 1
        r |= (c & 0x7F) << s
        s += 7
        if c < 0x80:
            return r, i


def _fields(b: bytes):
    i = 0
    while i < len(b):
        k, i = _varint(b, i)
        f, w = k >> 3, k & 7
        if w == 0:
            v, i = _varint(b, i)
        elif w == 2:
            n, i = _varint(b, i)
            v = b[i : i + n]
            i += n
        elif w == 5:
            v = b[i : i + 4]
            i += 4
        elif w == 1:
            v = b[i : i + 8]
            i += 8
        else:
            raise ValueError(f"wire type {w}")
        yield f, w, v


def _packed(b: bytes) -> list[int]:
    out, i = [], 0
    while i < len(b):
        v, i = _varint(b, i)
        out.append(v)
    return out


def _rings(cmds: list[int]) -> list[list[tuple[int, int]]]:
    rings, ring, x, y, i = [], [], 0, 0, 0
    while i < len(cmds):
        cmd, count = cmds[i] & 7, cmds[i] >> 3
        i += 1
        if cmd in (1, 2):
            for _ in range(count):
                dx, dy = cmds[i], cmds[i + 1]
                i += 2
                x += (dx >> 1) ^ -(dx & 1)
                y += (dy >> 1) ^ -(dy & 1)
                if cmd == 1 and ring:
                    rings.append(ring)
                    ring = []
                ring.append((x, y))
        elif cmd == 7:
            if ring:
                ring.append(ring[0])
                rings.append(ring)
                ring = []
    if ring:
        rings.append(ring)
    return rings


def _signed_area(r):
    return sum(x1 * y2 - x2 * y1 for (x1, y1), (x2, y2) in zip(r, r[1:]))


def decode(data: bytes, z: int, tx: int, ty: int) -> dict[str, list[tuple[int, list]]]:
    """{layer: [(feature id, [polygon rings in lon/lat, exterior first …])]}.
    Rings are grouped into polygons by winding order (MVT: exterior has
    positive area in tile coordinates)."""
    out: dict[str, list] = {}
    n = 2.0 ** z
    for f, _, layer in _fields(data):
        if f != 3:
            continue
        name, extent, feats = None, 4096, []
        for lf, _, lv in _fields(layer):
            if lf == 1:
                name = lv.decode()
            elif lf == 5:
                extent = lv
            elif lf == 2:
                feats.append(lv)

        def to_ll(px, py, extent=extent):
            lon = (tx + px / extent) / n * 360.0 - 180.0
            lat = math.degrees(math.atan(math.sinh(math.pi * (1 - 2 * (ty + py / extent) / n))))
            return lon, lat

        res = []
        for ft in feats:
            fid, gtype, geom = None, None, None
            for ff, _, fv in _fields(ft):
                if ff == 1:
                    fid = fv
                elif ff == 3:
                    gtype = fv
                elif ff == 4:
                    geom = _packed(fv)
            if gtype != 3 or geom is None:
                continue
            polys = []
            for r in _rings(geom):
                if len(r) < 4:
                    continue
                ll = [to_ll(px, py) for px, py in r]
                if _signed_area(r) > 0 or not polys:
                    polys.append([ll])
                else:
                    polys[-1].append(ll)
            res.append((fid, polys))
        out.setdefault(name, []).extend(res)
    return out
