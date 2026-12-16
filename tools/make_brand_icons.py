"""Regenerate Crime City: Vice Streets brand icons in frontend/public.

Resizes the original generated icon art (cartoon thief + police officer chase,
sunset neon coast) into every shipped size and rebuilds favicon.ico + the web
manifest. favicon.svg is a hand-authored vector kept as-is.

Run with the backend venv (has Pillow):
    backend\\.venv\\Scripts\\python.exe tools\\make_brand_icons.py
"""
from pathlib import Path
import json

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
PUBLIC = ROOT / "frontend" / "public"
VIBE = ROOT / "vibe_images"

MANIFEST = {
    "name": "Crime City: Vice Streets",
    "short_name": "Crime City",
    "description": "Original 3D open-world cartoon crime-action game — outrun the cops, steal rides and rule the neon coast.",
    "start_url": "/",
    "scope": "/",
    "display": "standalone",
    "orientation": "any",
    "background_color": "#100a2c",
    "theme_color": "#140a2e",
    "icons": [
        {"src": "/icon-192.png", "sizes": "192x192", "type": "image/png", "purpose": "any"},
        {"src": "/icon-512.png", "sizes": "512x512", "type": "image/png", "purpose": "any"},
        {"src": "/icon-512.png", "sizes": "512x512", "type": "image/png", "purpose": "maskable"},
    ],
}


def find_source() -> Path:
    candidates = sorted(VIBE.glob("crime-city-vice-streets-icon*.png"))
    if not candidates:
        raise SystemExit(f"No crime-city-vice-streets-icon*.png found in {VIBE}")
    return candidates[-1]


def main() -> None:
    src = find_source()
    img = Image.open(src).convert("RGBA")
    sizes = {
        "icon-1024.png": 1024,
        "icon-512.png": 512,
        "icon-192.png": 192,
        "apple-touch-icon.png": 180,
        "favicon-48.png": 48,
        "favicon-32.png": 32,
    }
    for name, size in sizes.items():
        img.resize((size, size), Image.LANCZOS).save(PUBLIC / name)
    img.resize((48, 48), Image.LANCZOS).save(
        PUBLIC / "favicon.ico", sizes=[(32, 32), (48, 48)]
    )
    (PUBLIC / "manifest.webmanifest").write_text(
        json.dumps(MANIFEST, indent=2) + "\n", encoding="utf-8"
    )
    print(f"Generated Crime City brand icons in {PUBLIC} from {src.name}")


if __name__ == "__main__":
    main()