'use strict';

/*
 * Removes the platform announcement block from the shipped course descriptions.
 *
 * The collector now strips it as it writes (scripts/ingestion/platform-announcements.js), but the
 * rows already in the repository were written before that, so this script cleans them once. It is
 * idempotent: a second run reports zero and changes nothing.
 *
 * The catalogue carries an excerpt of the description and the full text lives in
 * frontend/data/descriptions/, so a cleaned row takes its excerpt from the cleaned full text when
 * there is one. Rewriting the whole file would reformat every row, so each description is replaced
 * where it sits, in document order.
  *
 * Written for the rows that predate the collector's own strip, and run once. No workflow calls it: it is
 * the record of that cleanup, not live code.
 */
const fs = require('fs');
const path = require('path');
const { stripPlatformAnnouncements, hasPlatformAnnouncement } = require('../ingestion/platform-announcements.js');

const root = path.join(__dirname, '..', '..');
const SHARD_DIR = path.join(root, 'frontend', 'data', 'descriptions');
const CATALOGUES = [
  path.join(root, 'frontend', 'data', 'courses-catalog.json'),
  path.join(root, 'database', 'registry', 'courses-catalog.json'),
  path.join(root, 'database', 'nosql', 'courses-catalog.json'),
];
const EXCERPT_CHARS = 300;
const ELLIPSIS = String.fromCharCode(8230);

function excerpt(text) {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  if (clean.length <= EXCERPT_CHARS) return clean;
  const head = clean.slice(0, EXCERPT_CHARS);
  const cut = head.lastIndexOf(' ');
  return (cut > 0 ? head.slice(0, cut) : head) + ELLIPSIS;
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

function rowsOf(file) {
  const doc = JSON.parse(fs.readFileSync(file, 'utf8'));
  return Array.isArray(doc) ? doc : doc.courses;
}

// 1. the full text
const fullText = {};
for (const file of fs.readdirSync(SHARD_DIR)) {
  Object.assign(fullText, JSON.parse(fs.readFileSync(path.join(SHARD_DIR, file), 'utf8')));
}
let shardFiles = 0;
let shardEntries = 0;
for (const file of fs.readdirSync(SHARD_DIR)) {
  const target = path.join(SHARD_DIR, file);
  const doc = JSON.parse(fs.readFileSync(target, 'utf8'));
  const pairs = [];
  for (const [id, text] of Object.entries(doc)) {
    if (!hasPlatformAnnouncement(text)) continue;
    const cleaned = stripPlatformAnnouncements(text);
    fullText[id] = cleaned;
    pairs.push([text, cleaned]);
  }
  if (!pairs.length) continue;
  const { text: next, changed } = replaceInOrder(fs.readFileSync(target, 'utf8'), pairs);
  fs.writeFileSync(target, next, 'utf8');
  shardFiles += 1;
  shardEntries += changed;
}
console.log(`shards: ${shardEntries} description(s) cleaned in ${shardFiles} file(s)`);

// 2. the three catalogues
for (const file of CATALOGUES) {
  const pairs = [];
  for (const row of rowsOf(file)) {
    if (!row || !hasPlatformAnnouncement(row.description)) continue;
    const cleanedFull = fullText[row.id];
    pairs.push([row.description, cleanedFull ? excerpt(cleanedFull) : stripPlatformAnnouncements(row.description)]);
  }
  if (!pairs.length) {
    console.log(`${path.relative(root, file)}: nothing to clean`);
    continue;
  }
  const { text: next, changed } = replaceInOrder(fs.readFileSync(file, 'utf8'), pairs);
  fs.writeFileSync(file, next, 'utf8');
  console.log(`${path.relative(root, file)}: ${changed} description(s) cleaned`);
}
