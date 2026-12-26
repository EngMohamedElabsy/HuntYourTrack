'use strict';
/**
 * Labels: a stored value never reaches a page as itself.
 *
 *   node --test tests/labels.test.js
 *
 * The defect this guards against is not one bad string. On the jobs board a card printed
 * "Fulltime_permanent" in the row where its neighbours printed "Full-time", because one path
 * formatted the stored employment type and another passed it straight through. Two jobs:
 *
 *   1. the formatter is checked against every raw value the shipped data actually holds, so a
 *      value nobody looked at cannot print as `fulltime_permanent`, `individual_publisher`, `ar`
 *      or `2026-12-08T18:09:58.157Z`;
 *   2. the source is checked, so a surface that starts printing a stored field again — or starts
 *      its own dash-replace humaniser — fails here instead of on the page.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const L = require('../../frontend/js/labels');

const FRONTEND = path.join(__dirname, '..', '..', 'frontend');
const DATA = path.join(FRONTEND, 'data');

function readJSON(file) {
  return JSON.parse(fs.readFileSync(path.join(DATA, file), 'utf8'));
}

function rows(file, key) {
  const doc = readJSON(file);
  if (Array.isArray(doc)) return doc;
  return (key && Array.isArray(doc[key])) ? doc[key] : [];
}

/* A label a person reads: no stored token, nothing that came out of a database cell. */
function assertReadable(label, where) {
  assert.ok(!L.isRawLabel(label), `${where}: "${label}" is a stored token, not a label`);
  assert.ok(!/^\s*[a-z][a-z0-9_]*\s*$/.test(label) || label.length > 0, `${where}: "${label}" is not words`);
}

/* ── the formatter, against the values the data really holds ───────────────── */

test('every stored employment type prints as words, and one type prints one label', () => {
  const seen = new Set();
  for (const row of rows('jobs-live.json', 'jobs')) seen.add(String(row.employment_type == null ? '' : row.employment_type));
  assert.ok(seen.size > 20, 'the fixture should cover the whole stored vocabulary');
  const groups = new Set();
  for (const raw of seen) {
    const label = L.jobType(raw);
    if (!label) {
      assert.ok(L.isBlank(raw), `"${raw}" printed nothing but it is not an empty value`);
      continue;
    }
    assertReadable(label, `employment type "${raw}"`);
    /* the spellings of one kind of work answer with one word, which is the whole point */
    if (L.jobTypeGroup(raw)) groups.add(label);
  }
  assert.ok(groups.size <= 7, `the board offers seven groups, got ${groups.size}: ${[...groups].join(', ')}`);
  assert.deepStrictEqual([...groups].sort(),
    ['Contract', 'Freelance', 'Full-time', 'Internship', 'Part-time', 'Remote']);
  /* the value that was on the screen */
  assert.strictEqual(L.jobType('fulltime_permanent'), 'Full-time');
  assert.strictEqual(L.jobType('FullTime'), 'Full-time');
  /* the board's own grouping answers first-match, and a label has to agree with the bucket the Type
     filter counts it in, so "fulltime_fixed_term" prints the group its filter count uses */
  assert.strictEqual(L.jobType('fulltime_fixed_term'), L.jobTypeGroup('fulltime_fixed_term') || 'Full-time');
  assert.strictEqual(L.jobType('Contract Full time'), 'Full-time');
});

test('a posting that states no type prints no type, and the sentence is the caller\'s', () => {
  assert.strictEqual(L.jobType(''), '');
  assert.strictEqual(L.jobType(null), '');
  assert.strictEqual(L.jobType(undefined), '');
  assert.strictEqual(L.jobTypeLabel(''), 'Type not stated');
});

test('every stored experience level prints as words, and "not applicable" prints nothing', () => {
  for (const row of rows('jobs-live.json', 'jobs')) {
    const label = L.experience(row.experience_level);
    if (!label) continue;
    assertReadable(label, `experience "${row.experience_level}"`);
    assert.ok(!/_/.test(label));
    assert.ok(label[0] === label[0].toUpperCase(), `"${label}" should start with a capital`);
  }
  assert.strictEqual(L.experience('Not Applicable'), '');
  assert.strictEqual(L.experience('Entry level'), 'Entry Level');
  assert.strictEqual(L.experience('Entry Level'), 'Entry Level');
});

test('every provider type prints as words, including the ones nobody mapped by hand', () => {
  const seen = new Set();
  for (const row of rows('providers.json')) seen.add(String(row.type == null ? '' : row.type));
  for (const raw of seen) {
    const label = L.providerType(raw);
    if (!label) { assert.ok(L.isBlank(raw), `"${raw}"`); continue; }
    assertReadable(label, `provider type "${raw}"`);
    assert.ok(!/other/i.test(label) || raw === 'other', `"${raw}" printed "${label}"`);
  }
  assert.strictEqual(L.providerType('individual_publisher'), 'Individual publisher');
  assert.strictEqual(L.providerType('other'), 'Other type');
});

test('a region the registry could not place prints nothing rather than the stored placeholder', () => {
  const regions = new Set();
  for (const row of rows('providers.json')) regions.add(String(row.region == null ? '' : row.region));
  assert.ok(regions.has('Other / not recorded'), 'the fixture should still carry the placeholder');
  for (const raw of regions) {
    const label = L.region(raw);
    if (!label) { assert.ok(L.isBlank(raw) || /not recorded/i.test(raw), `"${raw}" printed nothing`); continue; }
    assertReadable(label, `region "${raw}"`);
    assert.ok(!/not recorded/i.test(label), `"${raw}" printed "${label}"`);
  }
  assert.strictEqual(L.region('Other / not recorded'), '');
  assert.strictEqual(L.region('Middle East & North Africa'), 'Middle East & North Africa');
});

test('a language stored as a code prints its name', () => {
  const langs = new Set();
  for (const row of rows('courses-catalog.json')) langs.add(String(row.language == null ? '' : row.language));
  for (const row of rows('manual-postings.json', 'rows')) langs.add(String(row.language == null ? '' : row.language));
  for (const raw of langs) {
    const label = L.language(raw);
    if (!label) { assert.ok(L.isBlank(raw), `"${raw}"`); continue; }
    assertReadable(label, `language "${raw}"`);
    assert.ok(!/^[a-z]{2}$/.test(label), `"${raw}" printed the code "${label}"`);
  }
  assert.strictEqual(L.language('ar'), 'Arabic');
  assert.strictEqual(L.language('English'), 'English');
});

test('a stored timestamp prints as a date, and a date prints as a date', () => {
  assert.strictEqual(L.date('2026-12-08T18:09:58.157Z'), '8 Dec 2026');
  assert.strictEqual(L.date('2026-12-08'), '8 Dec 2026');
  assert.strictEqual(L.month('2026-01'), 'Jan 2026');
  assert.ok(/^\d{1,2} [A-Z][a-z]{2} \d{4}, \d{2}:\d{2}$/.test(L.dateTime('2026-12-08T18:09:58.157Z')));
  assert.strictEqual(L.date(''), '');
  assert.strictEqual(L.date('not a date'), '');
  assert.ok(!/\d{4}-\d{2}-\d{2}/.test(L.date('2026-12-08T18:09:58.157Z')));
});

test('a stored token is split into words, and text a person wrote is left alone', () => {
  assert.strictEqual(L.labelCase('individual_publisher'), 'Individual Publisher');
  assert.strictEqual(L.labelCase('ai-deeplearning'), 'AI Deep Learning');
  assert.strictEqual(L.trackLabel('ai-deeplearning'), 'AI & Deep Learning');
  assert.strictEqual(L.facultyLabel('computers-ai'), 'Programming, AI & Cybersecurity');
  assert.strictEqual(L.text('North America'), 'North America');
  assert.strictEqual(L.text('Mid-Senior Level'), 'Mid-Senior Level');
  assert.strictEqual(L.text('revoked'), 'Revoked');
  assert.strictEqual(L.text(null), '');
});

test('a workplace is printed only when the posting says where the work happens', () => {
  assert.strictEqual(L.workplace(true), 'Remote');
  assert.strictEqual(L.workplace(false), 'On site');
  assert.strictEqual(L.workplace(undefined), '');
  assert.strictEqual(L.workplace(null), '');
});

test('an approval state prints as a sentence', () => {
  assert.strictEqual(L.statusLabel('approved_permanent'), 'Approved permanently');
  assert.strictEqual(L.statusLabel('approved_once'), 'Approved once');
  assert.strictEqual(L.statusLabel('revoked'), 'Revoked');
});

/* ── the source, so a surface cannot quietly go back to printing the field ── */

function sourceFiles(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'data' || entry.name === 'assets') continue;
      out.push(...sourceFiles(full));
    } else if (/\.(js|html)$/.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

test('no page or script prints a stored field without going through the formatter', () => {
  /* The fields whose stored value is never a label. A file may read them for filtering; what this
     guard refuses is a print: inside a template interpolation, inside esc(...), or concatenated onto
     a string. That is exactly how "Fulltime_permanent" reached the jobs card and the search results. */
  const PRINTED_RAW = [
    /\$\{[^}]*\.(employment_type|experience_level)\b/,
    /esc\([^)]*\.(employment_type|experience_level)\b/,
    /\+\s*[\w.]+\.(employment_type|experience_level)\b/
  ];
  const THROUGH_FORMATTER = /HYT_LABELS|LBL\.|typeText|jobType|statusLabel|providerType|trackLabel|labelCase|experience\(|language\(/;
  const offenders = [];
  for (const file of sourceFiles(FRONTEND)) {
    if (/labels\.js$/.test(file)) continue; /* the formatter itself */
    const text = fs.readFileSync(file, 'utf8');
    text.split('\n').forEach((line, i) => {
      if (/^\s*(\/\/|\*|\/\*)/.test(line)) return; /* a comment may name a field */
      if (THROUGH_FORMATTER.test(line)) return;
      if (PRINTED_RAW.some((re) => re.test(line))) {
        offenders.push(path.relative(FRONTEND, file) + ':' + (i + 1) + '  ' + line.trim().slice(0, 120));
      }
    });
  }
  assert.deepStrictEqual(offenders, [], 'a stored field is printed raw here:\n' + offenders.join('\n'));
});

test('nobody writes a second humaniser', () => {
  /* The defect's shape was a formatter per surface. Splitting a stored value on `_` or `-` in place
     is how those copies start; js/labels.js is the one place allowed to do it. */
  const offenders = [];
  for (const file of sourceFiles(FRONTEND)) {
    if (/labels\.js$/.test(file)) continue;
    const text = fs.readFileSync(file, 'utf8');
    text.split('\n').forEach((line, i) => {
      if (/^\s*(\/\/|\*|\/\*)/.test(line)) return;
      if (/replace\(\s*\/\[-_\]\+?\/g\s*,\s*' '\s*\)|replace\(\s*\/_\/g\s*,\s*' '\s*\)/.test(line)) {
        offenders.push(path.relative(FRONTEND, file) + ':' + (i + 1) + '  ' + line.trim().slice(0, 120));
      }
    });
  }
  assert.deepStrictEqual(offenders, [], 'a stored value is humanised in place here; use js/labels.js:\n' + offenders.join('\n'));
});

test('every page that prints data loads the formatter', () => {
  /* The three pages that print no stored value: the sign-in form, the reset form and the splash.
     Every other page renders something out of the data, so every other page loads the formatter. */
  const NO_DATA = ['auth.html', 'reset.html', 'splash.html'];
  const pages = fs.readdirSync(path.join(FRONTEND, 'pages')).filter((f) => f.endsWith('.html') && NO_DATA.indexOf(f) < 0);
  const missing = [];
  for (const page of pages) {
    const html = fs.readFileSync(path.join(FRONTEND, 'pages', page), 'utf8');
    if (!/labels\.js/.test(html)) missing.push(page);
  }
  assert.deepStrictEqual(missing, [], 'these pages print data without the formatter: ' + missing.join(', '));
  const index = fs.readFileSync(path.join(FRONTEND, 'index.html'), 'utf8');
  assert.ok(/labels\.js/.test(index), 'the home page prints data without the formatter');
});

test('a free course reads Free, and the audit wording only survives where the free thing is an audit', () => {
  /* One field, two meanings. isFree: true on a platform whose own pages state its courses are free
     means there is nothing to buy, so the page says "Free". The same flag on any other platform is
     the audit case - the teaching is free and the certificate is not - and only there does the page
     say "Free to audit". A row with no verdict prints nothing: an empty field is not "Paid". */
  assert.strictEqual(L.cost({ isFree: true, platform: 'OpenLearn' }), 'Free');
  assert.strictEqual(L.cost({ isFree: true, platform: 'MIT OpenCourseWare' }), 'Free');
  assert.strictEqual(L.cost({ isFree: true, platform: 'Coursera' }), 'Free to audit');
  assert.strictEqual(L.cost({ isFree: false, platform: 'OpenLearn' }), 'Paid');
  assert.strictEqual(L.cost({ isFree: null, platform: 'Coursera' }), '');
  assert.strictEqual(L.cost({ platform: 'Coursera' }), '');
  assert.strictEqual(L.cost(null), '');
  assert.strictEqual(L.freeBasis({ isFree: true, platform: 'OpenLearn' }), 'course');
  assert.strictEqual(L.freeBasis({ isFree: true, platform: 'Udemy' }), 'audit');
  assert.strictEqual(L.freeBasis({ isFree: null, platform: 'OpenLearn' }), '');
});

test('the page never decides a course price for itself', () => {
  /* The details page printed "Free to audit" for every row marked free, which was true while the
     only free rows were Coursera audits and wrong for the 1,268 rows that are free outright. The
     wording now comes from labels.js, so a page that starts choosing its own price words fails
     here. */
  const pages = ['details.html', 'courses.html'];
  for (const page of pages) {
    const html = fs.readFileSync(path.join(FRONTEND, 'pages', page), 'utf8');
    assert.ok(!/free to audit/i.test(html.replace(/LBL\.cost\(item\)/g, '')), page + ' still writes its own free wording');
  }
  const details = fs.readFileSync(path.join(FRONTEND, 'pages', 'details.html'), 'utf8');
  assert.match(details, /LBL\.cost\(item\)/, 'the details page does not read the price words from the formatter');
});
