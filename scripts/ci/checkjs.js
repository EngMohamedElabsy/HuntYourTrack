#!/usr/bin/env node
/**
 * Holds the checkJs error count to a baseline.
 *
 * tsconfig.checkjs.json makes TypeScript read every backend and frontend/js file and
 * report the shapes it can prove wrong. The tree does not pass that check today, and
 * a gate that is red on arrival is a gate everybody learns to ignore - so the count is
 * pinned instead: each file may carry the errors it already has, and one more than
 * that fails the build.
 *
 * The baseline is per file and error code, not per message. A message is a sentence
 * about two types and it changes whenever either one is edited, which would turn this
 * into a gate that goes red on edits that fixed nothing and broke nothing. A count per
 * file and code still catches the thing it is for - a new wrong shape, or the same one
 * in a new place - and it does not churn.
 *
 *   node scripts/ci/checkjs.js            # compare against scripts/ci/checkjs-baseline.json
 *   node scripts/ci/checkjs.js --update   # rewrite the baseline from this tree
 *
 * Lower the baseline in the commit that lowers the count. Never raise it without
 * saying in the message why the extra error is right.
 */
'use strict';

const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..', '..');
const BASELINE = path.join(__dirname, 'checkjs-baseline.json');
const tsc = path.join(root, 'node_modules', '.bin', process.platform === 'win32' ? 'tsc.cmd' : 'tsc');

if (!fs.existsSync(tsc)) {
  console.error('checkjs: typescript is not installed (expected ' + tsc + '). Run npm ci.');
  process.exit(1);
}

const run = spawnSync(tsc, ['-p', path.join(root, 'tsconfig.checkjs.json'), '--pretty', 'false'], {
  cwd: root,
  encoding: 'utf8',
  maxBuffer: 64 * 1024 * 1024,
});

if (run.error) {
  console.error('checkjs: could not run tsc: ' + run.error.message);
  process.exit(1);
}

const output = (run.stdout || '') + (run.stderr || '');
const counts = new Map();
let total = 0;
let unparsed = 0;
for (const line of output.split('\n')) {
  const m = /^(.+?)\(\d+,\d+\): error (TS\d+):/.exec(line);
  if (!m) {
    if (/error TS\d+/.test(line)) unparsed++;
    continue;
  }
  const file = path.relative(root, path.resolve(root, m[1])).split(path.sep).join('/');
  const key = file + ' ' + m[2];
  counts.set(key, (counts.get(key) || 0) + 1);
  total++;
}

if (unparsed) {
  console.error('checkjs: ' + unparsed + ' diagnostics did not name a file and line:');
  console.error(output.split('\n').filter((l) => /error TS\d+/.test(l) && !/^.+\(\d+,\d+\): error/.test(l)).slice(0, 10).join('\n'));
  process.exit(1);
}

const sorted = [...counts.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1));
const baseline = { note: 'Allowed checkJs errors per file and error code. Lower it when you lower the count; never raise it quietly.', total, signatures: Object.fromEntries(sorted) };

if (process.argv.includes('--update')) {
  fs.writeFileSync(BASELINE, JSON.stringify(baseline, null, 2) + '\n');
  console.log('checkjs: baseline updated - ' + total + ' errors across ' + counts.size + ' file/code pairs.');
  process.exit(0);
}

if (!fs.existsSync(BASELINE)) {
  console.error('checkjs: no baseline at ' + path.relative(root, BASELINE) + '. Run with --update on a tree you have measured.');
  process.exit(1);
}
const allowed = JSON.parse(fs.readFileSync(BASELINE, 'utf8'));
const over = [];
for (const [key, n] of sorted) {
  const was = allowed.signatures[key] || 0;
  if (n > was) over.push(key + ': ' + n + ' now, ' + was + ' allowed');
}

if (over.length) {
  console.error('checkjs: ' + total + ' errors, baseline ' + allowed.total + '. These grew:');
  for (const line of over) console.error('  ' + line);
  console.error('');
  console.error('Fix the shape, or lower it where you fixed it. Raising the baseline is a decision, not a fix.');
  process.exit(1);
}

const tightened = sorted.filter(([key, n]) => n < (allowed.signatures[key] || 0)).length;
console.log('checkjs: ' + total + ' errors, baseline ' + allowed.total + ', nothing over.' +
  (tightened ? ' ' + tightened + ' file/code pairs are below the baseline - run with --update to tighten it.' : ''));
