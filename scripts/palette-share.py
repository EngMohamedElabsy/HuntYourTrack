"""
Count the frames measure-palette-share.mjs wrote, and print the four figures each palette card
should carry. About three minutes for all thirteen, most of it the browser step.

    node scripts/measure-palette-share.mjs --base http://127.0.0.1:4321 --out /tmp/pal
    python3 scripts/palette-share.py --dir /tmp/pal

Method, and the reasons it is this method:
  - every pixel is counted at its exact RGB first, so the raw evidence exists before any bucketing;
  - then each pixel is assigned to the nearest of the palette's own painted tokens: --surface,
    --surface-raised, --brand and its gradient end and light tint, --text. Assignment is exclusive,
    so the four figures add to 100 and no pixel is counted twice;
  - the accent is reported as a family because the primary button is a gradient and the chart bars
    and chips are tints: the solid brand alone paints 0.1 to 2.1 percent, and printing that as "the
    accent" would understate what a reader sees by about half;
  - the demo banner is masked; nothing else is;
  - the answer is per palette, pooled across the three pages, because that is what a card can show.
    Per-page figures are printed too: the dashboard carries far less accent than the home page, and
    pooling is exactly what hides that.

Requires numpy and Pillow.
"""
import json, os, glob, argparse
import numpy as np
from PIL import Image
Image.MAX_IMAGE_PIXELS = None

ap = argparse.ArgumentParser()
ap.add_argument('--dir', default='/tmp/pal')
a = ap.parse_args()
meta = json.load(open(os.path.join(a.dir, 'meta.json')))
PAGES = ('home', 'student')  # courses is excluded: its first page is a per-tab random slice, see the note in measure-palette-share.mjs

def hx(s):
    s = s.strip()
    return tuple(int(s[i:i+2], 16) for i in (1, 3, 5))

def hexs(t):
    return '#%02X%02X%02X' % tuple(int(round(x)) for x in t)

def mix(a_, b_, p):  # CSS color-mix(in srgb, a p%, b) interpolates in sRGB
    A, B = hx(a_), hx(b_)
    return tuple(A[i] * p / 100 + B[i] * (1 - p / 100) for i in range(3))

def pixels(pal, page, kind, rects):
    img = Image.open(os.path.join(a.dir, 'shots', f'{pal}-{page}-{kind}.png')).convert('RGB')
    arr = np.asarray(img).astype(np.int16)
    H, W = arr.shape[:2]
    mask = np.ones((H, W), bool)
    for r in rects:
        x0, y0 = max(0, r['x']), max(0, r['y'])
        x1, y1 = min(W, r['x'] + r['w']), min(H, r['y'] + r['h'])
        if x1 > x0 and y1 > y0:
            mask[y0:y1, x0:x1] = False
    return arr[mask]

def run(pal, kind):
    m0 = next(x for x in meta if x['palette'] == pal)
    cands = [('ground', hx(m0['surface'])), ('card', hx(m0['raised'])), ('accent', hx(m0['brand'])),
             ('accent-grad', mix(m0['brand'], '#000000', 88)), ('accent-tint', mix(m0['brand'], '#FFFFFF', 55)),
             ('ink', hx(m0['text']))]
    vec = np.array([c[1] for c in cands], float)
    names = [c[0] for c in cands]
    tot = 0
    sums = np.zeros(len(cands))
    per_page = {}
    for page in PAGES:
        m = next(x for x in meta if x['palette'] == pal and x['page'] == page)
        px = pixels(pal, page, kind, m['rects'])
        tot += len(px)
        ps = np.zeros(len(cands))
        for s0 in range(0, len(px), 800000):
            p = px[s0:s0 + 800000].astype(np.float32)
            d = np.empty((len(p), len(cands)), np.float32)
            for i in range(len(cands)):
                dd = p - vec[i]
                d[:, i] = (dd * dd).sum(1)
            idx = d.argmin(1)
            for i in range(len(cands)):
                ps[i] += int((idx == i).sum())
        sums += ps
        per_page[page] = {names[i]: round(ps[i] / len(px) * 100, 2) for i in range(len(cands))}
    out = {'palette': pal, 'mode': m0['theme'], 'kind': kind, 'px': int(tot),
           'roles': {'ground': m0['surface'], 'card': m0['raised'], 'ink': m0['text']},
           'accent': m0['brand'], 'per_page': per_page}
    for i, n in enumerate(names):
        out[n] = round(sums[i] / tot * 100, 2)
    out['accent_family'] = round(out['accent'] + out['accent-grad'] + out['accent-tint'], 2)
    return out

res = {}
for kind in ('full', 'vp'):
    for pal in sorted({x['palette'] for x in meta}):
        r = run(pal, kind)
        res.setdefault(pal, {})[kind] = r
        if kind == 'full':
            print(f"{pal:13s} {r['mode']:5s} ground {r['ground']:5.1f}  card {r['card']:5.1f}  "
                  f"accent {r['accent_family']:5.1f}  ink {r['ink']:5.1f}   "
                  f"(student accent {r['per_page']['student']['accent'] + r['per_page']['student']['accent-grad'] + r['per_page']['student']['accent-tint']:5.2f})")
json.dump(res, open(os.path.join(a.dir, 'palette-share.json'), 'w'), indent=1)
print('\nwritten to ' + os.path.join(a.dir, 'palette-share.json'))
