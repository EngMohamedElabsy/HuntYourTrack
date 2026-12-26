#!/usr/bin/env node
'use strict';
/*
 * Settle every file that is derived from the data, in one command, in the one order that works.
 *
 * THE FAULT THIS EXISTS FOR. On 22 December 2026 a change that removed 177 closed postings from
 * the jobs catalogue went red eight times before it landed, and every red was the same fault
 * wearing a different file: jobs meta, posting index, cv index and engine, skill map, run report,
 * README paragraph, the two copies of jobs-live.json, and the connector inventory. Each had a
 * builder. Each builder was called by one step inside .github/workflows/daily-catalog-sync.yml
 * and nowhere else, so a change that moved the data anywhere but the nightly shipped a tree of
 * files describing a catalogue that was no longer there, and CI could only detect it afterwards,
 * one file at a time.
 *
 * Seven failures is not seven bugs. It is one missing rule: a file derived from the data is
 * rebuilt in the change that moves the data, by its own builder, never by hand. This is the one
 * command that rule can name.
 *
 * WHAT IT RUNS, AND WHY THIS ORDER:
 *
 *   1. scripts/build/rebuild-derived.js        shards, skill map, cv index and engine, earth pins,
 *                                              ladders, instructors, provider shards, job titles,
 *                                              the roadmap page
 *   2. scripts/ci/recompute-jobs-meta.js       the counters inside jobs-live.json
 *   3. scripts/ci/run-report.js --render       docs/project/DATA_RUN_REPORT.md, rendered from the
 *                                              run record rather than probed over the network
 *   4. scripts/ci/render-readme-counts.js         the README paragraph, from counts.json
 *
 * It settles files that are already derived from data that already exists. It does not fetch, seed
 * or export: if the data has not moved, it changes nothing, and that is the first thing to test -
 * run it twice and the second run must be a no-op.
 *
 *   node scripts/build/data-settle.js             # settle, and print every file it rewrote
 *   node scripts/build/data-settle.js --allow-dirty   # for the nightly, whose tree is dirty by design:
 *                                               the harvest has just written the catalogue, and the
 *                                               settle's output is committed with it
 *   node scripts/build/data-settle.js --dry-run   # say what would be rewritten, write nothing
 *   node scripts/build/data-settle.js --check     # exit 1 if anything is unsettled, write nothing
 */
const { spawnSync } = require('child_process');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');
const STEPS = [
  { name: 'derived files', command: 'node', args: ['scripts/build/rebuild-derived.js', '--skip-network'] },
  { name: 'jobs meta', command: 'node', args: ['scripts/ci/recompute-jobs-meta.js'] },
  { name: 'data run report', command: 'node', args: ['scripts/ci/run-report.js', '--render'] },
  { name: 'README counts', command: 'node', args: ['scripts/ci/render-readme-counts.js'] },
];

/** the files git says the tree has changed, relative to `root` (the repository, unless a test says otherwise) */
function changedFiles(root = ROOT) {
  const run = spawnSync('git', ['status', '--porcelain'], { cwd: root, encoding: 'utf8' });
  if (run.status !== 0) return null;
  return run.stdout.split('\n').map((line) => line.slice(3).trim()).filter(Boolean);
}

/**
 * Undo what the steps just wrote, and nothing else.
 *
 * The files to put back are the ones the run changed that were clean before it started: a file the
 * person had already changed is theirs, and a check has no business touching it. A tracked file goes
 * back to its committed content; a file the run created is removed. Returns what it put back, so the
 * caller can say so.
 */
function restoreOnly({ root, before, after }) {
  const already = new Set(before);
  const mine = (after || []).filter((file) => !already.has(file));
  const tracked = [];
  for (const file of mine) {
    const known = spawnSync('git', ['ls-files', '--error-unmatch', '--', file], { cwd: root, stdio: 'ignore' });
    if (known.status === 0) { tracked.push(file); continue; }
    try { require('fs').rmSync(path.join(root, file), { force: true }); } catch (err) { /* already gone */ }
  }
  if (tracked.length) spawnSync('git', ['checkout', '--', ...tracked], { cwd: root, stdio: 'ignore' });
  return mine;
}

function runStep(step) {
  const run = spawnSync(step.command, step.args, { cwd: ROOT, stdio: 'inherit' });
  if (run.status !== 0) {
    console.error(`[settle] ${step.name} failed: ${step.command} ${step.args.join(' ')} exited ${run.status}`);
    process.exit(1);
  }
}

function main(argv) {
  const dryRun = argv.includes('--dry-run');
  const check = argv.includes('--check');
  const before = changedFiles();
  if (before === null) {
    console.error('[settle] git is not available, so the tree cannot be read or checked');
    process.exit(1);
  }
  const allowDirty = argv.includes('--allow-dirty');
  if (before.length && !check && !allowDirty) {
    // A settle that starts on a dirty tree cannot say what it rewrote: the change it prints would
    // be mixed with whatever was already there. That is the whole reason this refuses.
    console.error(`[settle] the tree is not clean: ${before.length} file(s) already changed, e.g. ${before.slice(0, 3).join(', ')}`);
    console.error('[settle] commit or stash them first, so a settle that rewrites something is visible as a change of its own');
    process.exit(1);
  }
  if (dryRun || check) {
    /* Nothing is written, so the only honest answer is what a settle would touch: run the steps,
       report the files they changed, then put those files back. ONLY THOSE FILES. This used to end
       in `git checkout -- .` at the repository root, which threw away every uncommitted change in
       the tree - a check meant to be run while working destroyed the work it was run beside
       (measured 26 December 2026, on the five restored postings). And on a tree that was already
       dirty it reported the user's own changes as unsettled, which is a second lie: the answer is
       the files the settle itself would move. */
    STEPS.forEach(runStep);
    const after = changedFiles() || [];
    const already = new Set(before);
    const mine = after.filter((file) => !already.has(file));
    if (before.length) {
      console.log(`[settle] ${before.length} file(s) were already changed and were left alone: ${before.slice(0, 3).join(', ')}`);
    }
    if (mine.length) {
      console.log(`[settle] ${check ? 'unsettled' : 'would rewrite'}: ${mine.length} file(s)`);
      mine.forEach((file) => console.log(`  ${file}`));
      const putBack = restoreOnly({ root: ROOT, before, after });
      if (putBack.length) console.log(`[settle] put back ${putBack.length} file(s) this run had rewritten`);
      if (check) process.exit(1);
      return;
    }
    console.log('[settle] settled: nothing to rewrite');
    return;
  }
  STEPS.forEach(runStep);
  const after = changedFiles() || [];
  if (!after.length) {
    console.log('[settle] settled: every derived file already matched the data, nothing was rewritten');
    return;
  }
  console.log(`[settle] rewrote ${after.length} file(s):`);
  after.forEach((file) => console.log(`  ${file}`));
  console.log('[settle] commit them with the change that moved the data');
}

if (require.main === module) main(process.argv.slice(2));

module.exports = { restoreOnly, changedFiles, STEPS };
