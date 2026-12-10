'use strict';

/*
 * Blanks a description that is a placeholder rather than course text, and records which rows it
 * blanked so the fact that the provider gave nothing per course stays on the record.
 *
 * Ten edX RWTH Aachen entrepreneurship courses carry one line, "MOOC about entrepreneurship,
 * individual focus on fields in entrepreneurship", and none of them has a full text in
 * frontend/data/descriptions/. The line describes no course in particular, and ten cards showing
 * the same sentence is what makes a catalogue look generated. Blanking it hides nothing that
 * exists: the card prints no description line when a record has none.
 *
 * This is not the announcement cleanup. An announcement can be removed to reveal the course's own
 * text underneath; a placeholder has nothing underneath, so the row is blanked and written down.
  *
 * Run once, on 2026-12-08, over the ten RWTH Aachen rows. No npm script and no workflow calls it: it is
 * the record of that fix, not live code.
 */
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..', '..');
const REGISTRY = path.join(root, 'database', 'registry', 'blanked-descriptions.json');
const CATALOGUES = [
  path.join(root, 'frontend', 'data', 'courses-catalog.json'),
  path.join(root, 'database', 'registry', 'courses-catalog.json'),
  path.join(root, 'database', 'nosql', 'courses-catalog.json'),
];

const PLACEHOLDERS = [
  { name: 'mooc-topic-line', pattern: /^MOOC about [a-z ]+, individual focus on fields in [a-z ]+\.?$/i },
];

function placeholderFor(text) {
  const value = String(text || '').trim();
  if (!value) return null;
  return PLACEHOLDERS.find((entry) => entry.pattern.test(value)) || null;
}

function rowsOf(file) {
  const doc = JSON.parse(fs.readFileSync(file, 'utf8'));
  return Array.isArray(doc) ? doc : doc.courses;
}

function replaceInOrder(text, pairs) {
  let cursor = 0;
  let out = '';
  let changed = 0;
  for (const [oldValue, newValue] of pairs) {
    const needle = JSON.stringify(oldValue);
    const at = text.indexOf(needle, cursor);
    if (at === -1) continue;
    out += text.slice(cursor, at) + JSON.stringify(newValue);
    cursor = at + needle.length;
    changed += 1;
  }
  out += text.slice(cursor);
  return { text: out, changed };
}

const records = new Map();
try {
  for (const row of JSON.parse(fs.readFileSync(REGISTRY, 'utf8')).rows || []) records.set(row.id, row);
} catch (err) {
  if (err.code !== 'ENOENT') throw err;
}
const recordedBefore = records.size;

for (const file of CATALOGUES) {
  const pairs = [];
  for (const row of rowsOf(file)) {
    const match = placeholderFor(row && row.description);
    if (!match) continue;
    pairs.push([row.description, '']);
    if (!records.has(row.id)) {
      records.set(row.id, {
        id: row.id,
        title: row.title,
        provider: row.provider,
        platform: row.platform,
        text: String(row.description).trim(),
        pattern: match.name,
      });
    }
  }
  const name = path.relative(root, file);
  if (!pairs.length) {
    console.log(`${name}: nothing to blank`);
    continue;
  }
  const { text, changed } = replaceInOrder(fs.readFileSync(file, 'utf8'), pairs);
  fs.writeFileSync(file, text, 'utf8');
  console.log(`${name}: ${changed} placeholder description(s) blanked`);
}

if (records.size > recordedBefore) {
  const rows = [...records.values()].sort((a, b) => String(a.id).localeCompare(String(b.id)));
  fs.mkdirSync(path.dirname(REGISTRY), { recursive: true });
  fs.writeFileSync(REGISTRY, JSON.stringify({
    reason: 'A description that is a placeholder rather than course text, blanked so the card prints no line instead of the same sentence on every row. The row itself is kept, and so is the text that was there.',
    rows,
  }, null, 2) + '\n', 'utf8');
  console.log(`recorded ${rows.length} blanked description(s) in database/registry/blanked-descriptions.json`);
} else {
  console.log(`record already holds ${records.size} blanked description(s)`);
}
