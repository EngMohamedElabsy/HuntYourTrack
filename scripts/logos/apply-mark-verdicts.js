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
 *
 * Run: node scripts/logos/apply-mark-verdicts.js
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

const verdicts = readJson(VERDICTS);
const manifest = readJson(MANIFEST);
const providers = PROVIDER_FILES.map(readJson);

const wrongLeft = [];
const missing = [];
const applied = { verified: 0, wrong: 0, unclear: 0 };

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
  if (decision.verdict !== 'verified') { applied.unclear += 1; continue; }
  const row = providers[0].find((r) => r.slug === slug);
  if (!row) { missing.push(slug); continue; }
  const [width, height] = dims(file);
  const source = /^https?:\/\//.test(row.logo_url || '')
    ? row.logo_url
    : 'content verified: the row records no source for this file';
  manifest.provider_logos[slug] = {
    file,
    source,
    width,
    height,
    verified: verdicts.checked,
    verifiedBy: verdicts.by,
  };
  applied.verified += 1;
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

/*
 * The other half of a deletion. The seed turns this file into every provider row's
 * logo_file (backend/seed/seed.js: bySlug[slug] || byName[name]), so a key left behind
 * after its file is deleted does three things at once: it puts the deleted mark back on the
 * page as an address that 404s, it makes the database disagree with the shipped row that was
 * just cleared, and it hides the deletion from anyone reading the manifest. A key that names
 * a file the folder does not hold is therefore not a record of anything: it goes.
 */
const logos = readJson(PROVIDER_LOGOS);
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
// the export writes this file with one-space indent and no trailing newline
fs.writeFileSync(PROVIDER_LOGOS, JSON.stringify(logos, null, 1));

const keys = Object.keys(manifest.provider_logos).sort();
const sorted = {};
keys.forEach((k) => { sorted[k] = manifest.provider_logos[k]; });
manifest.provider_logos = sorted;
writeJson(MANIFEST, manifest, true);
providers.forEach((rows, i) => writeJson(PROVIDER_FILES[i], rows, true, 2));

console.log('verified ' + applied.verified + ', wrong ' + applied.wrong + ', unclear ' + applied.unclear);
console.log('manifest entries ' + keys.length);
console.log('provider-logos.json: dropped ' + pruned.bySlug + ' bySlug, ' + pruned.byName + ' byName, '
  + pruned.kindByFile + ' kindByFile entries naming a file that is not on disk');
