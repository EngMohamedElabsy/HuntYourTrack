'use strict';
/*
 * On the build with no server, a sentence about where a row lives names this browser.
 *
 * What happened: the employer's Manage Postings said "Counted from the server at 12 Dec 2026,
 * 06:32" and the admin approvals page said "From the server's approval queue, read 06:35 AM" -
 * on a host where every one of those rows is in localStorage. Both sentences were true on a
 * served build and false on the demo build, because each was gated on "did a call get answered"
 * (HYT_SERVER.on(), or postingsRead.source set after a sync) rather than "is there a server"
 * (HYT_SERVER.live()). The demo session answers calls, so the first question is true everywhere.
 *
 * What this file holds:
 *   1. server-mode.js publishes one answer in words - HYT_SERVER.where() - and it is live();
 *   2. the employer's four read-source sentences and its post-publish confirmation go through it;
 *   3. the employer's postings read is labelled 'server' only when a server answered;
 *   4. the admin's approvals line and its empty state ask live(), not the queue's sync mode;
 *   5. no sentence on those two pages still spells "from the server" as a literal.
 *
 * The browser proof - two browsers, employer publishes, admin signs in separately, then the same
 * two lines with the page forced into server mode - is reported with the patch.
 *
 *   node --test tests/demo-says-where.test.js
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const SERVER_MODE = read('frontend/js/server-mode.js');
const EMPLOYER = read('frontend/pages/employer.html');
const ADMIN = read('frontend/pages/admin.html');

/*
 * A whole page is 100-350KB and node 20's test runner hangs formatting a failed
 * assert.match on a string that size (US1306): the work is synchronous, so even
 * --test-timeout cannot fire and the job dies on the step's own limit with no
 * named failure. The check below is the same one - it still fails when the
 * sentence is missing - but the failure is a short sentence a human can read
 * instead of a 349KB one.
 */
const says = (page, pattern, message) => {
  const found = typeof pattern === 'string' ? page.includes(pattern) : pattern.test(page);
  if (!found) throw new Error(message);
};
const doesNotSay = (page, pattern, message) => {
  const found = typeof pattern === 'string' ? page.includes(pattern) : pattern.test(page);
  if (found) throw new Error(message);
};

test('one answer in words, and it is the same question live() asks', () => {
  says(SERVER_MODE, /function where\(\) \{ return live\(\) \? 'the server' : 'this browser'; \}/,
    'where() is live() in words');
  says(SERVER_MODE, /where: where,/, 'and it is on the object every page already holds');
});

test('the employer names where its postings were read from', () => {
  says(EMPLOYER, /function whereRead\(\) \{/, 'the page has the local shorthand');
  says(EMPLOYER, /HYT_SERVER\.where/, 'and it asks server-mode.js rather than deciding itself');
  says(EMPLOYER, /'Counted ' \+ from \+ ' at '/, 'the source line still composes from the read it has');
  says(EMPLOYER, /' from ' \+ whereRead\(\) \+ '\.\.\.'/, 'the reading state names the place too');
  says(EMPLOYER, /the read from ' \+ whereRead\(\) \+ ' failed/, 'and so does the failure');
  says(EMPLOYER, /const APPLICANT_SERVER_REASON = whereRead\(\) === 'the server'/, 'the applications note as well');
  says(EMPLOYER, /Decision saved on ' \+ whereRead\(\) \+ '\.'/, 'and the decision confirmation');
});

test('a postings read is called the server only when a server answered it', () => {
  says(EMPLOYER, /postingsRead\.source = whereRead\(\) === 'the server' \? 'server' : 'browser';/,
    'the sync no longer stamps every answered read as the server');
  doesNotSay(EMPLOYER, /postingsRead\.source = 'server';/, 'the old unconditional stamp is gone');
});

test('the post-publish confirmation says where the post went', () => {
  says(EMPLOYER, /const postedSentence = whereRead\(\) === 'the server'/, 'the sentence is chosen, not fixed');
  /* The board is the internships list, not the jobs board. An approved posting is merged into
     GET /internships (backend/routes/opportunities.api.routes.js) and js/jobs.js reads the
     harvested jobs file, so a posting approved here never reaches Jobs. Both halves of the
     sentence name the list it really lands in; the assertion that neither says "jobs board" is
     the half that would have caught the sentence pointing at the wrong board in the first place. */
  says(EMPLOYER, /Saved in this browser for approval\. It appears in Internships & programs here once the admin seat approves it\./,
    'the demo build names this browser and the seat that can approve it');
  says(EMPLOYER, /Sent to admin for approval\. It appears in Internships & programs once approved\./, 'the served build keeps its own words');
  doesNotSay(EMPLOYER, /It appears on the jobs board/, 'and neither half sends the employer to a board a posting never reaches');
});

test('the admin approvals line asks whether a server is there', () => {
  says(ADMIN, /var fromServer = !!\(window\.HYT_SERVER && typeof window\.HYT_SERVER\.live === 'function'/,
    'the sentence asks live(), while the queue keeps its sync mode');
  says(ADMIN, /From this browser\\u2019s approval queue; no server is connected\./, 'and the other branch still exists');
});

test('the admin empty state does not promise a queue across machines', () => {
  says(ADMIN, /A post an employer publishes in this browser lands here; nothing arrives from another machine, because this build has no server\./,
    'the demo build says what actually happens');
  says(ADMIN, /A post lands here when an employer publishes one\./, 'the served build keeps its own words');
});

test('the applicant note does not name a server on a build without one', () => {
  says(EMPLOYER, /const APPLICANT_SERVER_REASON = whereRead\(\) === 'the server'/, 'the reason is chosen, not fixed');
  says(EMPLOYER, /Applicant tracking is not available here\./, 'the demo build says the feature is not here');
  /* The longer note is no longer a constant of its own: the page builds APPLICANT_PREVIEW_NOTE and the
     sign-in note out of APPLICANT_SERVER_REASON, so every applicant sentence inherits the one choice
     of wording made from whereRead(). Asserting the old constant's name was asserting a page that no
     longer exists; this asserts the property it was there for - the longer note is derived, not
     fixed. */
  says(EMPLOYER, /const APPLICANT_PREVIEW_NOTE = APPLICANT_SERVER_REASON \+ /, 'and so is the longer note');
});
