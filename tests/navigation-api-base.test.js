/* Every navigation that leaves a page has to keep the API base.
 *
 * The base is chosen once per browser (?api= or the stored key) and every page navigates
 * with a bare filename, so a destination built by hand loses it. When that happens the
 * next page opens on the shipped JSON: the static-preview gate instead of the account, or
 * a sign-in header instead of the workspace. It is silent, it has already happened twice
 * (the sign-in redirect and both onboarding exits), and it will happen again on the next
 * page anybody writes unless something fails when it does.
 *
 * This test reads the frontend source and refuses any navigation that does not go through
 * window.HYT_NAV. It does not need a browser, a server or a database.
 */
'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const FRONTEND = path.join(__dirname, '..', 'frontend');
const HELPER = path.join('js', 'api-config.js');

function walk(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'assets' || entry.name === 'data' || entry.name === 'node_modules') continue;
      walk(full, out);
    } else if (/\.(js|html)$/.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

// A navigation is an assignment to location, or location.replace/assign.
const NAVIGATION = /location\s*(?:\.\s*href\s*=|\.\s*(?:replace|assign)\s*\()/;

test('every navigation keeps the API base by going through window.HYT_NAV', () => {
  const offenders = [];
  for (const file of walk(FRONTEND)) {
    const rel = path.relative(FRONTEND, file);
    if (rel === HELPER) continue; // the helper is where the rule lives
    const lines = fs.readFileSync(file, 'utf8').split('\n');
    lines.forEach((line, i) => {
      if (!NAVIGATION.test(line)) return;
      if (line.trim().startsWith('*') || line.trim().startsWith('//')) return;
      if (/HYT_NAV\.(go|withApiBase)\s*\(/.test(line)) return;
      offenders.push(`${rel}:${i + 1}: ${line.trim()}`);
    });
  }
  assert.deepStrictEqual(offenders, [], 'these navigations do not keep the API base:\n' + offenders.join('\n'));
});
