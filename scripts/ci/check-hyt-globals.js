#!/usr/bin/env node
/**
 * Fails when the frontend sets a window.HYT_* name that types/hyt-globals.d.ts does
 * not declare.
 *
 * The declarations file is what turns `window.HYT_CATALOG` from an error into a
 * typed value, and it is generated (scripts/ci/build-hyt-globals.js). Without this
 * guard the next global arrives with no declaration, the count creeps back one name
 * at a time, and nobody notices until the checkJs baseline is re-measured.
 *
 * What counts as setting one: an assignment through any object reference -
 * `window.HYT_X = ...`, `root.HYT_X = ...` from a UMD wrapper, `window['HYT_X'] = ...`
 * - in frontend/js or in a page's inline script. A comparison is not an assignment.
 * A getter installed with `Object.defineProperty(window, 'hytX', { get })` sets one
 * too, and it has no assignment to match, so that form is read as well.
 *
 * It also prints the reverse: a name declared here that nothing sets. That is not a
 * failure (a global can be set by something outside this tree), but a declaration
 * nothing uses is worth seeing.
 */
'use strict';

const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..', '..');
const DECLARATIONS = path.join(root, 'types', 'hyt-globals.d.ts');
const GLOBAL_NAME = /^(?:HYT[A-Za-z0-9_]*|hyt[A-Za-z0-9]*)$/;

function listFiles(dir, ext) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...listFiles(full, ext));
    else if (entry.name.endsWith(ext)) out.push(full);
  }
  return out.sort();
}

function declared() {
  const text = fs.readFileSync(DECLARATIONS, 'utf8');
  const names = new Set();
  const re = /^\s+([A-Za-z_$][\w$]*)\??:/gm;
  let m;
  while ((m = re.exec(text))) { if (GLOBAL_NAME.test(m[1])) names.add(m[1]); }
  return names;
}

function assigned() {
  const files = listFiles(path.join(root, 'frontend', 'js'), '.js')
    .concat(listFiles(path.join(root, 'frontend'), '.html'));
  const sites = new Map();
  const patterns = [
    /(?:^|[^\w$.])[A-Za-z_$][\w$]*\.([A-Za-z_$][\w$]*)\s*=(?!=)/g,
    /\[\s*['"]([A-Za-z_$][\w$]*)['"]\s*\]\s*=(?!=)/g,
    /defineProperty\s*\(\s*[A-Za-z_$][\w$]*\s*,\s*['"]([A-Za-z_$][\w$]*)['"]/g,
  ];
  for (const file of files) {
    const text = fs.readFileSync(file, 'utf8');
    const where = path.relative(root, file).split(path.sep).join('/');
    for (const re of patterns) {
      re.lastIndex = 0;
      let m;
      while ((m = re.exec(text))) {
        const name = m[1];
        if (!GLOBAL_NAME.test(name)) continue;
        const line = text.slice(0, m.index).split('\n').length;
        if (!sites.has(name)) sites.set(name, where + ':' + line);
      }
    }
  }
  return sites;
}

const names = declared();
const sites = assigned();
const missing = [...sites.keys()].filter((n) => !names.has(n)).sort();
const unused = [...names].filter((n) => !sites.has(n)).sort();

if (missing.length) {
  console.error('window.HYT_* names set by the frontend but missing from types/hyt-globals.d.ts:');
  for (const name of missing) console.error('  ' + name + '  (set at ' + sites.get(name) + ')');
  console.error('');
  console.error('Run node scripts/ci/build-hyt-globals.js to declare them, then commit the file with the change.');
  process.exit(1);
}

console.log('check-hyt-globals: ' + sites.size + ' names set by the frontend, all declared (' + names.size + ' in the file).');
if (unused.length) {
  console.log('declared but set nowhere in this tree: ' + unused.join(', '));
}
