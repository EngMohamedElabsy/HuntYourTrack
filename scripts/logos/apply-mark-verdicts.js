#!/usr/bin/env node
'use strict';
/**
 * Apply the recorded mark verdicts to the shipped data.
 *
 * The verdicts are a person's decisions, one per provider slug, recorded in
 * scripts/logos/mark-verdicts.json with the date and who looked. This script is the only
 * thing that turns them into files, so a clean checkout re-runs it and gets the same bytes:
 *
 *   verified  the file is that institution's own mark. It gets a manifest entry naming the
 *             source when the row records one, the size, and the date it was checked. A row
 *             whose address names no source is recorded as checked content, not as a source.
 *   wrong     the file is another organisation's mark, a photograph or a badge. The address
 *             on the row is cleared in both providers.json copies and in the registry the seed
 *             reads, and the file itself must already be deleted: this script refuses to
 *             write anything while a wrong file is still on disk.
 *   unclear   left exactly as it is, and listed in the verdict file so it is not mistaken for
 *             a decision that was made.
 *   notdrawn  the file is a real mark, but not this provider's own: a group's mark for a brand
 *             that trades under its own name. The file stays on disk as provenance and the entry
 *             says so with rendered: false; the two maps the page and the seed read lose the slug,
 *             so nothing draws it and the next seed cannot put it back.
 *
 * A verdict may also carry `draw`: the one file this provider is drawn from. Some rows and the
 * manifest named different files for the same provider, so the card drew one and the provider page
 * drew the other. `draw` names the survivor and the script makes all three places agree on it: the
 * manifest entry, bySlug/byName, and the row's logo_file, with logo_url when the verdict says the
 * old address goes with the deleted file. `source` and `note` carry what the entry cannot: where
 * the mark came from, and what the deleted file was.
 *
 * Run: node scripts/logos/apply-mark-verdicts.js
  *
 * Run by hand whenever scripts/logos/mark-verdicts.json changes. No workflow and no npm script calls it, so
 * a fresh clone does not run it on its own.
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');
const VERDICTS = path.join(__dirname, 'mark-verdicts.json');
const MANIFEST = path.join(ROOT, 'frontend/assets/logos/manifest.json');
const LOGO_DIR = path.join(ROOT, 'frontend/assets/logos');
const PROVIDER_FILES = [
  path.join(ROOT, 'frontend/data/providers.json'),
  path.join(ROOT, 'database/registry/providers.json'),
];
const PROVIDER_LOGOS = path.join(ROOT, 'frontend/data/provider-logos.json');

function readJson(p) {
  return JSON.parse(fs.readFileSync(p, 'utf8'));
}

function writeJson(p, value, trailingNewline, indent) {
  fs.writeFileSync(p, JSON.stringify(value, null, indent || 1) + (trailingNewline ? '\n' : ''));
}

function dims(file) {
  const buf = fs.readFileSync(path.join(LOGO_DIR, file));
  if (buf.slice(0, 8).toString('hex') === '89504e470d0a1a0a') {
    return [buf.readUInt32BE(16), buf.readUInt32BE(20)];
  }
  if (buf.slice(0, 2).toString('hex') === 'ffd8') {
    let i = 2;
    while (i < buf.length) {
      if (buf[i] !== 0xff) { i += 1; continue; }
      const marker = buf[i + 1];
      if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
        return [buf.readUInt16BE(i + 7), buf.readUInt16BE(i + 5)];
      }
      i += 2 + buf.readUInt16BE(i + 2);
    }
  }
  return [null, null];
}

/**
 * A row's keys are in the order the export writes them, and data:check compares the file to what
 * the database would produce. Appending logo_file at the end of the object would make every row
 * this script touches a formatting difference the export cannot explain, so the key goes where the
 * export puts it: after site_reachable and before coverage_source, or last when the row carries no
 * coverage_source.
 */
function setLogoFile(row, file) {
  if (Object.prototype.hasOwnProperty.call(row, 'logo_file')) { row.logo_file = file; return; }
  const ordered = {};
  let placed = false;
  for (const key of Object.keys(row)) {
    if (!placed && key === 'coverage_source') { ordered.logo_file = file; placed = true; }
    ordered[key] = row[key];
  }
  if (!placed) ordered.logo_file = file;
  for (const key of Object.keys(row)) delete row[key];
  Object.assign(row, ordered);
}

function setLogoKind(row, kind) {
  if (!kind) return;
  if (Object.prototype.hasOwnProperty.call(row, 'logo_kind')) { row.logo_kind = kind; return; }
  // a row that gains a kind keeps the shape the shipped file already has, which carries logo_kind
  // just before logo_file, so nothing else in the row moves
  const ordered = {};
  let placed = false;
  for (const key of Object.keys(row)) {
    if (!placed && (key === 'logo_file' || key === 'coverage_source')) { ordered.logo_kind = kind; placed = true; }
    ordered[key] = row[key];
  }
  if (!placed) ordered.logo_kind = kind;
  for (const key of Object.keys(row)) delete row[key];
  Object.assign(row, ordered);
}

const verdicts = readJson(VERDICTS);
const manifest = readJson(MANIFEST);
const logos = readJson(PROVIDER_LOGOS);
const providers = PROVIDER_FILES.map(readJson);

const wrongLeft = [];
const missing = [];
const absent = [];
const applied = { verified: 0, wrong: 0, unclear: 0 };
const unDrawn = { entries: 0, keys: 0 };
const kinded = { files: 0 };

for (const [slug, decision] of Object.entries(verdicts.marks)) {
  const file = decision.file;
  if (decision.verdict === 'wrong') {
    if (fs.existsSync(path.join(LOGO_DIR, file))) wrongLeft.push(file);
    let found = 0;
    providers.forEach((rows) => {
      const row = rows.find((r) => r.slug === slug);
      if (!row) return;
      found += 1;
      // the address and the file name go: a row that keeps either points at a file that is
      // no longer this institution's mark, and the next reader would trust it again
      row.logo_url = null;
      if (row.logo_file === file) delete row.logo_file;
      if (row.logo_kind) delete row.logo_kind;
    });
    if (found !== providers.length) missing.push(slug);
    applied.wrong += 1;
    continue;
  }
  if (decision.verdict === 'notdrawn') {
    const row0 = providers[0].find((r) => r.slug === slug);
    if (!row0) { missing.push(slug); continue; }
    if (!fs.existsSync(path.join(LOGO_DIR, file))) { absent.push(slug + ' -> ' + file); continue; }
    const prev = manifest.provider_logos[slug] || {};
    let [w0, h0] = prev.file === file ? [prev.width, prev.height] : dims(file);
    if ((w0 === null || w0 === undefined) && decision.width) { w0 = decision.width; h0 = decision.height; }
    manifest.provider_logos[slug] = {
      file,
      source: decision.source || prev.source || 'repo:pre-existing',
      width: w0,
      height: h0,
      attributionChanges: decision.note || "mark not rendered: the file is not this provider's own mark",
      rendered: false,
    };
    for (const map of ['bySlug', 'byName']) {
      if (logos[map] && Object.prototype.hasOwnProperty.call(logos[map], slug)) { delete logos[map][slug]; unDrawn.keys += 1; }
    }
    providers.forEach((rows) => {
      const r = rows.find((x) => x.slug === slug);
      if (!r) return;
      if (r.logo_file === file) delete r.logo_file;
      r.logo_url = null;
    });
    unDrawn.entries += 1;
    continue;
  }
  // no draw and no verified verdict leaves the folder alone: that is what unclear means, and it is
  // recorded so nobody mistakes it for a decision that was made
  const target = decision.draw || (decision.verdict === 'verified' ? file : null);
  if (!target) { applied.unclear += 1; continue; }
  const row = providers[0].find((r) => r.slug === slug);
  if (!row) { missing.push(slug); continue; }
  if (!fs.existsSync(path.join(LOGO_DIR, target))) { absent.push(slug + ' -> ' + target); continue; }
  const previous = manifest.provider_logos[slug] || {};
  // an SVG has no pixels to measure and a redrawn entry records the size it is rendered at, so a
  // file that did not change keeps the size and the redraw history its entry already carries
  let [width, height] = previous.file === target ? [previous.width, previous.height] : dims(target);
  // an SVG has no pixels, so a verdict that names the vector's natural size supplies it
  if ((width === null || width === undefined) && decision.width) { width = decision.width; height = decision.height; }
  const source = decision.source
    || (/^https?:\/\//.test(row.logo_url || '')
      ? row.logo_url
      : 'content verified: the row records no source for this file');
  manifest.provider_logos[slug] = {
    file: target,
    source,
    width,
    height,
    verified: verdicts.checked,
    verifiedBy: verdicts.by,
  };
  if (previous.attributionChanges && previous.file === target) {
    manifest.provider_logos[slug].attributionChanges = previous.attributionChanges;
  }
  if (decision.attributionChanges) {
    manifest.provider_logos[slug].attributionChanges = decision.attributionChanges;
  }
  // one provider, one file, in every place that names it: the manifest entry above, the two maps
  // the page and the seed read, and the row itself
  // a file that was only renamed keeps the classification measured from it, under its new name
  if (decision.carryKind && logos.kindByFile[decision.carryKind]) {
    logos.kindByFile[target] = logos.kindByFile[decision.carryKind];
  }
  logos.bySlug[slug] = target;
  // a verdict that says what the mark is writes that classification once, to the map the seed
  // reads, and the two provider rows below copy it: one decision, four files
  if (decision.kind) { logos.kindByFile[target] = decision.kind; kinded.files += 1; }
  const nameKey = String(row.name || '').trim().toLowerCase();
  if (nameKey) logos.byName[nameKey] = target;
  providers.forEach((rows) => {
    const r = rows.find((x) => x.slug === slug);
    if (!r) return;
    setLogoFile(r, target);
    setLogoKind(r, decision.kind);
    if (decision.logoUrl === 'local') r.logo_url = '../assets/logos/' + target;
  });
  applied[decision.verdict === 'verified' ? 'verified' : 'unclear'] += 1;
}

if (wrongLeft.length) {
  console.error('WRONG-STILL-ON-DISK: these files are recorded as another organisation\'s mark and are still in the folder:');
  wrongLeft.forEach((f) => console.error('  ' + f));
  process.exit(1);
}
if (missing.length) {
  console.error('NO-ROW: verdicts name providers that no shipped row carries: ' + missing.join(', '));
  process.exit(1);
}
if (absent.length) {
  console.error('NO-FILE: verdicts name files that are not in the folder: ' + absent.join(', '));
  process.exit(1);
}
// the address and the file go together: a row naming a file the folder does not hold draws nothing,
// and nobody can tell that apart from a provider that was never given a mark
const dangling = [];
providers.forEach((rows, i) => {
  for (const row of rows) {
    if (row.logo_file && !fs.existsSync(path.join(LOGO_DIR, row.logo_file))) {
      dangling.push(PROVIDER_FILES[i].slice(ROOT.length + 1) + ' ' + row.slug + ' -> ' + row.logo_file);
    }
  }
});
if (dangling.length) {
  console.error('DANGLING: rows name logo files that are not in the folder:');
  dangling.forEach((line) => console.error('  ' + line));
  process.exit(1);
}

/*
 * The other half of a deletion. The seed turns this file into every provider row's
 * logo_file (backend/seed/seed.js: bySlug[slug] || byName[name]), so a key left behind
 * after its file is deleted does three things at once: it puts the deleted mark back on the
 * page as an address that 404s, it makes the database disagree with the shipped row that was
 * just cleared, and it hides the deletion from anyone reading the manifest. A key that names
 * a file the folder does not hold is therefore not a record of anything: it goes.
 */
const gone = (file) => !fs.existsSync(path.join(LOGO_DIR, file));
const pruned = { bySlug: 0, byName: 0, kindByFile: 0 };
for (const map of ['bySlug', 'byName']) {
  for (const [key, file] of Object.entries(logos[map] || {})) {
    if (gone(file)) { delete logos[map][key]; pruned[map] += 1; }
  }
}
for (const file of Object.keys(logos.kindByFile || {})) {
  if (gone(file)) { delete logos.kindByFile[file]; pruned.kindByFile += 1; }
}
/*
 * A key with no row behind it is the same defect as a key naming a missing file, one step
 * earlier: nothing resolves it today, and the next seed that runs against a provider list which
 * still holds the slug resurrects a mark for a provider the directory no longer carries. bySlug
 * and byName are keyed by what the seed looks up (slug, and the lowercased display name), so a key
 * neither of those can match is not a record of anything.
 */
const rowSlugs = new Set(providers[0].map((r) => r.slug));
const rowNames = new Set(providers[0].map((r) => String(r.name || '').trim().toLowerCase()));
const noRow = { bySlug: [], byName: [] };
for (const [key] of Object.entries(logos.bySlug || {})) {
  if (!rowSlugs.has(key)) { noRow.bySlug.push(key + ' -> ' + logos.bySlug[key]); delete logos.bySlug[key]; pruned.bySlug += 1; }
}
for (const [key] of Object.entries(logos.byName || {})) {
  if (!rowNames.has(key)) { noRow.byName.push(key + ' -> ' + logos.byName[key]); delete logos.byName[key]; pruned.byName += 1; }
}
/*
 * The manifest is keyed by provider slug. An entry keyed by a file name, or by a slug the
 * directory no longer carries, is not a provider entry: it is provenance for a file, and it stays
 * only while some row still draws that file. A file nothing draws needs no source recorded, and a
 * source recorded under a key nothing looks up reads like a decision that was made.
 */
const drawnFiles = new Set(providers[0].map((r) => r.logo_file).filter(Boolean));
const staleEntries = [];
for (const [key, entry] of Object.entries(manifest.provider_logos)) {
  if (rowSlugs.has(key)) continue;
  if (entry && entry.file && drawnFiles.has(entry.file)) continue;
  staleEntries.push(key + ' -> ' + (entry && entry.file));
  delete manifest.provider_logos[key];
}
// and the guard: the maps are written, so refuse to write a key the seed could never resolve
const orphan = [
  ...Object.keys(logos.bySlug || {}).filter((k) => !rowSlugs.has(k)).map((k) => 'bySlug ' + k),
  ...Object.keys(logos.byName || {}).filter((k) => !rowNames.has(k)).map((k) => 'byName ' + k),
];
if (orphan.length) {
  console.error('NO-ROW-KEY: these keys match no provider row and would be written:');
  orphan.forEach((line) => console.error('  ' + line));
  process.exit(1);
}
if (staleEntries.length) {
  console.log('manifest entries with no provider row: ' + staleEntries.length + ' removed');
  staleEntries.forEach((line) => console.log('  ' + line));
}
if (noRow.bySlug.length || noRow.byName.length) {
  console.log('map keys with no provider row: ' + noRow.bySlug.length + ' bySlug, ' + noRow.byName.length + ' byName');
  noRow.bySlug.forEach((line) => console.log('  bySlug ' + line));
  noRow.byName.forEach((line) => console.log('  byName ' + line));
}
// the export writes this file with one-space indent and no trailing newline
fs.writeFileSync(PROVIDER_LOGOS, JSON.stringify(logos, null, 1));

const keys = Object.keys(manifest.provider_logos).sort();
const sorted = {};
keys.forEach((k) => { sorted[k] = manifest.provider_logos[k]; });
manifest.provider_logos = sorted;
writeJson(MANIFEST, manifest, true);
providers.forEach((rows, i) => writeJson(PROVIDER_FILES[i], rows, true, 2));

console.log('verified ' + applied.verified + ', wrong ' + applied.wrong + ', unclear ' + applied.unclear);
if (unDrawn.entries) {
  console.log('not drawn ' + unDrawn.entries + ' (provenance kept, ' + unDrawn.keys + ' map keys removed)');
}
console.log('manifest entries ' + keys.length);
if (kinded.files) console.log('kind recorded for ' + kinded.files + ' file(s) in kindByFile and both provider rows');
console.log('provider-logos.json: dropped ' + pruned.bySlug + ' bySlug, ' + pruned.byName + ' byName, '
  + pruned.kindByFile + ' kindByFile entries naming a file that is not on disk');

/* One mark, one name, in every file that names it. strip-marks.json is written by the export from
   the database, so nothing in this folder regenerated it: when a verdict moved Coursera's word to a
   vector and deleted the raster, this file still named the deleted file and the image-path check
   failed on it. The rename is the same fact this script already applied to the manifest and the two
   maps, so it is applied here too, to every row that names a file a verdict replaced. */
const STRIP_MARKS = path.join(ROOT, 'frontend/data/strip-marks.json');

/* The rename map every file that names a drawn mark is moved through. A verdict says one file is the
   mark; every list that points at the old one has to point at the new one, or the fault waits for a
   deletion before it shows - which is how Coursera's raster stayed named in four files after the page
   had stopped drawing it. Text replacement, not a JSON round trip: the export escapes non-ASCII
   (\u00e9) and a round trip would rewrite every accented name as a diff nobody asked for. */
const renamed = new Map();
for (const [slug, row] of Object.entries(verdicts.marks || {})) {
  if (!row || !row.draw || !row.file || row.draw === row.file) continue;
  renamed.set(row.file, row.draw);
}

function renameInFile(file, describe) {
  if (!renamed.size || !fs.existsSync(file)) return 0;
  let text = fs.readFileSync(file, 'utf8');
  const before = text;
  let moved = 0;
  for (const [from, to] of renamed) {
    const needle = '"' + from + '"';
    if (!text.includes(needle)) continue;
    moved += text.split(needle).length - 1;
    text = text.split(needle).join('"' + to + '"');
  }
  if (text !== before) fs.writeFileSync(file, text);
  if (moved) console.log(describe + ': ' + moved + ' reference(s) moved to the file their verdict draws');
  return moved;
}

/* strip-marks.json and provider-logo-order.json are written by the export from the database, so
   nothing in this folder regenerated them: they are the two files that kept naming a raster a verdict
   had already replaced. providers-first.json is the short list the first paint reads. All three name
   the file that is DRAWN, so the rename is the same fact this script already applied to the manifest
   and the two maps.

   mark-ink.json is deliberately not in this list: its rows are measurements of a file, not references
   to what is drawn, and renaming google.png's measured ink onto google-wordmark.svg would overwrite
   the vector's own measurement with the raster's. mark-ink.js measures every drawn file, so the new
   file's row is written by that script, and the old file's row is a true fact about a file that is
   still on disk. */
renameInFile(STRIP_MARKS, 'strip-marks.json');
renameInFile(path.join(ROOT, 'frontend/data/provider-logo-order.json'), 'provider-logo-order.json');
renameInFile(path.join(ROOT, 'frontend/data/providers-first.json'), 'providers-first.json');

/* The pair maps are derived from bySlug by build-logo-pairs.js, but a file two slugs share is reached
   by neither slug's own name, so two pairs kept the old raster as their wordmark: google-digital-garage
   and grow-with-google drew google.png after every other row had moved. The maps are this script's
   output too, so the rename is applied here as well. */
if (renamed.size && logos.pairBySlug) {
  let moved = 0;
  for (const pair of Object.values(logos.pairBySlug)) {
    for (const half of ['symbol', 'wordmark']) {
      if (pair && pair[half] && renamed.has(pair[half])) { pair[half] = renamed.get(pair[half]); moved += 1; }
    }
  }
  const rekeyed = {};
  let keysMoved = 0;
  for (const [file, pair] of Object.entries(logos.pairByFile || {})) {
    const next = renamed.get(file) || file;
    if (next !== file) keysMoved += 1;
    rekeyed[next] = pair;
  }
  logos.pairByFile = rekeyed;
  if (moved || keysMoved) {
    fs.writeFileSync(PROVIDER_LOGOS, JSON.stringify(logos, null, 1));
    console.log('provider-logos.json: ' + moved + ' pair half(s) and ' + keysMoved + ' pairByFile key(s) moved');
  }
}
