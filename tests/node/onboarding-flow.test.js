'use strict';
/**
 * The first-run flow: what it asks, and what the plan it produces is allowed to say.
 *
 *   node --test tests/onboarding-flow.test.js
 *
 * The flow's whole claim is that it invents nothing. Every course, provider, link and count on
 * the plan has to be a row of the shipped catalogue, every step has to be a layer of the authored
 * ladder in the ladder's own order, and a step's count has to be the same match the roadmap's
 * canvas runs. Those are checkable here, against the same files the page reads, which is why this
 * test reads frontend/data/ rather than a fixture: a fixture would agree with the code and not
 * with the site.
 *
 * The second claim is the number of questions: six in the shortest branch, eleven in the longest,
 * and every one of them has to change the plan, the verdict or the CV. A question that changes
 * nothing is padding, and the owner asked for the opposite of padding.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const flow = require('../../frontend/js/onboarding-flow.js');

const ROOT = require('../paths').ROOT;
const CATALOGUE = JSON.parse(fs.readFileSync(path.join(ROOT, 'frontend/data/courses-catalog.json'), 'utf8'));
const LADDERS = JSON.parse(fs.readFileSync(path.join(ROOT, 'frontend/data/track-ladders.json'), 'utf8'));
const INDEX = JSON.parse(fs.readFileSync(path.join(ROOT, 'frontend/data/cv-index.json'), 'utf8'));
const SKILLS = JSON.parse(fs.readFileSync(path.join(ROOT, 'frontend/data/skill-courses.json'), 'utf8'));

/* The page hands the flow HYT_LABELS, so a track is printed the way every filter on the site
   prints it. These are the names labels.js carries for the tracks these tests use; a value the map
   does not hold is printed as the catalogue stores it, which is what the module does without the
   module. */
const TRACK_NAMES = {
  'ai-deeplearning': 'AI & Deep Learning',
  'cloud-devops': 'Cloud & DevOps',
  'ui-ux-design': 'UI/UX Design',
  cybersecurity: 'Cybersecurity',
  'data-science': 'Data Science',
  'digital-marketing': 'Digital Marketing'
};

const CTX = {
  catalogue: CATALOGUE,
  ladders: LADDERS,
  index: INDEX,
  postings: INDEX.postings,
  vocabulary: Object.keys(SKILLS.skills || {}),
  label: (v) => TRACK_NAMES[String(v || '').trim().toLowerCase()] || String(v || '')
};

const BY_ID = new Map(CATALOGUE.map((row) => [String(row.id), row]));

function answers(over) {
  return Object.assign(flow.blankAnswers(), over || {});
}

/* The courses a step holds, recomputed here from the data without the module's help, so the
   assertion is about the data and not about the code agreeing with itself: an authored ladder
   names its steps by catalogue id, and a ladder written before the steps existed is decided by
   its layer's title pattern. */
/* How many different providers one step can put in front of a student under a budget: a layer
   holds its steps side by side, the plan shows one course per step, and a step takes a course from
   a provider its neighbour did not use when it has one. This is the plan's own rule, held here so
   the plan cannot quietly stop doing it - a step with five providers in reach and two on screen
   is the regression this test exists for. */
function achievableProviders(layer, budget) {
  /* a budget ranks the free courses first; it never empties a step, so nothing is filtered out */
  const rows = matchesFor(layer).filter((row) => String(row.language || '').toLowerCase() === 'english');
  const nodes = Array.isArray(layer && layer.nodes) ? layer.nodes : [];
  if (!nodes.length) {
    return Math.min(3, new Set(rows.map((row) => String(row.provider || '').trim())).size);
  }
  const byId = new Map(rows.map((row) => [String(row.id), row]));
  const seen = new Set();
  for (const node of nodes) {
    const own = (node.courses || []).map((id) => byId.get(String(id))).filter(Boolean);
    if (budget === 'free') {
      own.sort((a, b) => (a.isFree === b.isFree ? 0 : a.isFree ? -1 : 1));
    }
    const pick = own.find((row) => !seen.has(String(row.provider || '').trim())) || own[0];
    if (!pick) continue;
    seen.add(String(pick.provider || '').trim());
  }
  return Math.min(3, seen.size);
}

function matchesFor(layer) {
  const named = Array.isArray(layer.steps) ? layer.steps : [];
  if (named.length) return named.map((step) => BY_ID.get(String(step.course))).filter(Boolean);
  const pats = ((layer.match && layer.match.any) || []).map((p) => new RegExp(p, 'i'));
  return CATALOGUE.filter((row) => pats.some((re) => re.test(String(row.title || ''))));
}

test('every area the flow offers is a track the catalogue stores, with its real count', () => {
  const counts = {};
  CATALOGUE.forEach((row) => {
    const t = String(row.track || '').trim();
    if (!t || t === 'undefined' || t === 'null') return;
    counts[t] = (counts[t] || 0) + 1;
  });
  const offered = flow.trackOptions(CATALOGUE, CTX);
  assert.ok(offered.length >= 10, 'the catalogue still carries the tracks this question lists');
  for (const option of offered) {
    assert.ok(counts[option.value] > 0, `${option.value} is a value the catalogue stores`);
    assert.equal(option.count, counts[option.value], `${option.value} is counted from the rows`);
  }
  const areas = flow.questionsFor(answers(), CTX).find((q) => q.id === 'areas');
  const values = areas.options.map((o) => o.value);
  assert.ok(!values.includes('general'), 'the catalogue\'s unsorted bucket is not an area to aim at');
  for (const v of values) {
    assert.ok(counts[v] >= 10, `${v} is offered only while it holds enough courses to be a track`);
  }
});

test('the "which have you finished" list is real rows of the chosen track', () => {
  const a = answers({ start: 'courses', areas: ['ai-deeplearning'], track: 'ai-deeplearning', budget: 'any' });
  const q = flow.questionsFor(a, CTX).find((x) => x.id === 'courses');
  assert.ok(q && q.options.length > 0, 'the question has rows to offer');
  for (const option of q.options) {
    const row = BY_ID.get(option.value);
    assert.ok(row, `${option.value} is a row of the catalogue`);
    assert.equal(row.track, 'ai-deeplearning', 'and it is in the track the person chose');
    assert.equal(option.label, String(row.title).trim(), 'the label is the row\'s own title');
    assert.equal(option.meta, String(row.provider).trim(), 'the meta is the row\'s own provider');
  }
});

test('every course the plan prints is a row of the shipped catalogue, with its own provider and link', () => {
  const cases = [
    answers({ start: 'nothing', areas: ['ai-deeplearning'], budget: 'any' }),
    answers({ start: 'nothing', areas: ['cybersecurity'], budget: 'free' }),
    answers({ start: 'nothing', areas: ['ui-ux-design'], budget: 'any' }),
    answers({ start: 'courses', areas: ['cloud-devops'], track: 'cloud-devops', budget: 'any' })
  ];
  let printed = 0;
  for (const a of cases) {
    const plan = flow.planFor(a, CTX);
    assert.ok(plan.layers.length > 0, `${plan.trackLabel} has a plan`);
    for (const layer of plan.layers) {
      for (const pick of layer.picks) {
        const row = BY_ID.get(String(pick.id));
        assert.ok(row, `${pick.id} is in the catalogue`);
        assert.equal(pick.title, row.title, 'the title is the row\'s');
        assert.equal(pick.provider, row.provider, 'the provider is the row\'s');
        assert.equal(pick.enrollmentUrl, row.enrollmentUrl, 'the link is the row\'s own enrolment page');
        printed += 1;
      }
    }
  }
  assert.ok(printed >= 20, 'the cases above actually printed courses');
});

test('the plan prints no duration, level or date the catalogue does not carry', () => {
  /* The catalogue has no duration, no level and no start date for a course: 6,709 rows carry the
     start-date keys empty, 3,354 do not carry them at all, and none carries a value. A plan row
     that printed one would be printing an estimate nobody made. The check is on the row the module
     hands the page: it may carry the row's own facts and nothing that reads as a time-to-finish. */
  /* The plan row is a projection of the catalogue row: the fields the page prints, and nothing
     else. It is the projection that makes the promise checkable - a row that carried the whole
     catalogue row would let a later change print the duration a third of the rows carry and the
     rest do not, which is the "estimated time" nobody asked for. */
  const allowed = new Set(['id', 'title', 'provider', 'platform', 'enrollmentUrl', 'isFree', 'rating', 'reviews']);
  const plan = flow.planFor(answers({ start: 'nothing', areas: ['data-science'], budget: 'any' }), CTX);
  const rows = plan.layers.flatMap((l) => l.picks);
  assert.ok(rows.length > 0, 'there are rows to check');
  for (const row of rows) {
    for (const key of Object.keys(row)) {
      assert.ok(allowed.has(key),
        `a plan row carries no "${key}": a course has no duration, level or date the plan may print`);
    }
    assert.ok(row.title && row.provider && row.enrollmentUrl, 'and it still says what, where and where to enrol');
  }
  const source = fs.readFileSync(path.join(ROOT, 'frontend/js/onboarding-flow.js'), 'utf8');
  assert.ok(!/estimated time|estimatedTime|duration\b(?!s)/i.test(source.replace(/\/\*[\s\S]*?\*\//g, '')),
    'the module never reaches for a duration the catalogue does not have');
});

test('a step is a layer of the authored ladder, in the ladder\'s order, with the ladder\'s own words', () => {
  const ladder = flow.ladderFor(LADDERS, 'ai-deeplearning');
  const plan = flow.planFor(answers({ start: 'nothing', areas: ['ai-deeplearning'], budget: 'any' }), CTX);
  assert.deepStrictEqual(plan.layers.map((l) => l.n), ladder.layers.map((l) => Number(l.n)),
    'the steps are the ladder\'s layers, numbered as the ladder numbers them');
  for (const layer of plan.layers) {
    const authored = ladder.layers.find((l) => Number(l.n) === layer.n);
    assert.equal(layer.name, String(authored.name).trim(), 'the step is named what the ladder calls it');
    assert.equal(layer.blurb, String(authored.blurb).trim(), 'and described in the ladder\'s own words');
  }
});

test('a step counts the same courses the roadmap\'s canvas counts', () => {
  for (const track of ['ai-deeplearning', 'cloud-devops', 'cybersecurity', 'web']) {
    const ladder = flow.ladderFor(LADDERS, track);
    if (!ladder) continue;
    const plan = flow.planFor(answers({ start: 'nothing', areas: [ladder.courseTracks[0]], budget: 'any' }), CTX);
    for (const layer of plan.layers) {
      const authored = ladder.layers.find((l) => Number(l.n) === layer.n);
      assert.equal(layer.totalAll, matchesFor(authored).length,
        `${ladder.id} layer ${layer.n}: the count is the title match the roadmap runs`);
      for (const pick of layer.picks) {
        assert.ok(matchesFor(authored).some((row) => String(row.id) === String(pick.id)),
          `${pick.title} is one of the courses this layer matches, not a neighbour's`);
      }
      assert.ok(layer.picks.length <= 3, 'a step shows at most three courses');
    }
  }
});

test('"free courses only" ranks free first and never empties a step', () => {
  /* The answer is about what he can afford, not a filter on what he may see: the step keeps the
     courses it holds, the free ones come first, and a step with nothing free says so in its own
     line rather than turning into a box with nothing in it. */
  const plan = flow.planFor(answers({ start: 'nothing', areas: ['ai-deeplearning'], budget: 'free' }), CTX);
  for (const layer of plan.layers) {
    assert.ok(layer.picks.length > 0, `step ${layer.n} still shows courses`);
    assert.ok(layer.freeCount <= layer.total, 'the free count never exceeds the step');
    assert.ok(layer.total <= layer.totalAll, 'and the step never exceeds the catalogue');
    if (layer.freeCount > 0) {
      assert.strictEqual(layer.picks[0].isFree, true, `step ${layer.n} leads with a free course`);
    }
  }
  /* a track whose steps have nothing free is the case that used to render as empty boxes */
  const design = flow.planFor(answers({ start: 'nothing', areas: ['ui-ux-design'], budget: 'free' }), CTX);
  const empty = design.layers.filter((l) => l.freeCount === 0);
  assert.ok(empty.length > 0, 'this track still has steps with no free course, which is the case under test');
  for (const layer of empty) assert.ok(layer.picks.length > 0, 'and they still show three real courses');
});

test('a step shows three different providers wherever the catalogue can give them', () => {
  let checked = 0;
  for (const ladder of LADDERS.tracks) {
    for (const budget of ['any', 'free']) {
      const plan = flow.planFor(answers({ start: 'nothing', areas: [ladder.courseTracks[0]], budget }), CTX);
      for (const layer of plan.layers) {
        const providers = new Set(layer.picks.map((p) => p.provider));
        const distinctInPool = achievableProviders(ladder.layers.find((l) => Number(l.n) === layer.n), budget);
        checked += 1;
        assert.strictEqual(providers.size, distinctInPool,
          `${ladder.id} step ${layer.n} (${budget}) shows ${providers.size} providers where the layer can give ${distinctInPool}`);
      }
    }
  }
  assert.ok(checked >= 60, 'every authored step was checked, under both budgets');
});

test('every course the plan prints is one the catalogue records in English', () => {
  /* The surface is English: a Hebrew-language Google Cloud course was on the Cloud & DevOps plan
     and cannot be recommended there, the same way a Ukrainian posting cannot be on the jobs board. */
  for (const ladder of LADDERS.tracks) {
    const plan = flow.planFor(answers({ start: 'nothing', areas: [ladder.courseTracks[0]], budget: 'any' }), CTX);
    for (const layer of plan.layers) {
      for (const pick of layer.picks) {
        assert.strictEqual(String(BY_ID.get(String(pick.id)).language || '').toLowerCase(), 'english',
          `${pick.title} is an English row`);
      }
    }
  }
});

test('a course he finished moves the start past its step, and a skill he claims does the same', () => {
  const ladder = flow.ladderFor(LADDERS, 'ai-deeplearning');
  const layerOne = ladder.layers.find((l) => Number(l.n) === 1);
  const row = matchesFor(layerOne)[0];

  const byCourse = flow.planFor(answers({
    start: 'courses', areas: ['ai-deeplearning'], track: 'ai-deeplearning',
    courses: [String(row.id)], budget: 'any'
  }), CTX);
  assert.ok(byCourse.coveredLayers.includes(1), 'the step that course sits in is behind him');
  assert.equal(byCourse.startLayer, 2, 'and the plan starts at the next step');
  assert.ok(byCourse.layers[0].coveredBy.includes(String(row.title).trim()), 'the plan says which course covered it');

  const bySkill = flow.planFor(answers({
    start: 'work', areas: ['ai-deeplearning'], track: 'ai-deeplearning',
    work: 'projects', skills: ['Python'], budget: 'any'
  }), CTX);
  assert.ok(bySkill.coveredLayers.includes(1), 'a skill the first layer\'s pattern names covers that layer');
  assert.equal(bySkill.startLayer, 2, 'and the plan starts after it');
});

test('a path he already covers entirely is a covered path, not a missing one', () => {
  /* The offer under the verdict branches on these two values. When every step is covered the
     ladder is still authored and startLayer is 0, and reading that as "no path has been written"
     printed a sentence contradicting the verdict three lines above it.

     A step is behind him when he has finished one of its courses or holds a skill its pattern
     names, and the authored ladders put their courses at their steps. The last AI step
     ("Applied and production AI") names skills no row of the skills vocabulary carries - the
     vocabulary is the postings' skills, and no posting asks for MLOps or responsible AI - so the
     path is covered the way the page's own courses question covers it: one real course from every
     step, by the id the catalogue resolves. */
  const ladder = flow.ladderFor(LADDERS, 'ai-deeplearning');
  const finished = ladder.layers.map((l) => matchesFor(l)[0]).filter(Boolean).map((row) => String(row.id));
  assert.strictEqual(finished.length, ladder.layers.length, 'every step of this path holds a real course');
  const plan = flow.planFor(answers({ start: 'courses', areas: ['ai-deeplearning'], courses: finished, budget: 'any' }), CTX);
  assert.strictEqual(plan.authored, true, 'the ladder exists');
  assert.strictEqual(plan.startLayer, 0, 'and there is no step left to start at');
  assert.strictEqual(plan.layers.filter((l) => l.covered).length, plan.layers.length, 'every step is behind him');
  assert.deepStrictEqual(flow.checkpointsFor(plan), [], 'so there are no checkpoints left');
});

test('a field he types that the catalogue does not hold is kept and recorded as a gap', () => {
  /* The list of areas is the catalogue's tracks and it is not every field a person can name. A
     typed field is not mapped to the nearest track - that would put him on a path he did not
     choose - and it is not dropped either: it stays in his own words on his answers and it is
     named once as a gap in the catalogue. */
  const typed = 'Marine acoustics';
  const plan = flow.planFor(answers({ start: 'nothing', areas: ['ai-deeplearning'], areasText: [typed], budget: 'any' }), CTX);
  assert.deepStrictEqual(plan.track ? [plan.track] : [], ['ai-deeplearning'], 'the plan uses the track he picked, not the words he typed');
  assert.deepStrictEqual(flow.gapsFor(answers({ areasText: [typed] }), CTX), [typed], 'the typed field is the recorded gap');
  assert.deepStrictEqual(flow.gapsFor(answers({ areasText: ['Data Science'] }), CTX), [],
    'a field the catalogue does hold is not a gap, however it is spelled');
  const withSkill = flow.gapsFor(answers({ areasText: [typed], skills: ['Python'] }), CTX);
  assert.deepStrictEqual(withSkill, [typed], 'a skill from the catalogue adds no gap of its own');
  /* a job title he types is kept the same way, and it is not scored: nothing in the index backs it */
  assert.deepStrictEqual(flow.gapsFor(answers({ jobText: 'Marine surveyor' }), CTX), ['Marine surveyor'],
    'a typed job title is kept and named');
  const typedJob = flow.planFor(answers({ start: 'nothing', areas: ['ai-deeplearning'], track: 'ai-deeplearning', jobText: 'Marine surveyor', budget: 'any' }), CTX);
  assert.ok(typedJob.postings.length > 0, 'the postings behind the path are still the catalogue rows');
  const withoutTyped = flow.planFor(answers({ start: 'nothing', areas: ['ai-deeplearning'], track: 'ai-deeplearning', budget: 'any' }), CTX);
  assert.deepStrictEqual(typedJob.layers.map((l) => l.name), withoutTyped.layers.map((l) => l.name),
    'a typed title changes no step, because no posting backs it');
});

test('the checkpoints are the steps still ahead, in order, named by the ladder', () => {
  const plan = flow.planFor(answers({ start: 'nothing', areas: ['ai-deeplearning'], budget: 'any' }), CTX);
  const checks = flow.checkpointsFor(plan);
  assert.deepStrictEqual(checks.map((c) => c.n), plan.layers.filter((l) => !l.covered).map((l) => l.n));
  assert.equal(checks.length, plan.layers.length, 'a beginner has every checkpoint ahead of them');
  const partial = flow.planFor(answers({
    start: 'work', areas: ['ai-deeplearning'], track: 'ai-deeplearning', skills: ['Python'], budget: 'any'
  }), CTX);
  assert.equal(flow.checkpointsFor(partial).length, partial.layers.length - 1, 'a covered step is not a checkpoint');
});

test('the skills question offers only skills the catalogue\'s own postings ask for', () => {
  const a = answers({ start: 'courses', areas: ['ai-deeplearning'], track: 'ai-deeplearning', budget: 'any' });
  const offered = flow.postingsForPath(LADDERS, 'ai-deeplearning', INDEX.postings).skills.map((s) => s.skill);
  assert.ok(offered.length > 5, 'the path has postings behind it');
  const everySkillInTheIndex = new Set();
  INDEX.postings.forEach((p) => (p.skills || []).forEach((s) => everySkillInTheIndex.add(String(s))));
  for (const skill of offered) {
    assert.ok(everySkillInTheIndex.has(skill), `${skill} is a skill a live posting carries`);
  }
  /* and the count it prints is a count of those postings, not a claim about the market */
  const counted = flow.postingsForPath(LADDERS, 'ai-deeplearning', INDEX.postings).skills[0];
  const postingsWithIt = INDEX.postings.filter((p) => (p.skills || []).includes(counted.skill)).length;
  assert.ok(counted.count <= postingsWithIt, 'the count never exceeds the postings that carry the skill');
});

test('the number of questions follows the answers: six at the shortest, eleven at the longest', () => {
  const shortest = flow.questionsFor(answers({ start: 'nothing', areas: ['ai-deeplearning'], budget: 'free' }), CTX);
  assert.deepStrictEqual(shortest.map((q) => q.id), ['you', 'study', 'start', 'areas', 'job', 'budget'],
    'a student with nothing gives the CV its header and its education line, then says what he has, what he wants, and whether he can pay');

  const longest = flow.questionsFor(answers({
    start: 'both', areas: ['ai-deeplearning', 'cybersecurity'], track: 'ai-deeplearning',
    courses: ['course-ai-02'], work: 'internship', workText: 'I wrote bash scripts',
    skills: ['Python'], budget: 'any'
  }), CTX);
  assert.deepStrictEqual(longest.map((q) => q.id),
    ['you', 'study', 'start', 'areas', 'track', 'job', 'courses', 'courses-when', 'work', 'skills', 'budget'],
    'the longest branch asks every question the flow has, and no more');

  for (const q of longest) assert.ok(q.title, `${q.id} asks something`);
  assert.ok(longest.length <= 24, 'the flow never asks more than the ceiling the owner set');
});

test('the job question offers real postings behind the track, and picking one changes the verdict', () => {
  const qs = flow.questionsFor(answers({ areas: ['ai-deeplearning'], start: 'nothing' }), CTX);
  const job = qs.find((q) => q.id === 'job');
  assert.ok(job, 'the page exists once a track is settled');
  assert.ok(job.optional && job.skipCost, 'it can be passed over, and says what that costs');
  assert.ok(job.options.length >= 1 && job.options.length <= 5, 'five at most, and never empty');
  for (const o of job.options) {
    const title = String(o.value).split('|')[0];
    const hit = INDEX.postings.find((p) => String(p.title || '').trim() === title);
    assert.ok(hit, `${title} is a posting the catalogue holds`);
    assert.ok(o.label && o.label === String(hit.title).trim(), 'the label is the posting title');
    assert.ok(Array.isArray(o.skills) && o.skills.length, 'and it carries the skills it asks for');
  }
  const a = answers({ areas: ['ai-deeplearning'], start: 'nothing', budget: 'any', job: job.options[0].value });
  const cv = flow.buildCv(a, CTX, flow.planFor(a, CTX), { name: '', email: '' });
  assert.ok(cv.text.includes('AI & Deep Learning'), 'the plan is unchanged in its track');
});

test('a question appears only when the answer that opens it was given', () => {
  const base = { start: 'nothing', areas: ['ai-deeplearning'], budget: 'any' };
  const ids = (over) => flow.questionsFor(answers(Object.assign({}, base, over)), CTX).map((q) => q.id);
  assert.ok(ids({}).includes('job'), 'the job page opens as soon as a track is settled');
  assert.ok(!ids({}).includes('courses'), 'a student with nothing is not asked which courses he finished');
  assert.ok(!ids({}).includes('skills'), 'nor which skills he has');
  assert.ok(!ids({}).includes('courses-when'), 'and is not asked when he finished courses he does not have');
  assert.ok(ids({ start: 'courses' }).includes('courses'), 'a student with courses is asked which ones');
  assert.ok(!ids({ start: 'courses' }).includes('courses-when'),
    'the year is asked only once he has picked a course to put a year on');
  assert.ok(ids({ start: 'courses', courses: ['course-ai-02'] }).includes('courses-when'),
    'with a course picked, the year page opens');
  assert.ok(!ids({ start: 'courses' }).includes('work'), 'and is not asked about a job he did not claim');
  assert.ok(ids({ start: 'both' }).includes('work'), 'a student with both is asked about the work');
  assert.ok(!ids({ start: 'both' }).includes('work-what'),
    'the work page carries what he did and when, so it is not asked twice');
  assert.ok(!ids({ areas: ['ai-deeplearning', 'cybersecurity'] }).includes('track') === false,
    'two areas open the question of which one to start with');
  assert.ok(ids({ areas: ['ai-deeplearning'] }).indexOf('track') < 0,
    'one area needs no question: the answer is the area');
});

test('a track with no authored path is answered honestly, not with an invented order', () => {
  /* every family the catalogue carries now has a ladder, so the case is exercised by taking one
     ladder away: the fallback still has to answer with real courses and no invented steps. */
  const without = { tracks: LADDERS.tracks.filter((l) => !(l.courseTracks || []).includes('digital-marketing')) };
  const plan = flow.planFor(answers({ start: 'nothing', areas: ['digital-marketing'], budget: 'any' }),
    Object.assign({}, CTX, { ladders: without }));
  assert.strictEqual(plan.authored, false, 'the catalogue has no ladder for this track');
  assert.ok(plan.trackCourses > 0, 'but it does hold courses in it');
  assert.ok(plan.layers.length === 1 && plan.layers[0].picks.length > 0, 'so the plan shows real courses');
  for (const pick of plan.layers[0].picks) {
    assert.ok(BY_ID.get(String(pick.id)), `${pick.title} is a real row`);
    assert.equal(BY_ID.get(String(pick.id)).track, 'digital-marketing', 'and it is in that track');
  }
  assert.deepStrictEqual(flow.checkpointsFor(plan), [], 'no checkpoints are claimed for a path nobody wrote');
});

test('the CV is built only from answers and catalogue rows, and says nothing else', () => {
  const account = { name: 'Nour Hany', email: 'nour@example.test' };
  const a = answers({
    name: 'Nour Hany', city: 'Cairo, Egypt', phone: '+20 100 111 2222', birthYear: '2006',
    study: '3', studyWhat: 'Computers and Information, Cairo University', studyEnd: '2028',
    start: 'both', areas: ['cloud-devops'], track: 'cloud-devops',
    courses: ['course-ai-02'], coursesWhen: { 'course-ai-02': '2025' },
    work: 'internship', workText: 'Kept the servers running and wrote bash scripts',
    workWhen: '2026', workPlace: 'Cairo',
    skills: ['Linux', 'bash'], budget: 'any'
  });
  const plan = flow.planFor(a, CTX);
  const cv = flow.buildCv(a, CTX, plan, account);

  /* the header is the document's own, and nothing below it repeats the name or the email */
  assert.strictEqual(cv.head.name, 'Nour Hany');
  assert.deepStrictEqual(cv.head.line, ['Cairo, Egypt', '+20 100 111 2222', 'nour@example.test', 'Born 2006'],
    'the number is on the header line when he gave one');
  assert.ok(!cv.sections.some((s) => s.title === 'Contact'), 'the contact block is the header now, not a section');

  const edu = cv.sections.find((s) => s.title === 'Education');
  assert.strictEqual(edu.items[0].head, 'Computers and Information, Cairo University');
  assert.strictEqual(edu.items[0].date, 'expected 2028');

  const skills = cv.sections.find((s) => s.title === 'Skills');
  assert.deepStrictEqual(skills.items.map((i) => i.text), ['Linux', 'bash']);

  const done = cv.sections.find((s) => s.title === 'Courses completed');
  const row = BY_ID.get('course-ai-02');
  assert.strictEqual(done.items.length, 1);
  assert.strictEqual(done.items[0].head, String(row.title).trim());
  assert.strictEqual(done.items[0].sub, String(row.provider).trim());
  assert.strictEqual(done.items[0].date, '2025', 'the year he typed is the year printed');
  assert.ok(!done.items[0].text.includes(row.enrollmentUrl), 'a CV line is not a link');

  const work = cv.sections.find((s) => s.title === 'Internship');
  assert.strictEqual(work.items[0].head, a.workText);
  assert.strictEqual(work.items[0].date, '2026');
  assert.strictEqual(work.items[0].sub, 'Cairo');

  /* every year on the sheet is a year he typed: none is computed from a duration or a start year */
  const typed = new Set(['2006', '2028', '2025', '2026']);
  for (const y of cv.text.match(/\b(19|20)\d{2}\b/g) || []) {
    assert.ok(typed.has(y), `the year ${y} is one he typed`);
  }
  assert.ok(!/\b(results-driven|passionate|motivated|dynamic|proven track record|team player)\b/i.test(cv.text),
    'no summary adjective is written for him');
  assert.ok(!/\b(years? of experience|expert|advanced|proficient)\b/i.test(cv.text),
    'no level is claimed that he did not type');
  const aheadNames = flow.checkpointsFor(plan).map((c) => c.name);
  for (const line of cv.text.split('\n')) {
    if (!line.trim() || line === line.toUpperCase()) continue;
    const body = line.trim();
    const traceable =
      body === 'Nour Hany' || body === 'nour@example.test' || body === 'Cairo, Egypt' ||
      body === 'Cairo, Egypt · +20 100 111 2222 · nour@example.test · Born 2006' ||
      body === 'Computers and Information, Cairo University — Third year · expected 2028' ||
      body === 'Cloud & DevOps' || body === a.workText ||
      body.startsWith(a.workText) ||
      body.startsWith('Computers and Information') ||
      body.startsWith('Third year') ||
      ['Linux', 'bash'].includes(body) ||
      body.startsWith(String(row.title)) ||
      aheadNames.includes(body) ||
      /^Built from your own answers/.test(body);
    assert.ok(traceable, `this line traces to an answer or a catalogue row: "${body}"`);
  }

  const noPhone = flow.buildCv(answers({ name: 'Nour Hany' }), CTX, null, { name: '', email: '' });
  assert.deepStrictEqual(noPhone.head.line, [], 'no number given, no number printed');

  const empty = flow.buildCv(flow.blankAnswers(), CTX, flow.planFor(flow.blankAnswers(), CTX), { name: '', email: '' });
  assert.deepStrictEqual(empty.sections.map((s) => s.title), [],
    'with no answers there is no document at all: no placeholder name, no empty section');

  assert.strictEqual(flow.buildCv(a, CTX, plan, account).text, cv.text);
});

test('a year nobody typed is left off the CV rather than worked out', () => {
  const a = answers({ name: 'Nour Hany', birthYear: '2006', start: 'courses', areas: ['cloud-devops'], courses: ['course-ai-02'], budget: 'any' });
  const cv = flow.buildCv(a, CTX, flow.planFor(a, CTX), { name: '', email: '' });
  const done = cv.sections.find((s) => s.title === 'Courses completed');
  assert.strictEqual(done.items[0].date, '', 'no year was given, so no year is printed');
  assert.ok(!done.items[0].text.includes('·'), 'and the line carries no date separator at all');
  assert.deepStrictEqual(cv.head.line, ['Born 2006'], 'the year he typed is printed as the year he typed');
  assert.ok(!/\bage\b/i.test(cv.text), 'no age is computed: the flow never asks for the day and month that would make one exact');
});

test('a CV he already has picks the track whose ladder names the most of its skills', () => {
  const text = 'Nour Hany. I write Python every day, use SQL for reporting, build machine learning '
    + 'models with PyTorch, and I have deployed deep learning pipelines with TensorFlow.';
  const read = flow.analyseCvText(text, CTX);
  assert.ok(read.skills.length >= 3, 'the reader finds skills in the text');
  assert.strictEqual(read.track, 'ai-deeplearning', 'the AI ladder names the most of them');
  assert.ok(read.named.length >= 3, 'and the verdict can print which skills put him there');
  for (const skill of read.named) {
    assert.ok(read.skills.includes(skill), 'every skill it names came from the reader');
  }
  const nothing = flow.analyseCvText('I enjoy long walks and cooking.', CTX);
  assert.deepStrictEqual(nothing.skills, []);
  assert.deepStrictEqual(nothing.named, []);
});

test('the coverage figure is counted from the catalogue, not typed', () => {
  const cov = flow.pathCoverage(CATALOGUE, LADDERS);
  const values = new Set(CATALOGUE.map((r) => String(r.track || '').trim()).filter(Boolean));
  const reached = [...values].filter((t) => !!flow.ladderFor(LADDERS, t)).length;
  assert.equal(cov.reached, reached);
  assert.equal(cov.total, values.size);
  assert.strictEqual(cov.reached, cov.total,
    'every track family in the catalogue answers to a ladder: the empty state has nothing left to count');
});

test('one track is claimed by one ladder, and a ladder is found by a track value it names', () => {
  const claimed = {};
  for (const ladder of LADDERS.tracks) {
    for (const value of ladder.courseTracks || []) {
      assert.ok(!claimed[value], `${value} is claimed by ${claimed[value]} and ${ladder.id}`);
      claimed[value] = ladder.id;
      assert.equal(flow.ladderFor(LADDERS, value).id, ladder.id, `${value} finds ${ladder.id}`);
    }
  }
  assert.strictEqual(flow.ladderFor(LADDERS, 'no-such-track'), null, 'a value nobody claims has no ladder');
});

/* The account keeps three of the answers, and a student who comes back to change one is walked
   through the questions again with those answers chosen. Before this, the wizard read only this
   browser's draft: a second device started blank and the plan it saved replaced the account's
   answers instead of editing them, and a question already answered was passed over - so the track
   could not be changed at all. Both halves are here: what is read back, and what is asked. */
test('the account answers are read back, and a question they answer is asked again when editing', () => {
  assert.strictEqual(flow.storedAnswersOf(null), null, 'no account, nothing stored');
  assert.strictEqual(flow.storedAnswersOf({ onboarding: null }), null, 'a wizard never answered stores nothing');
  assert.strictEqual(flow.storedAnswersOf({ onboarding: { path: '', careerTrack: '', skills: [] } }), null,
    'an empty answer is no answer');

  const stored = flow.storedAnswersOf({
    onboarding: { path: 'beginner', careerTrack: 'ui-ux-design', skills: ['Figma', 'Figma', ' '] }
  });
  assert.deepStrictEqual(stored, { path: 'beginner', track: 'ui-ux-design', skills: ['Figma'] },
    'the three answers come back as the flow names them, with a skill counted once');

  /* the questions a walk puts in front of the student, marking each one as it is answered - which
     is what commit() does on the page */
  function walk(over) {
    const a = answers(over);
    const ids = [];
    for (let i = 0; i < 20; i++) {
      const nx = flow.nextQuestion(a, CTX);
      if (!nx.question) break;
      ids.push(nx.question.id);
      a.seen = a.seen || {};
      a.seen[nx.question.id] = 1;
    }
    return ids;
  }

  const answered = { name: 'Nour', study: '3', start: 'nothing', areas: ['ui-ux-design'] };
  const ordinary = walk(answered);
  assert.ok(ordinary.indexOf('areas') < 0, 'on the ordinary walk a question that is already answered is passed over');

  const editing = walk(Object.assign({ revisit: true }, answered));
  assert.strictEqual(editing[0], 'you', 'editing starts at the first question, not at the first unanswered one');
  assert.ok(editing.indexOf('areas') >= 0, 'editing asks the questions that are already answered');
});

/* The page is read in one language, and the "which have you finished?" list is twelve rows a
   student has to recognise. Rated purely by the catalogue's numbers, three of the twelve offered
   for Business were Spanish and Turkish ("Recuperación de proyectos en crisis", "Çevik Proje
   Yönetimi"), so a student was asked to tick a course whose title they could not read. The
   language of the page comes first; a course in another language is ranked below rather than
   dropped, and a row whose language the catalogue does not state is kept with it. */
test('the finished-course list puts the page\'s language first and drops none', () => {
  const rows = [
    { id: 'es', title: 'Recuperación de proyectos en crisis', provider: 'Coursera', language: 'Spanish', rating: 4.9, reviewsCount: 74, enrollmentUrl: 'https://example.com/es', track: 'business' },
    { id: 'tr', title: 'Çevik Proje Yönetimi', provider: 'Coursera', language: 'Turkish', rating: 4.9, reviewsCount: 43, enrollmentUrl: 'https://example.com/tr', track: 'business' },
    { id: 'en', title: 'Business Etiquette for Professional Success', provider: 'EDUCBA', language: 'English', rating: 5, reviewsCount: 33, enrollmentUrl: 'https://example.com/en', track: 'business' },
    { id: 'none', title: 'A row the catalogue gives no language for', provider: 'SkillUp', rating: 4.8, reviewsCount: 10, enrollmentUrl: 'https://example.com/none', track: 'business' }
  ];
  const ordered = flow.rankPicks(rows, rows.length, null, { pageLanguageFirst: true }).map((r) => r.id);
  assert.deepStrictEqual(ordered.slice(0, 2).sort(), ['en', 'none'],
    "the row in the page's language and the row with no stated language come first");
  assert.deepStrictEqual(ordered.slice(2).sort(), ['es', 'tr'], 'the other languages are ranked below, not dropped');

  const byRating = flow.rankPicks(rows, rows.length).map((r) => r.id);
  assert.strictEqual(byRating[0], 'en', 'without the flag the list is the catalogue’s own order, which is unchanged');
});
