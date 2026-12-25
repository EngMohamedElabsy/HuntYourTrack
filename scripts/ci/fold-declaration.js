#!/usr/bin/env node
'use strict';
/*
 * Writes the declaration of the rows the seed folds, so a floor can tell a fold from a loss.
 *
 * backend/seed/seed.js writes one row for two ids that are one course: two harvest generations
 * wrote the same course under two ids (same title, provider and enrollment link), and the rule lives
 * in backend/lib/catalogue-identity.js, applied where the duplicate enters. The pass that folds also
 * declares what it folded, in database/registry/catalogue-duplicates-folded.json, and
 * scripts/ci/data-floor.js and scripts/export/frontend-data.js both read that document to explain a
 * fall in the catalogue's count.
 *
 * That document is written by backend/lib/catalogue-copies.js when the harvest publishes the
 * catalogue. A tree where the catalogue was published before that writer existed has the fold and no
 * declaration, so every floor that reads the declaration calls the fold a collapse - measured on 25
 * December, when the nightly had not got past its own step and the export refused a correctly folded
 * database as 1,944 rows short.
 *
 * This writes that one document from the catalogue already in the tree, using the same rule the seed
 * uses and nothing else: no copy is rewritten, no generation stamp is moved, no row is added or
 * removed. It is the declaration of what the tree already holds, which is why it can be produced
 * without a harvest.
 *
 *   node scripts/ci/fold-declaration.js          write it
 *   node scripts/ci/fold-declaration.js --check   compare, exit 1 on drift, write nothing
 */
const fs = require('fs');
const path = require('path');

const { dedupeCatalogue, declarationOf } = require('../../backend/lib/catalogue-identity');
const { readRemovals, withoutRemoved } = require('../../backend/lib/catalogue-copies');

const ROOT = path.join(__dirname, '..', '..');
const CATALOGUE = path.join(ROOT, 'database', 'registry', 'courses-catalog.json');
const DECLARATION = path.join(ROOT, 'database', 'registry', 'catalogue-duplicates-folded.json');

function main(argv = process.argv.slice(2)) {
  const checkOnly = argv.includes('--check');
  const rows = JSON.parse(fs.readFileSync(CATALOGUE, 'utf8'));
  /* The seed's order, and it matters: a row the corrections document removed is not a course, so it
     is not one of a fold's pairs either. Folding first and removing afterwards would declare an id
     that never reached the database. */
  const kept = withoutRemoved(Array.isArray(rows) ? rows : [], readRemovals({ root: ROOT })).rows;
  const { groups } = dedupeCatalogue(kept);
  const document = declarationOf({ groups }, new Date().toISOString().slice(0, 10));
  const text = `${JSON.stringify(document, null, 2)}\n`;
  const folded = document.rows.length;

  if (checkOnly) {
    let onDisk = '';
    try {
      onDisk = fs.readFileSync(DECLARATION, 'utf8');
    } catch (err) {
      console.error(`[fold] ${path.relative(ROOT, DECLARATION)} does not exist, and the catalogue folds ${folded} row(s)`);
      process.exit(1);
    }
    if (onDisk !== text) {
      let declared = 0;
      try {
        declared = (JSON.parse(onDisk).rows || []).length;
      } catch (err) {
        console.error(`[fold] ${path.relative(ROOT, DECLARATION)} is not valid JSON (${err.message})`);
        process.exit(1);
      }
      console.error(`[fold] ${path.relative(ROOT, DECLARATION)} declares ${declared} folded row(s) and the catalogue folds ${folded}`);
      process.exit(1);
    }
    console.log(`[fold] ${path.relative(ROOT, DECLARATION)} declares the ${folded} row(s) this catalogue folds`);
    return;
  }

  fs.writeFileSync(DECLARATION, text, 'utf8');
  console.log(`[fold] wrote ${path.relative(ROOT, DECLARATION)}: ${folded} row(s) folded into another, ${kept.length} row(s) kept`);
}

if (require.main === module) main();
module.exports = { main, CATALOGUE, DECLARATION };
