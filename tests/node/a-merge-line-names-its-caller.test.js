'use strict';
/*
 * A function that reports is told who called it.
 *
 * mergeRecords is used by two merges - the opportunities list and the catalogue - and the word
 * "Opportunities" was hardcoded in the line it prints. Every replacement the catalogue merge made
 * therefore said an opportunity had been replaced. On 24 December 23 course rows left the catalogue
 * and the log could not say whether the merge had taken them, because both merges printed the same
 * word. The line also named the rows by title alone, and the guard names them by id, so a line could
 * not be matched to the row the guard refused over.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const SRC = fs.readFileSync(path.join(__dirname, '..', '..', 'scripts', 'ingestion', 'reverse-api-ingestion.js'), 'utf8');

test('the merge line prints the caller, not a hardcoded subsystem', () => {
  assert.match(SRC, /label = 'Merge'/, 'the label is an option with a neutral default');
  assert.match(SRC, /console\.log\(`\[\$\{label\}\] one record for/, 'the line prints the caller it was given');
  assert.ok(!/console\.log\(`\[Opportunities\] one record for/.test(SRC), 'no caller name is baked into the shared function');
});

test('every caller says which merge it is', () => {
  const calls = SRC.split('mergeRecords(').slice(1);
  const named = calls.filter((body) => /label: '(Catalog|Opportunities)'/.test(body.slice(0, 400)));
  assert.ok(named.length >= 4, `every call site names its merge, found ${named.length}`);
});

test('the line carries both ids and the url, so a guard that names ids can be matched to it', () => {
  assert.match(SRC, /const id = record && record\.id \? String\(record\.id\) : '\(no id\)'/, 'the id is printed');
  assert.match(SRC, /const url = record && \(record\.applyUrl \|\| record\.enrollmentUrl\)/, 'the url is printed, from either field');
});
