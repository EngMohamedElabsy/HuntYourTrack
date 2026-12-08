#!/usr/bin/env node
'use strict';
/*
 * What the nightly fetch produced against what the database says the same files should be.
 *
 * The run copies frontend/data aside before it seeds, then exports from the database, and this
 * compares the two. A difference means the harvest wrote something the pipeline cannot reproduce,
 * which is exactly the shape of change that used to reach the site unnoticed. The report has to be
 * enough to act on without re-running the fetch: the row count on each side, the first row that
 * differs and which fields, or the first line that differs for a file that is not a row list.
 *
 *   node scripts/ci/data-diff.js --fetched /tmp/fetched --shipped frontend/data --allow counts.json
 *
 * --allow names the files whose producer deliberately moved to the database, so they are reported
 * and not counted as drift.
 */
const fs = require('fs');
const path = require('path');

function parseArgs(argv) {
  const out = { allow: [] };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--fetched') out.fetched = argv[i + 1];
    else if (arg === '--shipped') out.shipped = argv[i + 1];
    else if (arg === '--allow') out.allow = String(argv[i + 1] || '').split(',').filter(Boolean);
  }
  return out;
}

/** every .json file under a tree, as paths relative to it */
function walk(dir, prefix = '') {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) out.push(...walk(path.join(dir, entry.name), rel));
    else if (entry.name.endsWith('.json')) out.push(rel);
  }
  return out;
}

const short = (value, limit = 110) => {
  const text = typeof value === 'string' ? value : JSON.stringify(value);
  if (text === undefined) return 'undefined';
  return text.length > limit ? `${text.slice(0, limit)}...` : text;
};

/** the row count on each side and the first row that differs */
function explainJson(wantText, haveText) {
  let want;
  let have;
  try {
    want = JSON.parse(wantText);
  } catch (err) {
    return `the database side is not valid JSON (${err.message})`;
  }
  try {
    have = JSON.parse(haveText);
  } catch (err) {
    return `the fetched side is not valid JSON (${err.message})`;
  }
  if (Array.isArray(want) && Array.isArray(have)) {
    const lines = [`rows: fetched ${have.length}, database ${want.length}`];
    const limit = Math.min(want.length, have.length);
    for (let i = 0; i < limit; i += 1) {
      if (JSON.stringify(want[i]) === JSON.stringify(have[i])) continue;
      const keys = new Set([...Object.keys(want[i] || {}), ...Object.keys(have[i] || {})]);
      const differing = [...keys].filter((k) => JSON.stringify(want[i] && want[i][k]) !== JSON.stringify(have[i] && have[i][k]));
      lines.push(`row ${i}${want[i] && want[i].id ? ` (${want[i].id})` : ''}: ${differing.slice(0, 6).join(', ')}${differing.length > 6 ? ', ...' : ''}`);
      const first = differing[0];
      if (first !== undefined) {
        lines.push(`  fetched ${first}: ${short(have[i] && have[i][first])}`);
        lines.push(`  database ${first}: ${short(want[i] && want[i][first])}`);
      }
      break;
    }
    return lines.join('; ');
  }
  if (want && have && typeof want === 'object' && typeof have === 'object') {
    const keys = new Set([...Object.keys(want), ...Object.keys(have)]);
    const differing = [...keys].filter((k) => JSON.stringify(want[k]) !== JSON.stringify(have[k]));
    const lines = [`keys: ${differing.slice(0, 8).join(', ')}${differing.length > 8 ? ', ...' : ''}`];
    const first = differing[0];
    if (first !== undefined) {
      lines.push(`  fetched ${first}: ${short(have[first])}`);
      lines.push(`  database ${first}: ${short(want[first])}`);
    }
    return lines.join('; ');
  }
  // not row lists: name the first line that differs, both sides
  const wantLines = wantText.split('\n');
  const haveLines = haveText.split('\n');
  for (let i = 0; i < Math.max(wantLines.length, haveLines.length); i += 1) {
    if (wantLines[i] === haveLines[i]) continue;
    return `line ${i + 1} differs; fetched ${short(haveLines[i] || '(no line)')}; database ${short(wantLines[i] || '(no line)')}`;
  }
  return 'the documents are equal but the bytes differ (formatting)';
}

const { fetched, shipped, allow } = parseArgs(process.argv.slice(2));
if (!fetched || !shipped) {
  console.error('usage: node scripts/ci/data-diff.js --fetched <dir> --shipped <dir> [--allow a.json,b.json]');
  process.exit(2);
}
if (!fs.existsSync(fetched) || !fs.existsSync(shipped)) {
  console.error(`[data-diff] both trees must exist: ${fetched} ${shipped}`);
  process.exit(2);
}

const allowed = new Set(allow);
const names = [...new Set([...walk(fetched), ...walk(shipped)])].sort();
let failures = 0;
let allowedDiffs = 0;
for (const name of names) {
  const wantFile = path.join(shipped, name);
  const haveFile = path.join(fetched, name);
  const wantExists = fs.existsSync(wantFile);
  const haveExists = fs.existsSync(haveFile);
  if (!wantExists || !haveExists) {
    if (allowed.has(name)) {
      allowedDiffs += 1;
      console.log(`ok (moved) ${name}: written by the database only`);
      continue;
    }
    failures += 1;
    console.error(`DRIFT ${name}: ${haveExists ? 'the fetch wrote it and the database did not' : 'the database wrote it and the fetch did not'}`);
    continue;
  }
  const wantText = fs.readFileSync(wantFile, 'utf-8');
  const haveText = fs.readFileSync(haveFile, 'utf-8');
  if (wantText === haveText) continue;
  if (allowed.has(name)) {
    allowedDiffs += 1;
    console.log(`ok (moved) ${name}: ${explainJson(wantText, haveText)}`);
    continue;
  }
  failures += 1;
  console.error(`DRIFT ${name}: ${explainJson(wantText, haveText)}`);
}

if (failures) {
  console.error('');
  console.error(`${failures} file(s) the fetch wrote are not what the database says they should be.`);
  console.error('The fetch and the pipeline disagree, so the run stops here: nothing is committed.');
  process.exit(1);
}
console.log(`fetch and database agree on ${names.length - allowedDiffs} file(s)${allowedDiffs ? `, ${allowedDiffs} moved to the database` : ''}`);
