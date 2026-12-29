'use strict';
/**
 * The course offered for a gap has to be a course that teaches the gap.
 *
 * frontend/data/skill-courses.json used to answer "what do I learn next" with the best rated
 * course whose skill tags contained the word, and nothing tested what the course was about. The
 * shipped file therefore said Docker -> "Unlock Multimodal Search", AWS -> "Cybersecurity
 * Compliance Framework, Standards & Regulations", Excel -> "Advance Power BI DAX", Embedded
 * Systems -> "The Evolving Universe" and FinTech -> "Secure, Repeatable Delivery with Terraform
 * and Vault". A student who follows one of those spends two hours learning something else, and
 * no review of a card would ever catch it.
 *
 * So the map is now an output of the CV check's own finder, and this file holds the invariant
 * that makes it honest:
 *
 *   1. the shipped map is exactly what a fresh run of the generator produces;
 *   2. every offered course exists in the catalogue, has a link that can open, and its own title
 *      names the skill it is offered for;
 *   3. every offered course is taught in English, Arabic, or a language the catalogue does not
 *      state - never in a language the student cannot read;
 *   4. a skill the catalogue covers is never answered with "none": where the map says the
 *      catalogue has nothing, no course's own title names that skill;
 *   5. the browser's copy of the answers is the same map, so the static page and the recommended
 *      cards cannot disagree;
 *   6. the specific mappings this replaced stay dead.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

process.env.DATABASE_MODE = 'lite';

const ROOT = require('../paths').ROOT;
const FILE = path.join(ROOT, 'frontend', 'data', 'skill-courses.json');
const INDEX_FILE = path.join(ROOT, 'frontend', 'data', 'cv-index.json');

const { build } = require('../../scripts/build/skill-courses');
const match = require('../../backend/cv/match');
const { loadCatalogue } = require('../../backend/cv/source');

const shipped = JSON.parse(fs.readFileSync(FILE, 'utf8'));

/* Every skill the map offers a course for, as [skill, entry]. */
const offered = () => Object.entries(shipped.skills).filter(([, entry]) => !entry.none);

test('the map is above the floor that stops it emptying', async () => {
  /* The floor used to be a row in the export's FLOORS list, where the database built this file.
   * It is not built from a table any more, so the row demanded a file the database no longer
   * produces and CI went red (#1951) while a local green could not see it. The floor moved to the
   * writer, and this holds it to the shipped file: a map that empties into a file that still
   * parses would answer "no course in the catalogue covers this" for every gap on every CV. */
  const { MIN_SKILLS } = require('../../scripts/build/skill-courses');
  assert.strictEqual(MIN_SKILLS, 80, 'the floor moved without this test being told');
  const total = Object.keys(shipped.skills || {}).length;
  assert.ok(total >= MIN_SKILLS, `skill-courses.json holds ${total} skills, below its floor of ${MIN_SKILLS}`);
});

test('the shipped map is what the generator produces', async () => {
  const fresh = await build();
  assert.strictEqual(
    fs.readFileSync(FILE, 'utf8'),
    fresh.text,
    'frontend/data/skill-courses.json is stale: run node scripts/build/skill-courses.js',
  );
});

test('every offered course exists, can open, and its own title names the skill', async () => {
  const catalogue = await loadCatalogue('lite');
  const byId = new Map(catalogue.courses.map((c) => [String(c.id), c]));
  const wrong = [];
  for (const [skill, entry] of offered()) {
    const course = byId.get(String(entry.id));
    if (!course) { wrong.push(`${skill}: ${entry.id} is not in the catalogue`); continue; }
    if (!/^https?:\/\//i.test(String(entry.url || ''))) wrong.push(`${skill}: "${entry.url}" is not a link that opens`);
    if (String(course.url || '') !== String(entry.url || '')) wrong.push(`${skill}: the map's url is not the course's own url`);
    /* The title has to name the skill or the thing the skill stands for: the map is keyed by the
     * posting's word ("ML", "GCP") and the course's title carries the name ("Machine Learning",
     * "Google Cloud"), which is the same skill. */
    const key = match.normSkill(skill);
    const canon = match.canonicalSkill(key);
    if (!match.titleNamesSkill(course.title, key) && !match.titleNamesSkill(course.title, canon)) {
      wrong.push(`${skill}: offered "${course.title}", whose title does not name it`);
    }
  }
  assert.deepStrictEqual(wrong, [],
    'a course may only be offered for a skill when the course\'s own title names that skill');
  console.log(`[skill courses] ${offered().length} offered courses all name their skill`);
});

test('every offered course is taught in a language the student reads', async () => {
  const catalogue = await loadCatalogue('lite');
  const byId = new Map(catalogue.courses.map((c) => [String(c.id), c]));
  const unreadable = offered()
    .filter(([, entry]) => {
      const course = byId.get(String(entry.id));
      return course && !match.languageOffered(course);
    })
    .map(([skill, entry]) => `${skill}: ${entry.title} is in ${byId.get(String(entry.id)).language}`);
  assert.deepStrictEqual(unreadable, [],
    'a gap must not be answered with a course in a language the student cannot read; say the catalogue has none in theirs');
});

test('a "none" entry is a fact about the catalogue, not about the shipped pool', async () => {
  const catalogue = await loadCatalogue('lite');
  const refusedWithNoReason = Object.entries(shipped.skills)
    .filter(([, entry]) => entry.none && entry.refused === null)
    .map(([skill]) => skill);
  const covered = [];
  for (const skill of refusedWithNoReason) {
    const key = match.normSkill(skill);
    const named = catalogue.courses.find((c) => match.titleNamesSkill(c.title, key) && match.languageOffered(c));
    if (named) covered.push(`${skill}: the catalogue has "${named.title}"`);
  }
  assert.deepStrictEqual(covered, [],
    'the map says the catalogue has no course for a skill that a course\'s own title names');
});

test('a course in another language is refused, and the sentence says so', () => {
  /* A catalogue where the only course naming the skill is Spanish: the finder has to answer
   * "none in English or Arabic", not hand over the Spanish course. Built here rather than found
   * in the shipped data, because a rule that is only exercised by today's rows is a rule nobody
   * has tested. */
  const courses = [{
    id: 'c-1',
    rowId: 1,
    title: 'Curso de Kubernetes para principiantes',
    provider: 'Ejemplo',
    platform: 'Coursera',
    url: 'https://example.org/kubernetes',
    rating: 4.9,
    enrolled: 5000,
    skills: ['Kubernetes'],
    description: 'Aprende Kubernetes desde cero con ejemplos prácticos y despliegues reales.',
    language: 'spanish',
  }];
  const finder = match.createCourseFinder(courses);
  const found = finder.find('kubernetes');
  assert.strictEqual(found.course, null, 'a Spanish course is not an answer to an English-reading student\'s gap');
  assert.strictEqual(found.refused, 'language');
  assert.match(String(found.why), /spanish/i);

  const gaps = match.buildGaps(
    [{ posting: { skills: [{ key: 'kubernetes', display: 'Kubernetes' }], title: 't', company: 'c' }, basis: 'skills', score: 0.5, matched: [], missing: ['Kubernetes'] }],
    () => 1,
    finder,
    4,
  );
  assert.strictEqual(gaps[0].course, null);
  assert.match(gaps[0].note, /English or Arabic/);
  assert.match(gaps[0].note, /spanish/);
});

test('the browser carries the same answers, so the static page and the cards agree', () => {
  const index = JSON.parse(fs.readFileSync(INDEX_FILE, 'utf8'));
  assert.ok(index.courseMap, 'cv-index.json carries the full-catalogue answers as courseMap');
  const mismatched = Object.entries(shipped.skills)
    .filter(([skill, entry]) => {
      const shippedAnswer = index.courseMap[skill];
      if (!shippedAnswer) return true;
      if (entry.none) return !shippedAnswer.none;
      return String(shippedAnswer.id) !== String(entry.id);
    })
    .map(([skill]) => skill);
  assert.deepStrictEqual(mismatched, [],
    'the browser\'s answers and the recommended cards\' answers are the same map: run node scripts/build/build-cv-index.js');
});

test('the nearest-thing mappings this replaced stay dead', () => {
  const dead = {
    Docker: 'Unlock Multimodal Search',
    AWS: 'Cybersecurity Compliance Framework, Standards & Regulations',
    Excel: 'Advance Power BI DAX',
    'Embedded Systems': 'The Evolving Universe',
    FinTech: 'Secure, Repeatable Delivery with Terraform and Vault',
    'Data Science': 'Developing AI Policy',
    Hardware: 'The Evolving Universe',
  };
  const back = Object.entries(dead)
    .filter(([skill, title]) => {
      const entry = shipped.skills[skill];
      return entry && !entry.none && String(entry.title) === title;
    })
    .map(([skill, title]) => `${skill} -> ${title}`);
  assert.deepStrictEqual(back, [], 'a course that teaches something else is offered for a gap again');
});
