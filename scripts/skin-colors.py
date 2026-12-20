"""Writes src/data/skinColors.json: the main colour of every skin's picture, for sorting the profile
backgrounds by colour without loading thousands of pictures first.

    python scripts/skin-colors.py          reads the skins not in the file yet (after a patch)

A skin missing from the file is read in the app instead, when it is needed. The colour is found as
src/lib/iconColors.ts finds it (dominantColor): keep the two in step. Needs Pillow.
"""

import colorsys
import io
import json
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from math import floor
from pathlib import Path

from PIL import Image

OUT = Path(__file__).resolve().parent.parent / "src/data/skinColors.json"
DATA = "https://raw.communitydragon.org/latest/plugins/rcp-be-lol-game-data/global/default/"
ASSETS = "/lol-game-data/assets/"


def get(url):
    request = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
    return urllib.request.urlopen(request, timeout=60).read()


def half_up(x):
    return floor(x + 0.5)


def dominant(pixels):
    bins, sums = [0.0] * 24, [0.0] * 24
    weight = s_sum = v_sum = 0.0
    for r, g, b in pixels:
        h, s, v = colorsys.rgb_to_hsv(r / 255, g / 255, b / 255)
        h, s, v = h * 360, s * 100, v * 100
        s_sum += s
        v_sum += v
        if s < 15 or v < 15:
            continue
        w = s * v / 10000
        i = int(h // 15) % 24
        bins[i] += w
        sums[i] += h * w
        weight += w
    n = len(pixels)
    s, v = s_sum / n, v_sum / n
    if weight / n < 0.08 or s < 16:
        return [0, half_up(min(s, 15)), half_up(v)]
    best = max(range(24), key=lambda b: bins[b] + 0.5 * (bins[b - 1] + bins[(b + 1) % 24]))
    h = sums[best] / bins[best] if bins[best] > 0 else best * 15 + 7.5
    return [half_up(h), half_up(max(s, 20)), half_up(v)]


def read(item):
    skin, path = item
    try:
        picture = Image.open(io.BytesIO(get(DATA + path[len(ASSETS):].lower()))).convert("RGB")
    except Exception as error:
        print(skin, error)
        return skin, None
    return skin, dominant(list(picture.resize((24, 24), Image.BOX).crop((3, 3, 21, 21)).getdata()))


def main():
    known = json.loads(OUT.read_text()) if OUT.exists() else {}
    tiles = {}
    for skin in json.loads(get(DATA + "v1/skins.json")).values():
        for s in [skin, *((skin.get("questSkinInfo") or {}).get("tiers") or [])]:
            if s.get("tilePath", "").startswith(ASSETS) and str(s["id"]) not in known:
                tiles[str(s["id"])] = s["tilePath"]
    print(len(tiles), "to read")
    with ThreadPoolExecutor(12) as pool:
        known.update({skin: colour for skin, colour in pool.map(read, tiles.items()) if colour})
    lines = ",\n".join(f'"{k}":{json.dumps(known[k], separators=(",", ":"))}' for k in sorted(known, key=int))
    OUT.parent.mkdir(exist_ok=True)
    OUT.write_text("{\n" + lines + "\n}\n", encoding="utf-8", newline="\n")
    print(len(known), "in the file")


if __name__ == "__main__":
    main()
