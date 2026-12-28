#!/usr/bin/env node
/**
 * Add test files to tests/test-list.txt in the position the sort puts them.
 *
 * WHY THIS EXISTS. The list is a file rather than one line in package.json so that two branches
 * touch different lines and merge cleanly, and tests/test-suite-wiring.test.js fails when the list
 * is not sorted - because an unsorted list turns every new file into an append at the same place,
 * which is the conflict the file was created to prevent. It landed unsorted twice in two days
 * anyway: whoever added a file appended it, and nothing ran the guard before the merge.
 *
 * So the insertion is a command now:
 *
 *   npm run test:list:add tests/some-new.test.js
 *
 * It refuses a path that is not on disk, a path outside tests/, a duplicate, and a line that is not
 * shaped like the rest of the list. It writes the file sorted with the same comparison the guard
 * uses (plain code-unit sort of the trimmed lines), so what it writes is what the guard wants.
 */
'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const LIST_FILE = path.join(ROOT, 'tests', 'test-list.txt');

const args = process.argv.slice(2).filter((a) => a && !a.startsWith('-'));
if (!args.length) {
    console.error('usage: npm run test:list:add tests/<file>.test.js [...]');
    process.exit(1);
}

const read = () => fs.readFileSync(LIST_FILE, 'utf8').split('\n').map((l) => l.trim()).filter(Boolean);
const before = read();
const lines = before.slice();
const added = [];
const problems = [];

for (const arg of args) {
    const rel = arg.replace(/^\.\//, '').replace(/\\/g, '/');
    if (!rel.startsWith('tests/')) { problems.push(`${rel}: every entry in this list is under tests/`); continue; }
    if (!/^tests\/.+\.test\.js$/.test(rel)) { problems.push(`${rel}: this list holds *.test.js files; a browser suite belongs in tests/browser-suites.txt`); continue; }
    if (!fs.existsSync(path.join(ROOT, rel))) { problems.push(`${rel}: no such file`); continue; }
    if (lines.includes(rel)) { problems.push(`${rel}: already in the list`); continue; }
    lines.push(rel);
    added.push(rel);
}

if (problems.length) {
    for (const p of problems) console.error('  ' + p);
    console.error('Nothing written.');
    process.exit(1);
}

lines.sort();
if (JSON.stringify(lines) === JSON.stringify(before)) {
    console.log('The list already holds every file named, in order. Nothing to do.');
    process.exit(0);
}
fs.writeFileSync(LIST_FILE, lines.join('\n') + '\n');
for (const rel of added) {
    const at = lines.indexOf(rel);
    console.log(`added ${rel} at line ${at + 1}, between ${lines[at - 1] || '(start)'} and ${lines[at + 1] || '(end)'}`);
}
