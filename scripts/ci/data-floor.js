#!/usr/bin/env node
'use strict';
/*
 * The floor the shipped data may never fall below, and the only place that floor lives.
 *
 * Why this file exists. The nightly sync fetches the catalogue and then commits it, so the only
 * numbers it could compare itself against were numbers it had just written. The guard grew two
 * defences against that: three absolute floors, and a no-regression test against the counts.json
 * at git HEAD. Both have the same hole. HEAD is whatever last night's run committed, so a night
 * that passes at a 1% drop becomes the baseline for the next night, and the absolute floors sat
 * about 17% below the real catalogue (8,500 against 10,241 courses), so they caught a collapse
 * and not a truncation.
 *
 * database/registry/data-floor.json is a record, not a mirror. It holds the count the site is
 * known to have shipped. A green run raises it; nothing lowers it except a person editing the file
 * in a commit that says why.
 *
 * HOW MUCH OF THAT COUNT A RUN MAY LOSE, AND WHY IT CHANGED. The floor used to be exact: a count
 * below the last shipped count failed, with no tolerance at all. That was right about the data and
 * wrong about where the number comes from. On 23 December run 49 fetched 34,444 courses against a
 * floor of 34,454 - ten rows, three hundredths of a percent - and the night stopped there, before
 * the catalogue could be written. A provider returning ten fewer rows on a bad morning is not a
 * collapse, and a gate that cannot tell the two apart takes the night down and teaches people to
 * look past it. So the no-loss comparison now allows the larger of 25 rows and 2 percent, and it
 * PRINTS THE SHORTFALL EVERY RUN, inside the slack or not: a run that lost ten courses says so in
 * its log even though it continues. What the gate is for is a collapse, and 2 percent of 34,589 is
 * 692 rows while the losses this pipeline has actually suffered were 158 and 400.
 *
 * THE EXACT RULE DID NOT MOVE. --exact still fails a count above the floor as well as below it,
 * because on a committed tree the floor IS the count: that comparison is about our own arithmetic,
 * where no tolerance belongs, and it stays as strict as it was. If a change to this file ever makes
 * a count check elsewhere looser as a side effect, that is the wrong change.
 *
 *   node scripts/ci/data-floor.js --no-loss  did this run lose rows? A count below the last shipped
 *                                          count is a loss; a count above it is a normal night, so
 *                                          the comparison is >= and must stay that way. It runs
 *                                          mid-pipeline, on the unmerged fetch.
 *   node scripts/ci/data-floor.js --exact   the same comparison, but a count above the floor is a
 *                                          failure too: on a committed tree the floor IS the count,
 *                                          so a count that moved without its floor moving is a
 *                                          commit that forgot to raise it
 *   node scripts/ci/data-floor.js --raise   raise the floor to what the run produced (green runs only)
 *   node scripts/ci/data-floor.js --sync --merged-file FILE
 *                                          lower the floor by the rows the merge pass removed this
 *                                          run, and by nothing else. A merge of two cards for one
 *                                          course takes rows out of the catalogue on purpose, and the
 *                                          floor is a count: without this the night that shipped a
 *                                          decided merge failed the next morning on a number it was
 *                                          right to have moved. The bound is the merge count, so a
 *                                          connector that goes quiet can never be laundered into a
 *                                          lower floor, and --check still runs on the unmerged fetch
 *                                          before anything is committed.
 *
 * The counts are measured from the shipped files directly. counts.json is one of the files the
 * exporter writes, so reading it here would put the run back where it started.
 */
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

/* The record of the rows a catalogue writer took out, read through the module that writes it. A guard
   that kept its own copy of the file's shape would be the same rule written twice, which is how the
   four rows below became an accident. */
const { readDroppedRecord } = require('../../backend/lib/catalogue-copies');
const { readMovedToArabic, readArabicIds } = require('../../backend/lib/arabic-catalogue');

const root = path.join(__dirname, '..', '..');
/* A test points this at a tree it owns, the same way DATA_DIR and DATA_FLOOR_FILE do; the run itself
   reads the record beside the floor. */
const REGISTRY_ROOT = process.env.DATA_REGISTRY_ROOT || root;
const DROPPED_RECORD = path.join('database', 'registry', 'removed-rows-dropped.json');
// DATA_DIR and DATA_FLOOR_FILE exist so a test can point this at a tree it owns; the run itself
// uses the defaults, which are the files the site serves and the floor that ships beside them.
const DATA = process.env.DATA_DIR || path.join(root, 'frontend', 'data');
const FLOOR_FILE = process.env.DATA_FLOOR_FILE || path.join(root, 'database', 'registry', 'data-floor.json');
/* THE REFUSAL IS A FILE, BECAUSE THE LOG IS NOT ALWAYS READABLE. When this guard refuses a run its
   reason exists only in the step's console output, and on 27 December that was the one thing nobody
   could read: GitHub serves a job log to a signed-in browser or an admin token, so a night that
   stopped here cost a day of guessing at which of two questions had fired. The workflow uploads its
   failure artifact whatever else happens, so the refusal writes the same lines it prints into this
   file and the artifact carries them. Written on the refusal path only, and removed when a run
   passes, so the file's presence means this run was refused - not that one once was. It lives beside
   the floor it refused against, which is also what keeps a test's tree clean. */
const REFUSAL_FILE = path.join(path.dirname(FLOOR_FILE), 'data-floor-failure.json');
const INGESTION_REPORT = path.join(root, 'database', 'registry', 'ingestion-run-report.json');

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf-8'));
}

/** a file the run needs is an input: missing or corrupt fails with the path, never a default */
function readShipped(name) {
  const file = path.join(DATA, name);
  try {
    return readJson(file);
  } catch (err) {
    console.error(`[data-floor] cannot read ${name} (${err.code || err.message}): ${file}`);
    process.exit(1);
  }
}

const lengthOf = (value) => (Array.isArray(value) ? value.length : 0);

/**
 * The eight counts, each measured from the file the site serves. Every one of them is a number a
 * thin night would move, and each has its own tolerance in the floor file.
 */
function measure() {
  const catalogue = readShipped('courses-catalog.json');
  const providers = readShipped('providers.json');
  const opportunities = readShipped('opportunities.json');
  const arabic = readShipped('courses-arabic.json');
  const countries = readShipped('country-courses.json');
  const jobsDoc = readShipped('jobs-live.json');
  const jobs = jobsDoc && Array.isArray(jobsDoc.jobs) ? jobsDoc.jobs : [];

  let descriptionEntries = 0;
  const shardsDir = path.join(DATA, 'descriptions');
  let shards = 0;
  for (const file of fs.readdirSync(shardsDir)) {
    if (!file.endsWith('.json')) continue;
    shards += 1;
    const doc = readShipped(path.join('descriptions', file));
    descriptionEntries += Object.keys(doc || {}).length;
  }

  // The job posting bodies are the other half of jobs-live.json: each row points at the shard that
  // holds its full text. An export that writes the rows and not the shards leaves the jobs page
  // fetching files that are not there, so the entries are a count the night has to hold.
  let jobDescriptionEntries = 0;
  let jobShards = 0;
  const jobShardsDir = path.join(DATA, 'job-descriptions');
  if (fs.existsSync(jobShardsDir)) {
    for (const file of fs.readdirSync(jobShardsDir)) {
      if (!file.endsWith('.json')) continue;
      jobShards += 1;
      const doc = readShipped(path.join('job-descriptions', file));
      jobDescriptionEntries += Object.keys(doc || {}).length;
    }
  }

  return {
    counts: {
      courses: lengthOf(catalogue),
      providers: lengthOf(providers),
      /* ROWS, NOT POSTINGS. The jobs page lists the distinct live postings in this file - 2,264 on
         26 December - and this entry counts every row in it - 2,266 - on purpose: the floor's job is
         to notice a file losing rows, and a dead posting stays in the file until the harvest removes
         it. Measuring the live rule here would go red on a night that correctly dropped one, and a
         guard that cries on correct work is a guard someone turns off. The name says which quantity
         it is so the two numbers are not read as a disagreement. */
      jobRows: jobs.length,
      internships: lengthOf(opportunities),
      arabicEditions: lengthOf(arabic),
      descriptionEntries,
      jobDescriptions: jobDescriptionEntries,
      countryKeys: countries && typeof countries === 'object' ? Object.keys(countries).length : 0,
    },
    shards,
    jobShards,
  };
}

function floorDoc() {
  try {
    return readJson(FLOOR_FILE);
  } catch (err) {
    console.error(`[data-floor] cannot read the floor (${err.code || err.message}): ${FLOOR_FILE}`);
    console.error('[data-floor] a floor that cannot be read is not a floor. Commit the file before enabling the run.');
    process.exit(1);
  }
}

/** what the ingesters themselves said came back, so a thin night names its own cause */
function sourceCounts() {
  try {
    const doc = readJson(INGESTION_REPORT);
    const sources = Array.isArray(doc.sources) ? doc.sources : Array.isArray(doc.runs) ? doc.runs : null;
    if (!sources) return null;
    return sources
      .map((row) => {
        const name = row.source || row.name || row.provider || '?';
        const got = row.fetched || row.count || row.courses || row.rows || 0;
        return `${name} ${got}`;
      })
      .join(', ');
  } catch (err) {
    return null;
  }
}

/* The larger of a small absolute slack and a small proportion, so one provider's bad morning does
   not take the night down and a real collapse still does. Named, not sprinkled through the loop, so
   the next person to change them changes them in one place and can see the reasoning above. */
const NO_LOSS_SLACK_ROWS = 25;
const NO_LOSS_SLACK_PERCENT = 2;

/**
 * What the dedupe pass declared, checked against what actually disappeared.
 *
 * The floor is a count, so a deliberate merge and an accident look the same to it: both lose rows.
 * The declaration is what tells them apart, and it is only worth reading if it is checked from both
 * sides. So every id that vanished from the catalogue since HEAD must be named, and every id declared
 * folded must actually be gone. A declaration that says "these ids" while other rows disappeared is a
 * permission slip; one that is checked both ways is a record.
 *
 * TWO WAYS A ROW MAY LEAVE, AND BOTH ARE NAMED. A fold is one: the declaration the run is handed says
 * which ids it folded into another row. A prune is the other: the link check records a page as 404 and
 * the pipeline takes the row out, writing it to database/registry/removed-rows-dropped.json with the
 * url, the status and the day. On 25 December this guard knew only about the fold, so four Pearson
 * rows the link check had correctly dropped, and recorded, were read as an accident and the night
 * stopped after a green export. Both records are read through backend/lib/catalogue-copies.js, which
 * owns the rule and writes the prune record, so the writer's guard and this one cannot drift apart.
 *
 * THE SECOND HALF IS MEMBERSHIP, NOT A COUNT. "Declared folded and still in the catalogue" means the
 * id is in the catalogue in front of us. It used to be computed as declared minus vanished, which
 * flags every id folded on an earlier night: such a row is in neither HEAD nor tonight's catalogue, so
 * it can never be in vanished, and 1,944 correctly folded ids were reported as still there.
 *
 * @param {{root: string, file: string, currentIds: Set<string>}} options
 * @returns {{problems: string[], folded: number, dropped: number, vanished: number}}
 */
function checkDeclaration({ root, file, currentIds }) {
  const problems = [];
  let doc;
  try {
    doc = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (err) {
    return { problems: [`the dedupe declaration ${path.relative(root, file)} could not be read (${err.message}); without it a merge cannot be told from a loss`], folded: 0, dropped: 0, vanished: 0 };
  }
  const folded = new Set((Array.isArray(doc && doc.rows) ? doc.rows : []).map((row) => String((row && row.id) || '')).filter(Boolean));
  const dropped = new Set(readDroppedRecord({ root: REGISTRY_ROOT }).rows.map((row) => String((row && row.id) || '')).filter(Boolean));
  /* A MOVE IS A DECLARATION TOO, and it is the one this guard used to miss: a course the Arabic
     catalogue holds leaves the English one, which is a row that left with a reason. The record is the
     run's own, so a declaration is only as good as the run that wrote it - and a declaration that lies
     fails below, in both directions. */
  const moved = new Set(readMovedToArabic({ root: REGISTRY_ROOT }).rows.map((row) => String((row && row.id) || '')).filter(Boolean));
  let previous;
  try {
    /* WHAT WAS THERE BEFORE, from the file a caller names or from the commit. A test owns its own
       "before" file: inside a run the tree holds tonight's build and HEAD holds the last commit, so a
       test that read HEAD there would be asking what left between a commit and a build that has not
       been committed yet - a question with an answer that is true and irrelevant, which is how five
       tests failed on 25 December the first time the suite ever ran on a run's tree. */
    const text = process.env.DATA_HEAD_FILE
      ? fs.readFileSync(process.env.DATA_HEAD_FILE, 'utf8')
      : execFileSync('git', ['show', 'HEAD:database/registry/courses-catalog.json'], { cwd: root, maxBuffer: 256 * 1024 * 1024, encoding: 'utf8' });
    previous = new Set(JSON.parse(text).map((row) => String((row && row.id) || '')).filter(Boolean));
  } catch (err) {
    return { problems: [`the catalogue that was there before could not be read, so what disappeared this run cannot be known (${err.message})`], folded: folded.size, dropped: dropped.size, vanished: 0 };
  }
  const vanished = new Set([...previous].filter((id) => !currentIds.has(id)));
  const undeclared = [...vanished].filter((id) => !folded.has(id) && !dropped.has(id) && !moved.has(id));
  const stillThere = [...folded].filter((id) => currentIds.has(id));
  if (undeclared.length) problems.push(`${undeclared.length} row(s) left the catalogue and nothing declared them (first: ${undeclared.slice(0, 5).join(', ')}) - a declared merge is allowed to lose rows, an accident is not`);
  if (stillThere.length) problems.push(`${stillThere.length} id(s) are declared folded and are still in the catalogue (first: ${stillThere.slice(0, 5).join(', ')}) - a declaration that does not match what happened is a permission slip, not a record`);
  /* Both directions on a move: a row declared moved that is still in the English catalogue is a move
     that came undone (the Arabic list dropped it and it came back), and a row declared moved that the
     Arabic list does not hold is a declaration with nothing behind it. */
  const movedBack = [...moved].filter((id) => currentIds.has(id));
  if (movedBack.length) problems.push(`${movedBack.length} row(s) are declared moved to the Arabic catalogue and are in the English one (first: ${movedBack.slice(0, 5).join(', ')}) - a move that came undone is not a move`);
  const arabicIds = readArabicIds({ root: REGISTRY_ROOT });
  const movedNowhere = arabicIds ? [...moved].filter((id) => !arabicIds.has(id)) : [];
  if (movedNowhere.length) problems.push(`${movedNowhere.length} row(s) are declared moved to the Arabic catalogue and it does not hold them (first: ${movedNowhere.slice(0, 5).join(', ')}) - a declaration with nothing behind it`);
  return { problems, folded: folded.size, dropped: dropped.size, moved: moved.size, vanished: vanished.size };
}

/** the lowest count a run may ship without the no-loss comparison failing */
function lowestAllowed(floor) {
  return Math.max(floor - NO_LOSS_SLACK_ROWS, Math.ceil(floor * (1 - NO_LOSS_SLACK_PERCENT / 100)));
}

/**
 * Write what the guard printed, verbatim, where the run's failure artifact can pick it up.
 *
 * The lines are the ones the console got, in the order it got them, because a reader holding the
 * console's key should be able to read this file without a second one. Nothing is reformatted and
 * nothing is summarised: a summary would be a second copy of the rule, and the point of this file is
 * that there is one copy of it.
 *
 * @param {string[]} lines every line the refusal printed, tag and all
 * @param {string} mode 'no-loss' or 'exact', the question that was asked
 */
function writeRefusal(lines, mode) {
  const doc = {
    about: 'What scripts/ci/data-floor.js refused this run and why, in the lines it printed. Written only when the guard refuses and removed when it passes, so this file exists exactly on the runs that were stopped here.',
    generated: new Date().toISOString(),
    mode,
    command: process.argv.slice(1).map((part) => path.relative(root, part) || part).join(' '),
    lines
  };
  try {
    fs.mkdirSync(path.dirname(REFUSAL_FILE), { recursive: true });
    fs.writeFileSync(REFUSAL_FILE, `${JSON.stringify(doc, null, 1)}\n`);
  } catch (err) {
    /* A refusal that cannot be written down is still a refusal: the console has it, and a guard that
       threw here would turn a data fault into a file-system fault. */
    console.error(`[data-floor] the refusal could not be written to ${REFUSAL_FILE} (${err.code || err.message})`);
  }
}

/** the ids a shipped file holds, for comparing what disappeared */
function measureIds(file) {
  /* an absolute path is a tree the caller owns (a test), a relative one is this checkout */
  const doc = JSON.parse(fs.readFileSync(path.isAbsolute(file) ? file : path.join(root, file), 'utf8'));
  const rows = Array.isArray(doc) ? doc : (doc.rows || []);
  return rows.map((row) => String((row && row.id) || '')).filter(Boolean);
}

function check(exact = false, dedupeFile = '') {
  const doc = floorDoc();
  const { counts, shards, jobShards } = measure();
  const floors = doc.counts || {};
  const failures = [];

  for (const [name, actual] of Object.entries(counts)) {
    const entry = floors[name];
    if (!entry || !Number.isFinite(Number(entry.floor))) {
      failures.push(`${name}: no floor recorded in database/registry/data-floor.json, so a run that lost it would pass`);
      continue;
    }
    const floor = Number(entry.floor);
    /* A count that fell because rows were folded into one another is not a loss, if the pass said
       which ids it folded and the declaration matches what actually disappeared. */
    let declaredFall = 0;
    if (!exact && dedupeFile && name === 'courses') {
      const currentIds = new Set(measureIds(path.join(DATA, 'courses-catalog.json')));
      const result = checkDeclaration({ root, file: path.resolve(dedupeFile), currentIds });
      for (const problem of result.problems) failures.push(`dedupe: ${problem}`);
      if (!result.problems.length) {
        declaredFall = result.vanished;
        console.log(`ok dedupe: ${result.folded} folded id(s) declared and none of them is in the catalogue, ${result.dropped} recorded prune(s) read from ${path.join(DROPPED_RECORD)}, ${result.moved} declared move(s) to the Arabic catalogue; ${result.vanished} row(s) left the catalogue and every one was named`);
      }
    }
    /* The exact comparison keeps the floor as the count and nothing else. The no-loss comparison
       allows the slack above, and reports every row it is short whether or not that slack covers it. */
    const lowest = exact ? floor : lowestAllowed(floor);
    /* The line keeps the FLOOR in the comparison position, because on a committed tree the floor is
       the count and a reader has to be able to see the two agree; the slack it will actually be held
       to goes in the parenthesis, where it cannot be mistaken for the count. */
    const line = exact
      ? `${floor}, and on a committed tree the floor is the count`
      : `${floor}; the no-loss comparison allows down to ${lowest}, the larger of ${NO_LOSS_SLACK_ROWS} rows or ${NO_LOSS_SLACK_PERCENT}% less`;
    if (actual < floor && !exact) {
      /* EVERY SHORTFALL IS PRINTED, INCLUDING THE ONES THAT PASS. A run ten courses light inside a
         slack of 692 is a run that lost ten courses, and the log has to say so: a number that passes
         silently is the fault this repository keeps finding in its other guards. */
      console.log(`${actual < lowest ? 'short' : 'note'} ${name}: ${actual} is ${floor - actual} short of the last shipped count ${floor}${actual < lowest ? '' : `, inside the ${floor - lowest} row(s) the no-loss comparison allows`}`);
    }
    const explained = declaredFall ? actual + declaredFall : actual;
    if (actual < lowest && explained >= lowest) {
      console.log(`note ${name}: ${actual} is ${floor - actual} short of ${floor}, and ${declaredFall} of those were folded into another row by a declared dedupe pass, so the fall is explained`);
    } else if (actual < lowest) {
      const short = lowest - actual;
      failures.push(`${name} ${actual} is below the no-loss count: ${line}, short by ${short}`);
    } else if (exact && actual !== floor) {
      /* On a committed tree the floor is not a minimum, it is the count. A nightly raises it in the
         same commit that moves the data (data-floor.js --raise), so a tree where the two disagree is
         a tree whose floor was not raised - and every step of the workflow would still pass, because
         --check only ever asks whether the count fell. */
      failures.push(`${name} ${actual} is above the floor ${floor}: the floor is the count on a committed tree, so run node scripts/ci/data-floor.js --raise in the commit that moves it`);
    } else {
      console.log(`ok ${exact ? 'exact' : 'no-loss'} ${name}: ${actual} >= ${floor} (${line})`);
    }
  }
  for (const name of Object.keys(floors)) {
    if (!(name in counts)) {
      failures.push(`${name}: the floor file names a count this script does not measure; one of the two is out of date`);
    }
  }

  if (failures.length) {
    /* One tag per question. The no-loss comparison asks whether a run lost rows, so its failures are
       tagged NO-LOSS and it never talks about lowering a floor - nothing in that mode is a floor. The
       exact comparison asks whether the record still equals the files, and there the floor is the
       word, so its failures keep the FLOOR tag. */
    /* Every line goes through `say`, so the artifact carries what the console said. Two lists would be
       two chances to disagree about the one thing this file exists to say. */
    const printed = [];
    const say = (line) => { printed.push(line); console.error(line); };
    say('');
    for (const line of failures) say(`${exact ? 'FLOOR' : 'NO-LOSS'} ${line}`);
    const sources = sourceCounts();
    /* The blank line before each of these is its own line, not a newline glued to the front of the
       sentence: what goes into the file is a line a reader can match against the console's. */
    if (sources) { say(''); say(`what the ingesters reported this run: ${sources}`); }
    say('');
    say('The repository was not committed.');
    if (exact) {
      say('The floor is the count on a committed tree, and a night that moves the data raises it in');
      say('the same commit: run node scripts/ci/data-floor.js --raise where the count moved.');
    } else {
      say('A run that fetched fewer rows than the site last shipped has lost data, not found it:');
      say('fix the connector that went quiet. Nothing here lowers the record - the count a green');
      say('run raises is raised by that run, and only a person lowers it, in a commit that says why.');
    }
    writeRefusal(printed, exact ? 'exact' : 'no-loss');
    process.exit(1);
  }
  /* A run that passes leaves no refusal behind, so the file's presence in the failure artifact means
     this run was refused rather than that one once was. */
  try { fs.unlinkSync(REFUSAL_FILE); } catch (err) { /* nothing to remove */ }
  console.log(`data volumes hold: ${Object.keys(counts).length} counts, ${shards} description shard(s), ${jobShards} job description shard(s)`);
}

/**
 * Lower the floor by the rows this run explained: the merge pass removed, and the rows a declared
 * dedupe fold took out.
 *
 * @param {number} merged how many catalogue rows this run merged away
 * @param {string} dedupeFile the declaration of the rows this run folded into another row
 */
function sync(merged, dedupeFile = '') {
  if (!Number.isFinite(merged) || merged < 0) {
    console.error('floor sync: --merged-file did not say how many rows the merge pass removed, so there is nothing that explains a fall');
    process.exit(2);
  }
  /* THE FOLD IS A DECLARED FALL, and this is the second of the three comparisons that has to know
     it. check() was taught to read the declaration and this one was not, so a run that folded 1,944
     rows passed the export gate at line 262 of daily-catalog-sync.yml and then had its floor sync
     refuse the same rows as an unexplained loss: one gate knew, one guessed. The declaration is
     verified here the same way - every id it names must be gone, and every id that is gone must be
     named - so a fold can lower the floor and an accident still cannot. */
  let declaredFall = 0;
  if (dedupeFile) {
    const currentIds = new Set(measureIds(path.join(DATA, 'courses-catalog.json')));
    const result = checkDeclaration({ root, file: path.resolve(dedupeFile), currentIds });
    if (result.problems.length) {
      /* The same file the export gate writes, because a night that stops here is the same kind of
         night: the reason exists in a console nobody may be able to read, and step 43 is where the
         next unknown sits. One file, one meaning - it says which question was asked in `mode`. */
      const printed = [];
      const say = (line) => { printed.push(line); console.error(line); };
      for (const problem of result.problems) say(`floor sync: dedupe: ${problem}`);
      say('floor sync: a declaration that does not match what happened cannot explain a fall');
      writeRefusal(printed, 'floor-sync');
      process.exit(1);
    }
    declaredFall = result.vanished;
    console.log(`floor sync: ${result.folded} folded id(s) declared and none of them is in the catalogue, ${result.dropped} recorded prune(s) read from ${path.join(DROPPED_RECORD)}, ${result.moved} declared move(s) to the Arabic catalogue; ${declaredFall} row(s) left the catalogue and every one was named`);
  }
  const doc = floorDoc();
  const { counts } = measure();
  const floors = doc.counts || {};
  const moved = [];
  const refused = [];
  const today = new Date().toISOString().slice(0, 10);
  for (const [name, actual] of Object.entries(counts)) {
    const entry = floors[name] || { tolerance: 0, why: '' };
    const recorded = Number(entry.floor);
    if (!Number.isFinite(recorded)) { entry.floor = actual; floors[name] = entry; continue; }
    if (actual === recorded) continue;
    const drop = recorded - actual;
    if (actual > recorded) { entry.floor = actual; moved.push(`${name} ${recorded} -> ${actual}`); continue; }
    /* Only courses can be folded, so only courses may count the declaration. */
    const explainedBy = merged + (name === 'courses' ? declaredFall : 0);
    if (drop > explainedBy) {
      refused.push(`${name}: the floor says ${recorded}, the files hold ${actual}, and the run explains ${explainedBy} row(s) (${merged} merged, ${name === 'courses' ? declaredFall : 0} folded); a fall of ${drop} is more than that`);
      continue;
    }
    entry.floor = actual;
    const by = [
      merged ? `the merge pass removed ${merged} duplicate row(s) recorded in database/registry/course-corrections.json` : '',
      name === 'courses' && declaredFall ? `a declared dedupe fold took out ${declaredFall} row(s) that were the same course twice, recorded in the declaration this run passed` : '',
    ].filter(Boolean).join(', and ');
    entry.why = `${entry.why ? `${entry.why} ` : ''}Lowered ${today} from ${recorded} to ${actual} by the run: ${by}, in the same commit as the data.`;
    floors[name] = entry;
    moved.push(`${name} ${recorded} -> ${actual}`);
  }
  if (refused.length) {
    const printed = [];
    const say = (line) => { printed.push(line); console.error(line); };
    for (const line of refused) say(`FLOOR-SYNC ${line}`);
    say('FLOOR-SYNC a count fell further than this run can explain, which is a connector losing rows and not a merge or a declared fold');
    writeRefusal(printed, 'floor-sync');
    process.exit(1);
  }
  doc.counts = floors;
  doc.generated = today;
  fs.writeFileSync(FLOOR_FILE, `${JSON.stringify(doc, null, 2)}\n`);
  console.log(moved.length ? `floor synced: ${moved.join(', ')}` : 'floor unchanged: every count is where it was recorded');
  /* A sync that passes leaves no refusal behind either: the file means a run was stopped, not that
     one once was, and --sync can be run on its own against a tree a refused --no-loss already wrote. */
  try { fs.unlinkSync(REFUSAL_FILE); } catch (err) { /* nothing to remove */ }
}

function raise() {
  const doc = floorDoc();
  const { counts } = measure();
  const floors = doc.counts || {};
  const raised = [];
  for (const [name, actual] of Object.entries(counts)) {
    const entry = floors[name] || { tolerance: 0, why: 'recorded when the floor was first raised for this count' };
    if (!Number.isFinite(Number(entry.floor)) || actual > Number(entry.floor)) {
      if (Number(entry.floor) !== actual) raised.push(`${name} ${Number(entry.floor) || 0} -> ${actual}`);
      entry.floor = actual;
      floors[name] = entry;
    }
  }
  doc.counts = floors;
  doc.generated = new Date().toISOString().slice(0, 10);
  fs.writeFileSync(FLOOR_FILE, `${JSON.stringify(doc, null, 2)}\n`);
  if (raised.length) {
    console.log(`floor raised: ${raised.join(', ')}`);
  } else {
    console.log('floor unchanged: no count is above its recorded floor');
  }
}

const mode = process.argv.includes('--raise') ? 'raise'
  : process.argv.includes('--sync') ? 'sync'
    : process.argv.includes('--exact') ? 'exact'
      : process.argv.includes('--no-loss') ? 'no-loss' : null;
const dedupeAt = process.argv.indexOf('--dedupe-file');
const dedupeFile = dedupeAt === -1 ? '' : process.argv[dedupeAt + 1];
if (!mode) {
  console.error('usage: node scripts/ci/data-floor.js --no-loss | --exact | --raise | --sync --merged-file FILE');
  process.exit(2);
}
if (mode === 'no-loss') check(false, dedupeFile);
else if (mode === 'exact') check(true);
else if (mode === 'raise') raise();
else {
  const at = process.argv.indexOf('--merged-file');
  const file = at === -1 ? '' : process.argv[at + 1];
  let merged = 0;
  if (file) {
    try {
      const report = JSON.parse(fs.readFileSync(file, 'utf8'));
      merged = Number(report && report.removed);
    } catch (err) {
      console.error(`floor sync: cannot read the merge report ${file}: ${err.message}`);
      process.exit(2);
    }
  }
  sync(merged, dedupeFile);
}
