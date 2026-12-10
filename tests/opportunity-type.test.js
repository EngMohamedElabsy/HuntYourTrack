'use strict';

/*
 * `internships.type` means the opportunity's own kind, and the site has two of them. This file
 * holds the vocabulary to the data and to the renderer, and holds the ingest to the vocabulary.
 *
 * The failure it exists for: Arbeitnow writes German contract labels in its own job_types field,
 * the ingest copied one into `type`, and "Unbefristeter arbeitsvertrag, hilfstätigkeit / student"
 * (54 characters) stopped the nightly seed at `internships.type VARCHAR(40)`.
 */

const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const fs = require('node:fs');

const {
  OPPORTUNITY_TYPES,
  groupOf,
  isOpportunityType,
  opportunityTypeFor,
  typeNotice,
} = require('../backend/lib/opportunity-type');
const { boardOpportunityType, boardEmploymentLabelNotice } = require('../scripts/ingestion/reverse-api-ingestion');

const ROOT = path.join(__dirname, '..');
const readRows = (file) => JSON.parse(fs.readFileSync(path.join(ROOT, file), 'utf8'));

const GERMAN_LABELS = [
  'Unbefristeter arbeitsvertrag, hilfstätigkeit / student',
  'Befristeter arbeitsvertrag, berufseinstieg',
];

test('the vocabulary is what the shipped opportunities actually carry', () => {
  const files = ['frontend/data/opportunities.json', 'database/registry/opportunities.json', 'database/nosql/opportunities.json'];
  for (const file of files) {
    const rows = readRows(file);
    assert.ok(rows.length > 0, `${file} has rows`);
    for (const row of rows) {
      assert.ok(isOpportunityType(row.type), `${file}: ${row.id} carries type ${JSON.stringify(row.type)}, which is not in the vocabulary`);
    }
  }
  // and nothing else: the two values are the whole set the shipped data uses
  const used = new Set(readRows('frontend/data/opportunities.json').map((row) => row.type));
  assert.deepStrictEqual([...used].sort(), [...OPPORTUNITY_TYPES].sort());
});

test('the mapping is the renderer\'s own rule', () => {
  // window.HYT_OPP_TYPE.group() in frontend/js/opportunities.js, case by case
  const table = [
    ['internship', 'internship'],
    ['training', 'training'],
    ['Training', 'training'],
    ['TRAINING', 'training'],
    ['Training / Fellowship', 'training'],
    ['fellowship', 'training'],
    ['apprenticeship', 'internship'],
    ['', 'internship'],
    [null, 'internship'],
    [undefined, 'internship'],
  ];
  for (const [raw, expected] of table) {
    assert.strictEqual(groupOf(raw), expected, `groupOf(${JSON.stringify(raw)})`);
    assert.strictEqual(opportunityTypeFor(raw), expected, `opportunityTypeFor(${JSON.stringify(raw)})`);
  }
});

test('a value in the vocabulary is stored as itself, whatever its letter case', () => {
  assert.strictEqual(opportunityTypeFor(' Training '), 'training');
  assert.strictEqual(opportunityTypeFor('INTERNSHIP'), 'internship');
  assert.ok(isOpportunityType('Training'));
  assert.ok(!isOpportunityType('apprenticeship'));
  assert.ok(!isOpportunityType(''));
});

test('a board\'s contract label is never the opportunity type', () => {
  // The labels are the board's vocabulary, and the first of them is longer than the 40 characters
  // internships.type held: this is the value that stopped the seed.
  assert.ok(GERMAN_LABELS[0].length > 40, 'the reproduced label is over the old column width');

  for (const label of GERMAN_LABELS) {
    // a posting that carries the label in the board's employment field, as Arbeitnow's feed does
    for (const title of ['Praktikum Softwareentwicklung (m/w/d)', 'Working Student Data Science', 'Trainee Marketing']) {
      const type = boardOpportunityType({ title, tags: ['Informatik', 'Student'] });
      assert.ok(isOpportunityType(type), `${title}: ${type} is in the vocabulary`);
      assert.notStrictEqual(type, label);
    }
  }
});

test('the type comes from the posting\'s own words', () => {
  assert.strictEqual(boardOpportunityType({ title: 'Software Engineering Intern', tags: [] }), 'internship');
  assert.strictEqual(boardOpportunityType({ title: 'Working Student, Backend', tags: ['Student'] }), 'internship');
  assert.strictEqual(boardOpportunityType({ title: 'Trainee Data Engineering', tags: ['IT'] }), 'training');
  assert.strictEqual(boardOpportunityType({ title: 'Graduate Programme', tags: ['Traineeship'] }), 'training');
  assert.strictEqual(boardOpportunityType({ title: 'Research Fellow, Climate Lab', tags: [] }), 'training');
  assert.strictEqual(boardOpportunityType({}), 'internship');
});

test('the run says which row dropped a board label, what it was, and how long', () => {
  // The posting is on Arbeitnow's public feed, and this is the row the nightly ingest builds from
  // it: the label is the board's two job_types joined, which is how it reached the column.
  const title = 'Founders Associate (Intern / fixed) (m/w/d)';
  const line = boardEmploymentLabelNotice({
    source: 'arbeitnow',
    id: 'opp-board-founders-associate-intern-fixed-',
    employmentType: GERMAN_LABELS[0],
    type: boardOpportunityType({ title, tags: ['Berlin', 'Startup'] }),
  });
  assert.strictEqual(
    line,
    'arbeitnow: row opp-board-founders-associate-intern-fixed- carries board employment label ' +
      '"Unbefristeter arbeitsvertrag, hilfstätigkeit / student" (54 characters), which is not one of ' +
      'internship, training; recorded as internship'
  );
});

test('a value outside the vocabulary is named with its row, its length and what was stored', () => {
  const notice = typeNotice({
    source: 'opportunities.json',
    row: 'opp-board-arbeitnow-marketing',
    field: 'type',
    value: GERMAN_LABELS[0],
    recorded: 'internship',
  });
  assert.match(notice, /opportunities\.json: row opp-board-arbeitnow-marketing/);
  assert.ok(notice.includes(JSON.stringify(GERMAN_LABELS[0])), 'the value is in the line');
  assert.match(notice, /54 characters/);
  assert.match(notice, /not one of internship, training/);
  assert.match(notice, /recorded as internship/);

  // a dropped value says so instead
  const dropped = typeNotice({ source: 'arbeitnow', row: 'opp-board-x', field: 'board employment label', value: GERMAN_LABELS[1] });
  assert.match(dropped, /dropped/);
  assert.match(dropped, /42 characters/);
});
