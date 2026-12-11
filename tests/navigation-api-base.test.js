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
// The one route that keeps the base.
const THROUGH_HELPER = /HYT_NAV\.(go|withApiBase)\s*\(/;

/* The rule is about a statement, not a line. Read line by line, a single line carrying both the
 * helper call and a bare fallback was exempt, because it contained `HYT_NAV.go(` - the fallback
 * rode in on the good call beside it and the guard passed the exact defect it exists to catch.
 * So each line is split on `;` and every statement is judged on its own: `if (X) HYT_NAV.go(url)`
 * is exempt, `else window.location.href = url` is an offender, on one line or on two. */
function navigationOffenders(rel, source) {
  const offenders = [];
  source.split('\n').forEach((line, i) => {
    if (!NAVIGATION.test(line)) return;
    if (line.trim().startsWith('*') || line.trim().startsWith('//')) return;
    for (const statement of line.split(';')) {
      const text = statement.trim();
      if (!text || text.startsWith('*') || text.startsWith('//')) continue;
      if (!NAVIGATION.test(text)) continue;
      if (THROUGH_HELPER.test(text)) continue;
      offenders.push({ file: rel, line: i + 1, text });
    }
  });
  return offenders;
}

/* Known navigations that still do not keep the base, found the moment this guard started reading
 * statements instead of lines: every one of them is `... HYT_NAV.go(x); else window.location.href =
 * ...` written on a single line, which is the shape the old reading exempted. They are named here
 * rather than fixed here, because each one is a live navigation path on a page whose shell I have
 * not audited - the sign-in completion in auth-overlay.js and the dock's hop between workspaces are
 * not a test's to change. Every page that loads these files also loads js/api-config.js, including
 * 404.html, which loads it first and dynamically, so the two comments claiming otherwise are stale;
 * that makes these fallbacks dead code, and dead code that navigates without the base is the defect
 * this guard exists for. Removing them is a separate change with its own proof.
 *
 * The list is a pin, not a waiver: a new offender fails the test, and fixing one of these fails it
 * until its name is removed. */
const KNOWN = [
  { file: 'js/auth-overlay.js', text: 'window.location.href = target + (api ?',
    why: 'the sign-in overlay\'s completion when the helper is absent; documented on the line, and the page it names (404.html) does load the helper' },
  { file: 'js/mobile-shell.js', text: 'else window.location.href = page',
    why: 'the phone shell\'s destination hops, two of them; no reason on the line, and every page that loads this file loads the helper' },
  { file: 'js/topbar-account.js', text: "else window.location.href = base() + 'auth.html' + apiQuery()",
    why: 'the top bar\'s sign-in link; the comment names 404.html, which loads the helper first' },
  { file: 'js/topbar-account.js', text: "else window.location.href = portal + '#' + section",
    why: 'the top bar\'s portal section hop; same stale comment about 404.html' },
  { file: 'js/topbar-account.js', text: "else window.location.href = portal + '#overview'",
    why: 'the top bar\'s bell; same stale comment about 404.html' },
  { file: 'js/workspace-dock.js', text: 'else window.location.href = page',
    why: 'the dock\'s destination hops, two of them, one under a comment that says it goes through the helper' },
];

test('every navigation keeps the API base by going through window.HYT_NAV', () => {
  const offenders = [];
  for (const file of walk(FRONTEND)) {
    const rel = path.relative(FRONTEND, file);
    if (rel === HELPER) continue; // the helper is where the rule lives
    offenders.push(...navigationOffenders(rel, fs.readFileSync(file, 'utf8')));
  }
  const known = (o) => KNOWN.some((k) => o.file === k.file && o.text.includes(k.text));
  const fresh = offenders.filter((o) => !known(o)).map((o) => `${o.file}:${o.line}: ${o.text}`);
  assert.deepStrictEqual(fresh, [], 'these navigations do not keep the API base:\n' + fresh.join('\n'));
});

test('every name in the known list still names a real navigation', () => {
  const offenders = [];
  for (const file of walk(FRONTEND)) {
    const rel = path.relative(FRONTEND, file);
    if (rel === HELPER) continue;
    offenders.push(...navigationOffenders(rel, fs.readFileSync(file, 'utf8')));
  }
  const stale = KNOWN.filter((k) => !offenders.some((o) => o.file === k.file && o.text.includes(k.text)))
    .map((k) => `${k.file}: ${k.text}`);
  assert.deepStrictEqual(stale, [], 'these are named as known but are no longer there; remove them from KNOWN:\n' + stale.join('\n'));
});

/* The guard's own blind spot, pinned. Written on one line, the helper call and a bare fallback
 * shared a line and the line-by-line reading exempted both; this is the shape that got through,
 * and it is here so the generalisation cannot be quietly undone. */
test('a fallback sharing a line with the helper call is still an offender', () => {
  const clean = "if (window.HYT_NAV && typeof window.HYT_NAV.go === 'function') window.HYT_NAV.go(href);";
  const oneLine = clean + ' else window.location.href = href;';
  const twoLines = 'if (window.HYT_NAV) window.HYT_NAV.go(href);\nelse window.location.assign(href);';

  assert.deepStrictEqual(navigationOffenders('sample.js', clean), [],
    'the helper call on its own is not an offender');
  assert.strictEqual(navigationOffenders('sample.js', oneLine).length, 1,
    'a fallback on the same line as the helper call is one offender');
  assert.match(navigationOffenders('sample.js', oneLine)[0].text, /window\.location\.href = href/);
  assert.strictEqual(navigationOffenders('sample.js', twoLines).length, 1,
    'a fallback on its own line is one offender');
  assert.deepStrictEqual(navigationOffenders('sample.js', '// location.href = href is banned'), [],
    'a comment about the rule is not a navigation');
});
