/* One table for a record's language, and both halves held to it.
 *
 * A card's title is often not English - of 35,000 courses, about 3,500 are not, and about 840 are
 * Chinese, Korean or Japanese - while the document that holds it says lang="en". The fix has two
 * halves that are useless apart: the renderer writes lang on the element, and the stylesheets key
 * their font stacks off :lang(). Chinese, Japanese and Korean share codepoints, so a stack alone
 * draws the wrong shapes, and a lang alone changes the accessible name and the line breaking and
 * still draws the wrong shapes.
 *
 * The seam between the two is frontend/js/language-tags.js. This holds it:
 *   1. every label maps to a tag, the tags are unique, and each one looks like a BCP-47 tag;
 *   2. every language the catalogue actually holds is in the table - a new language in the data is
 *      a language nobody can tag, and it must fail here rather than render as English;
 *   3. every :lang() a stylesheet writes is a tag the table knows, and every tag that needs a rule
 *      has one - so neither lane can add half of a language.
 *
 * Run: node --test tests/language-tags.test.js
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const FRONTEND = path.join(ROOT, 'frontend');
const TAGS = require(path.join(FRONTEND, 'js', 'language-tags.js'));

/** Every stylesheet the pages load, concatenated: a :lang() can live in any of them. */
function stylesheets() {
  const dir = path.join(FRONTEND, 'css');
  return fs.readdirSync(dir)
    .filter((name) => name.endsWith('.css'))
    .map((name) => ({ name, css: fs.readFileSync(path.join(dir, name), 'utf8') }));
}

/** The tags the stylesheets write rules for. */
function ruledTags() {
  const out = new Set();
  for (const { css } of stylesheets()) {
    const re = /:lang\(([^)]+)\)/g;
    let m;
    while ((m = re.exec(css))) {
      m[1].split(',').forEach((part) => out.add(part.trim().replace(/^['"]|['"]$/g, '')));
    }
  }
  return out;
}

test('the table maps every label to one tag, and each tag looks like a tag', () => {
  const labels = TAGS.labels;
  assert.ok(labels.length >= 20, 'the table covers the catalogue, not a handful of languages');
  const seen = new Map();
  for (const label of labels) {
    const tag = TAGS.TAGS[label];
    assert.ok(tag, `${label} has no tag`);
    assert.match(tag, /^[a-z]{2,3}(-[A-Za-z0-9]+)*$/, `${label} -> ${tag} is not a BCP-47 tag`);
    assert.equal(seen.has(tag), false, `${label} and ${seen.get(tag)} both claim ${tag}`);
    seen.set(tag, label);
  }
});

test('an unknown label gets no tag rather than a guess', () => {
  assert.equal(TAGS.tagFor(''), '');
  assert.equal(TAGS.tagFor(null), '');
  assert.equal(TAGS.tagFor('Klingon'), '');
  /* A qualifier is the language plus something: the language is what resolves. */
  assert.equal(TAGS.tagFor('Chinese (Simplified)'), 'zh-Hans');
  assert.equal(TAGS.tagFor('  spanish  '), 'es');
});

test('every language the catalogue holds is in the table', () => {
  const dir = path.join(FRONTEND, 'data');
  const missing = new Map();
  for (const name of fs.readdirSync(dir)) {
    if (!/^courses.*\.json$/.test(name)) continue;
    let rows;
    try {
      const json = JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8'));
      rows = Array.isArray(json) ? json : (json.courses || json.items || []);
    } catch (e) { continue; }
    if (!Array.isArray(rows)) continue;
    for (const row of rows) {
      if (!row || typeof row !== 'object' || !('language' in row)) continue;
      const label = String(row.language || '').trim();
      if (!label) continue;
      if (!TAGS.tagFor(label)) missing.set(label, (missing.get(label) || 0) + 1);
    }
  }
  const report = Array.from(missing.entries()).map(([label, n]) => `${label} (${n} records)`);
  assert.deepEqual(report, [],
    'the catalogue holds a language the table cannot tag, so those cards render as English: ' + report.join(', '));
});

test('every :lang() a stylesheet writes is a tag the table knows', () => {
  const known = new Set(TAGS.tags);
  /* zh is the table's zh-Hans written the short way; anything else has to be a tag in the table. */
  const allowed = new Set([...known, 'zh']);
  const unknown = Array.from(ruledTags()).filter((tag) => !allowed.has(tag));
  assert.deepEqual(unknown, [],
    'a stylesheet keys off a language the table does not map, so no record can ever match that rule');
});

test('every language that needs its own family has a rule', () => {
  const ruled = ruledTags();
  const missing = TAGS.NEEDS_A_RULE.filter((tag) => !ruled.has(tag));
  assert.deepEqual(missing, [],
    'these languages share codepoints with another and have no :lang() rule, so they draw in the wrong family: ' + missing.join(', '));
});
