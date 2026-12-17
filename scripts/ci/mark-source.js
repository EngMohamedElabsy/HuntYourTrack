'use strict';
/**
 * frontend/data/mark-source.json: which drawn marks have no source recorded for them.
 *
 * A logo file's provenance is one string in frontend/assets/logos/manifest.json. When that string
 * says the row records no source, nothing downstream can check the file against anything: not the
 * institution's name, not its own site, not the URL it came from. On 9 December a pass verified
 * codio-official.png on exactly that basis, and the file was a Masterschool wordmark.
 *
 * So the rule is narrow and absolute: a mark with no source may not be VERIFIED. The marks that
 * were already in that state when this check was written are recorded here by name, because a
 * check that is red on the tree it ships with is a check nobody reads; what it refuses is the set
 * growing. A new mark cannot arrive verified and sourceless, and a drawn mark cannot arrive with no
 * manifest entry at all - both fail with the file named and the provider rows that draw it.
 *
 * Usage: node scripts/ci/mark-source.js [--check]
 *   --check  compare with the shipped record; exit non-zero when a file is in the set now and was
 *            not in it before, or when the record lists a file that is no longer in the set.
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');
const MANIFEST = path.join(ROOT, 'frontend/assets/logos/manifest.json');
const PROVIDER_LOGOS = path.join(ROOT, 'frontend/data/provider-logos.json');
const PROVIDERS = path.join(ROOT, 'frontend/data/providers.json');
const OUT = path.join(ROOT, 'frontend/data/mark-source.json');

/* The exact wording the harvest writes when it verified a file and could not record where it came
   from. It is a sentence, not a URL, and a sentence cannot be fetched or compared. */
const NO_SOURCE = 'content verified: the row records no source for this file';

function readJson(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (err) {
    return fallback;
  }
}

/* Which provider rows draw each file, so a failure can name the row and not only the file. */
function drawers() {
  const logos = readJson(PROVIDER_LOGOS, {});
  const providers = readJson(PROVIDERS, []);
  const byName = new Map();
  for (const p of providers) if (p && p.name) byName.set(p.name, p);
  const out = new Map();
  for (const map of ['bySlug', 'byName']) {
    for (const [key, file] of Object.entries(logos[map] || {})) {
      if (!file) continue;
      const list = out.get(String(file)) || [];
      if (!list.includes(key)) list.push(key);
      out.set(String(file), list);
    }
  }
  return out;
}

function build() {
  const manifest = readJson(MANIFEST, { provider_logos: {} });
  const entries = (manifest && manifest.provider_logos) || {};
  const files = new Map();
  for (const entry of Object.values(entries)) {
    const file = entry && entry.file;
    if (file) files.set(String(file), entry);
  }
  const who = drawers();
  const sourceless = [];
  const unlisted = [];
  for (const [file, keys] of [...who.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    const entry = files.get(file);
    if (!entry) { unlisted.push(file); continue; }
    const source = String(entry.source || '').trim();
    const verified = entry.verified ? String(entry.verified) : '';
    if (verified && (!source || source.startsWith(NO_SOURCE))) sourceless.push(file);
    void keys;
  }
  return {
    note: 'Marks drawn on a card that carry no source, recorded so the set cannot grow silently. Written and read back by scripts/ci/mark-source.js.',
    generated: '2026-12-17',
    counts: { sourcelessVerified: sourceless.length, drawnWithNoManifestEntry: unlisted.length },
    sourcelessVerified: sourceless,
    drawnWithNoManifestEntry: unlisted,
  };
}

/* The rule as a function of two records, so a test can hold it in both directions. */
function sourceProblems(measured, stated, who) {
  const fatal = [];
  const notes = [];
  const was = stated || {};
  const name = (file) => {
    const keys = (who && who.get && who.get(file)) || [];
    return file + (keys.length ? ' (drawn for: ' + keys.slice(0, 3).join(', ') + (keys.length > 3 ? ', and ' + (keys.length - 3) + ' more' : '') + ')' : '');
  };

  const freshSourceless = (measured.sourcelessVerified || []).filter((f) => !(was.sourcelessVerified || []).includes(f));
  if (freshSourceless.length) {
    fatal.push('NO-SOURCE: ' + freshSourceless.length + ' mark(s) are verified with no source recorded, so nothing can');
    fatal.push('check the file against the institution it is filed under. Record where it came from, or do not');
    fatal.push('verify it:');
    freshSourceless.forEach((f) => fatal.push('  ' + name(f)));
  }

  const freshUnlisted = (measured.drawnWithNoManifestEntry || []).filter((f) => !(was.drawnWithNoManifestEntry || []).includes(f));
  if (freshUnlisted.length) {
    fatal.push('NO-ENTRY: ' + freshUnlisted.length + ' drawn mark(s) have no manifest entry at all, so the file has no');
    fatal.push('recorded provenance of any kind:');
    freshUnlisted.forEach((f) => fatal.push('  ' + name(f)));
  }

  const gone = [];
  for (const key of ['sourcelessVerified', 'drawnWithNoManifestEntry']) {
    for (const file of was[key] || []) {
      if (!(measured[key] || []).includes(file)) gone.push(key + ': ' + file);
    }
  }
  if (gone.length) {
    fatal.push('STALE: the record lists ' + gone.length + ' file(s) that are no longer in that state, so the record');
    fatal.push('is older than the files. Re-run without --check to write it again:');
    gone.slice(0, 20).forEach((line) => fatal.push('  ' + line));
    if (gone.length > 20) fatal.push('  ... and ' + (gone.length - 20) + ' more');
  }

  const knownSourceless = (measured.sourcelessVerified || []).filter((f) => (was.sourcelessVerified || []).includes(f));
  if (knownSourceless.length) {
    notes.push(knownSourceless.length + ' drawn mark(s) are already recorded as verified with no source; '
      + 'they are the cleanup this check is stopping at its current size');
  }
  const knownUnlisted = (measured.drawnWithNoManifestEntry || []).filter((f) => (was.drawnWithNoManifestEntry || []).includes(f));
  if (knownUnlisted.length) {
    notes.push(knownUnlisted.length + ' drawn mark(s) are already recorded as having no manifest entry');
  }
  return { fatal, notes };
}

function main() {
  const check = process.argv.includes('--check');
  const measured = build();
  const text = JSON.stringify(measured, null, 1) + '\n';
  if (!check) {
    fs.writeFileSync(OUT, text);
    console.log('[mark-source] ' + measured.counts.sourcelessVerified + ' verified with no source, '
      + measured.counts.drawnWithNoManifestEntry + ' drawn with no manifest entry');
    return;
  }
  const stated = fs.existsSync(OUT) ? readJson(OUT, null) : null;
  const { fatal, notes } = sourceProblems(measured, stated || { sourcelessVerified: [], drawnWithNoManifestEntry: [] }, drawers());
  notes.forEach((line) => console.log('[mark-source] note: ' + line));
  if (fatal.length) {
    fatal.forEach((line) => console.error('[mark-source] ' + line));
    process.exit(1);
  }
  console.log('[mark-source] ' + measured.counts.sourcelessVerified + ' verified with no source and '
    + measured.counts.drawnWithNoManifestEntry + ' drawn with no manifest entry, both as recorded');
}

if (require.main === module) main();

module.exports = { sourceProblems, build, drawers };
