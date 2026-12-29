'use strict';
/**
 * The browser copy of the CV check has to answer exactly what the server answers.
 *
 * Two things can go wrong quietly and neither would fail a page check:
 *   1. the shipped index falls behind the catalogue, so the static page answers from
 *      last week's rows;
 *   2. the bundled engine falls behind backend/cv, so the two surfaces disagree.
 *
 * Both are checked here by rebuilding them and by running the bundle in a sandbox
 * against the same CV the server runs, then comparing the two answers field by field.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

process.env.DATABASE_MODE = 'lite';

const { build, INDEX_FILE, ENGINE_FILE } = require('../../scripts/build/build-cv-index');
const { loadCatalogue } = require('../../backend/cv/source');
const analyse = require('../../backend/cv/analyse');
const match = require('../../backend/cv/match');
const { SAMPLE_TEXT } = require('../../backend/cv/sample');

const read = (file) => fs.readFileSync(file, 'utf8');

/* The engine as the browser loads it: one script, one global. */
function loadEngine() {
  const sandbox = { window: {}, console };
  vm.createContext(sandbox);
  vm.runInContext(read(ENGINE_FILE), sandbox, { filename: 'cv-engine.js' });
  assert.ok(sandbox.window.CVEngine, 'cv-engine.js did not define window.CVEngine');
  return sandbox.window.CVEngine;
}

/* One build, two tests. scripts/build-cv-index's build() reads the catalogue and renders both the
 * index and the engine, and it costs nine seconds; the two tests below each asked for it, so this
 * file spent eighteen seconds building the same two strings twice. The promise is shared rather
 * than the result, so both tests still wait for the same build and neither sees a half-written one.
 * What each test compares is unchanged: the shipped index against fresh.index, the shipped engine
 * against fresh.engine. */
let freshBuild = null;
const buildOnce = () => (freshBuild || (freshBuild = build()));

test('the shipped index matches a fresh build of the catalogue', async () => {
  const fresh = await buildOnce();
  assert.strictEqual(
    read(INDEX_FILE),
    fresh.index,
    'frontend/data/cv-index.json is stale: run node scripts/build/build-cv-index.js',
  );
});

test('the bundled engine matches backend/cv/match.js and analyse.js', async () => {
  const fresh = await buildOnce();
  assert.strictEqual(
    read(ENGINE_FILE),
    fresh.engine,
    'frontend/js/cv-engine.js is stale: run node scripts/build/build-cv-index.js',
  );
});

test('the browser engine answers exactly what the server answers', async () => {
  const engine = loadEngine();
  const index = JSON.parse(read(INDEX_FILE));

  // The static page: the shipped index, built in the browser. The result is passed through
  // JSON because the sandbox has its own Array and Object prototypes, which deepStrictEqual
  // would otherwise compare against the server's.
  const browser = JSON.parse(JSON.stringify(engine.analyse.run({
    text: SAMPLE_TEXT,
    file: { name: 'sample.txt', kind: 'txt' },
    index: engine.analyse.buildIndex(index),
    mode: 'browser',
    readMs: 0,
    indexMs: 0,
    startedAt: Date.now(),
  })));

  // The server: the whole catalogue, read from the same source the route reads.
  const catalogue = await loadCatalogue('lite');
  const server = analyse.run({
    text: SAMPLE_TEXT,
    file: { name: 'sample.txt', kind: 'txt' },
    index: analyse.buildIndex(catalogue),
    mode: 'lite',
    readMs: 0,
    indexMs: 0,
    startedAt: Date.now(),
  });

  assert.deepStrictEqual(browser.skills, server.skills, 'the two surfaces found different skills');
  assert.deepStrictEqual(
    browser.matches.map((m) => [m.id, m.matchScore, m.reason, m.missingSkills]),
    server.matches.map((m) => [m.id, m.matchScore, m.reason, m.missingSkills]),
    'the two surfaces ranked or explained the postings differently',
  );
  assert.deepStrictEqual(
    browser.gaps.map((g) => [g.skill, g.course ? g.course.id : null, g.courseMatch]),
    server.gaps.map((g) => [g.skill, g.course ? g.course.id : null, g.courseMatch]),
    'the two surfaces offered different courses for the gaps',
  );
  /* And the same words when neither offers one. A course the rule declines is pruned from
   * the shipped index, so without the refusals travelling with it the static build said
   * "no course lists this skill or describes it" where the server said "the closest
   * mentions it, but its title is ..." - two answers to one question, one of them wrong. */
  assert.deepStrictEqual(
    browser.gaps.map((g) => g.note || null),
    server.gaps.map((g) => g.note || null),
    'the two surfaces explained an unclosed gap differently',
  );
  assert.deepStrictEqual(browser.catalogue, server.catalogue, 'the two surfaces report different catalogue totals');
  assert.strictEqual(browser.postingsWithSkills, server.postingsWithSkills);
  assert.strictEqual(browser.postingsWithoutSkills, server.postingsWithoutSkills);
});

test('the shipped index says how much of the catalogue it holds', async () => {
  const index = JSON.parse(read(INDEX_FILE));
  assert.ok(index.totals.courses > index.courses.length, 'the totals must describe the whole catalogue, not the shipped subset');
  assert.ok(index.courses.length > 0, 'the index shipped no courses, so no gap could ever get one');
  assert.ok(index.postings.length > 0, 'the index shipped no postings, so nothing could be matched');
  assert.ok(
    index.courses.length < index.totals.courses / 2,
    'the index kept most of the catalogue, so the prune is not doing its job',
  );
});

/* The score has to survive the question "why 56". These are the rules that make it
 * explainable, asserted against the same run the pages print. */
test('every shown posting asks for a real list, and the order is the number shown', async () => {
  const engine = loadEngine();
  const index = JSON.parse(read(INDEX_FILE));
  const result = JSON.parse(JSON.stringify(engine.analyse.run({
    text: SAMPLE_TEXT,
    file: { name: 'sample.txt', kind: 'txt' },
    index: engine.analyse.buildIndex(index),
    mode: 'browser',
    readMs: 0,
    indexMs: 0,
    startedAt: Date.now(),
  })));

  assert.ok(result.matches.length > 0, 'the sample CV matched nothing, so nothing below is tested');

  for (const m of result.matches) {
    const listed = m.matchedSkills.length + m.missingSkills.length;
    assert.strictEqual(m.scoredOn, 'skills', `${m.id} was scored on something other than its skill list`);
    assert.ok(listed >= 5, `${m.id} is shown with only ${listed} listed skills, which is a coincidence, not a match`);
    assert.ok(m.matchedSkills.length >= 2, `${m.id} is shown with ${m.matchedSkills.length} matched skill(s)`);
    assert.strictEqual(
      m.matchScore,
      Math.round((m.matchedSkills.length / listed) * 100),
      `${m.id} prints ${m.matchScore}% beside ${m.matchedSkills.length} of ${listed} skills, so the number is not the skills it is shown with`,
    );
  }

  // The order the rows arrive in is the order they were chosen in: the printed
  // percentages never rise down the list.
  const scores = result.matches.map((m) => m.matchScore);
  assert.deepStrictEqual(scores, [...scores].sort((a, b) => b - a), 'the rows are not in the order of the number printed on them');

  // The headline is the mean of the rows beside it, and it says what it is an average of.
  const mean = Math.round(scores.reduce((sum, v) => sum + v, 0) / scores.length);
  assert.strictEqual(result.atsScore, mean, 'atsScore is not the mean of the rows it sits above');
  assert.match(result.atsScoreBasis, /overlap/i, 'the basis sentence does not say the figure is an overlap rather than a mark');
});

test('a word that names who a course is for is not a skill', async () => {
  const engine = loadEngine();
  const index = JSON.parse(read(INDEX_FILE));
  const found = engine.match.findSkills('Probe Student\nAssociate\nPython, SQL', engine.analyse.buildIndex(index).vocab);
  const names = [...found.values()];
  assert.ok(!names.includes('Students'), 'the extractor read "Probe Student" as the skill Students');
  assert.ok(!names.includes('Associate'), 'the extractor read "Associate" as a skill');
  assert.ok(names.includes('Python') && names.includes('SQL'), 'the extractor stopped finding real skills');
});

/* The card says the report "reads the file in this browser and matches it against the
 * catalogue that ships with the site". That sentence was true, then stopped being true,
 * and nothing failed - no test, no guard, no error. It just quietly became a lie that
 * told a reader not to click a working link.
 *
 * This is the cheap half of a guard against the same rot: if the page loses the engine or
 * the index, or the copy goes back to saying the report needs the local stack, the build
 * fails. It cannot check that the claim is still the best description of the page - only
 * that the parts which make it true are still there. */
test('the sentence about the report still has the page that makes it true', () => {
  const ROOT = require('../paths').ROOT;
  const page = read(path.join(ROOT, 'frontend/pages/cv-match.html'));
  const card = read(path.join(ROOT, 'frontend/pages/student.html'));

  assert.match(page, /js\/cv-engine\.js/, 'cv-match.html no longer loads the engine that runs the check in the browser');
  assert.match(page, /js\/cv-match\.js/, 'cv-match.html no longer loads its own page script');
  assert.ok(fs.existsSync(INDEX_FILE), 'the shipped catalogue is gone, so the browser run cannot work');
  assert.ok(fs.existsSync(ENGINE_FILE), 'the bundled engine is gone, so the browser run cannot work');
  assert.match(card, /reads the file in this browser/, 'the card no longer says the file is read in the browser');
  assert.ok(!/runs on the local stack/.test(card), 'the card is telling readers the report needs the local stack again');
  /* The card answers for its own reading and for nothing else: the report page uploads the file
     itself whenever a server is behind it, so a claim here about what that page does with the
     file is a claim this card cannot make. */
  assert.ok(!/nothing is uploaded/.test(card), 'the card is claiming where the report page sends a file it does not own');
});

/* The one format a CV actually comes in.
 *
 * The reader that pulls text out of a PDF was already in the bundle, running in the browser
 * on the student page and the profile card. This page did not load it, so a visitor on the
 * deployed link was told a PDF needs npm start - the format every CV arrives in, refused on
 * the link that gets sent to people. This fails if the page drops the reader again, if the
 * page script stops calling it, or if the copy sends readers to the local stack for a PDF. */
test('the page a visitor lands on reads the formats a visitor has', () => {
  const ROOT = require('../paths').ROOT;
  const page = read(path.join(ROOT, 'frontend/pages/cv-match.html'));
  const script = read(path.join(ROOT, 'frontend/js/cv-match.js'));

  assert.match(page, /js\/cv-text\.js/, 'cv-match.html no longer loads the reader that reads a PDF in the browser');
  assert.match(script, /window\.hytCvText/, 'cv-match.js no longer calls the in-browser reader');
  assert.match(script, /function textFromFile/, 'cv-match.js lost the path that reads a dropped file in the tab');
  assert.ok(!/read on the server/.test(page), 'the page is offering the server as the only reader again');
  assert.ok(!/A PDF or DOCX is read by the server/.test(page), 'the page is telling readers a PDF needs the local stack again');
  assert.ok(!/needs the local run/.test(page), 'the page is sending readers to npm start for a CV they could drop here');
});

/* A CV the catalogue cannot read is an answer, and the page has to give that answer.
 * Before this, a CV with no known skill in it printed "0 Skills found" beside "2,254
 * Postings scored", and the empty match list said no posting came back "for these
 * skills" - blaming the postings for a CV that named no skill at all. An Arabic CV, or
 * one that describes its work in prose, lands in this state, so the words matter.
 *
 * This is a source guard and the cheap half of one: it fails when the branch is removed,
 * not when the copy is rewritten in words that still tell the truth. */
test('a CV that names no known skill is reported as that, not as postings scored', () => {
  const page = read(path.join(__dirname, '..', '..', 'frontend/js/cv-match.js'));
  assert.match(page, /foundSkills === 0/, 'the scoring line lost its branch for a run that found no skill');
  assert.match(page, /No skill from the catalog appears in the CV, so no posting could be compared with it/, 'the scoring line no longer says the run compared nothing');
  assert.match(page, /Postings with a skill list/, 'the summary calls the catalogue count "postings scored" again');
  assert.match(page, /No skill the catalog knows appears in this CV/, 'the empty match list no longer names the real cause');
  assert.match(page, /No posting could be compared with this CV/, 'the empty gap table still talks about postings that do not exist');
});

/* A job family is not a skill. The catalogue lists "Backend" and "Engineering" as course
 * skills, and before this rule a CV that said "software engineering" in a sentence came
 * back with Engineering as a skill it had. The test is "would a person write it under
 * Skills on a CV": React yes, Backend no. */
test('a job family is not a skill, and not a gap to close', async () => {
  const engine = loadEngine();
  const index = JSON.parse(read(INDEX_FILE));
  const vocab = engine.analyse.buildIndex(index).vocab;

  const found = [...engine.match.findSkills('Software Engineering\nBackend development\nReact, Python, SQL', vocab).values()]
    .map((name) => String(name).toLowerCase());
  for (const word of ['engineering', 'backend', 'development']) {
    assert.ok(!found.includes(word), `the extractor called "${word}" a skill`);
  }
  assert.ok(found.includes('react') && found.includes('python'), 'the extractor stopped finding real skills');

  const result = JSON.parse(JSON.stringify(engine.analyse.run({
    text: SAMPLE_TEXT,
    file: { name: 'sample.txt', kind: 'txt' },
    index: engine.analyse.buildIndex(index),
    mode: 'browser',
    readMs: 0,
    indexMs: 0,
    startedAt: Date.now(),
  })));
  const gapNames = result.gaps.map((g) => String(g.skill).toLowerCase());
  for (const word of ['engineering', 'backend', 'frontend', 'development', 'management', 'research', 'design', 'strategy']) {
    assert.ok(!gapNames.includes(word), `the gap table offered a course to close "${word}", which is a job family`);
  }
});

/* A course is offered for a gap only when the skill names a product or a named practice
 * and the course's own title is about it. Without the second half, a gap for "GitHub
 * Actions" was answered by a .NET deployment course that mentions the words once; without
 * the first, a gap for "Scripting" was answered by an Unreal Engine Blueprint course. Both
 * are on the record in the audit that led to this test. */
test('a course is offered only for a named skill its title is about', async () => {
  const engine = loadEngine();
  const index = JSON.parse(read(INDEX_FILE));
  const finder = engine.analyse.buildIndex(index).courseFinder;

  const named = finder.find('kubernetes');
  assert.ok(named.course, 'Kubernetes is a product with one meaning, and the catalogue has a CKA course');
  assert.match(String(named.course.title).toLowerCase(), /kubernetes/, 'the offered course is not about the skill it closes');

  for (const generic of ['scripting', 'automation', 'analytics', 'commissioning']) {
    const hit = finder.find(generic);
    assert.strictEqual(hit.course, null, `${generic} is a capability, and a course in one version of it is not a course in ${generic}`);
    if (hit.refused) {
      assert.strictEqual(hit.refused, 'generic', `${generic} was refused for the wrong reason`);
    }
  }

  /* The title half, on a catalogue built for the question rather than on today's rows.
   *
   * A course that mentions the skill once in its description, under a title about something
   * else, must be refused on its title: that is the .NET deployment course that used to be
   * offered for a GitHub Actions gap. A course whose own title names the skill may be offered,
   * and the catalogue really does hold one ("Automate R scripts with GitHub Actions"), so the
   * shipped answer is checked the other way round: whatever it offers must have the skill in
   * its own title. */
  const synthetic = [{
    id: 'c-dotnet', rowId: 1, title: 'Deploying .NET applications to the cloud', provider: 'Example',
    platform: 'Coursera', url: 'https://example.org/dotnet', rating: 4.9, enrolled: 100, skills: [],
    description: 'This course covers CI/CD for .NET services. It also shows how GitHub Actions can run your pipeline, and how to monitor the deployment afterwards.',
    language: 'English',
  }];
  const syntheticFinder = match.createCourseFinder(synthetic);
  const onlyMentioned = syntheticFinder.find('github actions');
  assert.strictEqual(onlyMentioned.course, null, 'a course that only mentions GitHub Actions was offered as if it were about it');
  assert.strictEqual(onlyMentioned.refused, 'title', 'it should be refused because its title is about something else');

  const catalogue = await loadCatalogue('lite');
  const offered = analyse.buildIndex(catalogue).courseFinder.find('github actions');
  if (offered.course) {
    assert.ok(match.titleNamesSkill(offered.course.title, 'github actions'),
      `a course offered for GitHub Actions must name it in its own title, and this one is "${offered.course.title}"`);
  }
});
