"""Makes the setup program's pictures and fonts (needs Pillow): setup/art/. The fonts are the app's own
(Montserrat and Source Sans 3, SIL Open Font License), unpacked from npm's WOFF files."""
import math, os, struct, zlib
from PIL import Image, ImageDraw, ImageFilter

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
OUT = os.path.join(ROOT, "setup", "art")
W, H, K = 760, 440, 2  # the window, drawn at twice its size
AT, EMBLEM = (170, 212), 214


def woff(package, name):
    data = open(os.path.join(ROOT, "node_modules", "@fontsource", package, "files", name + ".woff"), "rb").read()
    flavour, _, count = struct.unpack(">4sIH", data[4:8] + data[8:12] + data[12:14])
    tables = []
    for i in range(count):
        tag, at, packed, size, check = struct.unpack(">4sIIII", data[44 + 20 * i : 64 + 20 * i])
        body = data[at : at + packed]
        tables.append((tag, check, zlib.decompress(body) if packed < size else body))
    power = int(math.log2(count))
    out = flavour + struct.pack(">HHHH", count, 16 << power, power, count * 16 - (16 << power))
    at, bodies = 12 + 16 * count, b""
    for tag, check, body in tables:
        out += tag + struct.pack(">III", check, at + len(bodies), len(body))
        bodies += body + b"\0" * (-len(body) % 4)
    return out + bodies


for package, weight, short in (("montserrat", 700, "title"), ("source-sans-3", 400, "text"), ("source-sans-3", 600, "bold")):
    for part in ("latin", "latin-ext"):
        with open(os.path.join(OUT, f"{short}-{part}.ttf"), "wb") as f:
            f.write(woff(package, f"{package}-{part}-{weight}-normal"))

size, c = (W * K, H * K), (AT[0] * K, AT[1] * K)
back = Image.new("RGB", size)
px = back.load()
for y in range(size[1]):
    for x in range(size[0]):
        far = math.hypot(x - c[0], (y - c[1]) * 1.05) / (330 * K)
        light = max(0.0, 1 - far) ** 1.7
        top = 1 - y / size[1]
        # A little noise, or the dark gradient shows its steps.
        n = ((x * 73856093 ^ y * 19349663) % 97) / 97 - 0.5
        px[x, y] = tuple(max(0, min(255, round(b + light * l + top * t + n))) for b, l, t in ((1, 5, 1), (10, 56, 5), (19, 92, 9)))
net = Image.new("RGBA", size, (0, 0, 0, 0))
d = ImageDraw.Draw(net)
r = 23 * K
for row in range(-1, int(size[1] / (r * 1.5)) + 2):
    for col in range(-1, int(size[0] / (r * 1.732)) + 2):
        x, y = (col + (row % 2) / 2) * r * 1.732, row * r * 1.5
        far = math.hypot(x - c[0], y - c[1]) / (400 * K)
        a = int(46 * max(0.0, 1 - far))
        if a:
            d.line([(x + r * math.sin(math.pi / 3 * k), y - r * math.cos(math.pi / 3 * k)) for k in range(7)], fill=(70, 190, 230, a), width=K // 2 + 1)
back = Image.alpha_composite(back.convert("RGBA"), net)
mark = Image.open(os.path.join(ROOT, "scripts", "logo", "emblem.png")).convert("RGBA")
mark = mark.crop(mark.getbbox())
mark.thumbnail((EMBLEM * K, EMBLEM * K), Image.LANCZOS)
shade = Image.new("RGBA", size, (0, 0, 0, 0))
shade.paste((0, 0, 0, 150), (int(c[0] - mark.width / 2), int(c[1] - mark.height / 2) + 8 * K), mark)
back.alpha_composite(shade.filter(ImageFilter.GaussianBlur(9 * K)))
back.alpha_composite(mark, (int(c[0] - mark.width / 2), int(c[1] - mark.height / 2)))
back.convert("RGB").save(os.path.join(OUT, "back.png"), optimize=True)

# The core's light, breathing over the emblem.
g = 150 * K
glow = Image.new("RGBA", (g, g))
gp = glow.load()
for y in range(g):
    for x in range(g):
        f = max(0.0, 1 - math.hypot(x - g / 2, y - g / 2) / (g / 2))
        gp[x, y] = (110 + int(100 * f), 205 + int(40 * f), 255, int(255 * (0.55 * f**2.2 + 0.45 * f**7)))
glow.save(os.path.join(OUT, "glow.png"), optimize=True)
