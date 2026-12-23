'use strict';
/**
 * Every pdf in docs/architecture is drawn from a source in the repository, or is the one named exception.
 *
 *   node --test --test-force-exit tests/architecture-pdfs-have-sources.test.js
 *
 * Seven per-package ERD pdfs lived in that folder with no source at all: hand-made extracts of
 * erd.puml, so nothing could render them and nothing could check them, and they drifted silently -
 * the Identity and access one still said fifteen tables after the views moved out of it. They were
 * deleted rather than kept as pictures nobody can reproduce. This is the guard that keeps the next
 * one from arriving quietly: a pdf with no .puml beside it fails here, unless it is named below with
 * the reason it has to exist.
 *
 * docs/architecture/tools/render-diagrams.sh draws the png, the svg and the pdf for every .puml it
 * finds, and --check asks each pdf which source it was drawn from, so a pdf with a source is covered.
 * A pdf with no source is covered by nothing.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const ARCH = path.join(__dirname, '..', 'docs', 'architecture');

/**
 * The one pdf that has to exist without a source, and why.
 *
 * It is not an export whose source was lost. It is an original: 48 tables and 2 views with a glyph
 * per table family, drawn by hand on 15 December 2026, and the drawing is the only copy of that
 * information. Nothing regenerates it because nothing made it, which is a reason to keep it, not a
 * reason to delete it. Its age is stated where it is offered to a reader
 * (docs/architecture/03-data-stores.md, current-system.md), so this exception does not have to
 * carry a warning as well.
 */
const NO_SOURCE = {
  'erd-icons.pdf': 'an original hand-made drawing, not an export of anything: the schema of 15 '
    + 'December 2026 with a glyph per table family, and the only copy of that drawing',
};

test('every pdf beside a .puml source is drawn from one', () => {
  const pdfs = fs.readdirSync(ARCH).filter((name) => name.endsWith('.pdf'));
  const withoutSource = pdfs.filter((name) => !fs.existsSync(path.join(ARCH, name.replace(/\.pdf$/, '.puml'))));
  const unexpected = withoutSource.filter((name) => !NO_SOURCE[name]);
  assert.deepEqual(unexpected, [],
    'these pdfs have no .puml beside them, so nothing renders them and nothing checks them: '
    + 'generate them from a source, or delete them and say in the docs what replaced them');
});

test('the exception list names files that still exist, so it cannot rot', () => {
  for (const name of Object.keys(NO_SOURCE)) {
    assert.ok(fs.existsSync(path.join(ARCH, name)), `${name} is listed as an exception and is not there`);
  }
});

test('the docs do not link a diagram file that is gone', () => {
  const docs = fs.readdirSync(ARCH).filter((name) => name.endsWith('.md'));
  const missing = [];
  for (const doc of docs) {
    const text = fs.readFileSync(path.join(ARCH, doc), 'utf8');
    for (const [, target] of text.matchAll(/\]\(([^)#:]+\.(?:pdf|png|svg|puml))\)/g)) {
      if (/^https?:/.test(target)) continue;
      if (!fs.existsSync(path.join(ARCH, target))) missing.push(`${doc} links ${target}`);
    }
  }
  assert.deepEqual(missing, [], 'a link to a diagram file that does not exist');
});
