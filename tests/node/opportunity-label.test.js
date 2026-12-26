'use strict';

/* The table is the rule. Every row is a URL that appears on the internships page or the shape of
   one, with the label a student should see on the button. No network: the rule is pure. */

const test = require('node:test');
const assert = require('node:assert');
const { labelFor, isSiteRoot, isApplyRoute, isGate, courseLabelFor, isVerifiedGate } = require('../../frontend/js/opportunity-label.js');

const VISIT = 'Visit their site →';
const APPLY = "Apply on the employer's site";
const PROGRAM = 'Program →';
const GATE = 'Log in to view →';
const DETAILS = 'View details →';

const table = [
  // the row that started this: a program page with no application link in its markup
  ['NTI Egypt', 'https://www.nti.sci.eg/summertraining/', PROGRAM],
  ['Mahara-Tech (ITI)', 'https://maharatech.gov.eg/mod/page/view.php?id=14187', PROGRAM],
  ['Major League Hacking (MLH)', 'https://www.mlh.com/seasons/2026/events', PROGRAM],
  ['Food and Agriculture Organization (FAO)', 'https://www.fao.org/employment/young-talent-programme/internship-programme/en', PROGRAM],
  // roots: the button opens the organisation, not a posting
  ['Information Technology Institute (ITI)', 'https://iti.gov.eg/', VISIT],
  ['Vodafone', 'https://careers.vodafone.com/', VISIT],
  ['Creativa / ITIDA Egypt', 'https://creativa.gov.eg/', VISIT],
  ['Fawry', 'https://www.fawry.com/', VISIT],
  ['root with trailing slash and no path', 'https://example.org/', VISIT],
  // real application routes
  ['Figma', 'https://job-boards.greenhouse.io/figma/jobs/6178851004?gh_jid=6178851004', APPLY],
  ['Stripe', 'https://stripe.com/careers/listing/data-analyst-intern/8194291?gh_jid=8194291', APPLY],
  ['Microsoft', 'https://careers.microsoft.com/v2/global/en/students', APPLY],
  ['a bare apply path', 'https://example.com/apply', APPLY],
  ['a registration form', 'https://example.com/internships/registration-form', APPLY],
  // gates: the visitor needs an account before they see anything. 82 MaharaTech course rows point
  // at the login page because every per-course page sits behind enrolment, so this case is real.
  ['MaharaTech course row', 'https://maharatech.gov.eg/login/index.php', GATE],
  ['an enrolment wall', 'https://example.com/course/enrol/index.php?id=42', GATE],
  ['a sign-in wall', 'https://example.com/sign-in?next=/internships/1', GATE],
  // no apply URL on the record: the card's primary button goes to our own details page, and it has
  // to say that rather than sending the reader to a programme page that is not there
  ['an internship with no apply URL (in-page card)', 'details.html?type=internship&id=post-demo-data-analyst', DETAILS],
  ['an internship with no apply URL (from pages/)', 'pages/details.html?type=internship&id=post-demo-data-analyst', DETAILS],
  ['a root-relative details page', '/pages/details.html?type=internship&id=7', DETAILS]
];

test('the label matches the table', () => {
  for (const [name, url, expected] of table) {
    assert.strictEqual(labelFor({}, url), expected, `${name} (${url})`);
  }
});

test('a per-row override wins over the rule', () => {
  assert.strictEqual(labelFor({ actionLabel: 'Apply through NTI →' }, 'https://www.nti.sci.eg/summertraining/'), 'Apply through NTI →');
  assert.strictEqual(labelFor({ actionLabel: '' }, 'https://www.nti.sci.eg/summertraining/'), PROGRAM);
});

test('an internal page is never read as the provider’s programme page', () => {
  assert.strictEqual(labelFor({}, 'details.html?type=internship&id=1'), DETAILS);
  // an external programme page still reads as a programme page
  assert.strictEqual(labelFor({}, 'https://www.nti.sci.eg/summertraining/'), PROGRAM);
  // an external application route still reads as an application
  assert.strictEqual(labelFor({}, 'https://careers.microsoft.com/v2/global/en/students'), APPLY);
});

test('a course row whose link lands on a login wall says so, and the URL cannot tell you', () => {
  const mahara = {
    enrollmentUrl: 'https://maharatech.gov.eg/course/view.php?id=1237',
    verification: "({'checkedAt': '2026-12-08', 'status': 200, 'finalUrl': 'https://maharatech.gov.eg/login/index.php'})",
    isFree: true
  };
  assert.strictEqual(courseLabelFor(mahara, mahara.enrollmentUrl), GATE);
  assert.strictEqual(isVerifiedGate(mahara), true);
  assert.strictEqual(courseLabelFor({ enrollmentUrl: 'https://example.com/course/view.php?id=9', verification: { finalUrl: 'https://example.com/login/index.php' } }, 'https://example.com/course/view.php?id=9'), GATE);
  const fine = { enrollmentUrl: 'https://example.com/course/1', isFree: true, verification: { finalUrl: 'https://example.com/course/1' } };
  /* A free row is not "Enroll Free" on a card. The card's button is an anchor to the provider's
     page: it enrols nobody, and the palette paints an Enrol label in the action colour, so the free
     courses wore the loudest button on the page for the one action the card cannot take. The price
     is still on the card - the back face prints it as a fact - so the label says what the press
     does. The details page is where an Enroll label belongs, because there the press records the
     course. */
  assert.strictEqual(courseLabelFor(fine, fine.enrollmentUrl), 'View the course →');
  assert.strictEqual(courseLabelFor({ enrollmentUrl: 'https://example.com/course/1', isFree: false }, 'https://example.com/course/1'), 'View the course →');
  assert.strictEqual(courseLabelFor({ enrollmentUrl: 'https://example.com/course/2' }, 'https://example.com/course/2'), 'View the course →');
  assert.strictEqual(courseLabelFor({ enrollmentUrl: 'https://example.com/course/2', type: 'Guided Project' }, 'https://example.com/course/2'), 'View project →');
});

test('a gate never reads as an application', () => {
  assert.strictEqual(labelFor({}, 'https://maharatech.gov.eg/login/index.php'), GATE);
  assert.strictEqual(isGate('https://maharatech.gov.eg/login/index.php'), true);
  assert.strictEqual(isApplyRoute('https://example.com/course/enrol/index.php?id=42'), false);
  // a real application route still wins over the gate words it does not contain
  assert.strictEqual(labelFor({}, 'https://job-boards.greenhouse.io/figma/jobs/6178851004'), APPLY);
});

test('the two predicates agree with the labels', () => {
  assert.strictEqual(isSiteRoot('https://iti.gov.eg/'), true);
  assert.strictEqual(isSiteRoot('https://iti.gov.eg/summertraining/'), false);
  assert.strictEqual(isApplyRoute('https://job-boards.greenhouse.io/figma/jobs/1'), true);
  assert.strictEqual(isApplyRoute('https://www.nti.sci.eg/summertraining/'), false);
});
