'use strict';
/**
 * The data pipeline, read from what the pipeline itself leaves behind.
 *
 * The admin console shows the nightly catalogue run: every stage in the order
 * .github/workflows/daily-catalog-sync.yml runs it, the file that performs each one, when it last
 * ran, what it produced, and what the record says about it. Nothing here is a number typed into a
 * page:
 *
 *   - the stage list is parsed from the workflow at read time, so a step added to the workflow
 *     appears in the console (as a step this console has no reader for, which is a truthful
 *     state) rather than being silently missing from a tidy list written by hand;
 *   - the command, the script path and the npm script each row names are read from the same
 *     workflow file and from package.json, and the row says whether the file is in this checkout;
 *   - the counts are read from the artefact that stage writes, and the row names that artefact;
 *   - a stage that leaves no record says so. It is never shown as a zero, and a check that has
 *     not been run here is never shown as a pass.
 *
 * Two of the stages are checks rather than writers (the floor check and the counts check). They
 * leave nothing behind, so the console runs them on demand against the files on this machine:
 * see runVerify() below. Their output is the evidence, not a badge this module invents.
 *
 * Pure: fs, path and child_process only. The route layers in both modes import it, and
 * scripts/ci/run-report.js writes its record into the report so the shipped copy of the console
 * has something real to show when no server is running.
 */
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

const ROOT = path.join(__dirname, '..', '..');
const WORKFLOW_FILE = '.github/workflows/daily-catalog-sync.yml';
const DATA_DIR = 'frontend/data';
const REGISTRY_DIR = 'database/registry';

/* ---------------------------------------------------------------- reading */

function readText(root, rel) {
  try {
    return fs.readFileSync(path.join(root, rel), 'utf8');
  } catch (err) {
    return null;
  }
}

function readJson(root, rel) {
  const text = readText(root, rel);
  if (text === null) return null;
  try {
    return JSON.parse(text);
  } catch (err) {
    return null;
  }
}

function isFile(root, rel) {
  try {
    return fs.statSync(path.join(root, rel)).isFile();
  } catch (err) {
    return false;
  }
}

function rowsOf(doc) {
  if (Array.isArray(doc)) return doc.length;
  if (doc && Array.isArray(doc.jobs)) return doc.jobs.length;
  if (doc && typeof doc === 'object') return Object.keys(doc).length;
  return null;
}

/** how big a shipped document is: its rows, or the keys of a map that is not a row list */
function sizeOf(doc) {
  if (Array.isArray(doc)) return { count: doc.length, kind: 'rows' };
  if (!doc || typeof doc !== 'object') return { count: null, kind: '' };
  for (const key of ['jobs', 'providers', 'records', 'items', 'data', 'courses']) {
    if (Array.isArray(doc[key])) return { count: doc[key].length, kind: 'rows' };
  }
  if (Number.isFinite(Number(doc.courses))) return { count: Number(doc.courses), kind: 'courses' };
  return { count: Object.keys(doc).length, kind: 'keys' };
}

function countInDir(root, rel) {
  try {
    const dir = path.join(root, rel);
    const files = fs.readdirSync(dir).filter((name) => name.endsWith('.json'));
    let entries = 0;
    for (const file of files) {
      const doc = readJson(root, `${rel}/${file}`);
      entries += doc && typeof doc === 'object' ? Object.keys(doc).length : 0;
    }
    return { files: files.length, entries };
  } catch (err) {
    return null;
  }
}

/* ---------------------------------------------------------------- the workflow */

const STEP_START = /^(\s*)- name:\s*(.+?)\s*$/;
const KEY_LINE = /^(\s*)([A-Za-z_][\w-]*):\s*(.*)$/;

/**
 * The steps of a workflow file, in the order they run.
 *
 * A step is a `- name:` line; everything indented under it belongs to it. A `run: |` block is the
 * indented lines under it. This is not a YAML parser and does not pretend to be one: it reads the
 * shape these workflow files are written in, and a step it cannot read still appears, with an
 * empty command, rather than being dropped.
 */
function parseWorkflow(text) {
  const lines = String(text || '').split('\n');
  const steps = [];
  let current = null;
  let blockIndent = -1;

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const start = STEP_START.exec(line);
    if (start) {
      current = { number: steps.length + 1, line: i + 1, name: start[2].trim(), uses: '', run: '', condition: '' };
      steps.push(current);
      blockIndent = -1;
      continue;
    }
    if (!current) continue;

    const keyed = KEY_LINE.exec(line);
    if (keyed && blockIndent < 0) {
      const indent = keyed[1].length;
      const key = keyed[2];
      const value = keyed[3].trim();
      if (key === 'uses') current.uses = value;
      else if (key === 'if') current.condition = value;
      else if (key === 'run') {
        if (/^[|>]/.test(value)) {
          blockIndent = indent;
          current.run = '';
        } else {
          current.run = value;
        }
      }
      continue;
    }

    if (blockIndent >= 0) {
      const indent = (/^\s*/.exec(line) || [''])[0].length;
      if (line.trim() === '' || indent > blockIndent) {
        current.run += (current.run ? '\n' : '') + line.trim();
        continue;
      }
      blockIndent = -1;
    }
  }
  return steps;
}

/** the first file the step's own command runs: a script path, or the file an npm script names */
function fileOfCommand(command, scripts) {
  const text = String(command || '');
  const direct = /(?:^|\s)((?:scripts|backend|database)\/[\w./-]+\.(?:js|mjs|cjs))(?!\w)/.exec(text);
  if (direct) return direct[1];
  const npm = /npm\s+(?:run\s+)?([\w:.-]+)/.exec(text);
  if (npm && scripts && scripts[npm[1]]) {
    const viaScript = /((?:scripts|backend|database)\/[\w./-]+\.(?:js|mjs|cjs))(?!\w)/.exec(String(scripts[npm[1]]));
    if (viaScript) return viaScript[1];
  }
  return '';
}

/* ---------------------------------------------------------------- what each stage is */

/**
 * One entry per step name in the workflow. `read` returns what the stage left behind; a step in
 * the workflow with no entry here is reported as a step this console has no reader for.
 */
const STAGES = {
  'Checkout Repository': {
    what: 'Checks the repository out at the commit the run started from, with full history, because the floor compares against git HEAD.',
    verdict: { state: 'none', note: 'a checkout leaves nothing behind in the tree' },
  },
  'Setup Node.js 20': {
    what: 'Installs the Node version the scripts are written for.',
    verdict: { state: 'none', note: 'a toolchain install leaves nothing behind in the tree' },
  },
  'Install Backend Dependencies': {
    what: 'npm ci for the backend: the MySQL, MongoDB and Express packages the migrate, the seed and the export load.',
    file: 'backend/package.json',
    verdict: { state: 'none', note: 'dependencies live in node_modules, which is not committed' },
  },
  'Install Dependencies': {
    what: 'npm ci for the root package: the scripts this run calls.',
    file: 'package.json',
    verdict: { state: 'none', note: 'dependencies live in node_modules, which is not committed' },
  },

  'Run Multi-Provider Ingestion Pipeline': {
    writes: [`${DATA_DIR}/courses-catalog.json`, `${REGISTRY_DIR}/ingestion-run.json`],
    what: 'Fetches the course catalogue from every platform connector and merges it into the catalogue the site ships.',
    read(root) {
      const stats = readJson(root, `${REGISTRY_DIR}/ingestion-run.json`);
      const catalogue = readJson(root, `${DATA_DIR}/courses-catalog.json`);
      if (!stats) {
        return {
          counts: [{ label: 'courses in the catalogue now', value: rowsOf(catalogue) }],
          countsFrom: `${DATA_DIR}/courses-catalog.json (the file it writes, not this run's counter)`,
          verdict: {
            state: 'none',
            note: `database/registry/ingestion-run.json is not in this checkout, so this stage's own counters are not here. The only record of it is the catalogue it wrote.`,
          },
        };
      }
      const sources = stats.sources || {};
      const names = Object.keys(sources);
      const failed = names.filter((name) => sources[name] && sources[name].error);
      const empty = names.filter((name) => sources[name] && !sources[name].error && !sources[name].accepted && (sources[name].fetched || 0) > 0);
      const counts = [];
      const groups = stats.groups || {};
      if (groups.courses) counts.push({ label: 'courses kept', value: groups.courses.kept });
      if (groups.opportunities) counts.push({ label: 'internships kept', value: groups.opportunities.keptAfterMerge });
      counts.push({ label: 'sources asked', value: names.length });
      return {
        counts,
        countsFrom: `${REGISTRY_DIR}/ingestion-run.json`,
        lastRanAt: stats.finishedAt || stats.startedAt || null,
        lastRanFrom: `${REGISTRY_DIR}/ingestion-run.json`,
        verdict: failed.length || empty.length
          ? { state: 'warn', note: [...failed.map((n) => `${n}: ${sources[n].error}`), ...empty.map((n) => `${n}: ${sources[n].fetched} returned, 0 kept`)].join('; ') }
          : { state: 'pass', note: `${names.length} source(s) answered and something was kept from each` },
      };
    },
  },

  'Refresh live jobs board': {
    writes: [`${DATA_DIR}/jobs-live.json`, `${DATA_DIR}/job-descriptions`],
    what: 'Asks every employer board in the registry for its postings and writes the jobs file and its description shards.',
    read(root) {
      const doc = readJson(root, `${DATA_DIR}/jobs-live.json`);
      const meta = (doc && doc.meta) || null;
      if (!doc) {
        return {
          counts: null,
          verdict: { state: 'none', note: `frontend/data/jobs-live.json is not in this checkout, so there is no record of this stage here.` },
        };
      }
      const boards = (meta && Array.isArray(meta.boards)) ? meta.boards : [];
      const failed = boards.filter((b) => b.outcome && b.outcome !== 'ok');
      const empty = boards.filter((b) => !b.returned);
      const counts = [
        { label: 'postings shipped', value: meta ? meta.rows_shipped : rowsOf(doc) },
        { label: 'boards asked', value: boards.length || null },
        { label: 'postings the boards returned', value: meta ? meta.postings_the_boards_returned_this_run : null },
        { label: 'left out by the per-board cap', value: meta ? meta.rows_left_out_by_the_board_cap : null },
      ].filter((row) => row.value !== null && row.value !== undefined);
      return {
        counts,
        countsFrom: `${DATA_DIR}/jobs-live.json (meta block)`,
        lastRanAt: (meta && meta.generated) || null,
        lastRanFrom: `${DATA_DIR}/jobs-live.json meta.generated (a date, not a clock time)`,
        verdict: boards.length
          ? (failed.length || empty.length
            ? { state: 'warn', note: [...failed.map((b) => `${b.company} (${b.source}): ${b.outcome}`), ...empty.map((b) => `${b.company} (${b.source}): 0 postings`)].slice(0, 6).join('; ') }
            : { state: 'pass', note: `${boards.length} board(s) answered and every one returned postings` })
          : { state: 'none', note: 'the file carries no per-board block, so nothing here says how the boards answered' },
      };
    },
  },

  'Fetch provider catalogues': {
    writes: [`${DATA_DIR}/providers.json`, `${DATA_DIR}/provider-courses.json`],
    what: 'Runs one module per provider (MIT OpenCourseWare is the enabled one) and writes one line per provider with what it fetched and what it dropped.',
    read(root) {
      const report = readJson(root, `${REGISTRY_DIR}/ingestion-run-report.json`);
      if (!report) {
        return {
          counts: null,
          verdict: { state: 'none', note: `database/registry/ingestion-run-report.json is not in this checkout, so there is no record of this stage here.` },
        };
      }
      const providers = Array.isArray(report.providers) ? report.providers : [];
      const bad = providers.filter((p) => p.status && p.status !== 'ok');
      const fetched = providers.reduce((sum, p) => sum + (p.fetched || 0), 0);
      const accepted = providers.reduce((sum, p) => sum + (p.accepted || 0), 0);
      const rejected = providers.reduce((sum, p) => sum + (p.rejected || 0), 0);
      const catalogue = report.catalogue || null;
      return {
        counts: [
          { label: 'providers asked', value: providers.length },
          { label: 'records fetched', value: fetched },
          { label: 'records accepted', value: accepted },
          { label: 'records rejected', value: rejected },
          { label: 'catalogue rows after the run', value: catalogue ? catalogue.after : null },
        ].filter((row) => row.value !== null && row.value !== undefined),
        countsFrom: `${REGISTRY_DIR}/ingestion-run-report.json`,
        lastRanAt: report.generatedAt || null,
        lastRanFrom: `${REGISTRY_DIR}/ingestion-run-report.json`,
        verdict: bad.length
          ? { state: 'fail', note: bad.map((p) => `${p.provider}: ${p.status}`).join('; ') }
          : { state: 'pass', note: `${providers.length} provider module(s) reported ok` },
      };
    },
  },

  'Copy the fetched tree aside for the comparison': {
    what: 'Copies frontend/data to /tmp/fetched after the fetch and before the seed, so the comparison later reads what the fetch wrote rather than a projection of it.',
    verdict: { state: 'none', note: 'it writes to /tmp, which the run does not keep; there is nothing in the tree to read' },
  },

  'Stop if the fetch fell below the floor': {
    what: 'Compares every shipped count against the floor recorded in database/registry/data-floor.json, and stops the run before anything is committed when one is short.',
    read(root) {
      const floor = readJson(root, `${REGISTRY_DIR}/data-floor.json`);
      const counts = floor && floor.counts ? Object.keys(floor.counts) : [];
      return {
        counts: [
          { label: 'counts with a recorded floor', value: counts.length },
        ].filter((row) => row.value),
        countsFrom: `${REGISTRY_DIR}/data-floor.json (the record this stage reads and a green run raises)`,
        verdict: {
          state: 'none',
          note: `this stage writes nothing: it prints what it measured and exits. The floor file was last raised ${(floor && floor.generated) || 'on a date it does not record'}. Press Verify now to run the check here.`,
        },
      };
    },
  },

  'Build the schema': {
    what: 'Applies the migrations to MySQL: the tables the seed writes and the export reads.',
    file: 'backend/db/migrate.js',
    read(root) {
      const dir = 'database/migrations';
      let files = null;
      try {
        files = fs.readdirSync(path.join(root, dir)).filter((name) => /\.sql$/.test(name)).length;
      } catch (err) {
        files = null;
      }
      return {
        counts: files ? [{ label: 'migration files in the repository', value: files }] : null,
        countsFrom: files ? `${dir}/ (the migrations, not the schema they leave)` : null,
        verdict: { state: 'none', note: 'the schema it leaves lives in MySQL; the repository keeps the migrations, not the result' },
      };
    },
  },

  'Seed the database from what the fetch wrote': {
    what: 'Reads the registry documents and the shipped files and writes the rows the export then projects back out.',
    file: 'backend/seed/seed.js',
    read(root) {
      const counts = readJson(root, `${DATA_DIR}/counts.json`);
      if (!counts) {
        return { counts: null, verdict: { state: 'none', note: 'frontend/data/counts.json is not in this checkout, so the inputs this stage reads cannot be counted here.' } };
      }
      const jobsFile = readJson(root, `${DATA_DIR}/jobs-live.json`);
      /* Two numbers, each named for what it counts. counts.json's `courses` is the catalogue plus the
         hand-added rows the pages draw beside it, so a label calling that total "courses it reads"
         claimed the seed read 33,102 course rows when 32,645 of them are the catalogue and 457 are
         postings in manual-postings.json. The database says 32,645 courses, and this row is read by
         an administrator checking exactly that. */
      return {
        counts: [
          { label: 'catalogue rows it reads', value: counts.catalogueCourses !== undefined ? counts.catalogueCourses : counts.courses },
          { label: 'hand-added rows the pages draw beside the catalogue', value: counts.drawableHandAddedCourses !== undefined ? counts.drawableHandAddedCourses : counts.handAddedCourses },
          { label: 'providers it reads', value: counts.providers },
          { label: 'internships it reads', value: counts.internships },
          { label: 'job rows in the file it reads', value: jobsFile ? rowsOf(jobsFile) : null },
          { label: 'live postings after de-duplication', value: counts.jobs },
        ].filter((row) => row.value !== null && row.value !== undefined),
        countsFrom: `${DATA_DIR}/counts.json and ${DATA_DIR}/jobs-live.json (the rows the seed reads; the tables it writes are in MySQL)`,
        verdict: { state: 'none', note: 'it writes rows into MySQL, and nothing in the repository records how many' },
      };
    },
  },

  'Export the projection from the database': {
    writes: [DATA_DIR],
    what: 'Builds every shipped data file from the database and writes it, so the site serves what the database holds.',
    file: 'scripts/export/frontend-data.js',
    read(root) {
      const counts = readJson(root, `${DATA_DIR}/counts.json`);
      if (!counts) {
        return { counts: null, verdict: { state: 'none', note: 'frontend/data/counts.json is not in this checkout, so the files this stage writes cannot be counted here.' } };
      }
      const jobsFile = readJson(root, `${DATA_DIR}/jobs-live.json`);
      /* WHAT IT WROTE FIRST, THEN WHAT THE FILES HOLD. The export writes 32,645 course rows to
         courses-catalog.json and 2,266 job rows to jobs-live.json - those are the numbers the tables
         hold, and they are what "written" has to mean. counts.json's `courses` (33,102) is the
         catalogue plus 457 hand-added rows the pages draw beside it, and its `jobs` (2,264) is the
         live postings left after de-duplication; both are true and neither is what this stage wrote,
         so each is printed under a name that says which it is. A single figure labelled "courses
         written" told an administrator 33,102 rows were in a file holding 32,645. */
      return {
        counts: [
          { label: 'courses written to the catalogue', value: counts.catalogueCourses !== undefined ? counts.catalogueCourses : counts.courses },
          { label: 'hand-added course rows drawn beside it', value: counts.drawableHandAddedCourses !== undefined ? counts.drawableHandAddedCourses : counts.handAddedCourses },
          { label: 'courses in the catalogue with those added', value: counts.drawableCourses !== undefined ? counts.drawableCourses : (counts.handAddedCourses ? counts.courses : null) },
          { label: 'providers written', value: counts.providers },
          { label: 'internships written', value: counts.internships },
          { label: 'jobs written', value: jobsFile ? rowsOf(jobsFile) : null },
          { label: 'live postings after de-duplication', value: counts.jobs },
          { label: 'data dated', value: counts.generated || null },
          { label: 'jobs dated', value: counts.jobsGenerated || null },
        ].filter((row) => row.value !== null && row.value !== undefined && row.value !== ''),
        countsFrom: `${DATA_DIR}/counts.json and ${DATA_DIR}/jobs-live.json (written by this stage from the database)`,
        verdict: {
          state: 'none',
          note: 'the export prints its own result and keeps no verdict, and counts.json records the date of the data it counted rather than the time the export ran. The counts above are the files it wrote, beside the totals those files add up to once hand-added rows and de-duplication are counted.',
        },
      };
    },
  },

  'The fetch and the database must agree': {
    what: 'Compares the tree the fetch wrote with the projection the export wrote, keyed on the link the harvest merges on, and fails the run when a row exists on one side only.',
    file: 'scripts/ci/data-diff.js',
    read(root) {
      const shipped = readJson(root, `${DATA_DIR}/courses-catalog.json`);
      const fetched = readJson(root, `${REGISTRY_DIR}/courses-catalog.json`);
      return {
        counts: [
          { label: 'rows in the shipped catalogue', value: rowsOf(shipped) },
          { label: 'rows in the harvest copy', value: rowsOf(fetched) },
        ].filter((row) => row.value !== null && row.value !== undefined),
        countsFrom: `${DATA_DIR}/courses-catalog.json and ${REGISTRY_DIR}/courses-catalog.json (the two sides it compares)`,
        verdict: { state: 'none', note: 'it prints the comparison and writes no file; the numbers above are the two sides as they stand now' },
      };
    },
  },

  'The shipped data must match the database': {
    what: 'Runs the export again in check mode: every shipped file must be what the database would produce, or the run stops.',
    file: 'scripts/export/frontend-data.js',
    verdict: { state: 'none', note: 'it compares and exits; it writes no file of its own' },
  },

  'Rebuild the provider connectors and the coverage totals they carry': {
    what: 'Rewrites frontend/data/provider-connectors.json and the CSV beside it from the provider registry, the connector modules and the ATS board list, and with them the two totals provider-coverage.json states about itself.',
    file: 'scripts/admin/build-provider-connectors.js',
    writes: [`${DATA_DIR}/provider-connectors.json`, `${DATA_DIR}/provider-coverage.json`],
    verdict: { state: 'none', note: 'it writes the inventory and the totals, and prints the four connector counts it found' },
  },
  /* THE KEY IS THE WORKFLOW'S STEP NAME, and these two were not.
     STAGES is looked up by step name (describeStage: STAGES[step.name]), so an entry keyed to a
     name the workflow does not carry is a stage this console can never describe - documentation
     that reads as coverage. 'Write the data run report' and 'Raise the floor to what this run
     shipped' matched no step; the workflow calls them 'Write this run's record' (ci.yml's
     run-report.js --check only checks) and 'Move the floor to what this run shipped'. They are
     keyed to the names the runs actually print now, and a test asserts every key matches a step. */
  "Write this run's record": {
    writes: [`${DATA_DIR}/run-report.json`, `${REGISTRY_DIR}/run-report.json`, 'docs/project/DATA_RUN_REPORT.md'],
    what: 'Writes docs/project/DATA_RUN_REPORT.md and the snapshot the next run diffs against: per group how many rows, what is empty, what repeats, what is dead, and the nine checks.',
    file: 'scripts/ci/run-report.js',
    read(root) {
      const report = readJson(root, `${DATA_DIR}/run-report.json`);
      if (!report) {
        return { counts: null, verdict: { state: 'none', note: 'frontend/data/run-report.json is not in this checkout, so there is no record of this stage here.' } };
      }
      const groups = report.groups || {};
      const checks = Array.isArray(report.checks) ? report.checks : [];
      const tally = checks.reduce((acc, c) => { acc[c.state] = (acc[c.state] || 0) + 1; return acc; }, {});
      /* The report is a snapshot: it counted the catalogue as it stood when it ran. Saying how far
         behind the data it is now is the one thing a reader needs before trusting a number on it. */
      const catalogue = readJson(root, `${DATA_DIR}/courses-catalog.json`);
      const counted = groups.courses ? groups.courses.count : null;
      const now = rowsOf(catalogue);
      const behind = counted !== null && now !== null && now !== counted
        ? ` It counted ${counted.toLocaleString('en-US')} courses and the catalogue holds ${now.toLocaleString('en-US')} now, so the report is older than the data it describes.`
        : '';
      return {
        counts: [
          { label: 'courses in the report', value: groups.courses ? groups.courses.count : null },
          { label: 'internships in the report', value: groups.internships ? groups.internships.count : null },
          { label: 'jobs in the report', value: groups.jobs ? groups.jobs.count : null },
          { label: 'checks PASS', value: tally.PASS || 0 },
          { label: 'checks WARN', value: tally.WARN || 0 },
          { label: 'checks FAIL', value: tally.FAIL || 0 },
        ].filter((row) => row.value !== null && row.value !== undefined),
        countsFrom: `${DATA_DIR}/run-report.json`,
        lastRanAt: report.generatedAt || null,
        lastRanFrom: `${DATA_DIR}/run-report.json`,
        verdict: tally.FAIL
          ? { state: 'fail', note: `${tally.FAIL} of the report's own checks FAIL; section 6 of docs/project/DATA_RUN_REPORT.md says which.${behind}` }
          : (tally.WARN
            ? { state: 'warn', note: `${tally.PASS || 0} PASS, ${tally.WARN} WARN, no FAIL: the data is honest but thinner than the page suggests.${behind}` }
            : { state: 'pass', note: `${tally.PASS || 0} PASS, no WARN and no FAIL.${behind}` }),
      };
    },
  },

  'Verify data counts before committing': {
    what: 'Fails the run when the numbers the site prints disagree with the files it serves, when a file that ships in two places has drifted, or when the catalogue copies disagree.',
    file: 'scripts/ci/verify-data-counts.js',
    verdict: { state: 'none', note: 'it compares and exits; it writes no file of its own. Press Verify now to run it here.' },
  },

  'Move the floor to what this run shipped': {
    writes: [`${REGISTRY_DIR}/data-floor.json`],
    what: 'Moves the recorded floor up to what the green run shipped, in the same commit as the data it describes.',
    file: 'scripts/ci/data-floor.js',
    read(root) {
      const floor = readJson(root, `${REGISTRY_DIR}/data-floor.json`);
      const counts = floor && floor.counts ? floor.counts : {};
      const names = Object.keys(counts);
      const lowest = names
        .map((name) => ({ name, floor: Number(counts[name] && counts[name].floor) }))
        .filter((row) => Number.isFinite(row.floor));
      return {
        counts: [
          { label: 'floors recorded', value: names.length },
          { label: 'lowest floor (courses)', value: counts.courses ? counts.courses.floor : null },
        ].filter((row) => row.value !== null && row.value !== undefined),
        countsFrom: `${REGISTRY_DIR}/data-floor.json (what this stage writes)`,
        lastRanAt: (floor && floor.generated) || null,
        lastRanFrom: `${REGISTRY_DIR}/data-floor.json generated (a date, not a clock time)`,
        verdict: lowest.length
          ? { state: 'none', note: `the file records the floor and the day it was raised; it does not record which run raised it` }
          : { state: 'none', note: 'no floors are recorded in database/registry/data-floor.json' },
      };
    },
  },

  'Commit Updated Catalog Data': {
    what: 'Commits database/mongodb, database/registry, frontend/data, the logo files and the run report, and pushes, only if every stage above was green.',
    verdict: { state: 'none', note: 'the commit is the record, and it lives in the repository history rather than in a file' },
  },

  'Keep the run report on failure': {
    what: 'Uploads the run report and the ingestion report as a build artefact when the run fails, so a red night explains itself.',
    verdict: { state: 'none', note: 'it runs only when the run fails, and its output is an artefact rather than a file in the tree' },
  },
};

/* ---------------------------------------------------------------- the stages */

/**
 * The newest write time among the files a stage produces.
 *
 * This is evidence that the stage ran, and only that: a file timestamp says when something was
 * last written, not that the stage passed. It is reported apart from a recorded run time for
 * exactly that reason, and a stage with nothing on disk gets null rather than a zero.
 */
function newestWrite(root, list) {
  if (!Array.isArray(list) || !list.length) return null;
  let best = null;
  const look = (abs, rel) => {
    let stat = null;
    try { stat = fs.statSync(abs); } catch (e) { return; }
    if (stat.isDirectory()) {
      let entries = [];
      try { entries = fs.readdirSync(abs, { recursive: true, withFileTypes: true }); } catch (e) { entries = []; }
      entries.forEach((entry) => {
        if (typeof entry.isFile === 'function' && entry.isFile()) {
          look(path.join(entry.parentPath || entry.path || abs, entry.name), rel);
        }
      });
      return;
    }
    if (!stat.isFile()) return;
    if (!best || stat.mtime.getTime() > best.mtime.getTime()) best = { at: stat.mtime.toISOString(), mtime: stat.mtime, file: rel };
  };
  list.forEach((rel) => look(path.join(root, rel), rel));
  return best ? { at: best.at, file: best.file } : null;
}

function describeStage(root, step, scripts) {
  const plan = STAGES[step.name] || null;
  const command = step.run || (step.uses ? `uses: ${step.uses}` : '');
  // a step whose command is inline shell (or an action) is performed by the workflow file itself
  const file = (plan && plan.file) || fileOfCommand(step.run, scripts) || WORKFLOW_FILE;
  const record = plan && typeof plan.read === 'function' ? plan.read(root) : {};
  const written = newestWrite(root, plan && plan.writes);
  const row = {
    number: step.number,
    name: step.name,
    what: plan ? plan.what : 'This step is in the workflow and this console has no description for it yet.',
    command,
    file,
    fileExists: file ? isFile(root, file) : false,
    condition: step.condition || '',
    counts: record.counts || null,
    countsFrom: record.countsFrom || null,
    lastRanAt: record.lastRanAt || null,
    lastRanFrom: record.lastRanFrom || null,
    // evidence of a write, never a claim that the stage passed
    lastWrittenAt: written ? written.at : null,
    lastWrittenFrom: written ? written.file : null,
    verdict: record.verdict || (plan ? { state: 'none', note: 'no record' } : { state: 'unknown', note: 'this console has no reader for this step, so it cannot say what it left behind' }),
    known: Boolean(plan),
  };
  return row;
}

/* ---------------------------------------------------------------- provenance */

/**
 * Who writes each shipped file, and what it is built from.
 *
 * A file that is in frontend/data and in none of these lists still appears, under "no producer
 * recorded", so a file that arrives without a writer cannot hide in a directory listing.
 */
const PROVENANCE = [
  { file: 'courses-catalog.json', writer: 'scripts/export/frontend-data.js', from: 'the courses table, seeded from database/registry/courses-catalog.json (the harvest) and corrected by database/registry/course-corrections.json' },
  { file: 'providers.json', writer: 'scripts/export/frontend-data.js', from: 'the providers table, seeded from database/registry/providers.json' },
  { file: 'providers-first.json', writer: 'scripts/export/frontend-data.js', from: 'the providers table' },
  { file: 'provider-courses.json', writer: 'scripts/export/frontend-data.js', from: 'the course and provider tables' },
  { file: 'opportunities.json', writer: 'scripts/export/frontend-data.js', from: 'the internships table, seeded from database/registry/opportunities.json' },
  { file: 'jobs-live.json', writer: 'scripts/ingestion/ats-jobs-ingestion.js writes it, then scripts/export/frontend-data.js writes it from the jobs table', from: 'the employer boards in the connector registry' },
  { file: 'job-descriptions/', writer: 'scripts/ingestion/ats-jobs-ingestion.js', from: 'the posting bodies the boards return' },
  // The topbar dropdown's index of postings. It had no entry here either, so the console listed it
  // under "no producer recorded" and could not say what it was built from - and the file went stale
  // on main for five days while every lane stayed green.
  { file: 'job-titles.json', writer: 'scripts/build/build-job-titles.js', from: 'frontend/data/jobs-live.json: one [id, title, company] row per posting the board would show, in board order' },
  { file: 'courses-arabic.json', writer: 'scripts/export/frontend-data.js', from: 'the Arabic localisations table' },
  { file: 'counts.json', writer: 'scripts/export/frontend-data.js', from: 'the files it writes in the same run, counted after they are built' },
  { file: 'skill-courses.json', writer: 'scripts/build/skill-courses.js', from: 'the skill vocabulary of the catalogue, through the course finder the CV check uses (backend/cv/match.js): a course is named only where its own data and its own title name the skill, and the entry says so where none does' },
  { file: 'country-courses.json', writer: 'scripts/export/frontend-data.js', from: 'the course table, grouped by country' },
  { file: 'region-courses.json', writer: 'scripts/export/frontend-data.js', from: 'the course table, grouped by the regions of the world it names' },
  { file: 'tracks-hierarchy.json', writer: 'scripts/export/frontend-data.js', from: 'the tracks table' },
  { file: 'provider-logos.json', writer: 'scripts/export/frontend-data.js', from: 'the provider logo table and frontend/assets/logos' },
  { file: 'descriptions/', writer: 'scripts/export/frontend-data.js', from: 'the full description text in the course table' },
  { file: 'run-report.json', writer: 'scripts/ci/run-report.js', from: 'the shipped files, the ingestion counters and the last report' },
  { file: 'provider-coverage.json', writer: 'scripts/admin/build-provider-connectors.js', from: 'the provider registry' },
  { file: 'provider-connectors.json', writer: 'scripts/admin/build-provider-connectors.js', from: 'the provider registry and the connector table' },
  { file: 'provider-connectors.csv', writer: 'scripts/admin/build-provider-connectors.js', from: 'the same inventory as the JSON above' },
  { file: 'manual-postings.json', writer: 'scripts/admin/manual-admin.js', from: 'what an administrator typed in; no collector writes it' },
  { file: 'company-logos.json', writer: 'scripts/covers/harvest-company-logos.js', from: 'the employer boards' },
  { file: 'providers-registry.json', writer: 'scripts/build/build-master-registry.js', from: 'the provider registry the harvest reads' },
  { file: 'sync-diff.json', writer: 'the sync comparison (backend/sync)', from: 'the difference between two reconciliation runs' },
  { file: 'provider-identity.json', writer: 'no script in this repository writes it', from: 'the harvest identity map (aliases and canonical names), kept by hand' },
  { file: 'provider-logo-order.json', writer: 'no script in this repository writes it', from: 'an editorial choice about the order of the logo strip' },
  { file: 'home-covers.json', writer: 'no script in this repository writes it', from: 'the covers the home page shows; frontend/js/home-rows.js reads it' },
  { file: 'covers-manifest.json', writer: 'no script in this repository writes it', from: 'the cover harvest\'s verdict map: course id, the image URL its own source publishes, and the file it was saved as. scripts/covers/harvest-covers.js keeps its own record at database/registry/covers.json; nothing in the repository writes this copy, and the nightly workflow does not touch it' },
  { file: 'jobs-demo.json', writer: 'no script in this repository writes it', from: 'a demo fixture for the jobs page' },
  { file: 'constellation.json', writer: 'authored content', from: 'the constellation graphic on the landing page' },
  { file: 'earth-pins.json', writer: 'scripts/build/earth-pins.js', from: 'frontend/data/providers.json, counted by country' },
  { file: 'earth-landmask.json', writer: 'authored content', from: 'the land mask behind the earth pins' },
  { file: 'world-countries-110m.json', writer: 'authored content', from: 'the world outline the globe draws' },
  { file: 'strip-marks.json', writer: 'authored content', from: 'the marks on the home page strip' },
  /* It said "authored content", and that was wrong: the ladders are generated, and the entry sat in a
     table I had just called complete. The honest line is both halves - a person writes the shape, the
     catalogue writes what each step says. Measured in scripts/roadmap/build.py: the families, layers
     and anchors come from scripts/roadmap/defs.py, the neighbour list a person defends one entry at a
     time from scripts/roadmap/neighbours.json, the topic map from scripts/roadmap/ontopic.py, and every
     step's title and provider are copied from that step's own row in frontend/data/courses-catalog.json.
     It writes scripts/roadmap/gaps.json in the same run, so a commit that moves the ladders moves both. */
  { file: 'track-ladders.json', writer: 'scripts/roadmap/build.py', from: 'the ladder shape a person writes in scripts/roadmap/defs.py, the neighbour list in scripts/roadmap/neighbours.json and the topic map in scripts/roadmap/ontopic.py, with every step\'s title and provider copied from that step\'s own row in frontend/data/courses-catalog.json; it writes scripts/roadmap/gaps.json in the same run', producer: 'the nightly, through scripts/build/rebuild-derived.js' },
  /* The three below were written by scripts, shipped, loaded by the pages, and in no list here: the
     table is silent about them rather than wrong about them, which reads as complete. Found by
     recording the writes (scripts/ci/record-data-writes.js) instead of matching the file names. */
  { file: 'catalogue-index.json', writer: 'scripts/build/catalogue-index.js', from: 'frontend/data/courses-catalog.json: one compact row per course, the page finds its card from it' },
  { file: 'course-shards/', writer: 'scripts/build/course-shards.js', from: 'frontend/data/courses-catalog.json, split into shards the pages fetch by course id' },
  { file: 'provider-shards/', writer: 'scripts/build/provider-shards.js', from: 'frontend/data/providers.json, split into shards the pages fetch by provider' },
  /* THE THIRTEEN THAT SAID "no producer recorded". Each one is written by a script this repository
     holds; the table was silent about them, and a table that is silent reads as complete. The
     `producer` line is the second half of the same question - WHERE that writer runs - because a
     writer no workflow calls is how provider-mix.json froze at the file sizes of the day it was last
     built while the providers page claimed 318 internships and 2,480 jobs against 301 and 2,266. */
  { file: 'provider-mix.json', writer: 'scripts/build/provider-mix.js', from: 'frontend/data/providers.json, opportunities.json and jobs-live.json: internships and postings per provider, matched on the provider name', producer: 'the nightly, through scripts/build/rebuild-derived.js' },
  { file: 'card-images.json', writer: 'scripts/build/card-images.js', from: 'the image URLs the catalogue rows publish, and the files those URLs returned', producer: 'the nightly' },
  { file: 'card-images-check.json', writer: 'scripts/build/check-card-images.js', from: 'a re-check of every card image URL in the catalogue', producer: 'the nightly' },
  { file: 'card-images-og.json', writer: 'scripts/build/crawl-og-images.js', from: 'the og:image each posting\'s own page publishes', producer: 'by hand, when a posting image is added: the nightly re-checks and repacks the map and does not crawl pages for new ones' },
  { file: 'home.json', writer: 'scripts/export/frontend-data.js', from: 'the first catalogue rows the landing page shows, from the course table', producer: 'the nightly, in the export' },
  { file: 'course-instructors.json', writer: 'scripts/ingestion/coursera-instructors.js', from: 'Coursera\'s public API: who teaches each Coursera course, with the date it was read', producer: 'a run that may call that API - scripts/build/rebuild-derived.js skips this step under --skip-network, which is how the nightly runs it' },
  { file: 'cv-index.json', writer: 'scripts/build/build-cv-index.js', from: 'frontend/data/courses-catalog.json: the index the CV matcher reads, and the browser copy of the matcher itself', producer: 'the nightly, through scripts/build/rebuild-derived.js' },
  { file: 'check-status.json', writer: 'scripts/ci/write-check-status.js', from: 'the results of the page-verification run', producer: 'the "Record the check results" workflow_run workflow, not the nightly' },
  { file: 'closed-postings.json', writer: 'scripts/ci/opportunity-link-health.js', from: 'the internship postings whose own pages answered 404 or gone', producer: 'the nightly, in the step "Every closed posting has two answers" (opportunity-link-health.js --require-boards)' },
  { file: 'closed-job-postings.json', writer: 'scripts/ingestion/ats-jobs-ingestion.js and scripts/ci/job-link-health.js', from: 'the job postings a board or its own page says are closed', producer: 'the nightly, in the ingestion and in jobs:health' },
  { file: 'mark-ink.json', writer: 'scripts/ci/mark-ink.js', from: 'a measurement of each drawn provider mark: the colour of its own ink', producer: 'by hand when a mark changes; CI runs mark-ink.js --check, which fails when the measurement and the marks disagree' },
  { file: 'mark-source.json', writer: 'scripts/ci/mark-source.js', from: 'which drawn marks have no source recorded for them', producer: 'by hand when a mark changes; CI runs mark-source.js --check' },
  { file: 'region-flags.json', writer: 'no script in this repository writes it', from: 'authored data: the flag sheet the region marks are drawn from, and the grid it declares', producer: 'by hand; scripts/ci/verify-flag-grid.js checks it against the sheet it declares' },
  { file: 'students.json', writer: 'scripts/build/students-demo.js', from: 'the seeded demo seats, for a build with no server behind it', producer: 'by hand, for a demo build: no collector writes it and the nightly does not' },
];

function provenanceRows(root) {
  const declared = new Map(PROVENANCE.map((entry) => [entry.file.replace(/\/$/, ''), entry]));
  const out = [];
  let shipped = [];
  try {
    shipped = fs.readdirSync(path.join(root, DATA_DIR));
  } catch (err) {
    return { rows: [], missing: true };
  }
  const names = shipped
    .filter((name) => /\.(json|csv)$/.test(name) || name === 'descriptions' || name === 'job-descriptions')
    .sort();
  for (const name of names) {
    const entry = declared.get(name);
    const isDir = name === 'descriptions' || name === 'job-descriptions';
    let rows = null;
    let detail = '';
    if (isDir) {
      const counted = countInDir(root, `${DATA_DIR}/${name}`);
      rows = counted ? counted.entries : null;
      detail = counted ? `entries across ${counted.files} shard file(s)` : '';
    } else if (/\.json$/.test(name)) {
      const size = sizeOf(readJson(root, `${DATA_DIR}/${name}`));
      rows = size.count;
      detail = size.kind === 'keys' ? 'keys in a map, not a row list' : (size.kind === 'courses' ? 'the course count the site prints' : '');
    } else {
      rows = null;
      detail = 'a CSV, not a row list';
    }
    out.push({
      file: name,
      rows,
      detail,
      writer: entry ? entry.writer : 'no producer recorded',
      from: entry ? entry.from : 'this console has no record of what writes it; it appeared in frontend/data without a declared producer',
      producer: entry ? (entry.producer || 'the nightly') : 'no producer recorded',
      declared: Boolean(entry),
    });
  }
  return { rows: out, missing: false };
}

/* ---------------------------------------------------------------- the whole picture */

function pipelineState(root = ROOT) {
  const workflow = readText(root, WORKFLOW_FILE);
  const packageJson = readJson(root, 'package.json');
  const scripts = (packageJson && packageJson.scripts) || {};
  const steps = parseWorkflow(workflow || '');
  const stages = steps.map((step) => describeStage(root, step, scripts));
  const provenance = provenanceRows(root);
  const withRecord = stages.filter((s) => s.lastRanAt).length;
  return {
    readAt: new Date().toISOString(),
    source: 'live',
    workflow: {
      file: WORKFLOW_FILE,
      found: workflow !== null,
      steps: steps.length,
    },
    stages,
    provenance: provenance.rows,
    provenanceMissing: provenance.missing,
    summary: {
      stages: stages.length,
      withARecord: withRecord,
      withoutARecord: stages.length - withRecord,
      files: provenance.rows.length,
      filesWithoutAProducer: provenance.rows.filter((row) => !row.declared).length,
      runnable: VERIFIABLE.length,
    },
    notes: workflow === null
      ? [`${WORKFLOW_FILE} is not in this checkout, so the stage list cannot be read. Nothing is shown rather than a list written by hand.`]
      : [],
  };
}

/* ---------------------------------------------------------------- running the checks */

/**
 * The two stages that are checks rather than writers, and the exact command each one runs.
 * Nothing else is runnable from here, and the argument list is fixed: the console does not pass a
 * path, a flag or a file name through to a shell.
 */
const VERIFIABLE = [
  { key: 'counts', label: 'The numbers the site prints match the files it serves', file: 'scripts/ci/verify-data-counts.js', args: [] },
  { key: 'floor', label: 'No shipped count is below its floor', file: 'scripts/ci/data-floor.js', args: ['--no-loss'] },
];

const OUTPUT_LIMIT = 6000;

function trim(text) {
  const value = String(text || '');
  return value.length > OUTPUT_LIMIT ? `${value.slice(0, OUTPUT_LIMIT)}\n… (${value.length - OUTPUT_LIMIT} more characters not shown)` : value;
}

function runOne(root, spec) {
  return new Promise((resolve) => {
    const started = Date.now();
    const script = path.join(root, spec.file);
    const done = (patch) => resolve(Object.assign({
      key: spec.key,
      label: spec.label,
      file: spec.file,
      durationMs: Date.now() - started,
    }, patch));
    if (!isFile(root, spec.file)) {
      done({ ok: false, ran: false, code: null, stdout: '', stderr: `${spec.file} is not in this checkout, so the check could not be run.` });
      return;
    }
    let child;
    try {
      child = spawn(process.execPath, [script, ...spec.args], {
        cwd: root,
        env: Object.assign({}, process.env, { NODE_ENV: process.env.NODE_ENV || 'test' }),
        timeout: 120000,
      });
    } catch (err) {
      done({ ok: false, ran: false, code: null, stdout: '', stderr: `could not start node: ${err.message}` });
      return;
    }
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => { stdout += chunk; });
    child.stderr.on('data', (chunk) => { stderr += chunk; });
    child.on('error', (err) => done({ ok: false, ran: false, code: null, stdout: trim(stdout), stderr: trim(`${stderr}\n${err.message}`) }));
    child.on('close', (code, signal) => done({
      ok: code === 0,
      ran: true,
      code,
      signal: signal || null,
      stdout: trim(stdout),
      stderr: trim(stderr),
    }));
  });
}

async function runVerify(root = ROOT) {
  const checks = [];
  for (const spec of VERIFIABLE) {
    // eslint-disable-next-line no-await-in-loop
    checks.push(await runOne(root, spec));
  }
  return {
    ranAt: new Date().toISOString(),
    ok: checks.every((c) => c.ok),
    checks,
    note: 'Each check is the repository\'s own script, run against the files in this checkout. Its output is shown as it printed, including the number and the file that failed.',
  };
}

/* ---------------------------------------------------------------- source */

/** every path the console may show the source of, built without reading any of them */
function allowedSources(root) {
  const scripts = ((readJson(root, 'package.json') || {}).scripts) || {};
  const allowed = new Set([WORKFLOW_FILE, 'docs/project/DATA_RUN_REPORT.md']);
  for (const step of parseWorkflow(readText(root, WORKFLOW_FILE) || '')) {
    const plan = STAGES[step.name];
    if (plan && plan.file) allowed.add(plan.file);
    const fromCommand = fileOfCommand(step.run, scripts);
    if (fromCommand) allowed.add(fromCommand);
  }
  for (const entry of PROVENANCE) allowed.add(`${DATA_DIR}/${entry.file.replace(/\/$/, '')}`);
  return allowed;
}

/**
 * The text of a file the console names, and only those files: the path has to be one of the
 * stage files or one of the data files the provenance table lists. A path that is not on that
 * list is refused rather than resolved, so the console cannot be turned into a file reader.
 */
function sourceOf(root, requested) {
  const wanted = String(requested || '').replace(/\\/g, '/').replace(/^\.\//, '');
  if (!wanted) return null;
  if (!allowedSources(root).has(wanted)) return null;
  const text = readText(root, wanted);
  if (text === null) return null;
  const limit = 200000;
  return {
    path: wanted,
    text: text.length > limit ? `${text.slice(0, limit)}\n… (${text.length - limit} more characters not shown)` : text,
    truncated: text.length > limit,
  };
}

module.exports = {
  ROOT,
  WORKFLOW_FILE,
  parseWorkflow,
  pipelineState,
  provenanceRows,
  runVerify,
  sourceOf,
  VERIFIABLE,
  STAGES,
  PROVENANCE,
};
