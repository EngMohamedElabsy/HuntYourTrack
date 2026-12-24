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
/* A wordmark half is drawn beside its symbol only when this record says the file is a word and
   nothing else. Thirty-six wordmark halves were rendered and read on 20 December 2026: thirty-five
   of them carry their own symbol beside the word - NVIDIA's eye, Harvard's shield, Microsoft's four
   squares - so drawing the pair draws the symbol twice. The record starts with the one that is a
   word, and the default is the safe one: unrecorded draws alone. */
const WORDMARKS = path.join(__dirname, 'wordmark-halves.json');
const wordmarkWords = fs.existsSync(WORDMARKS) ? (JSON.parse(fs.readFileSync(WORDMARKS, 'utf8')).words || {}) : {};
const cuts = fs.existsSync(CUTS) ? (JSON.parse(fs.readFileSync(CUTS, 'utf8')).cuts || {}) : {};
/* A file that is the mark and nothing else needs no cut, only a record: Linux Foundation's file is
   the L in two colours, and a mark drawn in two colours is counted as a lockup by the shape test. */
const ALREADY_SYMBOLS = fs.existsSync(CUTS) ? (JSON.parse(fs.readFileSync(CUTS, 'utf8')).alreadySymbol || {}) : {};
for (const file of Object.keys(ALREADY_SYMBOLS)) {
  if (onDisk(file) && kindByFile[file] !== 'symbol') kindByFile[file] = 'symbol';
}

/* The other half of the same judgement: a file that is the word and nothing else. "skill share."
   and "L&T" are two colours of lettering, so the shape test counted them as lockups with a symbol
   inside, and there is nothing inside either of them to cut. They are recorded as words, which is
   the half the registry already has a name for, and the sweep stops counting them. */
const WORDS_ONLY = fs.existsSync(CUTS) ? (JSON.parse(fs.readFileSync(CUTS, 'utf8')).wordmarkOnly || {}) : {};
for (const file of Object.keys(WORDS_ONLY)) {
  if (onDisk(file) && kindByFile[file] !== 'wordmark') kindByFile[file] = 'wordmark';
}

let cutKinds = 0;
for (const [file, cut] of Object.entries(cuts)) {
  if (!onDisk(file)) continue;
  if (kindByFile[file] !== 'symbol') { kindByFile[file] = 'symbol'; cutKinds += 1; }
  /* the file a symbol was cut from is the provider's whole mark - the word and the symbol
     together - which is the half this registry calls the wordmark, and the half the details page
     draws. Without this the pair lost its other half and the page would have drawn the smile alone,
     dropping the word the provider publishes with it. */
  if (cut && cut.from && onDisk(cut.from) && !kindByFile[cut.from]) kindByFile[cut.from] = 'wordmark';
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

/* Eighty-one names hold a file that the slug map never named - Amazon Web Services, PwC, Yad
   Vashem - so no pair was ever derived for them and their pages fell back to a plate whose ink
   nobody had measured. A file is a file: the pair is derived the same way, with the slug the name
   would have, so the registry covers every mark it can draw rather than only the ones a slug row
   happened to name. */
const pairedFiles = new Set();
for (const pair of Object.values(pairBySlug)) {
  if (pair.symbol) pairedFiles.add(pair.symbol);
  if (pair.wordmark) pairedFiles.add(pair.wordmark);
}
let namedOnly = 0;
for (const [name, file] of Object.entries(logos.byName || {})) {
  if (!file || pairedFiles.has(file)) continue;
  const slug = String(name).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const kind = kindByFile[file];
  const pair = { symbol: null, wordmark: null };
  if (kind === 'symbol') pair.symbol = file;
  if (kind === 'wordmark') pair.wordmark = file;
  if (!pair.symbol && !pair.wordmark) pair.wordmark = file;
  for (const [want, key] of [['symbol', 'symbol'], ['wordmark', 'wordmark']]) {
    if (pair[key]) continue;
    const found = candidates(slug, file, want);
    if (found.length === 1) pair[key] = found[0];
  }
  if (!pairBySlug[slug]) pairBySlug[slug] = pair;
  pairedFiles.add(file);
  namedOnly += 1;
}
if (namedOnly) console.log('pairs derived from a name with no slug row: ' + namedOnly);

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

/*
 * The sweep, counted rather than remembered.
 *
 * A provider file that is a lockup - an SVG whose paths are filled in more than one colour, which is
 * how the artwork of a word and a mark sit in one file - can usually be split into its symbol and its
 * wordmark, and a card whose provider is still drawn as a word is one somebody has not split yet.
 * This does not split them: splitting is a judgement per file, recorded in symbol-cuts.json. It
 * counts the ones nobody has recorded, so the backlog is a number on every run instead of a fault
 * somebody notices on a card, and --check fails when the number grows past the recorded baseline.
 */
function lockupFiles() {
  const out = [];
  for (const [slug, file] of Object.entries(logos.bySlug || {})) {
    if (!/\.svg$/i.test(String(file)) || !onDisk(file)) continue;
    const text = fs.readFileSync(path.join(LOGO_DIR, file), 'utf8');
    const paths = text.match(/<path[^>]*>/g) || [];
    if (paths.length < 2) continue;
    const fills = new Set();
    for (const p of paths) {
      const direct = /fill="([^"]+)"/.exec(p);
      const cls = /class="([^"]+)"/.exec(p);
      if (direct) fills.add(direct[1].toLowerCase());
      else if (cls) fills.add('.' + cls[1].toLowerCase());
      else fills.add('default');
    }
    if (fills.size < 2) continue;
    const cut = Object.keys(cuts).some((cutFile) => cuts[cutFile] && cuts[cutFile].from === file)
      || !!ALREADY_SYMBOLS[file]
      || !!WORDS_ONLY[file];
    if (!cut) out.push(slug + ' -> ' + file);
  }
  return out;
}
const unsplit = lockupFiles();
const baseline = Number((JSON.parse(fs.readFileSync(CUTS, 'utf8')).splittableBaseline) || 0);

/* A verdict may move a mark to a different file - a raster replaced by the provider's own vector.
   A file that two slugs share is reached by neither slug's own name, so a pair keeps the old file
   unless the move is applied here as well: google-digital-garage and grow-with-google went on
   drawing google.png after every row the verdict touched had moved to the vector. */
const VERDICTS = path.join(__dirname, 'mark-verdicts.json');
const drawnFrom = {};
if (fs.existsSync(VERDICTS)) {
  for (const row of Object.values(JSON.parse(fs.readFileSync(VERDICTS, 'utf8')).marks || {})) {
    if (row && row.draw && row.file && row.draw !== row.file) drawnFrom[row.file] = row.draw;
  }
}
for (const pair of Object.values(pairBySlug)) {
  if (!pair) continue;
  for (const half of ['symbol', 'wordmark']) {
    if (pair[half] && drawnFrom[pair[half]]) pair[half] = drawnFrom[pair[half]];
  }
}

/* the recorded fact, stamped onto each pair so a renderer never has to decide it */
for (const pair of Object.values(pairBySlug)) {
  if (!pair || !pair.wordmark) continue;
  if (wordmarkWords[pair.wordmark]) {
    pair.wordmarkIsWord = true;
    /* A vector has no natural width to hold it back, and the word it replaced had one: the raster
       drew 192 CSS px, so the vector is drawn at the same 192 and the lockup keeps the width it has
       always had. Recorded beside the word, so no renderer has to know which file this is. */
    const drawnAt = wordmarkWords[pair.wordmark].drawWidth;
    if (drawnAt) pair.wordmarkDrawWidth = drawnAt;
  }
}
/* The same pairs keyed by the file itself. A renderer that holds a file - which is every renderer,
   because the file is what it draws - can then find the pair without guessing which slug the file
   belongs to: eighty-one provider names have a file and no slug entry, so the name lookup missed
   them and their pages fell back to a plate nobody had measured the ink for. */
const pairByFile = {};
for (const pair of Object.values(pairBySlug)) {
  if (!pair) continue;
  if (pair.symbol) pairByFile[pair.symbol] = pair;
  if (pair.wordmark) pairByFile[pair.wordmark] = pair;
}
const next = { ...logos, pairBySlug, pairByFile, aliasByName };
const text = JSON.stringify(next, null, 1);
const current = fs.readFileSync(PROVIDER_LOGOS, 'utf8');
const bothHalves = Object.values(pairBySlug).filter((p) => p.symbol && p.wordmark).length;
const symbolOnly = Object.values(pairBySlug).filter((p) => p.symbol && !p.wordmark).length;
const wordOnly = Object.values(pairBySlug).filter((p) => !p.symbol && p.wordmark).length;

if (unsplit.length) {
  console.log('lockups with no recorded cut: ' + unsplit.length + ' (baseline ' + baseline + ')');
  unsplit.slice(0, 12).forEach((line) => console.log('  ' + line));
}
if (CHECK && unsplit.length > baseline) {
  console.error('UNSPLIT-LOCKUPS: ' + unsplit.length + ' provider file(s) are lockups with a separable symbol and no recorded cut, '
    + 'up from a baseline of ' + baseline + '; cut them and record each one in scripts/logos/symbol-cuts.json');
  process.exit(1);
}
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
