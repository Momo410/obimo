"""Makes the Studio's own background gradients (backgrounds/*.jpg and backgrounds.js).

    python tools/make-backgrounds.py        needs: numpy, opencv-python

Each one is soft blobs of colour on a base colour, with a little grain so it never shows bands.
They are drawn from the numbers below, so they are free to share with the project.
"""
import json, os
import cv2
import numpy as np

W, H = 2560, 1440
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "backgrounds")

# name, base colour, blobs: (x, y, size, colour) with x, y, size as parts of the width / height
LOOKS = [
    ("Apricot",     "#ff9d5c", [(0.1, 0.1, 0.6, "#ffd27a"), (0.9, 0.9, 0.7, "#f2566b"), (0.8, 0.0, 0.4, "#ffb0a0")]),
    ("Deep Sea",    "#0c3f7a", [(0.1, 0.9, 0.7, "#0a1c4a"), (0.8, 0.1, 0.6, "#24b5c9"), (0.4, 0.4, 0.4, "#1a6fc0")]),
    ("Grape Soda",  "#6a3df0", [(0.0, 0.0, 0.6, "#b45cf7"), (1.0, 0.9, 0.7, "#2a1c9c"), (0.7, 0.2, 0.4, "#f07cd0")]),
    ("Rose Quartz", "#f3a6bd", [(0.1, 0.8, 0.6, "#f9d4c4"), (0.9, 0.1, 0.6, "#c48be0"), (0.5, 0.5, 0.4, "#fbbfca")]),
    ("Fresh Mint",  "#4fd0a5", [(0.1, 0.1, 0.6, "#c4f3c9"), (0.9, 0.9, 0.7, "#118a8f"), (0.7, 0.2, 0.4, "#86e6c8")]),
    ("Ember",       "#b0242c", [(0.1, 0.9, 0.7, "#3a0b23"), (0.9, 0.2, 0.6, "#ff7a3c"), (0.4, 0.2, 0.4, "#d8344a")]),
    ("Northern",    "#12324a", [(0.2, 0.2, 0.5, "#2fd19a"), (0.8, 0.3, 0.6, "#5a4ad8"), (0.5, 1.0, 0.6, "#08131f")]),
    ("Sand",        "#e6d3b8", [(0.1, 0.1, 0.6, "#f7ecda"), (0.9, 0.9, 0.7, "#c9a07e"), (0.8, 0.1, 0.4, "#efdcc6")]),
    ("Sky Wash",    "#8fc3f5", [(0.1, 0.9, 0.7, "#e8f3ff"), (0.9, 0.1, 0.7, "#4b86ea"), (0.4, 0.2, 0.4, "#b5dcfb")]),
    ("Lime Zest",   "#b6dd4a", [(0.1, 0.1, 0.6, "#f3f29a"), (0.9, 0.9, 0.7, "#2f9a56"), (0.8, 0.2, 0.4, "#d4ec6c")]),
    ("Graphite",    "#2c2d33", [(0.1, 0.1, 0.6, "#55575f"), (0.9, 0.9, 0.7, "#121317"), (0.7, 0.3, 0.4, "#3e4048")]),
    ("Pearl",       "#e9eaee", [(0.1, 0.1, 0.6, "#ffffff"), (0.9, 0.9, 0.7, "#c6cad6"), (0.8, 0.1, 0.4, "#f3eef2")]),
]

def rgb(h):
    return np.array([int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)], np.float32) ** 2.2   # mixed as light, so colours stay clean

def main():
    os.makedirs(os.path.join(OUT, "thumbs"), exist_ok=True)
    y, x = np.mgrid[0:H, 0:W].astype(np.float32)
    x, y, ar = x / W, y / H, W / H
    rng = np.random.default_rng(7)
    items = []
    for name, base, blobs in LOOKS:
        img = np.ones((H, W, 3), np.float32) * rgb(base)
        for bx, by, size, col in blobs:
            d2 = ((x - bx) ** 2 + ((y - by) / ar) ** 2) / size ** 2
            a = np.exp(-3.2 * d2)[..., None]
            img = img * (1 - a) + rgb(col) * a
        out = img ** (1 / 2.2) * 255 + rng.normal(0, 1.3, (H, W, 1))
        out = np.clip(out, 0, 255).astype(np.uint8)[..., ::-1]
        slug = name.lower().replace(" ", "-")
        cv2.imwrite(os.path.join(OUT, slug + ".jpg"), out, [cv2.IMWRITE_JPEG_QUALITY, 92])
        cv2.imwrite(os.path.join(OUT, "thumbs", slug + ".jpg"), cv2.resize(out, (160, 90), interpolation=cv2.INTER_AREA), [cv2.IMWRITE_JPEG_QUALITY, 85])
        items.append({"name": name, "file": f"backgrounds/{slug}.jpg", "thumb": f"backgrounds/thumbs/{slug}.jpg"})
    with open(os.path.join(OUT, "backgrounds.js"), "w", encoding="utf-8", newline="\n") as f:
        f.write("// The backgrounds that come with Obimo. Made by tools/make-backgrounds.py.\n")
        f.write("window.OBIMO_BG = " + json.dumps({"gradients": items, "images": [], "videos": []}, indent=1) + ";\n")
    print(len(items), "backgrounds")

if __name__ == "__main__":
    main()
