'use strict';
/**
 * A CV exported from Word or LibreOffice carries more than one embedded font: the body
 * font and a bold subset for the headings, each numbering its glyphs from 1. The reader
 * used to build one code -> character table for the whole file, so the second font's
 * table overwrote the first's and the body text decoded to "PRUD yEsSQLEsXGcOA" for
 * "Python, SQL, Excel". The page then reported a good read, found no skills, and showed
 * no error: a perfect CV scored zero.
 *
 * The two fixtures are the same CV. `three-fonts.pdf` has bold headings, so it embeds
 * Carlito, Carlito-Bold and OpenSymbol. `single-font.pdf` has no bold anywhere, so it
 * embeds one font, and it read correctly even before the fix - it is here so that a fix
 * cannot buy the first case by breaking the second.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const READER = path.join(__dirname, '..', '..', 'frontend', 'js', 'cv-text.js');
const FIXTURES = path.join(__dirname, '..', 'fixtures', 'cv-pdf');
const SKILL_LINE = 'Python, SQL, Excel, Tableau, Power BI, Git, Docker, AWS, Linux, Pandas';

/* The reader as the browser loads it: one script, one global, and a FileReader over Blob
 * because Node has none. Everything else it uses is the platform's own. */
function loadReader() {
  const sandbox = {
    console,
    TextDecoder,
    Blob,
    Response,
    DecompressionStream,
    Uint8Array,
    DataView,
    Promise,
  };
  sandbox.window = sandbox;
  sandbox.self = sandbox;
  sandbox.FileReader = class {
    readAsArrayBuffer(blob) {
      blob.arrayBuffer().then((buf) => { this.result = buf; if (this.onload) this.onload(); },
        (err) => { this.error = err; if (this.onerror) this.onerror(err); });
    }
    readAsText(blob) {
      blob.text().then((text) => { this.result = text; if (this.onload) this.onload(); },
        (err) => { this.error = err; if (this.onerror) this.onerror(err); });
    }
  };
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(READER, 'utf8'), sandbox, { filename: 'cv-text.js' });
  assert.ok(sandbox.window.hytCvText, 'cv-text.js did not define window.hytCvText');
  return sandbox.window.hytCvText;
}

async function readFixture(reader, name) {
  const buf = fs.readFileSync(path.join(FIXTURES, name));
  const file = new File([buf], name);
  const out = await reader.fromFile(file);
  return out;
}

for (const name of ['three-fonts.pdf', 'single-font.pdf']) {
  test(`a PDF exported from a word processor yields its own text: ${name}`, async () => {
    const reader = loadReader();
    const out = await readFixture(reader, name);
    assert.strictEqual(out.kind, 'pdf');
    assert.ok(out.text.length > 800, `${name} read ${out.text.length} characters`);
    assert.ok(out.text.includes('Layla Hassan'), `${name} lost the name line`);
    assert.ok(out.text.includes(SKILL_LINE), `${name} lost the skills line: ${JSON.stringify(out.text.slice(0, 200))}`);
    // the old failure drew the name's first letter as the heading font's bullet glyph,
    // and the skills line as "PRUD yEsSQLEsXGcOA"
    assert.ok(!out.text.includes('\uf0b7ayla'), `${name} still decodes a heading font's codes as text`);
    assert.ok(!out.text.includes('PRUD y'), `${name} still decodes a heading font's codes as text`);
  });
}

/* The two exports differ only in how their bullets are drawn: one embeds a symbol font
 * for them, the other writes a hyphen. Everything else must be identical, so strip the
 * bullet markers and compare the words. */
function words(text) {
  return text
    .replace(/\uf0b7/g, ' ')
    .replace(/^\s*-\s*/gm, '')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .join('\n');
}

test('the three-font export is read as cleanly as the one-font export', async () => {
  const reader = loadReader();
  const many = await readFixture(reader, 'three-fonts.pdf');
  const one = await readFixture(reader, 'single-font.pdf');
  assert.strictEqual(words(many.text), words(one.text), 'the same CV reads differently depending on how many fonts it embeds');
});
