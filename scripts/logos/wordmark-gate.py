"""Decide which published files beat the one we hold, against the box each mark is drawn in.

The old gate refused a candidate for being under a fixed 380 px. That number has nothing to do
with the slot: the record page draws a wordmark in a box 192 CSS px wide, at most 46 CSS px tall,
so at device pixel ratio 3 the box asks for up to 1380 device pixels on a desktop
(460 x 64 CSS) and up to 900 on a phone (300 x 46 CSS). A file is soft when it is
smaller than what the box asks for, and one file is better than another when it gets closer to it.

So every provider is scored as a fraction of its own target:
    target = min(460, aspect * 64) * 3        device pixels the largest surface asks for at ratio 3
    score  = file width / target
A candidate is taken when it scores higher than the file we hold and passes the same-artwork gate.
The verdict says both numbers, so the next reader sees what was refused and why.
"""
import io
import json
import math
import os
import re
import subprocess
import sys

from PIL import Image, ImageFilter, ImageOps

D = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'frontend', 'assets', 'logos')
UA = ("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 "
      "(KHTML, like Gecko) Chrome/131.0 Safari/537.36")

BOX_W, BOX_H, DPR = 460.0, 64.0, 3.0   # the largest surface: the desktop hero, 460 x 64 CSS


def fetch(url, timeout=25):
    r = subprocess.run(['curl', '-sS', '-L', '--compressed', '--max-time', str(timeout),
                        '-A', UA, url], capture_output=True, timeout=timeout + 8)
    return r.stdout if r.returncode == 0 else None


def open_image(data):
    try:
        im = Image.open(io.BytesIO(data))
        im.load()
        return im
    except Exception:
        return None


def svg_viewbox(data):
    s = data[:20000].decode('utf-8', 'ignore')
    m = re.search(r'viewBox\s*=\s*["\']\s*([-\d.]+)[ ,]+([-\d.]+)[ ,]+([-\d.]+)[ ,]+([-\d.]+)', s)
    if m:
        return float(m.group(3)), float(m.group(4))
    return None, None


def ink_grid(im, n=32):
    """Blurred alpha (or luminance-inverted) grid, the shape the pass compared."""
    im = im.convert('RGBA')
    bg = Image.new('RGBA', im.size, (255, 255, 255, 255))
    flat = Image.alpha_composite(bg, im).convert('L')
    flat = ImageOps.invert(flat)                       # ink dark -> high
    small = flat.resize((n, n), Image.LANCZOS).filter(ImageFilter.GaussianBlur(1.0))
    return [p / 255.0 for p in small.getdata()]


def corr(a, b):
    n = len(a)
    ma, mb = sum(a) / n, sum(b) / n
    va = sum((x - ma) ** 2 for x in a)
    vb = sum((y - mb) ** 2 for y in b)
    if va <= 1e-9 or vb <= 1e-9:
        return 0.0
    return sum((x - ma) * (y - mb) for x, y in zip(a, b)) / math.sqrt(va * vb)


def iou(a, b, thr=0.25):
    ia = [i for i, v in enumerate(a) if v > thr]
    ib = {i for i, v in enumerate(b) if v > thr}
    if not ia and not ib:
        return 1.0
    inter = sum(1 for i in ia if i in ib)
    union = len(set(ia) | ib)
    return inter / union if union else 0.0


def legibility(im, drawn_css_w, dpr=DPR):
    """Render the candidate at the pixel size the box asks for on white, and read the ink back."""
    w = max(1, int(round(drawn_css_w * dpr)))
    h = max(1, int(round(drawn_css_w * dpr * im.size[1] / im.size[0])))
    bg = Image.new('RGBA', (w, h), (255, 255, 255, 255))
    flat = Image.alpha_composite(bg, im.convert('RGBA').resize((w, h), Image.LANCZOS)).convert('L')
    px = list(flat.getdata())
    ink = sum(1 for p in px if p < 200) / len(px)
    px.sort()
    p5 = px[max(0, len(px) // 20)]
    return {'inkCoverage': round(ink, 4), 'darkest5pct': p5}


def judge(rec):
    """Score one provider's candidate against the file it would replace."""
    out = {'slug': rec['slug'], 'name': rec.get('name'), 'old': rec['old'],
           'cand': rec['cand'], 'candW': rec['candW'], 'oldW': rec['oldWidth']}
    old_path = os.path.join(D, rec['old'])
    try:
        old = Image.open(old_path)
        old.load()
    except Exception:
        out['verdict'] = 'refused'
        out['reason'] = 'the file we hold could not be read'
        return out
    data = fetch(rec['cand'])
    if not data:
        out['verdict'] = 'refused'
        out['reason'] = 'the candidate did not answer'
        return out
    is_svg = data[:400].lstrip().lower().startswith((b'<svg', b'<?xml')) or b'<svg' in data[:2000]
    if is_svg:
        vw, vh = svg_viewbox(data)
        cand_w, cand_h = (vw or rec['candW'] or 1000), (vh or 100)
        out['format'] = 'svg'
    else:
        im = open_image(data)
        if im is None:
            out['verdict'] = 'refused'
            out['reason'] = 'the candidate was not a usable image'
            return out
        cand_w, cand_h = im.size
        out['format'] = im.format.lower() if im.format else 'raster'
    aspect_old = old.size[0] / old.size[1]
    aspect_new = cand_w / cand_h if cand_h else aspect_old
    target = min(BOX_W, aspect_old * BOX_H) * DPR
    out['target'] = round(target)
    out['oldScore'] = round(old.size[0] / target, 2)
    out['candScore'] = round(cand_w / target, 2) if not is_svg else 'vector'
    # same-artwork gate
    if not is_svg:
        a = ink_grid(old)
        b = ink_grid(im)
        c, i = corr(a, b), iou(a, b)
        out['corr'], out['iou'] = round(c, 2), round(i, 2)
        out['aspect'] = '%s vs %s' % (round(aspect_old, 2), round(aspect_new, 2))
        if abs(aspect_new / aspect_old - 1) > 0.10:
            out['verdict'] = 'refused'
            out['reason'] = 'a different lockup: aspect %s vs %s' % (out['aspect'], round(aspect_old, 2))
            return out
        if c < 0.78 or i < 0.55:
            out['verdict'] = 'refused'
            out['reason'] = 'not the same drawing: corr %s, iou %s' % (out['corr'], out['iou'])
            return out
        out['legible'] = legibility(im, min(BOX_W, aspect_old * BOX_H))
        if out['legible']['inkCoverage'] < 0.01:
            out['verdict'] = 'refused'
            out['reason'] = 'illegible on the white card at ratio 3: ink coverage %s' % out['legible']['inkCoverage']
            return out
        if cand_w <= old.size[0]:
            out['verdict'] = 'refused'
            out['reason'] = 'no wider than the file we hold (%d vs %d)' % (cand_w, old.size[0])
            return out
        out['verdict'] = 'take'
        out['reason'] = ('%d px against a box that asks for %d at ratio 3; we hold %d'
                         % (cand_w, target, old.size[0]))
        return out
    # a vector is sharp at every size; only the lockup has to match, and we cannot compare
    # a raster ink grid with markup, so it is recorded for the eye with its viewBox
    out['verdict'] = 'take-svg'
    out['reason'] = ('vector, viewBox %sx%s, against a box that asks for %d at ratio 3; we hold %d'
                     % (round(cand_w), round(cand_h), target, old.size[0]))
    return out


if __name__ == '__main__':
    src = sys.argv[1]
    rows = json.load(open(src))
    results = []
    for rec in rows:
        r = judge(rec)
        results.append(r)
        print('%-42s %-9s %s' % (r['slug'][:42], r['verdict'], r['reason'][:96]))
    json.dump(results, open(src.replace('.json', '-judged.json'), 'w'), indent=1)
    import collections
    print(collections.Counter(r['verdict'] for r in results))
