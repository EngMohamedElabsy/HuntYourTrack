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

/* An SVG states its own ink: every fill and stroke in the file is a colour somebody chose, and the
   same contrast test applies to them. Without this an SVG mark was "unmeasured", which meant no
   plate could be chosen for it - Amazon Web Services' navy letters vanished on the dark theme's
   plate while the file plainly said what colour they are. */
function measureSvg(text) {
  const colours = new Set();
  const add = (hex) => {
    const value = String(hex).trim();
    const short = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/i.exec(value);
    if (short) { colours.add(parseInt(short[1] + short[1], 16) + ',' + parseInt(short[2] + short[2], 16) + ',' + parseInt(short[3] + short[3], 16)); return; }
    const long = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(value);
    if (long) { colours.add(parseInt(long[1], 16) + ',' + parseInt(long[2], 16) + ',' + parseInt(long[3], 16)); return; }
    if (/^black$/i.test(value)) colours.add('0,0,0');
    if (/^white$/i.test(value)) colours.add('255,255,255');
  };
  const re = /(?:fill|stroke|stop-color)\s*[:=]\s*["']?\s*(#[0-9a-fA-F]{3,8}|black|white)/g;
  let m;
  while ((m = re.exec(text))) add(m[1]);
  if (!colours.size) return { kind: 'unmeasured', why: 'svg states no colour it draws with' };
  const white = luminance(parseHex(PLATE));
  const dark = luminance(parseHex(DARK));
  let bestWhite = 0;
  let bestDark = 0;
  for (const colour of colours) {
    const l = luminance(colour.split(',').map(Number));
    bestWhite = Math.max(bestWhite, contrast(l, white));
    bestDark = Math.max(bestDark, contrast(l, dark));
  }
  const round = (n) => Math.round(n * 100) / 100;
  return {
    kind: bestWhite < INVISIBLE ? 'light' : 'dark',
    white: round(bestWhite),
    dark: round(bestDark),
    ink: 0.01,
    source: 'svg',
  };
}

function measure(file) {
  let buf;
  try {
    buf = fs.readFileSync(path.join(LOGO_DIR, file));
  } catch (err) {
    /* A row that draws a file which is not in the folder is a failure with a name, not a stack
       trace: the guard's job is to say which file is missing, and an exception here stops the
       whole run before it can. */
    return { kind: 'missing', why: err.code === 'ENOENT' ? 'no such file in assets/logos' : err.message };
  }
  if (/\.svg$/i.test(file)) return measureSvg(buf.toString('utf8'));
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
  /* The details page and the provider page draw a provider's mark as the file it publishes, and
     since the pair registry those can be files bySlug never named - the wordmark half of a pair, or
     a symbol cut from a lockup. A file the pages draw and this record does not measure is a mark
     whose ink nobody knows, which is how a black wordmark ended up on the dark theme's plate. */
  for (const pair of Object.values(logos.pairBySlug || {})) {
    if (!pair) continue;
    if (pair.symbol) files.add(String(pair.symbol));
    if (pair.wordmark) files.add(String(pair.wordmark));
  }
  return [...files].sort();
}

function build() {
  const byFile = {};
  const counts = { dark: 0, light: 0, blank: 0, unmeasured: 0 };
  for (const file of drawnFiles()) {
    const m = measure(file);
    byFile[file] = m;
    /* a missing file is a failure at check time, not a state the record keeps: counting it here
       would move the shipped record every time a file went absent, which is the one moment nobody
       wants a data change */
    if (counts[m.kind] !== undefined) counts[m.kind] += 1;
  }
  return { plate: PLATE, dark: DARK, invisibleBelow: INVISIBLE, counts, byFile };
}

/* The rule, as a function of two records rather than of the filesystem, so a test can hold it in
 * both directions without writing to the repository. `measured` is what the files are now, `stated`
 * is what frontend/data/mark-ink.json shipped.
 *
 * Three kinds are decided here and they are not the same kind of thing:
 *   blank      - drawn, and there is no ink in it at all. Nothing to show and nothing to invert,
 *                so the slot is an empty plate. Fatal.
 *   unmeasured - drawn, and this tool cannot read the file. That is not a verdict, it is an
 *                absence of one, and an absence of one is exactly how a white-ink mark went
 *                unnoticed: nobody could tell it from an empty file. Fatal when the set grows, so a
 *                new mark cannot arrive unmeasured; the files already in that set are named with
 *                the reason and the way out rather than a count on its own.
 *   light      - measured, and its ink is the plate's own colour. NOT fatal: the chip inverts a
 *                light mark (frontend/css/screens.css, .hyt-logo-box[data-ink="light"] img), which
 *                is the treatment a mark drawn for a dark background needs. Failing here would
 *                refuse a state the renderer handles, so it is reported instead.
 */
function inkProblems(measured, stated) {
  const fatal = [];
  const notes = [];
  const was = (stated && stated.byFile) || {};

  const missing = Object.keys(measured.byFile).filter((f) => measured.byFile[f].kind === 'missing').sort();
  if (missing.length) {
    fatal.push('MISSING: ' + missing.length + ' row(s) draw a file that is not in frontend/assets/logos, so the');
    fatal.push('chip asks for a mark that cannot be served and falls back to initials:');
    missing.forEach((f) => fatal.push('  ' + f + ' - ' + (measured.byFile[f].why || 'missing')));
  }

  const blank = Object.keys(measured.byFile).filter((f) => measured.byFile[f].kind === 'blank').sort();
  if (blank.length) {
    fatal.push('NO-INK: ' + blank.length + ' drawn mark(s) contain no ink at all, so the chip has nothing to show:');
    blank.forEach((f) => fatal.push('  ' + f));
  }

  const unmeasured = Object.keys(measured.byFile).filter((f) => measured.byFile[f].kind === 'unmeasured').sort();
  const known = unmeasured.filter((f) => was[f] && was[f].kind === 'unmeasured');
  const fresh = unmeasured.filter((f) => !known.includes(f));
  if (fresh.length) {
    fatal.push('UNMEASURED: ' + fresh.length + ' drawn mark(s) arrived without an ink measurement, so nothing can');
    fatal.push('say whether the chip would show a mark or an empty plate there. Each one is a file this tool');
    fatal.push('cannot decode (it reads PNG without a dependency); measure it the way the other marks in its');
    fatal.push('format were measured, or do not draw it:');
    fresh.forEach((f) => {
      const why = measured.byFile[f].why || 'no reason recorded';
      fatal.push('  ' + f + ' - ' + why);
    });
  }
  if (known.length) {
    notes.push(known.length + ' drawn mark(s) are recorded as unmeasured and were already so before this run: '
      + known.slice(0, 6).join(', ') + (known.length > 6 ? ', and ' + (known.length - 6) + ' more' : ''));
  }

  const light = Object.keys(measured.byFile).filter((f) => measured.byFile[f].kind === 'light').sort();
  if (light.length) {
    notes.push(light.length + ' drawn mark(s) carry light ink and are inverted on the plate by the chip, '
      + 'which is the treatment they are measured for: ' + light.slice(0, 6).join(', ')
      + (light.length > 6 ? ', and ' + (light.length - 6) + ' more' : ''));
  }

  const stale = [];
  for (const [file, m] of Object.entries(measured.byFile)) {
    const before = was[file];
    if (!before) { stale.push(file + ': drawn, and the record has no entry for it'); continue; }
    if (before.kind !== m.kind || before.white !== m.white || before.dark !== m.dark || before.ink !== m.ink) {
      stale.push(file + ': record says ' + before.kind + ' (white ' + before.white + ', dark ' + before.dark
        + ', ink ' + before.ink + '), the file measures ' + m.kind + ' (white ' + m.white + ', dark '
        + m.dark + ', ink ' + m.ink + ')');
    }
  }
  for (const file of Object.keys(was)) {
    if (!measured.byFile[file]) stale.push(file + ': recorded, and no row draws it any more');
  }
  if (stale.length) {
    fatal.push('STALE: the record disagrees with the files (' + stale.length + '):');
    stale.slice(0, 20).forEach((line) => fatal.push('  ' + line));
    if (stale.length > 20) fatal.push('  ... and ' + (stale.length - 20) + ' more');
  }
  return { fatal, notes };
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
  const stated = shipped ? JSON.parse(shipped) : { byFile: {}, counts: {} };
  const { fatal, notes } = inkProblems(measured, stated);
  notes.forEach((line) => console.log('[mark-ink] note: ' + line));
  if (fatal.length) {
    fatal.forEach((line) => console.error('[mark-ink] ' + line));
    process.exit(1);
  }
  console.log('[mark-ink] ' + Object.keys(measured.byFile).length + ' drawn file(s) match the record: '
    + measured.counts.dark + ' dark, ' + measured.counts.light + ' light, '
    + measured.counts.blank + ' blank, ' + measured.counts.unmeasured + ' unmeasured');
}

if (require.main === module) main();

module.exports = { inkProblems, measure, drawnFiles };
