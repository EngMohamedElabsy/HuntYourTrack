'use strict';
/**
 * Render the README's "data that ships" figures from counts.json.
 *
 * WHY GENERATED. That paragraph is the first number a visitor to the repository reads, and it is a
 * claim about the data the site ships. Typed into Markdown it goes stale in silence: on 22 December
 * it still said 10,121 courses against a catalogue of 34,454, dated the file 2026-12-15 against a
 * file written 2026-12-21, and gave a provider figure the file had never held. Nothing compared the
 * two, so the repository described a product three times smaller than the one in its own data.
 *
 * So the paragraph is a rendering of frontend/data/counts.json, the same file
 * scripts/ci/verify-data-counts.js recomputes from the catalogue, and
 * tests/readme-counts.test.js fails when the file on disk differs from this output by one byte.
 * Every figure says what it counts, because a total that travels alone is the fault this whole
 * round is about.
 *
 *   node scripts/ci/render-readme-counts.js           # write the block
 *   node scripts/ci/render-readme-counts.js --check   # fail if the README is not what this renders
 */
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..', '..');
const OUT = path.join(ROOT, 'README.md');
const COUNTS = path.join(ROOT, 'frontend', 'data', 'counts.json');

/* The block the generator owns. Everything outside the two markers is hand-written prose; everything
 * between them is this file's output and nothing else. */
const START = '<!-- counts:start -->';
const END = '<!-- counts:end -->';

const n = (v) => Number(v).toLocaleString('en-US');

/* The figures, in the order a reader wants them, each with the noun that says what it counts. A
 * field counts.json does not carry is left out rather than printed as a zero. */
function figures(counts) {
  const c = counts || {};
  const parts = [];
  if (Number.isFinite(Number(c.courses))) parts.push(n(c.courses) + ' courses in the catalogue');
  if (Number.isFinite(Number(c.providers))) parts.push(n(c.providers) + ' providers in the directory');
  if (Number.isFinite(Number(c.internships))) parts.push(n(c.internships) + ' internships & programs');
  if (Number.isFinite(Number(c.jobs))) parts.push(n(c.jobs) + ' live postings');
  return parts;
}

/* The floor a skimming reader gets: the catalogue's own figure rounded down to the thousand below
 * it, so the sentence stays true as the catalogue grows and shrinks without anyone editing it. It is
 * strictly below the figure - floor((n - 1) / step) * step - because "more than 34,000" is false at
 * exactly 34,000. A reader who skims wants one number, and this is the one. */
function floorBelow(value, step) {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.floor((n - 1) / step) * step;
}

function render(counts) {
  const c = counts || JSON.parse(fs.readFileSync(COUNTS, 'utf8'));
  const parts = figures(c);
  const tracks = Number.isFinite(Number(c.trackFamilies)) ? Number(c.trackFamilies) : 0;
  const arabic = Number.isFinite(Number(c.localisations)) ? Number(c.localisations) : 0;

  let sentence = parts.join(', ');
  if (tracks) sentence += ', across ' + n(tracks) + ' track families';
  sentence += arabic
    ? ', with ' + n(arabic) + ' rows in the separate Arabic-language catalogue'
    : '';
  sentence += '.';

  const out = [];
  out.push(START);
  const floor = floorBelow(c.courses, 1000);
  if (floor) out.push('More than ' + n(floor) + ' courses, each card linked to the page it came from.');
  if (floor) out.push('');
  out.push(sentence);
  out.push('');
  out.push('[counts.json](frontend/data/counts.json) holds these figures and dates them'
    + (c.generated ? ' (`generated`: ' + c.generated + ')' : '') + '. '
    + '`scripts/ci/verify-data-counts.js` recomputes every one from the file it names, and this '
    + 'paragraph is rendered from that file by `scripts/ci/render-readme-counts.js`, so it cannot drift '
    + 'from it: `tests/readme-counts.test.js` fails when the two disagree.');
  out.push(END);
  return out.join('\n');
}

/* Replace the marked block in a document, or report that there is nothing to replace. */
function splice(document) {
  const start = document.indexOf(START);
  const end = document.indexOf(END);
  if (start < 0 || end < start) return null;
  return document.slice(0, start) + render() + document.slice(end + END.length);
}

function main() {
  const check = process.argv.includes('--check');
  const current = fs.readFileSync(OUT, 'utf8');
  const next = splice(current);
  if (next === null) {
    console.error('[readme-counts] README.md has no ' + START + ' ... ' + END + ' block to fill.');
    process.exitCode = 1;
    return;
  }
  if (check) {
    if (next !== current) {
      console.error('[readme-counts] README.md is not what frontend/data/counts.json renders.');
      console.error('  run: node scripts/ci/render-readme-counts.js');
      process.exitCode = 1;
      return;
    }
    console.log('[readme-counts] README.md matches frontend/data/counts.json.');
    return;
  }
  if (next === current) {
    console.log('[readme-counts] README.md already matches frontend/data/counts.json.');
    return;
  }
  fs.writeFileSync(OUT, next);
  console.log('[readme-counts] wrote README.md from frontend/data/counts.json.');
}

if (require.main === module) main();

module.exports = { render, splice, floorBelow, OUT, COUNTS, START, END };
