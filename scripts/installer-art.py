"""Draws the installer's two pictures from the emblem (needs Pillow): src-tauri/installer/*.bmp."""
import math, os
from PIL import Image, ImageChops, ImageDraw, ImageFilter

ROOT = os.path.join(os.path.dirname(__file__), "..")
OUT = os.path.join(ROOT, "src-tauri", "installer")
EMBLEM = Image.open(os.path.join(ROOT, "scripts", "logo", "emblem.png")).convert("RGBA")
DARK, GOLD, BLUE = (1, 10, 19), (200, 170, 110), (10, 110, 170)
K = 4  # drawn larger, then scaled down


def glow(size, at, radius, colour, strength):
    mask = Image.new("L", size, 0)
    ImageDraw.Draw(mask).ellipse([at[0] - radius, at[1] - radius, at[0] + radius, at[1] + radius], fill=int(255 * strength))
    light = Image.new("RGB", size, colour)
    light.putalpha(mask.filter(ImageFilter.GaussianBlur(radius * 0.55)))
    return light


def hexagon(draw, x, y, r, colour, width):
    p = [(x + r * math.sin(math.pi / 3 * k), y - r * math.cos(math.pi / 3 * k)) for k in range(7)]
    draw.line(p, fill=colour, width=width, joint="curve")


def picture(w, h, at, emblem, cells):
    size = (w * K, h * K)
    img = Image.new("RGBA", size, DARK + (255,))
    c = (at[0] * K, at[1] * K)
    img.alpha_composite(glow(size, c, emblem * K * (0.95 if cells else 0.45), BLUE, 0.55))
    if cells:
        net = Image.new("RGBA", size, (0, 0, 0, 0))
        d = ImageDraw.Draw(net)
        r = 15 * K
        for row in range(-1, int(size[1] / (r * 1.5)) + 2):
            for col in range(-1, int(size[0] / (r * 1.732)) + 2):
                x, y = (col + (row % 2) / 2) * r * 1.732, row * r * 1.5
                far = math.hypot(x - c[0], y - c[1]) / (h * K)
                hexagon(d, x, y, r, (60, 190, 230, int(60 * max(0.0, 0.85 - far * 1.1))), K // 2)
        img.alpha_composite(net)
    mark = EMBLEM.crop(EMBLEM.getbbox())
    mark.thumbnail((emblem * K, emblem * K), Image.LANCZOS)
    img.alpha_composite(mark, (int(c[0] - mark.width / 2), int(c[1] - mark.height / 2)))
    if cells:
        ImageDraw.Draw(img).line([(size[0] - K, 0), (size[0] - K, size[1])], fill=(120, 90, 40, 255), width=2 * K)
    else:
        # Into the header's own colour towards the left and below.
        fade = Image.new("L", (w, 1))
        fade.putdata([int(255 * min(1, x / (w * 0.6))) for x in range(w)])
        img = Image.composite(img, Image.new("RGBA", size, DARK + (255,)), fade.resize(size))
    return img.convert("RGB").resize((w, h), Image.LANCZOS)


# The sizes NSIS has for them, exactly.
picture(164, 314, (82, 128), 112, True).save(os.path.join(OUT, "sidebar.bmp"))
picture(150, 57, (118, 28), 44, False).save(os.path.join(OUT, "header.bmp"))
