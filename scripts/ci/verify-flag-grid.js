#!/usr/bin/env node
'use strict';
/**
 * The flag sprite and the CSS have to agree about its grid.
 *
 *   node scripts/ci/verify-flag-grid.js
 *
 * Every flag in the product is one cell of frontend/assets/flags/flags-4x3.png, addressed by two
 * numbers from frontend/data/region-flags.json and drawn at the size js/region-mark.js publishes on
 * the root. popover-menu.css carries the same numbers as defaults, for the case where a page opens a
 * menu without ever loading the flag map.
 *
 * A regenerated sheet with a different grid, or a cell size edited in one place and not the other,
 * does not fail anything: every flag simply paints a neighbouring cell or a blank one, and nobody
 * sees an error. That is what this checks - the sheet's real pixels against the grid the data
 * implies, and both against the defaults the CSS would fall back to.
 */
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..', '..');
const SHEET = path.join(ROOT, 'frontend', 'assets', 'flags', 'flags-4x3.png');
const FLAGS = path.join(ROOT, 'frontend', 'data', 'region-flags.json');
const CSS = path.join(ROOT, 'frontend', 'css', 'popover-menu.css');

/* PNG pixel size, read out of the IHDR chunk rather than through an image library: the repository
   has no image dependency and a checker that needs one is a checker that gets skipped. */
function pngSize(file) {
    const buf = fs.readFileSync(file);
    if (buf.length < 24 || buf.toString('ascii', 12, 16) !== 'IHDR') {
        throw new Error(`${file}: not a PNG, or no IHDR chunk`);
    }
    return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}

/* The defaults are written as var() fallbacks inside the rules that use them (a declaration would
   apply to the whole document, a fallback only to the property that needs it), so both forms are
   read: a declared custom property and a fallback. */
function cssDefault(css, name) {
    /* The grid numbers are counts and the cell numbers are lengths, so the unit is part of the
       pattern: a count written with px would be a different defect, and it should fail here. */
    const unit = /(cols|rows)$/.test(name) ? '' : 'px';
    const declared = css.match(new RegExp('--' + name + '\\s*:\\s*([0-9.]+)' + unit + '(?![0-9a-z])'));
    if (declared) return Number(declared[1]);
    const fallback = css.match(new RegExp('var\\(--' + name + '\\s*,\\s*([0-9.]+)' + unit + '\\s*\\)'));
    return fallback ? Number(fallback[1]) : null;
}

const sheet = pngSize(SHEET);
const data = JSON.parse(fs.readFileSync(FLAGS, 'utf8'));
const css = fs.readFileSync(CSS, 'utf8');

const failures = [];
const note = (msg) => failures.push(msg);

/* The grid is implied by the sheet and the count the data declares: region-flags.json records how
   many countries carry a flag, and the sheet is square-ish with one cell per flag. js/region-mark.js
   takes the grid from the same file, so the number that matters is cells, not a hard-coded 14. */
const withFlag = data._meta && Number(data._meta.with_flag);
if (!withFlag) note('region-flags.json: _meta.with_flag is missing, so the grid cannot be checked');
else {
    const cols = Math.round(Math.sqrt(withFlag));
    const rows = Math.ceil(withFlag / cols);
    if (cols * rows < withFlag) note(`region-flags.json: ${withFlag} flags do not fit a ${cols}x${rows} grid`);
    if (sheet.width % cols !== 0) note(`sheet width ${sheet.width} does not divide into ${cols} columns`);
    if (sheet.height % rows !== 0) note(`sheet height ${sheet.height} does not divide into ${rows} rows`);
    const cellW = sheet.width / cols;
    const cellH = sheet.height / rows;
    const ratio = cellW / cellH;
    if (Math.abs(ratio - 4 / 3) > 0.02) note(`cell ${cellW}x${cellH} is not 4:3`);

    /* Every coordinate the data hands out has to land inside the sheet. */
    let outOfRange = 0;
    for (const [name, entry] of Object.entries(data)) {
        if (!entry || typeof entry !== 'object' || entry.flag !== true) continue;
        if (!(entry.x >= 0 && entry.x < cols && entry.y >= 0 && entry.y < rows)) {
            outOfRange++;
            if (outOfRange <= 3) note(`region-flags.json: ${name} points at ${entry.x},${entry.y}, outside a ${cols}x${rows} grid`);
        }
    }

    /* The CSS defaults are the fallback a page without the flag map runs on, so they have to name
       the same grid and the same cell shape as the sheet. */
    const cssCols = cssDefault(css, 'hyt-flag-cols');
    const cssRows = cssDefault(css, 'hyt-flag-rows');
    const cssW = cssDefault(css, 'hyt-flag-w');
    const cssH = cssDefault(css, 'hyt-flag-h');
    if (cssCols !== cols) note(`popover-menu.css default --hyt-flag-cols is ${cssCols}, the sheet has ${cols} columns`);
    if (cssRows !== rows) note(`popover-menu.css default --hyt-flag-rows is ${cssRows}, the sheet has ${rows} rows`);
    if (cssW === null || cssH === null) note('popover-menu.css is missing a default --hyt-flag-w/--hyt-flag-h');
    else if (Math.abs(cssW / cssH - 4 / 3) > 0.02) note(`popover-menu.css default cell ${cssW}x${cssH} is not 4:3`);
    if (cssW !== null && cssH !== null) {
        /* The drawn size is the cell's aspect, not its pixels; the sheet is scaled by background-size
           (cols x w, rows x h), so the two must scale together or every flag is offset by a pixel. */
        const scaledW = cols * cssW;
        const scaledH = rows * cssH;
        if (Math.abs(scaledW / scaledH - sheet.width / sheet.height) > 0.01) {
            note(`scaling the sheet to ${scaledW}x${scaledH} does not keep its ${sheet.width}x${sheet.height} aspect`);
        }
    }
    console.log(`flag grid: sheet ${sheet.width}x${sheet.height}, ${cols}x${rows} cells of ${cellW}x${cellH}, ${withFlag} flags, CSS defaults ${cssCols}x${cssRows} at ${cssW}x${cssH}`);
}

if (failures.length) {
    for (const f of failures) console.error('  ' + f);
    console.error(`verify-flag-grid: ${failures.length} problem(s)`);
    process.exit(1);
}
console.log('verify-flag-grid: the sheet, the data and the CSS defaults agree');
