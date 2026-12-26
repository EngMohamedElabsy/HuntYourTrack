'use strict';
/**
 * The shipped-figures page names the figures and where they are counted. It does not print them.
 *
 *   node --test tests/data-figures-doc.test.js
 *
 * This page used to carry a table of fifteen values with a date and a commit above it, and both
 * went stale: eight of the values were wrong and the date was five days old, on the page whose own
 * rule says a date typed into prose goes stale exactly like a number typed into an assertion. A
 * copy of the counts, checked against the counts, also fails the suite every night the data moves,
 * which is why the values are gone rather than guarded: a reader who wants one opens counts.json.
 *
 * So the rules here are about shape, not about values. Every counted key in counts.json appears in
 * the table and nothing else does; every row names the file it is counted from and the command that
 * recounts it; and the page carries no date and no commit of its own to go stale.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..', '..');
const doc = fs.readFileSync(path.join(root, 'docs', 'architecture', 'data-figures.md'), 'utf8');
const counts = JSON.parse(fs.readFileSync(path.join(root, 'frontend', 'data', 'counts.json'), 'utf8'));
const DATE_FIELDS = ['generated', 'jobsGenerated'];

function tableSection() {
  const start = doc.indexOf('## counts.json');
  const end = doc.indexOf('## The date on a figure');
  assert.ok(start !== -1 && end > start, 'the page still has its counts.json table');
  return doc.slice(start, end);
}

function rows() {
  const out = new Map();
  const re = /^\| `([A-Za-z]+)` \| ([^|]+?) \| ([^|]+?) \|$/gm;
  let match;
  const section = tableSection();
  while ((match = re.exec(section)) !== null) out.set(match[1], { counts: match[2].trim(), recompute: match[3].trim() });
  return out;
}

test('the table names every counted key in counts.json, and no key the file does not carry', () => {
  const named = [...rows().keys()];
  const counted = Object.keys(counts).filter((key) => DATE_FIELDS.indexOf(key) === -1);
  assert.deepStrictEqual(named.sort(), counted.sort(), 'the page and counts.json name different sets of figures');
});

test('every row names the file it is counted from and the command that recounts it', () => {
  const silent = [];
  for (const [key, row] of rows()) {
    if (!row.counts) silent.push(`\`${key}\` does not say what it counts or where`);
    if (!/\.json|\.js|database|scripts\//.test(row.counts)) silent.push(`\`${key}\` names no file it is counted from`);
    if (!/node scripts\/ci\/|same/.test(row.recompute)) silent.push(`\`${key}\` names no command that recounts it`);
  }
  assert.deepStrictEqual(silent, [], silent.join('\n'));
});

test('no figure and no date is typed onto the page', () => {
  const section = tableSection();
  assert.ok(!/\d{1,3}(?:,\d{3})+/.test(section), 'no grouped figure in the counts table or the prose around it');
  assert.ok(!/\b20\d\d-\d\d-\d\d\b/.test(doc), 'no ISO date anywhere on the page');
  assert.ok(!/\b[0-9a-f]{7,40}\b/.test(section), 'no commit sha in the counts section');
  assert.match(doc, /frontend\/data\/counts\.json/, 'the page says where the values live');
  assert.match(doc, /`generated`/, 'and which field says when they were computed');
});
