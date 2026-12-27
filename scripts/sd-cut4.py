#!/usr/bin/env python3
"""Cut sprite on near-white background: border flood-fill of near-white pixels (soft by luminance).
Usage: /root/.sdvenv/bin/python /root/sd_cut4.py in1.png [...]  -> <name>_cut4.webp next to input
"""
import sys, os
import numpy as np
from PIL import Image, ImageFilter
from scipy import ndimage as ndi

BG_LUM = 215     # pixel brighter than this counts as background candidate
HARD_LUM = 190   # pixel darker than this is always foreground
MAX_CHROMA = 42  # colourfulness limit for bg (white/grey bg)

def cut(path):
    im = Image.open(path).convert("RGB")
    a = np.asarray(im).astype(np.float32)
    lum = 0.299 * a[..., 0] + 0.587 * a[..., 1] + 0.114 * a[..., 2]
    chroma = a.max(2) - a.min(2)
    cand = (lum >= BG_LUM) & (chroma <= MAX_CHROMA)
    lab, n = ndi.label(cand)
    border = set(np.unique(np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]]))) - {0}
    bg = np.isin(lab, list(border))
    # grow bg into semi-light anti-aliased fringe
    fringe = (~bg) & (lum >= HARD_LUM) & (chroma <= MAX_CHROMA)
    bg2 = ndi.binary_propagation(bg, mask=bg | fringe)
    # Закрытые «дыры» цвета фона (просветы между рукой и телом, ногой и плащом):
    # убираем только почти белые низкоцветные области ≥ 40 px, чтобы не съесть блики.
    inner = (~bg2) & (lum >= 238) & (chroma <= 14)
    labi, ni = ndi.label(inner)
    if ni:
        # Убиваем просветы фона (thin/elongated или рыхлые), но щадим
        # компактные белые массы одежды (большая fill-ratio, обе стороны > 16 px).
        kill = []
        for i in range(1, ni + 1):
            ys, xs = np.where(labi == i)
            s = len(ys)
            if s < 40:
                continue
            bw = xs.max() - xs.min() + 1
            bh = ys.max() - ys.min() + 1
            fill = s / (bw * bh)
            if min(bw, bh) <= 16 or fill < 0.4:
                kill.append(i)
        if kill:
            bg2 = bg2 | np.isin(labi, kill)
    alpha = np.where(bg2, 0, 255).astype(np.uint8)
    # keep significant foreground comps
    fg = alpha > 0
    lab2, n2 = ndi.label(fg)
    if n2 > 1:
        sizes = ndi.sum(fg, lab2, range(1, n2 + 1))
        big = sizes.max()
        keep = np.isin(lab2, [i + 1 for i, s in enumerate(sizes) if s >= big * 0.08])
        alpha = np.where(keep, 255, 0).astype(np.uint8)
    # erode 1px to kill bright AA fringe, then soften
    fg_mask = alpha > 0
    fg_mask = ndi.binary_erosion(fg_mask, np.ones((3, 3)), iterations=1)
    rgba = np.dstack([a.astype(np.uint8), np.where(fg_mask, 255, 0).astype(np.uint8)])
    out = Image.fromarray(rgba, "RGBA")
    al = out.getchannel("A").filter(ImageFilter.GaussianBlur(0.8))
    out.putalpha(al)
    bbox = out.getbbox()
    if not bbox:
        return None
    out = out.crop(bbox)
    out = out.resize((max(1, round(out.width * 512 / out.height)), 512), Image.LANCZOS)
    return out

for src in sys.argv[1:]:
    out = cut(src)
    if out is None:
        print("empty", src); continue
    name = os.path.splitext(os.path.basename(src))[0]
    dst = os.path.join(os.path.dirname(os.path.abspath(src)), name + "_cut4.webp")
    out.save(dst, "WEBP", quality=92)
    am = np.asarray(out.getchannel("A")) > 40
    hh = am.shape[0]
    col = am[int(hh * 0.88):int(hh * 0.99)].sum(0) > 0
    runs = sum(1 for i in range(1, len(col)) if col[i] and not col[i - 1]) + int(col[0])
    print(f"{name:10s} {out.size} cover={am.mean():.2f} legs={runs}")
