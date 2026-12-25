"""Measure stroke geometry in the portable OBS 33.0.3 still-image test fixtures.

Each pair is a 1920 x 1080 screenshot on the same background. Only the rim
colour changes. Compare linear pixel counts along the four central axes, where
the 700px circle is pixel aligned. Antialiasing and gamma affect other angles.
"""
from pathlib import Path

from PIL import Image, ImageChops


def measure(prefix, expected):
    root = Path(__file__).with_name("check-frames-output")
    with Image.open(root / (prefix + "white.png")) as white, Image.open(root / (prefix + "black.png")) as black:
        delta = ImageChops.subtract(white.convert("L"), black.convert("L"))
    assert delta.size == (1920, 1080)
    axes = []
    for cx, cy, dx, dy in [(610, 540, 1, 0), (1310, 540, 1, 0),
                           (960, 190, 0, 1), (960, 890, 0, 1)]:
        axes.append(sum(delta.getpixel((cx + n * dx, cy + n * dy)) for n in range(-16, 17)) / 255)
    print(prefix, "L/R/T/B", axes)
    if any(abs(x - expected) > .05 for x in axes):
        raise ValueError("Unexpected stroke width")


if __name__ == "__main__":
    measure("hair", 1)
    measure("bold", 9)
