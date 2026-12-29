# SPDX-FileCopyrightText: 2026 subeomlee
# SPDX-License-Identifier: GPL-2.0-only
"""Converts the model's textures to small WebP files.

Usage: python3 convert-textures.py <maggie.glb> <out-dir>

Changes from the originals: 512 px (256 px for tongue and iris), and the iris
recoloured from dark red to amber, the usual eye colour of a ginger tabby.
"""

import io
import json
import struct
import sys

from PIL import Image

source, out = sys.argv[1], sys.argv[2]
data = open(source, "rb").read()
length = struct.unpack_from("<I", data, 12)[0]
gltf = json.loads(data[20:20 + length])
binary = 20 + length + 8


def image(index):
    view = gltf["bufferViews"][gltf["images"][index]["bufferView"]]
    start = binary + view.get("byteOffset", 0)
    return Image.open(io.BytesIO(data[start:start + view["byteLength"]]))


def save(name, picture, quality=82):
    picture.save(f"{out}/{name}.webp", "WEBP", quality=quality, alpha_quality=85, method=6, exact=True)


def sized(index, size, mode):
    return image(index).convert(mode).resize(size, Image.LANCZOS)


# Skin and fur layers, then tufts, tongue and eyes.
save("skin", sized(7, (512, 512), "RGB"), 86)
# Fur strands are sub-pixel on screen, so the layers can be smaller.
for layer, index in enumerate([4, 9, 2, 12, 0, 5, 8]):
    save(f"fur{layer}", sized(index, (384, 384), "RGBA"), 76)
save("tufts", sized(10, (512, 512), "RGBA"))
save("tongue", sized(11, (256, 256), "RGB"))
iris = sized(16, (256, 256), "RGB")
amber = Image.new("RGB", iris.size)
pixels = []
for r, g, b in iris.getdata():
    # Keep the pupil black and the streaks bright; map the red ramp to amber.
    level = max(r, g, b) / 255
    streak = min(1.0, g / max(1, r) * 2.2)
    base = (232, 158, 36) if streak < 0.55 else (248, 204, 82)
    gain = min(1.0, level * 2.6)
    pixels.append(tuple(int(c * gain) for c in base))
amber.putdata(pixels)
save("iris", amber, 88)
save("cornea", sized(14, (512, 256), "RGBA"))
