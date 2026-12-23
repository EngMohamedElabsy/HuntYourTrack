#!/usr/bin/env node
/* Build the flag sheet the region menus draw from.
 *
 * Why a sheet and not a flag emoji: a regional-indicator pair is only a flag where the operating
 * system has an emoji font that draws one. Apple's does; Windows' does not, so Chrome on Windows
 * paints "EG" where a Mac paints a flag - the same row, two different products. The menus keep the
 * emoji where the browser paints a real flag (js/region-mark.js measures that), and everything else
 * falls back to this one image, so the flag is a picture every machine can draw.
 *
 * Why one image and not one file per country: a list of 148 rows would be 148 requests. This is a
 * single sheet fetched the first time a menu opens, never on first paint, and cached after.
 *
 * Source: lipis/flag-icons (MIT), the 4x3 set. The sheet is a grid of fixed cells; a row names its
 * cell in frontend/data/region-flags.json (x, y), so the page needs no mapping of its own.
 *
 * Usage:
 *   npm i --no-save flag-icons@7.2.3 sharp
 *   node scripts/build/build-flags-sprite.mjs [--cell 40x30] [--cols 14] [--check]
 *
 * --check exits 1 if the sheet or the data disagree with the source, so CI can catch a country
 * added to a facet without a flag.
 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(import.meta.dirname, '..');
const DATA = path.join(ROOT, 'frontend/data/region-flags.json');
const OUT = path.join(ROOT, 'frontend/assets/flags/flags-4x3.png');

function arg(name, fallback) {
  const i = process.argv.indexOf('--' + name);
  return i > 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}
/* the defaults are the committed sheet's geometry, so a bare --check compares against what is
   actually in the tree instead of rebuilding a different size and calling it out of date */
const CELL = arg('cell', '60x45').split('x').map(Number);
const COLS = Number(arg('cols', '14'));
const CHECK = process.argv.includes('--check');

const SRC = [
  path.join(ROOT, 'node_modules/flag-icons/flags/4x3'),
  '/tmp/fi/package/flags/4x3',
].find((p) => fs.existsSync(p));

const data = JSON.parse(fs.readFileSync(DATA, 'utf8'));
const values = Object.entries(data).filter(([k]) => k !== '_meta');

const countries = values
  .filter(([, v]) => v.kind === 'country' && v.code)
  /* heaviest first: the rows a reader actually sees at the top of the menu are the ones in the
     first cells, so the sheet reads in the order the facet does */
  .sort((a, b) => (b[1].count || 0) - (a[1].count || 0) || a[0].localeCompare(b[0]));

if (!SRC) {
  console.error('flag-icons is not installed: npm i --no-save flag-icons@7.2.3');
  process.exit(2);
}
const missing = countries.filter(([, v]) => !fs.existsSync(path.join(SRC, v.code + '.svg')));
if (missing.length) {
  console.error('no source flag for: ' + missing.map(([n, v]) => n + ' (' + v.code + ')').join(', '));
  process.exit(2);
}

const sharp = require('sharp');
const rows = Math.ceil(countries.length / COLS);
const width = COLS * CELL[0];
const height = rows * CELL[1];
const positions = new Map();
const composite = [];

for (let i = 0; i < countries.length; i++) {
  const [name, v] = countries[i];
  const x = i % COLS;
  const y = Math.floor(i / COLS);
  positions.set(name, { x, y });
  composite.push({
    input: await sharp(path.join(SRC, v.code + '.svg'), { density: 96 * 4 })
      .resize(CELL[0], CELL[1], { fit: 'fill' })
      .png()
      .toBuffer(),
    left: x * CELL[0],
    top: y * CELL[1],
  });
}

const png = await sharp({ create: { width, height, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
  .composite(composite)
  .png({ compressionLevel: 9, palette: true, quality: 90 })
  .toBuffer();

/* The data says where each country's cell is, and what the sheet is, so the runtime needs no
   arithmetic and a missing flag shows up in the data rather than as an empty box. */
let changed = 0;
for (const [name, v] of values) {
  const pos = positions.get(name);
  if (v.kind === 'country' && pos) {
    if (v.flag !== true || v.x !== pos.x || v.y !== pos.y) changed++;
    v.flag = true;
    v.x = pos.x;
    v.y = pos.y;
    delete v.sprite_missing;
  } else if (v.kind === 'country') {
    v.flag = false;
    v.sprite_missing = true;
    changed++;
  } else {
    delete v.x;
    delete v.y;
  }
}

data._meta = data._meta || {};
data._meta.sprite = {
  file: 'frontend/assets/flags/flags-4x3.png',
  cell: CELL,
  /* the size a flag is drawn at on screen: the sheet is three times that, so a phone with a 3x
     screen gets the flag at its own density and a 1x screen downscales it */
  display: [CELL[0] / 3, CELL[1] / 3],
  cols: COLS,
  rows,
  width,
  height,
  bytes: png.length,
  source: 'lipis/flag-icons (MIT), 4x3',
};
data._meta.with_sprite_flag = countries.length;
data._meta.with_flag = countries.length;

const json = JSON.stringify(data, null, 1) + '\n';

if (CHECK) {
  const samePng = fs.existsSync(OUT) && fs.readFileSync(OUT).equals(png);
  const sameJson = fs.readFileSync(DATA, 'utf8') === json;
  if (!samePng || !sameJson) {
    console.error('flags sheet is out of date: run node scripts/build/build-flags-sprite.mjs');
    process.exit(1);
  }
  console.log('flags sheet is current: ' + countries.length + ' flags, ' + width + 'x' + height);
  process.exit(0);
}

fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, png);
fs.writeFileSync(DATA, json);
console.log(JSON.stringify({
  flags: countries.length,
  sheet: path.relative(ROOT, OUT),
  size: width + 'x' + height,
  bytes: png.length,
  dataRowsUpdated: changed,
}, null, 1));
