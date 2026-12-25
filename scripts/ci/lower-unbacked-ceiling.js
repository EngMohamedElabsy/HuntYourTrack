#!/usr/bin/env node
'use strict';
/**
 * Lower the ceiling on unbacked catalogue rows to what this run measured.
 *
 * database/registry/unbacked-catalogue-rows.json records how much of the catalogue the repository
 * cannot re-read, and a ceiling it may not grow past. The decision (docs/project/decision-unsourced-
 * rows.md) is that the count may only fall, and that a run which measures a lower number lowers the
 * record in the commit that ships the data, with the reason written down.
 *
 * Until now nothing did. On 25 December the first run to reach the repository's own tests measured
 * 1,708 against a recorded 1,711 - three rows fewer, which the guard accepts - and the suite failed
 * on the record being stale, so a night that was right could not commit. A ceiling pinned only by
 * hand is a ceiling that stops the nightly every time the data legitimately moves.
 *
 * It only ever falls: a measurement above the ceiling is the guard's failure, not something this
 * script may write down.
 *
 *   node scripts/ci/lower-unbacked-ceiling.js           lower the record if the run measured less
 *   node scripts/ci/lower-unbacked-ceiling.js --check    say what it would do, write nothing
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const guard = require('./verify-unbacked-rows');
const { connectionsState } = require('../../backend/lib/pipeline-connections');

const MOVE_FILE = '/tmp/ceiling-move.txt';
const check = process.argv.includes('--check');

function main() {
  const live = connectionsState(ROOT);
  const measured = Number(live && live.unaccounted && live.unaccounted.total);
  const doc = JSON.parse(fs.readFileSync(guard.REGISTRY, 'utf8'));
  const recorded = Number(doc.ceiling);
  const today = new Date().toISOString().slice(0, 10);
  if (!Number.isFinite(measured)) {
    console.error('[ceiling] this run could not measure the unbacked rows, so there is nothing to lower');
    process.exit(2);
  }
  if (!Number.isFinite(recorded)) {
    console.error(`[ceiling] ${path.relative(ROOT, guard.REGISTRY)} records no numeric ceiling; the guard would refuse the night, and so does this`);
    process.exit(1);
  }
  if (measured > recorded) {
    /* Above the ceiling is not a move to write down: it is the thing the guard exists to stop. */
    console.error(`[ceiling] this run measures ${measured} unbacked row(s) against a ceiling of ${recorded}: that is growth, and growth is refused rather than recorded`);
    process.exit(1);
  }
  if (measured === recorded) {
    console.log(`[ceiling] unchanged: ${measured} unbacked row(s), the ceiling is where the record says`);
    try { fs.unlinkSync(MOVE_FILE); } catch (err) { /* nothing to remove */ }
    return;
  }
  const line = `ceiling ${recorded} -> ${measured} (unbacked catalogue rows, measured by this run; the count may only fall)`;
  if (check) {
    console.log(`[ceiling] would lower ${line}`);
    return;
  }
  doc.ceiling = measured;
  doc.catalogueRows = Number(live.counts && live.counts.catalogueRows) || doc.catalogueRows;
  doc.lowered = Array.isArray(doc.lowered) ? doc.lowered : [];
  doc.lowered.push({ day: today, from: recorded, to: measured });
  fs.writeFileSync(guard.REGISTRY, `${JSON.stringify(doc, null, 2)}\n`);
  fs.writeFileSync(MOVE_FILE, `${line}\n`);
  console.log(`[ceiling] lowered ${line}`);
}

main();
