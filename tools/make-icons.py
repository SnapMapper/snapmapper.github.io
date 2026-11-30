#!/usr/bin/env python3
"""Build the Snap Mapper app icons.

The icon: a 3D heart coloured as an activation map, earliest (red) where a fingertip presses it,
with ripple rings spreading from the press, on navy that runs to the edges (iPadOS and Android
round the corners themselves).

The artwork layers in tools/icon-source/ were cut from Midjourney images made for this app:
  heart.png         the contour-line heart, recoloured so activation spreads from the press point
  hand.png          the white pointing hand; its fingertip is at (21, 4)
  hand-outline.png  a navy outline behind the hand
This script places the layers, draws the ripples and the glow, renders the result with headless
Google Chrome and resizes it with macOS `sips`. To change the ripples, the glow or the layout,
edit the numbers below and run it again.

Needs macOS and Google Chrome. Run from the project root:  python3 tools/make-icons.py
"""
import os
import shutil
import subprocess
import tempfile

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
SRC = os.path.join(ROOT, "tools", "icon-source")
OUT = os.path.join(ROOT, "icons")
CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"

PRESS = (612, 591)          # press point in heart.png
HEART_CENTRE = (533, 521)   # centre of the heart in heart.png
HEART_AT = (492, 500)       # where that centre goes on the icon
HEART_SCALE = 1.2
HAND_SCALE = 1.2
HAND_SIZE = (256, 275)
HAND_TIP = (21, 4)
RINGS = 5                   # ripple rings
RING_STEP = 58


def svg(content_scale=1.0):
    """The icon as SVG. content_scale < 1 shrinks everything but the background (maskable)."""
    s = HEART_SCALE
    tx, ty = HEART_AT[0] - s * HEART_CENTRE[0], HEART_AT[1] - s * HEART_CENTRE[1]
    px, py = s * PRESS[0] + tx, s * PRESS[1] + ty
    hx, hy = px - HAND_SCALE * HAND_TIP[0], py - HAND_SCALE * HAND_TIP[1]
    rings = "".join(
        f'<circle cx="{px:.0f}" cy="{py:.0f}" r="{RING_STEP * (i + 1)}" fill="none" stroke="#fff" '
        f'stroke-opacity="{0.9 * (1 - i / (RINGS + 0.5)) ** 1.4:.2f}" stroke-width="{10 - i * 1.3:.1f}"/>'
        for i in range(RINGS))
    hand = f'width="{HAND_SIZE[0]}" height="{HAND_SIZE[1]}" transform="translate({hx:.1f} {hy:.1f}) scale({HAND_SCALE})"'
    content = f'''
<image href="heart.png" width="1024" height="1024" transform="translate({tx + 10:.1f} {ty + 26:.1f}) scale({s})" opacity="0.5" filter="url(#shadow)"/>
<image href="heart.png" width="1024" height="1024" transform="translate({tx:.1f} {ty:.1f}) scale({s})"/>
<circle cx="{px:.0f}" cy="{py:.0f}" r="120" fill="url(#glow)"/>
{rings}
<image href="hand-outline.png" {hand}/>
<image href="hand.png" {hand}/>'''
    if content_scale != 1.0:
        content = f'<g transform="translate(512 512) scale({content_scale}) translate(-512 -512)">{content}</g>'
    return f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024" width="1024" height="1024">
<defs>
<linearGradient id="bg" x1="0" y1="0" x2="0.4" y2="1"><stop offset="0" stop-color="#22457C"/><stop offset="1" stop-color="#0A1430"/></linearGradient>
<radialGradient id="glow" cx="{px:.0f}" cy="{py:.0f}" r="120" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#fff" stop-opacity="0.28"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>
<filter id="shadow" x="-20%" y="-20%" width="140%" height="140%"><feColorMatrix type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0"/><feGaussianBlur stdDeviation="18"/></filter>
</defs>
<rect width="1024" height="1024" fill="url(#bg)"/>{content}
</svg>
'''


def render(svg_text, work, name):
    """Render an SVG to a 1024 PNG with headless Chrome; returns the PNG path."""
    path = os.path.join(work, name + ".svg")
    with open(path, "w") as f:
        f.write(svg_text)
    png = os.path.join(work, name + ".png")
    subprocess.run([CHROME, "--headless", "--disable-gpu", "--hide-scrollbars", f"--user-data-dir={work}/chrome",
                    "--window-size=1024,1024", f"--screenshot={png}", "file://" + path],
                   check=True, capture_output=True)
    return png


def resize(src, size, dest):
    subprocess.run(["sips", "-z", str(size), str(size), src, "--out", dest], check=True, capture_output=True)
    print("wrote", os.path.relpath(dest, ROOT))


def main():
    if not os.path.exists(CHROME):
        raise SystemExit("Needs Google Chrome at " + CHROME)
    with tempfile.TemporaryDirectory() as work:
        for f in ("heart.png", "hand.png", "hand-outline.png"):
            shutil.copy(os.path.join(SRC, f), work)
        full = render(svg(), work, "icon")
        # Android crops maskable icons to its own shape; keep everything inside the safe zone.
        maskable = render(svg(0.8), work, "icon-maskable")
        os.makedirs(OUT, exist_ok=True)
        resize(full, 180, os.path.join(OUT, "apple-touch-icon.png"))
        resize(full, 192, os.path.join(OUT, "icon-192.png"))
        resize(full, 512, os.path.join(OUT, "icon-512.png"))
        resize(maskable, 512, os.path.join(OUT, "icon-512-maskable.png"))
        resize(full, 64, os.path.join(OUT, "favicon-64.png"))


if __name__ == "__main__":
    main()
