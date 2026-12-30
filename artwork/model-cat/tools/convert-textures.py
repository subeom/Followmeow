# SPDX-FileCopyrightText: 2026 subeomlee
# SPDX-License-Identifier: GPL-2.0-only
"""Converts the model's textures to small WebP files.

Usage: python3 convert-textures.py <maggie.glb> <out-dir>

Changes from the originals: 512 px (256 px for the tongue) and a white coat.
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


# The coat is turned white: fur keeps its grain as soft shading, while the nose,
# mouth, paw pads, inner ears and eye rims keep their own colour. The places are
# in the 512 px skin's coordinates.
NOSE = (217, 423, 2.8, 2.0)
MOUTH = (217, 416, 3, 1.6)
EYES = ((199, 438, 5.5, 5), (236, 438, 5.5, 5))
INNER_EARS = (0, 246, 42, 294)
PADS = (0, 140, 42, 246)
SHADE, LIT = (245, 243, 240), (255, 254, 251)


def ramp(low, high, value):
    t = min(1.0, max(0.0, (value - low) / (high - low)))
    return t * t * (3 - 2 * t)


def blend(a, b, t):
    return tuple(int(round(x + (y - x) * t)) for x, y in zip(a, b))


def inside(x, y, spot):
    cx, cy, rx, ry = spot
    return ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2


def white(picture, features):
    out = picture.copy()
    pixels = out.load()
    width, height = picture.size
    source = picture.load()
    for y in range(height):
        for x in range(width):
            pixel = source[x, y]
            r, g, b = pixel[:3]
            level = (0.299 * r + 0.587 * g + 0.114 * b) / 255
            colour = blend(SHADE, LIT, ramp(0.14, 0.66, level))
            if features:
                # The paw pads are the only clear pink in the source.
                if PADS[0] <= x < PADS[2] and PADS[1] <= y < PADS[3] and r > 150 and r - g > 45 and abs(g - b) < 34:
                    colour = blend((214, 138, 140), (255, 186, 186), ramp(0.4, 0.8, level))
                if INNER_EARS[0] <= x < INNER_EARS[2] and INNER_EARS[1] <= y < INNER_EARS[3] and level > 0.08:
                    colour = blend((222, 170, 170), colour, ramp(0.3, 0.65, level))
                eye = min(inside(x, y, spot) for spot in EYES)
                if eye < 1.6:
                    colour = blend((160, 124, 116), colour, ramp(0.7, 1.6, eye))
                if inside(x, y, MOUTH) < 1:
                    colour = (178, 130, 128)
                nose = inside(x, y, NOSE)
                if nose < 1.5:
                    colour = blend((216, 136, 142), colour, ramp(1.0, 1.5, nose))
            pixels[x, y] = colour + pixel[3:]
    return out


# The skin and tongue; the eyes are drawn by the app and the fur from the skin.
save("skin", white(sized(7, (512, 512), "RGB"), True), 86)
save("tongue", sized(11, (256, 256), "RGB"))
