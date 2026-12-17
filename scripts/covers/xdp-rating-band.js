'use strict';
/*
 * Coursera's generated XDP artwork prints the course's rating and student count INSIDE the picture:
 * "★★★★½ 4.4 (43) | 17K Students". A card that paints it shows two ratings at once, ours in the chip
 * and theirs in the JPEG, and theirs cannot be corrected when the course page moves on - the page for
 * that same course reads 4.5 with 46 reviews today. So the number is removed from the pixels and the
 * picture is kept.
 *
 * HOW THE BAND IS FOUND. Per image, never a fixed strip: the posters put the rating line at one of
 * four heights depending on how many lines the title takes (0.400 for one, 0.336 for two, 0.272 for
 * three, 0.200 for four), and a strip wide enough to cover all four is 22% of the image and starts
 * eating two-line titles. So: the background is the dominant colour in the left 60%; ink is any pixel
 * more than 90 (summed RGB) away from it; the rating line is the last band shorter than 6% of the
 * height above the first tall band (the title); its horizontal extent is the contiguous ink run from
 * the left edge, so a provider logo sitting further right is not touched.
 *
 * One constant is worth knowing: on the 2,044 posters this rule measures, rating_top - title_top is
 * -0.104 whatever the title's line count. The four values above are the same fact seen from the top
 * of the image; the title's own position carries the variant. Do not re-derive the four-value table
 * as if it were the rule.
 *
 * THE RESIDUE CHECK. A fill that stops one pixel short leaves the star-tips above the title as a
 * smudge nobody can name, so after filling we re-measure the ink in the filled rows plus 1% either
 * side and grow the padding until it is clear, up to eight times. A poster that never comes clear is
 * reported as failed and keeps its file untouched: the caller then records masked=false, and the card
 * falls back to its plate. A flag that says "masked" when the number is still there would be worse
 * than no mask at all.
 *
 * Measured on the catalogue: 2,047 of 2,133 masked clean, 86 did not (4.0%). Those 86 are light
 * posters - mean luminance 124 against 97 - where white rating text does not clear an ink threshold
 * set against the background.
 */
const sharp = require('sharp');

const INK_DISTANCE = 90;
const MIN_BAND_INK = 0.012;
const TALL_BAND = 0.06;
const WORK_WIDTH = 240;
const RESIDUE_LIMIT = 0.004;

async function profile(buf, distance) {
  const DIST = distance || INK_DISTANCE;
  const img = sharp(buf, { failOn: 'none' });
  const meta = await img.metadata();
  const w = WORK_WIDTH;
  const h = Math.max(1, Math.round(WORK_WIDTH * meta.height / meta.width));
  const { data } = await img.resize(w, h, { fit: 'fill' }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const counts = new Map();
  const lim = Math.floor(w * 0.6);
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < lim; x += 1) {
      const i = (y * w + x) * 3;
      const k = ((data[i] >> 3) << 10) | ((data[i + 1] >> 3) << 5) | (data[i + 2] >> 3);
      counts.set(k, (counts.get(k) || 0) + 1);
    }
  }
  let best = -1;
  let bestN = -1;
  for (const [k, n] of counts) if (n > bestN) { bestN = n; best = k; }
  const bg = [((best >> 10) & 31) << 3, ((best >> 5) & 31) << 3, (best & 31) << 3];
  const isInk = (x, y) => {
    const i = (y * w + x) * 3;
    return Math.abs(data[i] - bg[0]) + Math.abs(data[i + 1] - bg[1]) + Math.abs(data[i + 2] - bg[2]) > DIST;
  };
  const rowInk = new Array(h).fill(0);
  const limX = Math.floor(w * 0.62);
  for (let y = 0; y < h; y += 1) {
    let c = 0;
    for (let x = 0; x < limX; x += 1) if (isInk(x, y)) c += 1;
    rowInk[y] = c / limX;
  }
  return { bg, rowInk, w, h, isInk };
}

function bandsOf(rowInk, h) {
  const max = Math.max(...rowInk);
  const thr = Math.max(MIN_BAND_INK, max * 0.15);
  const bands = [];
  let start = null;
  for (let y = 0; y < h; y += 1) {
    if (rowInk[y] > thr && start === null) start = y;
    else if (rowInk[y] <= thr && start !== null) {
      if (y - start >= 2) bands.push([start, y]);
      start = null;
    }
  }
  if (start !== null && h - start >= 2) bands.push([start, h]);
  const merged = [];
  for (const b of bands) {
    const last = merged[merged.length - 1];
    if (last && b[0] - last[1] <= 2) last[1] = b[1];
    else merged.push([b[0], b[1]]);
  }
  return merged;
}

/* The rating band: the last short band above the first tall (title) band, wordmark excluded. */
function ratingBand(prof) {
  const { rowInk, h, w, isInk } = prof;
  const bands = bandsOf(rowInk, h).filter((b) => b[0] / h < 0.80);
  if (!bands.length) return null;
  const firstTall = bands.findIndex((b) => (b[1] - b[0]) / h >= TALL_BAND);
  let pick = null;
  if (firstTall >= 0) {
    const short = bands.slice(0, firstTall).filter((b) => (b[1] - b[0]) / h < TALL_BAND);
    pick = short.length ? short[short.length - 1] : null;
  } else {
    pick = bands.find((b) => b[0] / h > 0.10) || bands[0];
  }
  if (!pick) return null;
  let x0 = null;
  let x1 = null;
  let gap = 0;
  const gapMax = Math.max(2, Math.round(w * 0.04));
  for (let x = 0; x < w; x += 1) {
    let any = false;
    for (let y = pick[0]; y < pick[1]; y += 1) if (isInk(x, y)) { any = true; break; }
    if (any) { if (x0 === null) x0 = x; x1 = x; gap = 0; } else if (x0 !== null) { gap += 1; if (gap > gapMax) break; }
  }
  if (x0 === null) return null;
  return { rows: [pick[0] / h, pick[1] / h], cols: [x0 / w, Math.min(1, (x1 + 1) / w)] };
}

/* Fill the band with the poster's own background colour, growing the fill until no ink is left. */
async function maskBuffer(buf, distance) {
  const prof = await profile(buf, distance);
  const band = ratingBand(prof);
  if (!band) return { ok: false, reason: 'no-rating-band' };
  let padTop = 0.004;
  let padBottom = 0.004;
  let padSide = 0.004;
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const meta = await sharp(buf, { failOn: 'none' }).metadata();
    const W = meta.width;
    const H = meta.height;
    const y0 = Math.max(0, Math.floor(band.rows[0] * H) - Math.max(1, Math.round(H * padTop)));
    const y1 = Math.min(H, Math.ceil(band.rows[1] * H) + Math.max(1, Math.round(H * padBottom)));
    const x0 = Math.max(0, Math.floor(band.cols[0] * W) - Math.max(1, Math.round(W * padSide)));
    const x1 = Math.min(W, Math.ceil(band.cols[1] * W) + Math.max(1, Math.round(W * padSide)));
    const patch = await sharp({
      create: { width: x1 - x0, height: y1 - y0, channels: 3, background: { r: prof.bg[0], g: prof.bg[1], b: prof.bg[2] } },
    }).png().toBuffer();
    const out = await sharp(buf, { failOn: 'none' })
      .composite([{ input: patch, left: x0, top: y0 }])
      .webp({ quality: 90, effort: 4 })
      .toBuffer();
    const after = await profile(out, distance);
    const lo = Math.max(0, Math.floor((y0 / H - 0.01) * after.h));
    const hi = Math.min(after.h, Math.ceil((y1 / H + 0.01) * after.h));
    let worst = 0;
    for (let y = lo; y < hi; y += 1) if (after.rowInk[y] > worst) worst = after.rowInk[y];
    if (worst <= RESIDUE_LIMIT) return { ok: true, buf: out, band, rect: { x0, y0, x1, y1 }, attempts: attempt + 1 };
    padTop += 0.006;
    padBottom += 0.006;
    padSide += 0.004;
  }
  return { ok: false, reason: 'residue' };
}

module.exports = { maskBuffer, profile, ratingBand };
