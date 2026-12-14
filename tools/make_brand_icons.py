"""Generate the SuperheroArena brand icon files (favicon.ico + PNGs).

The emblem is original vector-style art drawn procedurally with Pillow at a
2x supersampled resolution, then downscaled for crisp anti-aliased edges.

Run from the repository root:
    python tools/make_brand_icons.py
"""

from __future__ import annotations

from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[1]
PUBLIC = ROOT / "frontend" / "public"
PUBLIC.mkdir(parents=True, exist_ok=True)

BASE = 512
SS = 2  # supersample factor
S = BASE * SS


def sc(points):
    """Scale 128-grid coordinates to the supersampled canvas."""
    return [(x * S / 128.0, y * S / 128.0) for x, y in points]


def lerp(a, b, t):
    return tuple(round(a[i] + (b[i] - a[i]) * t) for i in range(3))


def vertical_gradient(size, stops):
    img = Image.new("RGBA", (size, size))
    px = img.load()
    n = len(stops) - 1
    for y in range(size):
        t = y / max(1, size - 1)
        seg = min(int(t * n), n - 1)
        local = (t - seg * (1 / n)) / (1 / n)
        local = max(0.0, min(1.0, local))
        color = lerp(stops[seg], stops[seg + 1], local)
        for x in range(size):
            px[x, y] = (*color, 255)
    return img


def mask_from_polygon(points):
    mask = Image.new("L", (S, S), 0)
    d = ImageDraw.Draw(mask)
    d.polygon(sc(points), fill=255)
    # soften joints so the shield reads as a rounded badge
    joints = sc(points)
    for i in range(len(joints)):
        x1, y1 = joints[i]
        x2, y2 = joints[(i + 1) % len(joints)]
        d.line([x1, y1, x2, y2], fill=255, width=int(4 * S / 128))
    for x, y in joints:
        r = 3 * S / 128
        d.ellipse([x - r, y - r, x + r, y + r], fill=255)
    return mask


def build_master():
    bg = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    # rounded background
    bg_mask = Image.new("L", (S, S), 0)
    ImageDraw.Draw(bg_mask).rounded_rectangle([0, 0, S - 1, S - 1], radius=int(28 * S / 128), fill=255)
    bg_grad = vertical_gradient(S, [(22, 35, 63), (9, 14, 28), (7, 11, 22)])
    bg.paste(bg_grad, (0, 0), bg_mask)

    camera = Image.new("RGBA", (S, S), (0, 0, 0, 0))

    # outer shield
    outer_pts = [(64, 9), (110, 25), (110, 59), (100, 82), (82, 102), (64, 119), (46, 102), (28, 82), (18, 59), (18, 25)]
    shield_grad = vertical_gradient(S, [(69, 224, 255), (122, 92, 255), (255, 122, 61)])
    camera.paste(shield_grad, (0, 0), mask_from_polygon(outer_pts))

    # inner dark shield
    cx, cy = 64.0, 62.0
    scale = 0.80
    inner_pts = [(cx + (x - cx) * scale, cy + (y - cy) * scale) for x, y in outer_pts]
    inner_layer = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    inner_layer.paste(Image.new("RGBA", (S, S), (10, 16, 34, 255)), (0, 0), mask_from_polygon(inner_pts))
    camera = Image.alpha_composite(camera, inner_layer)

    # lightning bolt
    bolt_pts = [(73, 29), (43, 68), (60, 68), (53, 99), (87, 57), (69, 57), (79, 29)]
    bolt_grad = vertical_gradient(S, [(255, 242, 168), (255, 208, 96), (255, 176, 32)])
    camera.paste(bolt_grad, (0, 0), mask_from_polygon(bolt_pts))

    d = ImageDraw.Draw(camera)
    for (x, y, r, color) in [
        (34, 38, 2.4, (*[255, 255, 255], 220)),
        (94, 34, 1.9, (*[159, 233, 255], 230)),
        (98, 86, 2.0, (*[255, 208, 138], 220)),
    ]:
        xs, ys, rs = x * S / 128, y * S / 128, r * S / 128
        d.ellipse([xs - rs, ys - rs, xs + rs, ys + rs], fill=color)

    out = Image.alpha_composite(bg, camera)
    return out.resize((BASE, BASE), Image.LANCZOS)


def main():
    master = build_master()
    save = lambda name, size: master.resize((size, size), Image.LANCZOS).save(PUBLIC / name, optimize=True)
    save("favicon-32.png", 32)
    save("apple-touch-icon.png", 180)
    save("icon-192.png", 192)
    save("icon-512.png", 512)
    # multi-resolution .ico for browsers and Windows shortcuts
    ico_sizes = [(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)]
    master.save(PUBLIC / "favicon.ico", format="ICO", sizes=ico_sizes)
    print("Generated brand icons in", PUBLIC)
    for name in ["favicon.ico", "favicon-32.png", "apple-touch-icon.png", "icon-192.png", "icon-512.png"]:
        path = PUBLIC / name
        print(f"  {name}: {path.stat().st_size} bytes")


if __name__ == "__main__":
    main()
