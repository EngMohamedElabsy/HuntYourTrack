'use strict';
/*
 * Who made the course, held to the record it came from.
 *
 * The card names an author in bold, and for a Coursera row that author is an instructor the
 * catalogue itself never carried: frontend/data/course-instructors.json is written by
 * scripts/ingestion/coursera-instructors.js from Coursera's public API, keyed by our course id.
 * A file like that goes wrong in four ways, and each one is a card that lies:
 *
 *   - an id that is not in the catalogue: a name with no course to attach to, which nothing reads
 *   - a placeholder where a name should be: "Unknown" printed as if it were the author
 *   - a name that is the platform: the exact relabel the card was changed to stop doing
 *   - a stale file that lost most of its rows and still looks fine on the rows it kept
 *
 * The file also has to say when it was read, because the details page prints that date.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const DATA = path.join(ROOT, 'frontend', 'data');
const doc = JSON.parse(fs.readFileSync(path.join(DATA, 'course-instructors.json'), 'utf8'));
const catalogue = JSON.parse(fs.readFileSync(path.join(DATA, 'courses-catalog.json'), 'utf8'));
const ids = new Set(catalogue.map((row) => row.id));
const coursera = catalogue.filter((row) => /coursera\.org/i.test(String(row.enrollmentUrl || '')));

test('the file says where it came from and when it was read', () => {
  assert.match(String(doc.generated || ''), /^\d{4}-\d{2}-\d{2}$/, 'a fetch date the page can print');
  assert.match(String(doc.source || ''), /api\.coursera\.org/, 'the endpoint the names came from');
  assert.ok(doc.courses && typeof doc.courses === 'object', 'and the names themselves');
});

test('every name belongs to a course in the catalogue', () => {
  const orphans = Object.keys(doc.courses).filter((id) => !ids.has(id));
  assert.deepStrictEqual(orphans.slice(0, 5), [], `${orphans.length} instructor rows name a course the catalogue does not hold`);
});

test('a name is a name: trimmed, non-empty, and never a placeholder', () => {
  const PLACEHOLDER = /^(unknown|n\/?a|tbd|none|null|undefined|-+)$/i;
  const offenders = [];
  for (const [id, names] of Object.entries(doc.courses)) {
    if (!Array.isArray(names) || !names.length) { offenders.push(`${id}: not a list of names`); continue; }
    for (const name of names) {
      if (typeof name !== 'string' || !name.trim()) offenders.push(`${id}: empty`);
      else if (name !== name.trim()) offenders.push(`${id}: untrimmed "${name}"`);
      else if (PLACEHOLDER.test(name)) offenders.push(`${id}: placeholder "${name}"`);
    }
  }
  assert.deepStrictEqual(offenders.slice(0, 5), [], `${offenders.length} instructor rows are not names`);
});

test('the platform is never handed in as the author', () => {
  const offenders = Object.entries(doc.courses)
    .filter(([, names]) => names.some((name) => /^coursera$/i.test(String(name).trim())))
    .map(([id]) => id);
  assert.deepStrictEqual(offenders.slice(0, 5), [], 'a card that reads "Coursera" as the author is the relabel this file exists to stop');
});

test('the file still answers for the Coursera rows it was written for', () => {
  const named = coursera.filter((row) => Array.isArray(doc.courses[row.id]) && doc.courses[row.id].length).length;
  const answered = named + Object.keys(doc.notAPerson || {}).length;
  assert.ok(coursera.length > 4000, `the catalogue still holds the Coursera rows (${coursera.length})`);
  // one row can be unpublished on the API's side; a file that lost half its rows is the failure.
  // A row whose answer was a category is an answer too: it is kept in notAPerson, so it counts here
  // and the guard still measures a file that lost its rows rather than one that dropped 154 answers.
  assert.ok(answered >= coursera.length - 5, `${answered} of ${coursera.length} Coursera rows carry an answer`);
});

/* A category is not a person. Coursera's instructor field answers "who teaches this", and on 154 of
   its own courses the answer is a group: "Professionals in the Industry", "Subject Matter Expert",
   "Professionals from the Industry". Printed, those name no one - the card would say a category where
   it names the person who teaches the course - so they are dropped and the provider stands alone. The
   list is written out in the ingestion script rather than matched on a word, because "expert" and
   "professional" are words a real instructor's title also holds. */
const CATEGORY = /^(professionals? (in|from) the industry|subject matter expert)$/i;

test('a category is never printed where a person belongs', () => {
  const offenders = Object.entries(doc.courses)
    .filter(([, names]) => names.some((name) => CATEGORY.test(String(name).trim())))
    .map(([id]) => id);
  assert.deepStrictEqual(offenders.slice(0, 5), [], `${offenders.length} instructor rows print a category as the author`);
});

test('the answers that were categories are still recorded, and only those', () => {
  const kept = doc.notAPerson || {};
  const wrong = [];
  for (const [id, names] of Object.entries(kept)) {
    if (!Array.isArray(names) || !names.length) { wrong.push(`${id}: not a list`); continue; }
    /* A row may hold both: six rows answered with a category beside a person ("Professionals in the
       Industry" and "Nitin"), the category is dropped and the person kept. What cannot happen is a
       name in here that is not a category. */
    for (const name of names) if (!CATEGORY.test(String(name).trim())) wrong.push(`${id}: "${name}" is not a category`);
  }
  assert.deepStrictEqual(wrong.slice(0, 5), [], `${wrong.length} dropped answers are not what this file drops`);
});

test('the card takes the author from that file, in one place', () => {
  const store = fs.readFileSync(path.join(ROOT, 'frontend', 'js', 'catalog-store.js'), 'utf8');
  const start = store.indexOf('function renderUnifiedCard');
  const card = store.slice(start, store.indexOf('function startLiveTimers', start));
  assert.ok(start > 0, 'the unified card renderer is where this test looks for it');
  assert.match(card, /const credit = courseCredit\(/, 'the head is built by the one rule');
  /* One author slot, the person alone: the card's redesign names the provider above the title, and
     the credit line carries the instructor and nothing else, because a card that named the provider
     beside the person said it twice. The place moved to the details page's facts grid. */
  assert.match(card, /<span class="hyt-card-where" data-credit-line>/, 'and it has a slot for the author');
  /* The slot, and what is in it - not an exact attribute list. The tag carries the record's own
     language (langAttrFor(item) writes dir/lang onto the text), so this assertion went red the
     moment the tag gained ${cardLang} while the person was still in the slot. Measured in a browser
     at 1280 on the courses page: Codio's card reads "Anh Le", DeepLearning.AI's "Andrew Ng",
     University of Colorado Boulder's "Eric Keller", and none of the twelve sampled cards names its
     own provider there. */
  assert.match(card, /<span class="hyt-where-person"[^>]*>\$\{escapeHtml\(issuer\)\}/, 'the slot holds the person, not the provider again');
  assert.match(card, /data-provider="\$\{escapeHtml\(provider\)\}"/, 'the card carries what the rule needs to be re-run in place');
});
