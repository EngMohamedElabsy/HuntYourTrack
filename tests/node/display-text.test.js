'use strict';
/**
 * Display text: one decode pass, never until stable.
 *
 *   node --test tests/display-text.test.js
 *
 * The fixture holds a value encoded once, twice and three times. Twice is the shape that reached
 * the pages: "Research &amp;amp; Development" printed as "Research &amp; Development" to a student.
 * Once is what the repair does to it, and three times is what it must NOT keep doing, because the
 * third layer may be text the source meant to show.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const {
  decodeEntitiesOnce,
  toPlainText,
  toPlainTextBlocks,
  findEntities,
  hasEntity,
  findMarkup,
  hasMarkup,
  findControls,
  hasControls,
  isDataField,
} = require('../../backend/lib/display-text');

const fixture = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'fixtures', 'display-text', 'entities.json'), 'utf8'));

test('the fixture decodes exactly one layer per call', () => {
  for (const item of fixture.cases) {
    assert.strictEqual(decodeEntitiesOnce(item.input), item.decodedOnce, item.name);
  }
});

test('the fixture converts to the plain text a page prints', () => {
  for (const item of fixture.cases) {
    assert.strictEqual(toPlainText(item.input), item.plain, item.name);
  }
});

test('a doubly-encoded value is decoded, and a triply-encoded one is left visible', () => {
  assert.strictEqual(decodeEntitiesOnce('&amp;amp;amp;'), '&amp;amp;');
  assert.strictEqual(decodeEntitiesOnce('&amp;amp;'), '&amp;');
  assert.strictEqual(toPlainText('Research &amp;amp; Development'), 'Research & Development');
  // three layers: the pipeline stops at the second and the guard fails the build on what is left,
  // so a person decides whether the third layer was text or encoding
  assert.strictEqual(toPlainText('Research &amp;amp;amp; Development'), 'Research &amp; Development');
  assert.ok(hasEntity(toPlainText('Research &amp;amp;amp; Development')), 'the leftover entity is what the guard sees');
});

test('the repair does not move a value that is already plain text', () => {
  for (const item of fixture.cases) {
    const once = toPlainText(item.input);
    if (hasEntity(once)) continue; // the triply-encoded case is deliberately left for a person
    assert.strictEqual(toPlainText(once), once, item.name);
  }
});

test('every entity shape in the shipped data is recognised', () => {
  for (const value of ['&lt;', '&gt;', '&quot;', '&#39;', '&amp;', '&nbsp;', '&rarr;', '&#8212;', '&#x2014;']) {
    assert.deepStrictEqual(findEntities(`a ${value} b`), [value]);
    assert.ok(hasEntity(`a ${value} b`));
  }
  assert.deepStrictEqual(findEntities('Senior Analyst, Credit & Collections'), []);
  assert.deepStrictEqual(findEntities('a < b and c > d'), []);
});

test('tag-shaped markup is found, and a bare less-than is not', () => {
  assert.deepStrictEqual(findMarkup('Job Summary <br/>Amazon Operations'), ['<br/>']);
  assert.deepStrictEqual(findMarkup('<p>x</p>'), ['<p>', '</p>']);
  assert.deepStrictEqual(findMarkup('<div class="a">x</div>'), ['<div class="a">', '</div>']);
  // text, not a tag: this is the case a guard must not fail on
  assert.deepStrictEqual(findMarkup('revenue < 5m'), []);
  assert.deepStrictEqual(findMarkup('costs a < b to run'), []);
  assert.ok(hasMarkup('x <strong>y</strong>'));
  assert.ok(!hasMarkup('Senior Analyst, Credit & Collections'));
});

test('a url or an id is data, not display text', () => {
  for (const field of ['thumbnail', 'src', 'apply_url', 'landed_url', 'enrollmentUrl', 'source_url', 'id']) {
    assert.ok(isDataField(field), field);
  }
  for (const field of ['title', 'company', 'location', 'description', 'desc', 'skills', 'tags']) {
    assert.ok(!isDataField(field), field);
  }
});

/*
 * Long-form text keeps its shape. The details page prints a posting body as it is stored, so a
 * description that arrives as one line is a wall of text however good the words are.
 */
test('a posting body keeps its paragraphs, headings and bullets', () => {
  const html = '<h2>About us</h2><p>We build things.</p><p>You will:</p><ul><li>Own the feed.</li><li>Ship the API.</li></ul>';
  assert.strictEqual(
    toPlainTextBlocks(html),
    'About us\n\nWe build things.\n\nYou will:\n\n- Own the feed.\n- Ship the API.',
  );
});

test('an inline tag does not split a word, and a break inside a paragraph stays one line', () => {
  assert.strictEqual(toPlainTextBlocks('<p>word<strong>s</strong> and <em>more</em></p>'), 'words and more');
  assert.strictEqual(toPlainTextBlocks('<p>one<br>two</p>'), 'one\ntwo');
  assert.strictEqual(toPlainTextBlocks('<p>a<br/><br/>b</p>'), 'a\n\nb');
});

test('a stray wrapper leaves no gap, and a style block is not text', () => {
  assert.strictEqual(toPlainTextBlocks('<div><div><p>One.</p></div></div><div><p>Two.</p></div>'), 'One.\n\nTwo.');
  assert.strictEqual(toPlainTextBlocks('<style>p{color:red}</style><p>One.</p>'), 'One.');
  assert.strictEqual(toPlainTextBlocks('<p>One.</p>\n\n\n\n<p>Two.</p>'), 'One.\n\nTwo.');
});

test('a body the feed escaped keeps its structure once decoded', () => {
  assert.strictEqual(
    toPlainTextBlocks('&lt;p&gt;One.&lt;/p&gt;&lt;ul&gt;&lt;li&gt;Two.&lt;/li&gt;&lt;/ul&gt;'),
    'One.\n\n- Two.',
  );
});

test('plain text that already carries its own paragraphs keeps them', () => {
  assert.strictEqual(toPlainTextBlocks('First paragraph.\n\nSecond paragraph.'), 'First paragraph.\n\nSecond paragraph.');
  assert.strictEqual(toPlainTextBlocks('A line.\nA second line.'), 'A line.\nA second line.');
});

test('the items of one list stay together, and a marker never sits alone on its line', () => {
  // the feed's own newline after </li> is not a paragraph break
  assert.strictEqual(toPlainTextBlocks('<ul>\n<li>One.</li>\n<li>Two.</li>\n</ul>'), '- One.\n- Two.');
  // an item whose content starts with a block element keeps its marker on its first line
  assert.strictEqual(toPlainTextBlocks('<ul><li><p>One.</p></li><li><p>Two.</p></li></ul>'), '- One.\n- Two.');
  // a paragraph before the list keeps its blank line
  assert.strictEqual(toPlainTextBlocks('<p>You will:</p><ul><li>One.</li></ul>'), 'You will:\n\n- One.');
});

/*
 * A misread encoding, which is the fault the boundary guard exists for.
 *
 * "教育" read as ISO-8859-1 is "æ\x95\x99è\x82²" and "world’s" is "worldâ\x80\x99s": the
 * continuation bytes of a UTF-8 sequence land in the C1 range, so the misread is visible as control
 * characters. A Portuguese "São" and a French "café" are ordinary text and must stay quiet.
 */
test('a misread encoding is found, and ordinary accented text is not', () => {
  const misreadTitle = '\u00e6\u0095\u0099\u00e8\u0082\u00b2';
  const misreadApostrophe = 'world\u00e2\u0080\u0099s';
  assert.strictEqual(findControls(misreadTitle).length, 3);
  assert.strictEqual(findControls(misreadApostrophe).length, 2);
  assert.ok(hasControls(misreadTitle));
  for (const clean of ['教育', 'world\u2019s most complex challenges', 'S\u00e3o Paulo', 'caf\u00e9', '\u65e5\u672c\u8a9e\u306e\u30bf\u30a4\u30c8\u30eb', '']) {
    assert.deepStrictEqual(findControls(clean), [], clean);
    assert.ok(!hasControls(clean), clean);
  }
});
