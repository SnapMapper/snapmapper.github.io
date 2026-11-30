#!/usr/bin/env python3
"""Draw the Snap Mapper icon as PNGs and SVG.

An activation map simplified to isochrone bands: colour spreads from a red early-activation
site, marked white, through yellow, green and blue to violet, with a dark line between bands.
An original drawing: no company logo, trademark or product.

Standard library only. Run from the project root:  python3 tools/make-icons.py
"""
import math
import os
import struct
import zlib

ORIGIN = (0.293, 0.283)  # the early-activation site, in unit coordinates
BANDS = 11
FIRST_R = 0.068          # radius of the first band
STEP = 0.0977            # each band is this much wider than the last
LINE_W = 0.0068          # isochrone line width
LINE = (11, 31, 58)
LINE_ALPHA = 0.45
MARK_R = 0.0566
MARK_RING_W = 0.0059
DOT_R = 0.0215
DOT = (232, 54, 70)
WHITE = (255, 255, 255)

# Activation colours: earliest red through to latest violet.
RAMP = [(0.0, (232, 54, 70)), (0.2, (246, 128, 44)), (0.38, (247, 196, 64)), (0.55, (58, 196, 136)),
        (0.74, (52, 132, 240)), (1.0, (128, 84, 230))]


def ramp(t):
    t = max(0.0, min(1.0, t))
    for (a, ca), (b, cb) in zip(RAMP, RAMP[1:]):
        if t <= b:
            k = (t - a) / (b - a)
            return tuple(ca[i] + (cb[i] - ca[i]) * k for i in range(3))
    return RAMP[-1][1]


COLOURS = [ramp(k / (BANDS - 1)) for k in range(BANDS)]


def band_radius(k, theta):
    """Outer edge of band k at angle theta: a circle with a gentle organic wobble."""
    r0 = FIRST_R + k * STEP
    return r0 * (1 + 0.055 * math.sin(3 * theta + k * 0.8) + 0.035 * math.sin(5 * theta + k * 1.7))


def shade(px, py):
    """Soft light from the top left, darkening towards the far corner: (colour, alpha)."""
    t = math.hypot(px - 0.30, py - 0.28) / 0.95
    if t < 0.5:
        return WHITE, 0.18 * (1 - t / 0.5)
    return (0, 0, 0), 0.35 * min(1.0, (t - 0.5) / 0.5)


def mix(c, col, a):
    return tuple(c[i] + (col[i] - c[i]) * a for i in range(3))


def cover(d, pxs):
    """Antialiased coverage for a signed distance d (negative inside)."""
    return max(0.0, min(1.0, 0.5 - d / pxs))


def pixel(px, py, pxs):
    dx, dy = px - ORIGIN[0], py - ORIGIN[1]
    r, theta = math.hypot(dx, dy), math.atan2(dy, dx)
    radii = [band_radius(k, theta) for k in range(BANDS)]
    band = next((k for k, rk in enumerate(radii) if r < rk), BANDS - 1)
    c = COLOURS[band]
    line_d = min(abs(r - rk) for rk in radii) - LINE_W / 2
    c = mix(c, LINE, LINE_ALPHA * cover(line_d, pxs))
    col, a = shade(px, py)
    c = mix(c, col, a)
    # The marker: white disc, faint outline, red dot.
    c = mix(c, WHITE, cover(r - MARK_R, pxs))
    c = mix(c, LINE, 0.25 * cover(abs(r - MARK_R) - MARK_RING_W / 2, pxs))
    c = mix(c, DOT, cover(r - DOT_R, pxs))
    return c


def render(size, scale=1.0):
    rows = bytearray()
    pxs = 1.0 / size / scale
    for y in range(size):
        rows.append(0)  # filter: none
        py = 0.5 + ((y + 0.5) / size - 0.5) / scale
        for x in range(size):
            px = 0.5 + ((x + 0.5) / size - 0.5) / scale
            r, g, b = pixel(px, py, pxs)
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
    return "#%02x%02x%02x" % tuple(int(v + 0.5) for v in c)


def svg():
    """The same drawing as an SVG (browser tab icon), on a 100-unit canvas with rounded corners."""
    u = lambda v: round(v * 100, 2)  # noqa: E731
    ox, oy = ORIGIN
    bands = []
    for k in reversed(range(BANDS)):
        pts = []
        for i in range(0, 360, 4):
            th = math.radians(i)
            rk = band_radius(k, th)
            pts.append(f"{u(ox + rk * math.cos(th))},{u(oy + rk * math.sin(th))}")
        bands.append(f'    <path d="M{" L".join(pts)} Z" fill="{hexc(COLOURS[k])}"/>')
    lines = []
    for k in range(BANDS):
        pts = []
        for i in range(0, 360, 4):
            th = math.radians(i)
            rk = band_radius(k, th)
            pts.append(f"{u(ox + rk * math.cos(th))},{u(oy + rk * math.sin(th))}")
        lines.append(f'M{" L".join(pts)} Z')
    return "\n".join([
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">',
        '  <defs>',
        '    <clipPath id="c"><rect width="100" height="100" rx="22"/></clipPath>',
        '    <radialGradient id="shade" cx="30" cy="28" r="95" gradientUnits="userSpaceOnUse">'
        '<stop offset="0" stop-color="#fff" stop-opacity="0.18"/><stop offset="0.5" stop-color="#fff" stop-opacity="0"/>'
        '<stop offset="1" stop-color="#000" stop-opacity="0.35"/></radialGradient>',
        '  </defs>',
        '  <g clip-path="url(#c)">',
        f'    <rect width="100" height="100" fill="{hexc(COLOURS[-1])}"/>',
        *bands,
        f'    <path d="{" ".join(lines)}" fill="none" stroke="{hexc(LINE)}" stroke-opacity="{LINE_ALPHA}" '
        f'stroke-width="{u(LINE_W)}"/>',
        '    <rect width="100" height="100" fill="url(#shade)"/>',
        f'    <circle cx="{u(ox)}" cy="{u(oy)}" r="{u(MARK_R)}" fill="#fff"/>',
        f'    <circle cx="{u(ox)}" cy="{u(oy)}" r="{u(DOT_R)}" fill="{hexc(DOT)}"/>',
        '  </g>',
        '</svg>',
    ]) + "\n"


def main():
    out_dir = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "icons")
    os.makedirs(out_dir, exist_ok=True)
    targets = [
        ("apple-touch-icon.png", 180, 1.0),
        ("icon-192.png", 192, 1.0),
        ("icon-512.png", 512, 1.0),
        # Android crops maskable icons to its own shape; 0.8 keeps the marker inside the safe zone.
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
