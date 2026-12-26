/* The CV routes read a body key by key and dropped anything else without a word. On this route
 * that is not a cosmetic fault: a caller that sent `completed` instead of `completedCourses` got a
 * generated CV with no verified courses in it and a 200, which is a CV saved without the record it
 * was meant to carry. A caller that sent `cvText` instead of `text` got an analysis of nothing.
 *
 * These cases pin the keys the pages actually post (read out of the page sources, so a new field
 * fails here before it fails a walk), and the refusal that names a key the route does not read.
 * The multipart field for the file itself is `file`, which multer enforces on its own: any other
 * file field name is already a 400, not a silent drop.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { ANALYZE_KEYS } = require('../../backend/cv/router');
const { GENERATE_KEYS } = require('../../backend/routes/cv.api.routes');
const { refuseUnknown } = require('../../backend/lib/body-keys');

const ROOT = require('../paths').ROOT;
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

/** the keys of the object literal passed to generateDynamicCv({ ... }) on the student page */
function generatedKeys() {
  const page = read('frontend/pages/student.html');
  const at = page.indexOf('generateDynamicCv({');
  assert.ok(at > -1, 'the student page still generates a CV');
  const open = page.indexOf('{', at);
  let depth = 0;
  for (let i = open; i < page.length; i += 1) {
    if (page[i] === '{') depth += 1;
    else if (page[i] === '}') {
      depth -= 1;
      if (depth === 0) return [...page.slice(open + 1, i).matchAll(/([A-Za-z_$][\w$]*)\s*:/g)].map((m) => m[1]);
    }
  }
  throw new Error('the generateDynamicCv body on the student page has no closing brace');
}

/** the field names the CV page puts in its FormData */
function formFieldNames() {
  const js = read('frontend/js/cv-match.js');
  return [...new Set([...js.matchAll(/form\.append\('([^']+)'/g)].map((m) => m[1]))];
}

test('the student page generates a CV with keys the route reads', () => {
  const keys = generatedKeys();
  assert.deepStrictEqual([...new Set(keys)].sort(), ['completedCourses', 'faculty', 'name', 'skills', 'track']);
  for (const key of keys) assert.ok(GENERATE_KEYS.includes(key), `the route would refuse ${key}, which the page sends`);
});

test('the CV page uploads the file as "file" and pastes text as "text", and the route reads both', () => {
  assert.deepStrictEqual(formFieldNames().sort(), ['file', 'text']);
  assert.ok(ANALYZE_KEYS.includes('text'));
});

test('a generated CV refuses a key it does not read, by name', () => {
  assert.throws(
    () => refuseUnknown('A CV', { name: 'S', completed: ['c-1'] }, GENERATE_KEYS),
    (err) => err.status === 400
      && /"completed" is not a field this route reads/.test(err.message)
      && /completedCourses/.test(err.message)
  );
});

test('an analysis refuses a key it does not read, by name', () => {
  assert.throws(
    () => refuseUnknown('A CV', { cvText: 'python and sql' }, ANALYZE_KEYS),
    (err) => err.status === 400 && /"cvText" is not a field this route reads/.test(err.message)
  );
  assert.throws(
    () => refuseUnknown('CV text', { content: 'x' }, ['text']),
    (err) => err.status === 400 && /"content" is not a field this route reads/.test(err.message)
  );
});

test('the bodies the routes are actually sent still pass', () => {
  assert.doesNotThrow(() => refuseUnknown('A CV', { text: 'python and sql' }, ANALYZE_KEYS));
  assert.doesNotThrow(() => refuseUnknown('A CV', { text: 'x', sample: 'true' }, ANALYZE_KEYS));
  assert.doesNotThrow(() => refuseUnknown('A CV', { name: 'S', faculty: 'F', track: 't', skills: [], completedCourses: [] }, GENERATE_KEYS));
  assert.doesNotThrow(() => refuseUnknown('A CV', {}, ANALYZE_KEYS), 'an empty body is the "No CV received" case, not a key error');
});

test('a body that is not an object is refused rather than read as empty', () => {
  for (const body of [[], 'text=hi', 7]) {
    assert.throws(() => refuseUnknown('A CV', body, ANALYZE_KEYS), (err) => err.status === 400);
  }
});
