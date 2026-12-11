'use strict';
/* No card opens with a scrape separator.
 *
 * A harvested title sometimes keeps the separator its source page used between the institution and
 * the course - "— INHA University in Tashkent", ": Chiang Mai University, THAILAND", "| American
 * University of Armenia". It is the first thing a card shows and the clearest sign that the
 * catalogue was scraped, so the separator goes where the title is produced: at the ingestion
 * boundary every row passes, and again in the seed, because the registry already holds rows written
 * before the rule existed and a re-seed is what puts those right.
 *
 * What the rule must NOT do, and this file names each case:
 *   - strip a word. "Course: Disruptive Innovation" is the course's own name.
 *   - strip a single leading dot. ".NET Core AppSettings From Start to Finish" and ".Net Full
 *     Stack Foundation" are names, so a dot is a separator only when there are two or more.
 *   - invent a title. course-macquarie-university-7d9732 is ":" and nothing else; stripping leaves
 *     nothing, so the row keeps its colon and this file names it as the one row still opening with
 *     a separator.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const { courseTitle } = require('../backend/lib/course-text');

const ROOT = path.join(__dirname, '..');
const registry = JSON.parse(fs.readFileSync(path.join(ROOT, 'database', 'registry', 'courses-catalog.json'), 'utf8'));
const rows = Array.isArray(registry) ? registry : (registry.courses || []);

/* Deliberately a second opinion rather than the rule's own regex: a test that asks the rule whether
   the rule worked proves nothing. */
const opensWithSeparator = (title) => /^\s*[-–—:|•·»>]|^\s*\.\./.test(String(title || ''));

test('the separator is stripped and the name is kept', () => {
  const cases = [
    ['— INHA University in Tashkent', 'INHA University in Tashkent'],
    ['» Memoria e oblio. Storie di crimini nazifascisti in Piemonte', 'Memoria e oblio. Storie di crimini nazifascisti in Piemonte'],
    ['> Master in Finance (MiF)', 'Master in Finance (MiF)'],
    [': Chiang Mai University, THAILAND', 'Chiang Mai University, THAILAND'],
    ['| American University of Armenia', 'American University of Armenia'],
    ["- Xi'an Jiaotong", "Xi'an Jiaotong"],
    [': Finance & Economics', 'Finance & Economics'],
    [': Canva ChatGPT BlueWillow', 'Canva ChatGPT BlueWillow'],
    ['.. ( 4 ) ( .. 2562)', '( 4 ) ( .. 2562)'],
    ['  —  spaced  ', 'spaced'],
    // and nothing else moves
    ['Course: Disruptive Innovation', 'Course: Disruptive Innovation'],
    ['.NET Core AppSettings From Start to Finish', '.NET Core AppSettings From Start to Finish'],
    ['.Net Full Stack Foundation', '.Net Full Stack Foundation'],
    ['Introduction to Cybersecurity', 'Introduction to Cybersecurity'],
  ];
  for (const [input, expected] of cases) {
    assert.strictEqual(courseTitle(input), expected, `courseTitle(${JSON.stringify(input)})`);
  }
});

test('a title that is nothing but a separator keeps it', () => {
  assert.strictEqual(courseTitle(':'), ':');
  assert.strictEqual(courseTitle(' | '), '|');
  assert.strictEqual(courseTitle(''), '');
  assert.strictEqual(courseTitle(null), '');
});

test('the shipped registry has ten such titles, and the rule leaves exactly the one that is only a separator', () => {
  const raw = rows.filter((row) => opensWithSeparator(row.title));
  assert.strictEqual(raw.length, 10, 'the registry still holds the ten titles this guard was written for');

  const still = rows.filter((row) => opensWithSeparator(courseTitle(row.title)));
  assert.deepStrictEqual(still.map((row) => row.id), ['course-macquarie-university-7d9732'],
    'the only title still opening with a separator is the one that is only a separator: ' +
    still.map((row) => `${row.id} ${JSON.stringify(row.title)}`).join(', '));
  assert.strictEqual(courseTitle(still[0].title), ':', 'and it keeps its colon rather than a name nobody wrote');

  // the two dot names are still names, on the real rows and not only in the table above
  for (const id of ['course-tim-corey-d41fff', 'course-board-infinity-59a3ab']) {
    const row = rows.find((r) => r.id === id);
    assert.ok(row, `${id} is still in the registry`);
    assert.strictEqual(courseTitle(row.title), row.title, `${id} keeps its leading dot`);
  }
});

test('the rule runs at the ingestion boundary and again in the seed', () => {
  const ingestion = fs.readFileSync(path.join(ROOT, 'scripts/ingestion/run-providers.js'), 'utf8');
  const publish = ingestion.slice(ingestion.indexOf('function publishCatalogue'));
  assert.match(publish.slice(0, 1600), /courseTitle\(row\.title\)/,
    'the ingestion normalises a title on the way into the registry');

  const seed = fs.readFileSync(path.join(ROOT, 'backend/seed/seed.js'), 'utf8');
  assert.match(seed, /for \(const c of courses\) c\.title = courseTitle\(c\.title\)/,
    'and the seed normalises every course title it writes, so a re-seed fixes rows written before the rule');
});
