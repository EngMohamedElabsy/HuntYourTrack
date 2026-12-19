#!/usr/bin/env node
'use strict';
/**
 * Record which file is a provider's symbol and which is its wordmark.
 *
 * A provider's mark is two things, and the pages draw different halves of it: a card draws the
 * symbol alone in its box, and the details page and the provider page draw the symbol and the
 * wordmark together. The registry held one file per provider (`bySlug`) and each renderer guessed
 * the rest, so a provider whose other half sits in the folder was drawn from whichever half its row
 * happened to name - Microsoft's four squares on a card, NVIDIA's word where a symbol was asked for.
 *
 * `pairBySlug` records the two halves per provider slug. It is derived, never invented:
 *
 *   - a half is recorded only when the file is on disk and kindByFile already classifies it as that
 *     kind, so nothing here decides what a file is;
 *   - the file `bySlug` already names is the provider's own half and stays;
 *   - the other half is taken from the same slug's files in the folder (slug, slug-symbol,
 *     slug-logo, slug-wordmark, slug-mark, in .png/.svg/.webp/.jpg), and only when exactly one file
 *     of that kind is found - two candidates is a question, not a fact, and it records nothing;
 *   - a provider with one half records the one it has, so a wordmark-only provider keeps its word
 *     and a symbol-only provider keeps its symbol. Nothing is cropped and nothing is generated.
 *
 * Run: node scripts/logos/build-logo-pairs.js          (writes the file)
 *      node scripts/logos/build-logo-pairs.js --check  (exits 1 when the file disagrees)
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');
const PROVIDER_LOGOS = path.join(ROOT, 'frontend/data/provider-logos.json');
const LOGO_DIR = path.join(ROOT, 'frontend/assets/logos');
const CHECK = process.argv.includes('--check');

const logos = JSON.parse(fs.readFileSync(PROVIDER_LOGOS, 'utf8'));
const kindByFile = logos.kindByFile || {};
const SUFFIXES = ['-symbol', '-logo', '-wordmark', '-mark'];
const EXTS = ['.png', '.svg', '.webp', '.jpg', '.jpeg'];
const onDisk = (file) => fs.existsSync(path.join(LOGO_DIR, file));

/* A symbol cut from a provider's own lockup is a decision, and it is written down in
   scripts/logos/symbol-cuts.json with the file it came from. The cut file is the provider's symbol
   from here on, so the kind is recorded before the pair is derived - otherwise the sweep would have
   to classify a file nobody had decided about. */
const CUTS = path.join(__dirname, 'symbol-cuts.json');
const cuts = fs.existsSync(CUTS) ? (JSON.parse(fs.readFileSync(CUTS, 'utf8')).cuts || {}) : {};
let cutKinds = 0;
for (const [file, cut] of Object.entries(cuts)) {
  if (!onDisk(file)) continue;
  if (kindByFile[file] !== 'symbol') { kindByFile[file] = 'symbol'; cutKinds += 1; }
}

/** the files the folder holds for this slug, of one kind */
function candidates(slug, file, wantKind) {
  const stem = String(file).replace(/\.[a-z0-9]+$/i, '');
  const bases = new Set([slug, stem]);
  for (const suffix of SUFFIXES) {
    if (stem.endsWith(suffix)) bases.add(stem.slice(0, -suffix.length));
    bases.add(slug + suffix);
    bases.add(stem + suffix);
  }
  const found = new Set();
  for (const base of bases) {
    for (const ext of EXTS) {
      const name = base + ext;
      if (name === file) continue;
      if (kindByFile[name] !== wantKind) continue;
      if (!onDisk(name)) continue;
      found.add(name);
    }
  }
  return Array.from(found);
}

const pairBySlug = {};
const ambiguous = [];
for (const [slug, file] of Object.entries(logos.bySlug || {})) {
  const kind = kindByFile[file];
  const pair = { symbol: null, wordmark: null };
  if (kind === 'symbol') pair.symbol = file;
  if (kind === 'wordmark') pair.wordmark = file;
  for (const [want, key] of [['symbol', 'symbol'], ['wordmark', 'wordmark']]) {
    if (pair[key]) continue;
    const found = candidates(slug, file, want);
    if (found.length === 1) pair[key] = found[0];
    else if (found.length > 1) ambiguous.push(slug + ' ' + want + ': ' + found.join(', '));
  }
  if (pair.symbol || pair.wordmark) pairBySlug[slug] = pair;
}

/*
 * The alias: a course names its provider "Microsoft Learn" while the registry's row for that
 * company is "Microsoft", so the card asked for a name nothing held and drew initials while the
 * company's mark sat in the folder. A provider must not lose its mark to a name mismatch.
 *
 * The alias is derived, never guessed: a name resolves only when exactly one registry row's name is
 * a whole-word prefix of it ("Microsoft" in "Microsoft Learn"), so "Google Cloud" never resolves to
 * "Google" while a "Google Cloud" row exists, and nothing resolves on a partial word.
 */
const ROWS = [
  path.join(ROOT, 'frontend/data/providers.json'),
  path.join(ROOT, 'database/registry/providers.json'),
];
const COURSE_FILES = [
  path.join(ROOT, 'frontend/data/courses-catalog.json'),
  path.join(ROOT, 'frontend/data/opportunities.json'),
];
const rowList = JSON.parse(fs.readFileSync(ROWS[0], 'utf8'));
const rows = Array.isArray(rowList) ? rowList : (rowList.providers || []);
const rowNames = rows.map((r) => String(r.name || '').trim()).filter(Boolean);
const bySlugKeys = new Set(Object.keys(logos.bySlug || {}));
const nameIndex = new Set(Object.keys(logos.byName || {}));

function providerStrings() {
  const seen = new Set();
  for (const file of COURSE_FILES) {
    if (!fs.existsSync(file)) continue;
    const data = JSON.parse(fs.readFileSync(file, 'utf8'));
    const list = Array.isArray(data) ? data : (data.courses || data.items || data.opportunities || []);
    for (const row of list) {
      const name = String((row && (row.provider || row.org || row.organisation)) || '').trim();
      if (name) seen.add(name);
    }
  }
  return Array.from(seen);
}

const aliasByName = {};
const unresolved = [];
for (const name of providerStrings()) {
  const lower = name.toLowerCase();
  if (nameIndex.has(lower)) continue;
  const slug = lower.replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  if (bySlugKeys.has(slug)) continue;
  const hits = rowNames.filter((rowName) => {
    const rn = rowName.toLowerCase();
    return rn.length > 2 && lower.startsWith(rn) && !/[a-z0-9]/.test(lower.charAt(rn.length));
  });
  if (hits.length !== 1) { unresolved.push(name + (hits.length ? ' (' + hits.length + ' rows)' : '')); continue; }
  const rowSlug = String((rows.find((r) => String(r.name || '').trim() === hits[0]) || {}).slug || '');
  if (!rowSlug || !bySlugKeys.has(rowSlug)) continue;
  aliasByName[lower] = rowSlug;
}

const next = { ...logos, pairBySlug, aliasByName };
const text = JSON.stringify(next, null, 1);
const current = fs.readFileSync(PROVIDER_LOGOS, 'utf8');
const bothHalves = Object.values(pairBySlug).filter((p) => p.symbol && p.wordmark).length;
const symbolOnly = Object.values(pairBySlug).filter((p) => p.symbol && !p.wordmark).length;
const wordOnly = Object.values(pairBySlug).filter((p) => !p.symbol && p.wordmark).length;

if (CHECK) {
  if (current.trim() !== text.trim()) {
    console.error('STALE: provider-logos.json pairBySlug does not match the files on disk; run node scripts/logos/build-logo-pairs.js');
    process.exit(1);
  }
  console.log('pairBySlug: ' + Object.keys(pairBySlug).length + ' provider(s) match the record');
} else {
  fs.writeFileSync(PROVIDER_LOGOS, text);
  console.log('aliasByName: ' + Object.keys(aliasByName).length + ' name(s) resolve to a row, '
    + unresolved.length + ' left unresolved');
  console.log('pairBySlug: ' + Object.keys(pairBySlug).length + ' provider(s) - '
    + bothHalves + ' with both halves, ' + symbolOnly + ' symbol only, ' + wordOnly + ' wordmark only');
  if (ambiguous.length) {
    console.log('left unrecorded, more than one file of that kind: ' + ambiguous.length);
    ambiguous.slice(0, 10).forEach((line) => console.log('  ' + line));
  }
}
