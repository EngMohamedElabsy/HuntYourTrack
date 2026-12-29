'use strict';
/* The applicants number on a posting is a count of people who applied, not a figure the dataset
 * published. These pin the shape functions to that: the number they are handed is the one they
 * print, the stored applicants_count column is ignored whatever it says, and a posting with no
 * applications comes out as 0 so the card prints no line rather than a zero.
 *
 * The regression this guards is the one measured on the real stack on 26 Dec 2026: the catalogue
 * said 318 for a page of 301 postings, and the dialog printed that as "Applicants: 318 candidates"
 * while the applications table held no row for any of them. */
const test = require('node:test');
const assert = require('node:assert/strict');
const { internshipOut, jobOut } = require('../../backend/lib/shapes');

test('an internship prints the application count it is given, not the stored catalogue column', () => {
  const row = { id: 1, external_id: 'opp-x', title: 'X', applicants_count: 318 };
  assert.equal(internshipOut(row, [], 3).applicantsCount, 3);
  assert.equal(internshipOut(row, [], 0).applicantsCount, 0);
  assert.equal(internshipOut(row, []).applicantsCount, 0, 'a caller that passes no count gets 0, never the stored figure');
});

test('a job carries the same count', () => {
  const row = { id: 2, external_id: 'job-x', title: 'Y', applicants_count: 99 };
  assert.equal(jobOut(row, [], 2).applicantsCount, 2);
  assert.equal(jobOut(row, []).applicantsCount, 0);
});

test('a count that is not a number reads as 0 rather than printing NaN', () => {
  assert.equal(internshipOut({}, [], null).applicantsCount, 0);
  assert.equal(internshipOut({}, [], undefined).applicantsCount, 0);
  assert.equal(internshipOut({}, [], 'many').applicantsCount, 0);
  assert.equal(jobOut({}, [], '4').applicantsCount, 4, 'a numeric string is still a number');
});
