'use strict';
/**
 * A PNG's ink, as a mask, so one file can be asked whether it contains another file's artwork.
 *
 * A provider's mark is recorded as two halves, but a "wordmark" file is not always a word: several
 * of them are the whole lockup, with the symbol drawn again beside the letters (NVIDIA's eye,
 * Harvard's shield). Drawing that half beside the cut symbol draws the symbol twice, which is the
 * defect this exists to catch. Reading the pixels is the only honest way to know: the file's name
 * says wordmark and its own artwork says otherwise.
 *
 * No dependency: the decoder handles the 8-bit colour types these files use, the same subset
 * scripts/ci/mark-ink.js reads, and it is here rather than imported from there because that script
 * is a measurement of colour and this one is a measurement of shape.
 */

/** the colour family of one ink pixel: its hue, or "neutral" when it is a grey or a black or a white */
function hueFamily(r, g, b) {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  if (max - min < 40) return 'neutral';
  let h;
  if (max === r) h = ((g - b) / (max - min)) % 6;
  else if (max === g) h = (b - r) / (max - min) + 2;
  else h = (r - g) / (max - min) + 4;
  return 'hue' + Math.floor(((h * 60 + 360) % 360) / 30);
}

function decode(buf) {
  if (buf.slice(0, 8).toString('hex') !== '89504e470d0a1a0a') return null;
  const zlib = require('zlib');
  let off = 8;
  let width = 0; let height = 0; let bitDepth = 0; let colorType = 0;
  let palette = null; let trns = null;
  const idat = [];
  while (off + 8 <= buf.length) {
    const len = buf.readUInt32BE(off);
    const type = buf.slice(off + 4, off + 8).toString('ascii');
    const data = buf.slice(off + 8, off + 8 + len);
    if (type === 'IHDR') { width = data.readUInt32BE(0); height = data.readUInt32BE(4); bitDepth = data[8]; colorType = data[9]; }
    else if (type === 'IDAT') idat.push(data);
    else if (type === 'PLTE') palette = data;
    else if (type === 'tRNS') trns = data;
    else if (type === 'IEND') break;
    off += 12 + len;
  }
  if (bitDepth !== 8 || !idat.length) return null;
  const channels = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[colorType];
  if (!channels) return null;
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const bpp = channels;
  const stride = width * bpp;
  const out = Buffer.alloc(height * stride);
  let pos = 0;
  for (let y = 0; y < height; y += 1) {
    const filter = raw[pos]; pos += 1;
    const line = raw.slice(pos, pos + stride); pos += stride;
    const prev = y > 0 ? out.slice((y - 1) * stride, y * stride) : Buffer.alloc(stride);
    const cur = out.slice(y * stride, (y + 1) * stride);
    for (let x = 0; x < stride; x += 1) {
      const a = x >= bpp ? cur[x - bpp] : 0;
      const b = prev[x];
      const c = x >= bpp ? prev[x - bpp] : 0;
      let v = line[x];
      if (filter === 1) v = (v + a) & 255;
      else if (filter === 2) v = (v + b) & 255;
      else if (filter === 3) v = (v + ((a + b) >> 1)) & 255;
      else if (filter === 4) {
        const p = a + b - c;
        const pa = Math.abs(p - a); const pb = Math.abs(p - b); const pc = Math.abs(p - c);
        v = (v + ((pa <= pb && pa <= pc) ? a : (pb <= pc ? b : c))) & 255;
      }
      cur[x] = v;
    }
  }
  const mask = new Uint8Array(width * height);
  /* The colours the ink is drawn in, counted: a mark drawn in one colour is a word or a symbol, and
     a mark drawn in two is very often the two of them together. Quantised to five bits a channel so
     anti-aliasing at a glyph's edge is not counted as a colour of its own. */
  const colours = new Map();
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const i = y * stride + x * bpp;
      let alpha = 255;
      let r = 0; let g = 0; let b = 0;
      if (colorType === 6) { r = out[i]; g = out[i + 1]; b = out[i + 2]; alpha = out[i + 3]; }
      else if (colorType === 2) { r = out[i]; g = out[i + 1]; b = out[i + 2]; }
      else if (colorType === 0) { r = out[i]; g = out[i]; b = out[i]; }
      else if (colorType === 4) { r = out[i]; g = out[i]; b = out[i]; alpha = out[i + 1]; }
      else { const idx = out[i]; r = palette[idx * 3]; g = palette[idx * 3 + 1]; b = palette[idx * 3 + 2]; if (trns && idx < trns.length) alpha = trns[idx]; }
      const on = alpha > 16;
      mask[y * width + x] = on ? 1 : 0;
      if (on) {
        const key = hueFamily(r, g, b);
        colours.set(key, (colours.get(key) || 0) + 1);
      }
    }
  }
  return { width, height, mask, colours };
}

/** the ink's own bounding box, so a mark's margins are not read as part of its shape */
function trim(img) {
  let x0 = img.width; let y0 = img.height; let x1 = -1; let y1 = -1;
  for (let y = 0; y < img.height; y += 1) {
    for (let x = 0; x < img.width; x += 1) {
      if (!img.mask[y * img.width + x]) continue;
      if (x < x0) x0 = x; if (x > x1) x1 = x;
      if (y < y0) y0 = y; if (y > y1) y1 = y;
    }
  }
  if (x1 < 0) return null;
  const w = x1 - x0 + 1;
  const h = y1 - y0 + 1;
  const mask = new Uint8Array(w * h);
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) mask[y * w + x] = img.mask[(y + y0) * img.width + (x + x0)];
  }
  return { width: w, height: h, mask };
}

/** resample a trimmed mask to an exact grid, nearest neighbour: shape survives, size does not */
function grid(box, gw, gh) {
  const out = new Uint8Array(gw * gh);
  for (let y = 0; y < gh; y += 1) {
    for (let x = 0; x < gw; x += 1) {
      const sx = Math.min(box.width - 1, Math.floor((x + 0.5) * box.width / gw));
      const sy = Math.min(box.height - 1, Math.floor((y + 0.5) * box.height / gh));
      out[y * gw + x] = box.mask[sy * box.width + sx];
    }
  }
  return out;
}

function iou(a, b, aw, ah, bx) {
  let inter = 0; let uni = 0;
  for (let y = 0; y < ah; y += 1) {
    for (let x = 0; x < aw; x += 1) {
      const av = a[y * aw + x];
      const bv = b[y * aw + (x + bx)];
      if (av && bv) inter += 1;
      if (av || bv) uni += 1;
    }
  }
  return uni ? inter / uni : 0;
}

/**
 * Does `outer` draw `inner` inside itself?
 *
 * Both are trimmed to their ink, scaled to the same height, and the inner shape is slid across the
 * outer one. A symbol that appears in a lockup matches at its own aspect ratio, so the score is the
 * best overlap at the width the symbol's own proportions give it - a word sliding under a symbol
 * scores far lower, because letters do not fill a symbol's silhouette.
 */
function contains(outerFile, innerFile) {
  const o = trim(decode(require('fs').readFileSync(outerFile)));
  const i = trim(decode(require('fs').readFileSync(innerFile)));
  if (!o || !i) return { score: 0, why: 'no ink or unreadable' };
  const H = 24;
  const ow = Math.max(1, Math.round(o.width * H / o.height));
  const iw = Math.max(1, Math.round(i.width * H / i.height));
  if (iw >= ow) return { score: 0, why: 'the symbol is not narrower than the file that would contain it' };
  const og = grid(o, ow, H);
  const ig = grid(i, iw, H);
  let best = 0;
  let bestX = -1;
  for (let bx = 0; bx + iw <= ow; bx += 1) {
    const s = iou(ig, og, iw, H, bx);
    if (s > best) { best = s; bestX = bx; }
  }
  return { score: Math.round(best * 1000) / 1000, atX: bestX, outerWidth: ow, innerWidth: iw };
}

module.exports = { decode, trim, contains };
