#!/usr/bin/env python3
"""Портреты 256x256 из спрайтов (кроп головы/плеч) → public/assets/portraits/<id>.webp
Usage: python build_portraits.py [id ...]   (без аргументов — все спрайты в public/assets/sprites)
"""
import os, sys
from PIL import Image
import numpy as np

ROOT = "/root/projects/GrenkaGame"
SPR = os.path.join(ROOT, "public/assets/sprites")
OUT = os.path.join(ROOT, "public/assets/portraits")
os.makedirs(OUT, exist_ok=True)


def head_crop(im):
    w, h = im.size
    a = np.asarray(im.getchannel("A")) > 40
    rows = np.where(a.any(1))[0]
    y0, y1 = int(rows[0]), int(rows[-1])
    bh = y1 - y0 + 1
    band = a[y0 + int(bh * 0.02): y0 + int(bh * 0.22)]
    cols = np.where(band.any(0))[0]
    cx = (cols[0] + cols[-1]) // 2 if len(cols) else w // 2
    side = int(bh * 0.40)
    side = min(side, w)
    top = max(0, y0 - int(bh * 0.02))
    left = max(0, min(w - side, cx - side // 2))
    box = (left, top, left + side, top + side)
    return im.crop(box).resize((256, 256), Image.LANCZOS), box


ids = sys.argv[1:] or sorted(f[:-5] for f in os.listdir(SPR) if f.endswith(".webp"))
for hid in ids:
    p = os.path.join(SPR, hid + ".webp")
    if not os.path.exists(p):
        print("skip", hid); continue
    im = Image.open(p).convert("RGBA")
    crop, box = head_crop(im)
    crop.save(os.path.join(OUT, hid + ".webp"), "WEBP", quality=90)
    print(f"{hid:10s} {im.size} -> 256x256  box={box}")
