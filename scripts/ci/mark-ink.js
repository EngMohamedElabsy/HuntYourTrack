'use strict';
/**
 * frontend/data/mark-ink.json: what colour each mark's own ink is, measured from the file.
 *
 * A chip paints a mark in the mark's own colours on a white plate (frontend/css/screens.css,
 * .hyt-logo-box background var(--neutral-0), white in both themes). A mark drawn in white ink is
 * therefore invisible there - not broken, invisible - and the card shows an empty white square with
 * the initials already removed. Eleven files in this folder are exactly that, and one has no ink at
 * all. Nothing measured it, so nothing could tell a white mark from a missing one.
 *
 * This script measures every PNG the site draws and records two numbers and a classification per
 * file: the best contrast any of its ink reaches against the white plate, the same against a
 * near-black one, and whether the mark is dark, light (the plate's own colour) or blank (no ink).
 * The renderer reads the record, the guard (scripts/ci/verify-mark-ink.js) recomputes it, and the
 * two cannot disagree without a build failing.
 *
 * The record is this script's alone. provider-logos.json drifted because two writers owned it; a
 * measurement written by one script cannot do that, and --check is that same script reading the
 * shipped file back, so the file and the check on it cannot be two opinions.
 *
 * Usage: node scripts/ci/mark-ink.js [--check]
 *   --check  compare with the shipped file instead of writing it, and exit non-zero on any
 *            difference or on a drawn mark with no ink at all
 */
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const ROOT = path.resolve(__dirname, '..', '..');
const LOGO_DIR = path.join(ROOT, 'frontend/assets/logos');
const PROVIDER_LOGOS = path.join(ROOT, 'frontend/data/provider-logos.json');
const OUT = path.join(ROOT, 'frontend/data/mark-ink.json');

/* The plate the chip paints, as CSS states it. Kept here as a value rather than read from the
   stylesheet: a guard that parses CSS to find the colour it is checking against can be satisfied by
   editing the parse, and this number is a decision, not a measurement. */
const PLATE = '#ffffff';
/* A near-black surface, for the band and the jacket, which force the mark to white with
   filter: brightness(0) invert(1) and so show its shape whatever colour it is. */
const DARK = '#111111';
/* Below this, the ink is the plate's own colour: the mark cannot be seen on it. WCAG's 3:1 is the
   bar for a graphic that has to be read; 1.35 is the bar for "is there anything here at all". */
const INVISIBLE = 1.35;

function luminance(rgb) {
  const channel = (c) => { const v = c / 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
  return 0.2126 * channel(rgb[0]) + 0.7152 * channel(rgb[1]) + 0.0722 * channel(rgb[2]);
}
function contrast(a, b) {
  const hi = Math.max(a, b);
  const lo = Math.min(a, b);
  return (hi + 0.05) / (lo + 0.05);
}
function parseHex(hex) {
  return [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
}

/* A PNG decoder for the 8-bit colour types these files use, so this needs no dependency. Returns
   the distinct opaque-enough pixels, capped: a mark's ink is decided by the colours present, not by
   how many pixels carry each. */
function pngPixels(buf) {
  if (buf.slice(0, 8).toString('hex') !== '89504e470d0a1a0a') return { unsupported: 'not a png' };
  let off = 8;
  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  let palette = null;
  let trns = null;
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
  if (bitDepth !== 8) return { unsupported: 'bit depth ' + bitDepth };
  const channels = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[colorType];
  if (!channels) return { unsupported: 'colour type ' + colorType };
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const bpp = channels;
  const stride = width * bpp;
  const out = Buffer.alloc(height * stride);
  let pos = 0;
  for (let y = 0; y < height; y += 1) {
    const filter = raw[pos];
    pos += 1;
    const line = raw.slice(pos, pos + stride);
    pos += stride;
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
        const pa = Math.abs(p - a);
        const pb = Math.abs(p - b);
        const pc = Math.abs(p - c);
        v = (v + ((pa <= pb && pa <= pc) ? a : (pb <= pc ? b : c))) & 255;
      }
      cur[x] = v;
    }
  }
  const colours = new Set();
  let ink = 0;
  let total = 0;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const i = y * stride + x * bpp;
      total += 1;
      let r; let g; let b; let alpha = 255;
      if (colorType === 6) { r = out[i]; g = out[i + 1]; b = out[i + 2]; alpha = out[i + 3]; }
      else if (colorType === 2) { r = out[i]; g = out[i + 1]; b = out[i + 2]; }
      else if (colorType === 0) { r = out[i]; g = out[i]; b = out[i]; }
      else if (colorType === 4) { r = out[i]; g = out[i]; b = out[i]; alpha = out[i + 1]; }
      else { const idx = out[i]; r = palette[idx * 3]; g = palette[idx * 3 + 1]; b = palette[idx * 3 + 2]; if (trns && idx < trns.length) alpha = trns[idx]; }
      if (alpha > 16) { ink += 1; colours.add(r + ',' + g + ',' + b); }
    }
  }
  return { width, height, ink, total, colours: [...colours] };
}

function measure(file) {
  const buf = fs.readFileSync(path.join(LOGO_DIR, file));
  const png = pngPixels(buf);
  if (png.unsupported) return { kind: 'unmeasured', why: png.unsupported };
  if (!png.ink) return { kind: 'blank', ink: 0, width: png.width, height: png.height };
  const white = luminance(parseHex(PLATE));
  const dark = luminance(parseHex(DARK));
  let bestWhite = 0;
  let bestDark = 0;
  for (const colour of png.colours) {
    const l = luminance(colour.split(',').map(Number));
    bestWhite = Math.max(bestWhite, contrast(l, white));
    bestDark = Math.max(bestDark, contrast(l, dark));
  }
  const round = (n) => Math.round(n * 100) / 100;
  return {
    kind: bestWhite < INVISIBLE ? 'light' : 'dark',
    white: round(bestWhite),
    dark: round(bestDark),
    ink: Math.round((png.ink / png.total) * 1000) / 1000,
  };
}

function drawnFiles() {
  const logos = JSON.parse(fs.readFileSync(PROVIDER_LOGOS, 'utf8'));
  const files = new Set();
  for (const map of ['bySlug', 'byName']) {
    for (const value of Object.values(logos[map] || {})) if (value) files.add(String(value));
  }
  return [...files].sort();
}

function build() {
  const byFile = {};
  const counts = { dark: 0, light: 0, blank: 0, unmeasured: 0 };
  for (const file of drawnFiles()) {
    const m = measure(file);
    byFile[file] = m;
    counts[m.kind] += 1;
  }
  return { plate: PLATE, dark: DARK, invisibleBelow: INVISIBLE, counts, byFile };
}

function main() {
  const check = process.argv.includes('--check');
  const measured = build();
  const text = JSON.stringify(measured, null, 1) + '\n';
  if (!check) {
    fs.writeFileSync(OUT, text);
    console.log('[mark-ink] ' + Object.keys(measured.byFile).length + ' drawn file(s): '
      + measured.counts.dark + ' dark, ' + measured.counts.light + ' light, '
      + measured.counts.blank + ' blank, ' + measured.counts.unmeasured + ' unmeasured');
    return;
  }
  const shipped = fs.existsSync(OUT) ? fs.readFileSync(OUT, 'utf8') : '';
  const problems = [];
  if (shipped !== text) {
    const stated = shipped ? JSON.parse(shipped) : { byFile: {} };
    for (const [file, m] of Object.entries(measured.byFile)) {
      const was = (stated.byFile || {})[file];
      if (!was) { problems.push(file + ': drawn, and the record has no entry for it'); continue; }
      if (was.kind !== m.kind || was.white !== m.white || was.dark !== m.dark || was.ink !== m.ink) {
        problems.push(file + ': record says ' + was.kind + ' (white ' + was.white + ', dark ' + was.dark
          + ', ink ' + was.ink + '), the file measures ' + m.kind + ' (white ' + m.white + ', dark '
          + m.dark + ', ink ' + m.ink + ')');
      }
    }
    for (const file of Object.keys((stated.byFile || {}))) {
      if (!measured.byFile[file]) problems.push(file + ': recorded, and no row draws it any more');
    }
  }
  const blank = Object.entries(measured.byFile).filter(([, m]) => m.kind === 'blank').map(([f]) => f);
  if (blank.length) {
    console.error('[mark-ink] NO-INK: these marks are drawn and contain no ink at all, so the chip has nothing to show:');
    blank.forEach((f) => console.error('  ' + f));
  }
  if (problems.length) {
    console.error('[mark-ink] STALE: the record disagrees with the files (' + problems.length + '):');
    problems.slice(0, 20).forEach((line) => console.error('  ' + line));
    if (problems.length > 20) console.error('  ... and ' + (problems.length - 20) + ' more');
  }
  if (problems.length || blank.length) process.exit(1);
  console.log('[mark-ink] ' + Object.keys(measured.byFile).length + ' drawn file(s) match the record: '
    + measured.counts.dark + ' dark, ' + measured.counts.light + ' light, ' + measured.counts.unmeasured + ' unmeasured');
}

main();
