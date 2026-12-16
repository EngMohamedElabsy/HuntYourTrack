'use strict';
/**
 * The console's Courses figure comes from the source that owns it.
 *
 * US957: the card read counts.json - the export's count - while the rest of the app read the
 * database's, so the console could print one number and every other surface another. The
 * database owns that figure; counts.json is a copy of it, and is the fallback only on a build
 * with no API at all. Same rule as US881, where the console counted a truncated array instead
 * of asking the source.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const ROOT = path.dirname(__dirname);

/** Whether the page carries a fragment, without binding the page: tests/page-assert-hang.test.js
 *  holds that a whole page must not be handed to an assertion, because a failure formats it. */
function pageIncludes(fragment) {
  return fs.readFileSync(path.join(ROOT, 'frontend/pages/admin.html'), 'utf8').includes(fragment);
}

/** One function's body, sliced out, for the same reason. */
function functionBody(name) {
  const source = fs.readFileSync(path.join(ROOT, 'frontend/pages/admin.html'), 'utf8');
  const start = source.indexOf(`function ${name}(`);
  assert.notStrictEqual(start, -1, `${name} exists`);
  const open = source.indexOf('{', start);
  let depth = 0;
  let i = open;
  for (; i < source.length; i += 1) {
    if (source[i] === '{') depth += 1;
    else if (source[i] === '}') {
      depth -= 1;
      if (depth === 0) break;
    }
  }
  return source.slice(open, i + 1);
}

test('the server\'s own count is kept when it answers', () => {
  assert.ok(pageIncludes('window.HYT_ADMIN_SERVER_STATS = res[1] || null;'),
    'the stats answer is kept, so the figure can be read from it later');
});

test('the Courses figure prefers the server and falls back to the export', () => {
  const body = functionBody('renderAdminKpis');
  assert.match(body, /const serverCourses = \(window\.HYT_ADMIN_SERVER_STATS && Number\(window\.HYT_ADMIN_SERVER_STATS\.courses\)\) \|\| 0;/,
    'the server count is read where the figure is chosen');
  assert.match(body, /const courses = serverCourses > 0 \? serverCourses : \(c\.courses != null \? c\.courses : \(d\.catalog \|\| \[\]\)\.length\);/,
    'the server wins, then counts.json, then the loaded rows');
  assert.match(body, /from: serverCourses > 0 \? 'server' : \(c\.courses != null \? 'counts' : 'export'\)/,
    'the card says which of the three it used');
});

test('the label carries the source, because the card shows nothing else', () => {
  const body = functionBody('renderAdminKpis');
  assert.match(body, /label: serverCourses > 0 \? 'Courses in the database' : 'Courses in the export'/,
    'a reader can tell which number they are looking at without being told which build they are on');
});
