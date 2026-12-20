"""Makes every file of the Hexcore emblem from its two renders.

    python scripts/make-logo.py --render   opens the renderer (scripts/logo/emblem.html) on
                                           http://localhost:1432; "Render and save" there writes
                                           the renders and then all the files
    python scripts/make-logo.py            makes the files again from the saved renders

The renders: scripts/logo/emblem.png, emblem-small.png (a bolder letter, for 48 px and less) and
emblem-turn.png (the small one turning, for the Play button). From them come src/assets/logo.webp,
logo-small.webp, logo-glow.webp (with its blue halo) and logo-turn.webp, the icon set in src-tauri/icons, and the client plugin's button. Needs Pillow.
"""

import base64
import io
import re
import sys
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from math import hypot
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
LOGO = ROOT / "scripts/logo"
ASSETS = ROOT / "src/assets"
ICONS = ROOT / "src-tauri/icons"
# A render shows 200 units each way from the middle; the hexagon's corner is at 184.
HALF = 200
SMALL = 48


def load(name):
    """A render as premultiplied light, so scaling leaves no dark rim."""
    return Image.open(LOGO / name).convert("RGBA").convert("RGBa")


def at(picture, size, half=HALF):
    """The emblem on a square of `size` pixels that shows `half` units each way."""
    n = picture.width
    side = n * half / HALF
    edge = (n - side) / 2
    if half <= HALF:
        return picture.resize((size, size), Image.LANCZOS, (edge, edge, n - edge, n - edge)).convert("RGBA")
    inner = round(size * HALF / half)
    out = Image.new("RGBA", (size, size))
    out.paste(picture.resize((inner, inner), Image.LANCZOS).convert("RGBA"), ((size - inner) // 2,) * 2)
    return out


def halo(size, half):
    """The blue light round the emblem, gone at 250 units."""
    stops = [(0.5, (47, 157, 255, 153)), (0.75, (22, 99, 199, 64)), (1, (11, 58, 138, 0))]

    def light(r):
        for (a, low), (b, high) in zip(stops, stops[1:]):
            if r <= b:
                f = max(0, (r - a) / (b - a))
                return tuple(round(x + (y - x) * f) for x, y in zip(low, high))
        return stops[-1][1]

    n = size // 2
    step = 2 * half / n
    out = Image.new("RGBA", (n, n))
    out.putdata([light(hypot((x + 0.5) * step - half, (y + 0.5) * step - half) / 250) for y in range(n) for x in range(n)])
    return out.resize((size, size), Image.BICUBIC)


def make():
    big, small = load("emblem.png"), load("emblem-small.png")
    at(big, 320).save(ASSETS / "logo.webp", quality=92, method=6)
    at(small, 160).save(ASSETS / "logo-small.webp", quality=92, method=6)
    Image.open(LOGO / "emblem-turn.png").save(ASSETS / "logo-turn.webp", quality=86, method=6)
    glow = halo(1024, 256)
    glow.alpha_composite(at(big, 1024, 256))
    glow.save(ASSETS / "logo-glow.webp", quality=92, method=6)

    icon = lambda size: at(small if size <= SMALL else big, size, 186)
    for file in ICONS.glob("*.png"):
        icon(Image.open(file).width).save(file, optimize=True)
    # 32 px first: Windows and Tauri take the first one.
    sizes = [32, 16, 20, 24, 40, 48, 64, 128, 256]
    pictures = [icon(s) for s in sizes]
    write_ico(ICONS / "icon.ico", pictures)
    icon(1024).save(ICONS / "icon.icns", append_images=[icon(s) for s in (16, 32, 64, 128, 256, 512)])

    data = io.BytesIO()
    icon(64).resize((64, 64)).save(data, "PNG", optimize=True)
    mark = "data:image/png;base64," + base64.b64encode(data.getvalue()).decode()
    plugin = ROOT / "pengu/hexcore-bridge/index.js"
    text = plugin.read_text(encoding="utf-8")
    text, found = re.subn(r'const MARK =\n? *"[^"]*";', lambda _: f'const MARK = "{mark}";', text)
    assert found == 1, "the plugin has no MARK"
    plugin.write_text(text, encoding="utf-8", newline="\n")
    print("Emblem files written.")


def write_ico(path, pictures):
    """An .ico in the order given (Pillow would sort it)."""
    blobs = []
    for p in pictures:
        b = io.BytesIO()
        p.save(b, "PNG", optimize=True)
        blobs.append(b.getvalue())
    head = b"\0\0\1\0" + len(pictures).to_bytes(2, "little")
    offset = 6 + 16 * len(pictures)
    for p, b in zip(pictures, blobs):
        side = p.width % 256
        head += bytes([side, side, 0, 0, 1, 0, 32, 0]) + len(b).to_bytes(4, "little") + offset.to_bytes(4, "little")
        offset += len(b)
    path.write_bytes(head + b"".join(blobs))


class Renderer(SimpleHTTPRequestHandler):
    def __init__(self, *args):
        super().__init__(*args, directory=str(LOGO))

    def do_POST(self):
        name = self.path.strip("/")
        if name not in ("emblem.png", "emblem-small.png", "emblem-turn.png"):
            return self.send_error(404)
        (LOGO / name).write_bytes(self.rfile.read(int(self.headers["Content-Length"])))
        # The emblem comes last.
        if name == "emblem.png":
            make()
        self.send_response(204)
        self.end_headers()


if __name__ == "__main__":
    if "--render" in sys.argv:
        print("http://localhost:1432/emblem.html")
        ThreadingHTTPServer(("127.0.0.1", 1432), Renderer).serve_forever()
    else:
        make()
