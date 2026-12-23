'use strict';
/**
 * The overview carries the postings card his frame draws, and every number on it is one the table
 * would print too.
 *
 * THE SHAPE. His employer frame has a "Your Postings" card beside the summary: each posting, the
 * number of applications against it, and chips naming what it is. The shipped overview had the ring
 * and the deadlines and nothing for the postings themselves, which is the part the page can already
 * prove from the reads it holds.
 *
 * WHAT IS ASSERTED, and why each one matters:
 *   - the card is drawn and joined to the other two, so it cannot be built and then dropped;
 *   - the application count is a dash, never a zero, when this visit did not read the applications -
 *     the same rule the postings table follows, because "0 applications" and "not read" are two
 *     different answers and only one of them is true;
 *   - the state chip prints POSTING_STATE_LABEL, the table's own word, so the card and the row cannot
 *     name one state two ways;
 *   - the card is capped and says so, rather than growing the overview without limit.
 *
 * The sentences and the counts themselves are covered by tests/employer-board-words.test.js; this
 * file holds the card's shape and its two rules.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const page = fs.readFileSync(path.join(__dirname, '..', 'frontend', 'pages', 'employer.html'), 'utf8');

test('the overview draws the postings card and keeps it', () => {
  assert.match(page, /title: 'Your postings'/, 'the card has its title');
  assert.match(page, /host\.innerHTML = statusCard \+ deadlineCard \+ postingsCard;/, 'it is joined to the other two cards, not built and dropped');
  assert.match(page, /const postingsCard = list\.length/, 'an empty board draws no card');
});

test('an application count is a dash when the applications were not read', () => {
  assert.match(page, /const appsReadHere = !!\(applicantState && applicantState\.loaded && !applicantState\.error && !applicantState\.preview\)/,
    'the count is printed only when this visit actually read the applications');
  assert.match(page, /apps === null\s*\n?\s*\? '<span class="text-muted" title="Your applications were not read on this visit, so this is not a zero\.">&#8212;<\/span>'/,
    'an unread count prints a dash that says why, not a zero');
  assert.match(page, /\? 'applications' : \(apps\.length === 1 \? 'application' : 'applications'\)/,
    'the unit follows the count: one application, two applications');
});

test('the state chip prints the table\'s own word for the state', () => {
  assert.match(page, /const stateToken = postingState\(p\);/, 'the card classifies the row the way the table does');
  assert.match(page, /POSTING_STATE_LABEL\[stateToken\]/, 'and prints the label the table prints');
});

test('the card is capped, and says what it left out', () => {
  /* The faculty a posting was published for is printed through facultyLabel, never through the
     track splitter: 'computers-ai' is "Programming, AI & Cybersecurity" in frontend/js/labels.js,
     and trackLabel would split the token into "Computers AI" so the same row named its faculty two
     ways on one page. The label names are the repo's list, not a copy of them. */
  assert.doesNotMatch(page, /trackLabel\(p\.faculty\)/, 'no surface prints a posting faculty through the track splitter');
  assert.ok((page.match(/facultyLabel\(p\.faculty\)/g) || []).length >= 3,
    'the card, the table sub-line and the deadline row all print the faculty through facultyLabel');
  assert.match(page, /list\.slice\(0, 8\)/, 'the card draws at most eight postings');
  assert.match(page, /Showing 8 of ' \+ list\.length \+ ' postings\. The rest are in Manage Postings\./,
    'a longer list is named rather than silently cut');
});
