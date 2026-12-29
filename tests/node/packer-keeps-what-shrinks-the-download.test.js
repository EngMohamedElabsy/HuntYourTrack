'use strict';
/**
 * The packer is kept when it shrinks the download, even if the file on disk grows.
 *
 * On 23 December's nightly the check refused: "frontend/js/card-images.js: 8.07 MB -> 8.34 MB raw,
 * 1877 KB -> 1840 KB gzipped" - larger raw, 37 KB smaller over the wire. The rule compared the raw
 * size only, so a smaller download failed the night. What a visitor downloads is the gzipped form, so
 * that is the measure that decides; the raw size only matters when the gzip is no better, because then
 * the packer is not paying for itself at all.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const SRC = fs.readFileSync(path.join(__dirname, '..', '..', 'scripts', 'build', 'pack-card-images.js'), 'utf-8');

test('the refusal is about both measures, not the raw size alone', () => {
  assert.match(SRC, /gzAfter/, 'the check measures the gzipped form');
  assert.match(SRC, /after\.length > before\.length && gzAfter >= gzBefore/,
    'it refuses only when the packed form is larger raw AND no smaller gzipped');
  assert.ok(!/if \(after\.length > before\.length\) \{/.test(SRC),
    'the raw-only refusal is what turned a smaller download into a failed night');
});
