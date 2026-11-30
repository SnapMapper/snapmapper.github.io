#!/usr/bin/env python3
"""Draw the Snap Mapper icon as PNGs and SVG.

An ablation scene: a ring of lesion dots (a WACA around a vein ostium) and a catheter whose
lattice-ball tip sits on the lesion it is making, which glows. Deep navy, the app's ablation
amber and a cool catheter blue. An original drawing: no company logo or trademark.

Standard library only. Run from the project root:  python3 tools/make-icons.py
"""
import math
import os
import struct
import zlib

BG_TOP = (14, 36, 66)
BG_BOTTOM = (7, 18, 36)
OSTIUM = (40, 72, 112)
LESION = (245, 165, 36)
HOT = (255, 214, 120)
SHAFT = (143, 166, 191)
TIP_FILL = (13, 38, 66)
TIP_RIM = (214, 236, 255)
TIP_LATTICE = (110, 200, 240)

RING_C = (0.42, 0.40)
RING_R = 0.215
DOTS = 10
ACTIVE = 1  # which dot the catheter is on (0 = straight right, going clockwise)
DOT_R = 0.033
TIP_R = 0.082


def dot_pos(i):
    a = 2 * math.pi * i / DOTS + math.pi / 10
    return RING_C[0] + RING_R * math.cos(a), RING_C[1] + RING_R * math.sin(a)


def tip_centre():
    ax, ay = dot_pos(ACTIVE)
    dx, dy = ax - RING_C[0], ay - RING_C[1]
    n = math.hypot(dx, dy)
    return ax + dx / n * TIP_R * 1.2, ay + dy / n * TIP_R * 1.2


def bezier(p0, p1, p2, steps=24):
    pts = []
    for k in range(steps + 1):
        t = k / steps
        x = (1 - t) ** 2 * p0[0] + 2 * (1 - t) * t * p1[0] + t * t * p2[0]
        y = (1 - t) ** 2 * p0[1] + 2 * (1 - t) * t * p1[1] + t * t * p2[1]
        pts.append((x, y))
    return pts


def scene():
    """Shapes in unit coordinates, drawn in order."""
    tx, ty = tip_centre()
    shaft = bezier((tx, ty), (tx + 0.16, ty + 0.03), (tx + 0.22, ty + 0.40))
    out = [("ring", RING_C, RING_R, 0.010, OSTIUM, 1.0)]
    ax, ay = dot_pos(ACTIVE)
    out.append(("glow", (ax, ay), 0.17, LESION, 0.7))
    for i in range(DOTS):
        if i != ACTIVE:
            out.append(("disc", dot_pos(i), DOT_R, LESION, 1.0))
    out.append(("disc", (ax, ay), DOT_R * 1.25, HOT, 1.0))
    for a, b in zip(shaft, shaft[1:]):
        out.append(("cap", (*a, *b), 0.026, SHAFT, 1.0))
    out.append(("disc", (tx, ty), TIP_R, TIP_FILL, 1.0))
    # Lattice: two meridians and an equator, kept inside the ball.
    out.append(("ellipse", (tx, ty), TIP_R * 0.45, TIP_R, 0.007, TIP_LATTICE, (tx, ty, TIP_R)))
    out.append(("ellipse", (tx, ty), TIP_R * 0.82, TIP_R, 0.006, TIP_LATTICE, (tx, ty, TIP_R)))
    out.append(("ellipse", (tx, ty), TIP_R, TIP_R * 0.38, 0.007, TIP_LATTICE, (tx, ty, TIP_R)))
    out.append(("ring", (tx, ty), TIP_R, 0.012, TIP_RIM, 1.0))
    return out


def seg_dist(px, py, ax, ay, bx, by):
    dx, dy = bx - ax, by - ay
    t = max(0.0, min(1.0, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)))
    return math.hypot(px - (ax + t * dx), py - (ay + t * dy))


def coverage(shape, px, py, pxs):
    kind = shape[0]
    if kind == "disc":
        (cx, cy), r = shape[1], shape[2]
        d = math.hypot(px - cx, py - cy) - r
        return max(0.0, min(1.0, 0.5 - d / pxs)), shape[3], shape[4]
    if kind == "ring":
        (cx, cy), r, w = shape[1], shape[2], shape[3]
        d = abs(math.hypot(px - cx, py - cy) - r) - w / 2
        return max(0.0, min(1.0, 0.5 - d / pxs)), shape[4], shape[5]
    if kind == "cap":
        d = seg_dist(px, py, *shape[1]) - shape[2]
        return max(0.0, min(1.0, 0.5 - d / pxs)), shape[3], shape[4]
    if kind == "glow":
        (cx, cy), r = shape[1], shape[2]
        t = max(0.0, 1 - math.hypot(px - cx, py - cy) / r)
        return t * t, shape[3], shape[4]
    if kind == "ellipse":
        (cx, cy), a, b, w, col, (kx, ky, kr) = shape[1], shape[2], shape[3], shape[4], shape[5], shape[6]
        if math.hypot(px - kx, py - ky) > kr:
            return 0.0, col, 1.0
        q = math.hypot((px - cx) / a, (py - cy) / b)
        d = abs(q - 1) * min(a, b) - w / 2
        return max(0.0, min(1.0, 0.5 - d / pxs)), col, 1.0
    raise ValueError(kind)


def render(size, scale=1.0):
    shp = scene()
    rows = bytearray()
    pxs = 1.0 / size / scale
    for y in range(size):
        rows.append(0)  # filter: none
        v = (y + 0.5) / size
        base = [BG_TOP[i] + (BG_BOTTOM[i] - BG_TOP[i]) * v for i in range(3)]
        py = 0.5 + (v - 0.5) / scale
        for x in range(size):
            px = 0.5 + ((x + 0.5) / size - 0.5) / scale
            r, g, b = base
            for s in shp:
                cov, col, alpha = coverage(s, px, py, pxs)
                cov *= alpha
                if cov > 0:
                    r += (col[0] - r) * cov
                    g += (col[1] - g) * cov
                    b += (col[2] - b) * cov
            rows += bytes((int(r + 0.5), int(g + 0.5), int(b + 0.5), 255))
    return bytes(rows)


def png(size, raw):
    def chunk(tag, data):
        c = struct.pack(">I", len(data)) + tag + data
        return c + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)

    ihdr = struct.pack(">IIBBBBB", size, size, 8, 6, 0, 0, 0)
    return (b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", ihdr)
            + chunk(b"IDAT", zlib.compress(raw, 9)) + chunk(b"IEND", b""))


def hexc(c):
    return "#%02x%02x%02x" % c


def svg():
    """The same scene as an SVG (browser tab icon), on a 100-unit canvas."""
    u = lambda v: round(v * 100, 2)  # noqa: E731
    parts = [
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">',
        '  <defs>',
        f'    <linearGradient id="bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="{hexc(BG_TOP)}"/>'
        f'<stop offset="1" stop-color="{hexc(BG_BOTTOM)}"/></linearGradient>',
        f'    <radialGradient id="glow"><stop offset="0" stop-color="{hexc(LESION)}" stop-opacity="0.55"/>'
        f'<stop offset="1" stop-color="{hexc(LESION)}" stop-opacity="0"/></radialGradient>',
        '    <clipPath id="tip"><circle cx="{0}" cy="{1}" r="{2}"/></clipPath>'.format(u(tip_centre()[0]), u(tip_centre()[1]), u(TIP_R)),
        '  </defs>',
        '  <rect width="100" height="100" rx="22" fill="url(#bg)"/>',
    ]
    for s in scene():
        kind = s[0]
        if kind == "ring":
            (cx, cy), r, w, col = s[1], s[2], s[3], s[4]
            parts.append(f'  <circle cx="{u(cx)}" cy="{u(cy)}" r="{u(r)}" fill="none" stroke="{hexc(col)}" stroke-width="{u(w)}"/>')
        elif kind == "glow":
            (cx, cy), r = s[1], s[2]
            parts.append(f'  <circle cx="{u(cx)}" cy="{u(cy)}" r="{u(r)}" fill="url(#glow)"/>')
        elif kind == "disc":
            (cx, cy), r, col = s[1], s[2], s[3]
            parts.append(f'  <circle cx="{u(cx)}" cy="{u(cy)}" r="{u(r)}" fill="{hexc(col)}"/>')
        elif kind == "cap":
            ax, ay, bx, by = s[1]
            parts.append(f'  <line x1="{u(ax)}" y1="{u(ay)}" x2="{u(bx)}" y2="{u(by)}" stroke="{hexc(s[3])}" '
                         f'stroke-width="{u(s[2] * 2)}" stroke-linecap="round"/>')
        elif kind == "ellipse":
            (cx, cy), a, b, w, col = s[1], s[2], s[3], s[4], s[5]
            parts.append(f'  <ellipse cx="{u(cx)}" cy="{u(cy)}" rx="{u(a)}" ry="{u(b)}" fill="none" '
                         f'stroke="{hexc(col)}" stroke-width="{u(w)}" clip-path="url(#tip)"/>')
    parts.append('</svg>')
    return "\n".join(parts) + "\n"


def main():
    out_dir = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "icons")
    os.makedirs(out_dir, exist_ok=True)
    targets = [
        ("apple-touch-icon.png", 180, 1.0),
        ("icon-192.png", 192, 1.0),
        ("icon-512.png", 512, 1.0),
        ("icon-512-maskable.png", 512, 0.8),
    ]
    for name, size, scale in targets:
        with open(os.path.join(out_dir, name), "wb") as f:
            f.write(png(size, render(size, scale)))
        print("wrote", name)
    with open(os.path.join(out_dir, "icon.svg"), "w") as f:
        f.write(svg())
    print("wrote icon.svg")


if __name__ == "__main__":
    main()
