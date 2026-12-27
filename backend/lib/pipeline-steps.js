'use strict';

/**
 * The pipeline as steps a person can read.
 *
 * A step is a group of the workflow's own stages plus the readings that make the group mean
 * something: who was asked, what came back, what moved, what should go. The stages are the ones
 * parsed from the workflow file at request time, so a step cannot list a stage that is not there,
 * and a stage added to the workflow appears under "Not in a step yet" when no step claims it,
 * which is a visible gap rather than a silent one.
 *
 * Nothing here writes down a number. Every figure is read from the file the stage itself wrote.
 */

const fs = require('fs');
const path = require('path');
const pipeline = require('./data-pipeline');

const DATA = 'frontend/data';
const REG = 'database/registry';

function readJson(root, rel) {
  try { return JSON.parse(fs.readFileSync(path.join(root, rel), 'utf8')); } catch (e) { return null; }
}
function count(v) { return typeof v === 'number' && isFinite(v) ? v : null; }
function figure(label, value, note) { return { label, value, note: note || '' }; }

/** The providers the ingestion run reports on, with the status it gave each one. */
function providerRows(root) {
  const rep = readJson(root, `${REG}/ingestion-run-report.json`);
  const list = rep && Array.isArray(rep.providers) ? rep.providers : null;
  if (!list) return null;
  return list.map((p) => ({
    name: p.provider || p.platform || 'unnamed',
    platform: p.platform || '',
    status: String(p.status || 'unknown'),
    fetched: count(p.fetched),
    accepted: count(p.accepted),
    kept: count(p.kept),
    error: p.error || '',
  }));
}

/* How long one of a step's commands may run before the runner kills it.
 *
 * The guard exists for a command that is hung. A link-health pass over 457 external hosts is not
 * hung - it is working, and it says so when it finishes - but it takes about seven minutes on a
 * laptop, and one tight limit for every command either kills honest work or makes a genuinely stuck
 * command take as long as the slowest thing in the pipeline. So the budget belongs to the step: the
 * tight default below unless the step declares its own, and a step that declares one says why, in a
 * sentence a reader can check against the elapsed time beside the bar.
 */
const DEFAULT_COMMAND_BUDGET_MS = 240000;

const STEPS = [
  {
    id: 'setup',
    short: 'Setup',
    title: 'Set up the machine',
    why: 'Check the repository out, install the Node version the scripts are written for, and install their packages. Nothing is fetched or written to the data yet.',
    stages: ['Checkout Repository', 'Setup Node.js 20', 'Install Backend Dependencies', 'Install Dependencies'],
    read() { return { figures: [], lists: [], note: 'These stages leave nothing in the tree to read: a checkout and an install are not data.' }; },
  },
  {
    id: 'link-check',
    short: 'Link check',
    title: "Today's link check, before anything is fetched",
    why: 'The ingestion drops a course whose enrolment url answered 404, and it reads that from a dated file rather than asking 26,000 urls again. This step writes today\'s file, and the reader refuses one older than seven days or one whose run did not finish - so the age of this file is the first thing that can stop the run.',
    /* The workflow asks which day it is checking before it writes the file - a stage of its own since
       the link check started being dated from the run rather than from a constant. It belongs to this
       step because it exists for this file and for nothing else. */
    stages: ["Which day this run is checking", "Today's Coursera link check, from the cache when a re-run already paid for it", "Write today's Coursera link check"],
    read(root) {
      const check = require('../../scripts/lib/link-check');
      const figures = [];
      const lists = [];
      let note;
      try {
        const result = check.readLinkCheck({ root });
        const rows = result && result.rows ? result.rows : [];
        const dead = rows.filter((r) => String(r.http_code) === '404').length;
        figures.push(figure('urls in the file', rows.length));
        /* The number is the checker's verdict, not the courses': the check asks with HEAD, and a host
           that answers its own 404 page to anything that is not a browser records 404 for a live
           page. On 23 December that was 154 rows, all of them live. So the figure is labelled with
           what produced it rather than printed as a count of dead courses. */
        figures.push(figure('404 by HEAD, unverified', dead, 'the checker asks with HEAD; a host that answers its own 404 page to anything but a browser records 404 for a live course'));
        lists.push({ title: 'The file', rows: [{ name: result.file || 'today', detail: `${rows.length} url(s), ${dead} answered 404 to a HEAD request` }] });
        note = 'Read from the dated link-check file the ingestion reads. The 404 count is what the checker recorded, not a verified list of dead pages: it asks with HEAD and does not read the page.';
      } catch (err) {
        note = `No usable link-check file in this checkout: ${err.message}`;
      }
      return { figures, lists, note };
    },
  },
  {
    id: 'came-back',
    short: 'Fetch',
    title: 'What came back',
    why: 'What the fetch actually produced: courses and internships from the catalogue providers, postings from the employer boards. A source can answer and still return nothing usable, and that is what this step shows.',
    stages: ['Run Multi-Provider Ingestion Pipeline', 'Refresh live jobs board'],
    read(root) {
      const rep = readJson(root, `${REG}/ingestion-run-report.json`);
      const jobs = readJson(root, `${DATA}/jobs-live.json`);
      const counts = readJson(root, `${DATA}/counts.json`);
      const figures = [];
      if (rep) {
        const list = Array.isArray(rep.providers) ? rep.providers : [];
        const accepted = list.reduce((n, p) => n + (count(p.accepted) || 0), 0);
        const fetched = list.reduce((n, p) => n + (count(p.fetched) || 0), 0);
        if (fetched) figures.push(figure('records fetched', fetched));
        if (accepted) figures.push(figure('records kept', accepted));
      }
      const meta = jobs && jobs.meta ? jobs.meta : null;
      if (meta) {
        figures.push(figure('postings the boards returned', count(meta.postings_the_boards_returned_this_run)));
        figures.push(figure('postings shipped', count(meta.rows_shipped)));
        if (count(meta.rows_left_out_by_the_board_cap)) figures.push(figure('left out by the board cap', count(meta.rows_left_out_by_the_board_cap), 'the boards returned more than the run ships'));
      }
      if (counts) {
        figures.push(figure('courses in the catalogue now', count(counts.catalogueCourses !== undefined ? counts.catalogueCourses : counts.courses)));
        figures.push(figure('internships now', count(counts.internships)));
        figures.push(figure('jobs now', count(counts.jobs)));
      }
      const lists = [];
      if (jobs && Array.isArray(jobs.jobs)) {
        const byBoard = {};
        jobs.jobs.forEach((j) => { const k = j.source || 'no board named'; byBoard[k] = (byBoard[k] || 0) + 1; });
        lists.push({ title: 'Postings by board, in the shipped file', rows: Object.keys(byBoard).sort((a, b) => byBoard[b] - byBoard[a]).slice(0, 12).map((k) => ({ name: k, detail: byBoard[k] + ' postings' })) });
      }
      return { figures, lists, note: figures.length ? 'Read from the run report and the files the fetch wrote.' : 'No fetch record and no shipped jobs file were found in this checkout.' };
    },
  },
  {
    id: 'asked',
    short: 'Providers',
    title: 'Who the run asks',
    why: 'Every source the run asks for data, and whether that source answered. A source listed here that answered is usable; one that did not answer is broken, and this step names it rather than counting it.',
    stages: ['Fetch provider catalogues'],
    read(root) {
      const rows = providerRows(root);
      const registry = readJson(root, `${DATA}/providers.json`);
      const providers = Array.isArray(registry) ? registry.length : (registry && Array.isArray(registry.providers) ? registry.providers.length : null);
      const figures = [figure('providers in the shipped registry', providers)];
      if (!rows) {
        return {
          figures,
          lists: [],
          note: `${REG}/ingestion-run-report.json is not in this checkout, so the per-source status of the last fetch is not here. The registry count above is the shipped file, not a fetch result.`,
        };
      }
      const ok = rows.filter((r) => r.status === 'ok');
      const broken = rows.filter((r) => r.status !== 'ok');
      figures.push(figure('sources the run asked', rows.length));
      figures.push(figure('answered', ok.length, 'status ok in the run report'));
      figures.push(figure('broken', broken.length, broken.length ? 'named in the list below' : 'nothing failed'));
      return {
        figures,
        lists: [
          { title: 'Sources that answered', rows: ok.map((r) => ({ name: r.name, detail: r.platform + (r.accepted != null ? ' · ' + r.accepted + ' kept' : '') })) },
          { title: 'Sources that did not', rows: broken.map((r) => ({ name: r.name, detail: r.error || r.status })) },
        ],
        note: `Read from ${REG}/ingestion-run-report.json, written by the fetch itself.`,
      };
    },
  },
  {
    id: 'floors',
    short: 'Floor',
    title: 'The copy it compares against, and the floor',
    why: 'The two checks that can stop a run: no shipped count may fall below its floor, and the numbers the site prints must match the files it serves. These two leave no file behind, so their verdict exists only where they were run: here, or in a CI log.',
    stages: ['Stop if the fetch fell below the floor', 'Merge the cards the registry says are one course', 'Copy the fetched tree aside for the comparison'],
    read(root) {
      const floor = readJson(root, `${REG}/data-floor.json`);
      const counts = readJson(root, `${DATA}/counts.json`);
      const figures = [];
      const lists = [];
      const table = floor && floor.counts ? floor.counts : (floor && floor.floors ? floor.floors : null);
      if (table && typeof table === 'object') {
        const keys = Object.keys(table);
        figures.push(figure('counts with a floor', keys.length));
        lists.push({
          title: 'Floors, and where the shipped count stands',
          rows: keys.map((k) => {
            const entry = table[k];
            const floorValue = typeof entry === 'number' ? entry : count(entry && (entry.floor != null ? entry.floor : entry.min));
            const now = counts ? count(counts[k]) : null;
            const gap = floorValue != null && now != null ? now - floorValue : null;
            return {
              name: k,
              detail: (now != null ? 'now ' + now.toLocaleString() : 'not in counts.json') +
                (floorValue != null ? ' · floor ' + floorValue.toLocaleString() : '') +
                (gap != null ? (gap >= 0 ? ' · ' + gap.toLocaleString() + ' above' : ' · ' + Math.abs(gap).toLocaleString() + ' BELOW') : ''),
            };
          }),
        });
      }
      return { figures, lists, note: 'Press Verify now on this step to run both checks here and see what they print.' };
    },
  },
  {
    id: 'database',
    short: 'Database',
    title: 'The database and what ships',
    why: 'The schema is built, the fetched rows are seeded, and the projection the site reads is exported from the database. This is where the data stops being files and becomes the site.',
    stages: ['Build the schema', 'Seed the database from what the fetch wrote', 'Export the projection from the database', 'The fold declaration matches what the export dropped', 'Prune the duplicate entries the export has shipped', 'Re-measure the unbacked rows', 'Rebuild the provider connectors and the coverage totals they carry'],
    read(root) {
      const counts = readJson(root, `${DATA}/counts.json`);
      const figures = [];
      if (counts && counts.generated) figures.push(figure('the shipped projection was written', String(counts.generated).slice(0, 16).replace('T', ' '), 'from counts.json'));
      ['courses', 'providers', 'internships', 'jobs'].forEach((k) => { if (counts && count(counts[k]) != null) figures.push(figure(k + ' in the projection', count(counts[k]))); });
      return { figures, lists: [], note: 'These stages write the database and then the projection; the projection is the only part of them that is in the tree.' };
    },
  },
  {
    id: 'pictures',
    short: 'Pictures',
    title: 'The pictures, and what kind each row is',
    why: 'Every image URL a card points at is asked for again, the card map is rebuilt from those answers, and every internship seed page is asked whether it is a course page. A card image is the part of a row nobody reads twice, so it is checked every night rather than once on a laptop - and a page that is not about its row, or a picture that is not the page\'s own, is refused here rather than discovered on a card.',
    stages: ['Re-check every card image URL', 'Rebuild the card image map from those verdicts', 'The built map is a shape the packer can pack', 'Pack the card image map', 'The client\'s card map is the record it copies', 'Internship seed rows must not be course pages'],
    read(root) {
      const map = readJson(root, `${DATA}/card-images.json`);
      const checked = readJson(root, `${DATA}/card-images-check.json`);
      const kinds = readJson(root, `${REG}/seed-kinds.json`);
      const figures = [];
      const lists = [];
      if (map) {
        const cards = Object.values(map).filter(Boolean);
        const own = cards.filter((card) => card.tier === 1).length;
        figures.push(figure('cards with a picture from their own source', own));
        figures.push(figure('cards on their track plate', cards.length - own));
      }
      if (checked) {
        const urls = Object.keys(checked);
        const answered = urls.filter((url) => checked[url] && checked[url].ok && checked[url].image).length;
        figures.push(figure('image urls checked', urls.length));
        figures.push(figure('image urls that answered with an image', answered));
        const failed = urls.filter((url) => !(checked[url] && checked[url].ok && checked[url].image)).slice(0, 8);
        if (failed.length) {
          lists.push({
            title: 'Image urls that did not answer with an image',
            rows: failed.map((url) => ({ name: url.slice(0, 90), detail: `${(checked[url] && checked[url].status) || 0} ${(checked[url] && checked[url].type) || ''}`.trim() })),
          });
        }
      }
      if (kinds) {
        figures.push(figure('internship seed pages read', kinds.checked));
        figures.push(figure('internship seed pages that read like a course page', kinds.coursePages));
        const flagged = (kinds.findings || []).filter((finding) => finding.course);
        if (flagged.length) {
          lists.push({ title: 'Internship rows whose page reads like a course page', rows: flagged.map((finding) => ({ name: finding.id, detail: finding.url })) });
        }
      }
      const missing = [!map && 'the card map', !checked && 'the image check', !kinds && 'the seed-kind check'].filter(Boolean);
      return {
        figures,
        lists,
        note: missing.length
          ? `This checkout has no ${missing.join(', no ')} to read, so the step shows only what is here.`
          : 'Read from the card map, the image check and the seed-kind check the stages wrote.',
      };
    },
  },
  {
    id: 'new',
    short: 'Compare',
    title: 'What is new since the last run',
    budgetMs: 1200000,
    budgetWhy: 'the hand-added link-health pass reads 457 distinct URLs one after another with no delay and no retry, and how long a host takes to answer is not ours to control: it took 427 s and 518 s on two runs on this machine on 17 December. The budget is twenty minutes - fifteen for the pass and five for the second look at the rows that did not answer - so a slow afternoon is not read as a hung command, and the pass is never shortened to fit a timeout.',
    why: 'The records this run added, per source, from the comparison the pipeline writes between two runs. A record that is new is one the previous run did not have.',
    stages: ['The fetch and the database must agree', 'The shipped data must match the database', 'Hand-added link health', 'Internship postings the boards have taken down', 'Job postings the boards have taken down'],
    read(root) {
      const diff = readJson(root, `${REG}/sync-diff.json`);
      if (!diff || !diff.sources) {
        return { figures: [], lists: [], note: `${REG}/sync-diff.json is not in this checkout, so this run has no comparison to read. That is the honest state: nothing is known about what is new.` };
      }
      const sources = diff.sources;
      const keys = Object.keys(sources);
      const added = keys.reduce((n, k) => n + (count(sources[k].added) || 0), 0);
      const figures = [
        figure('records added since the previous run', added),
        figure('sources compared', keys.length),
      ];
      const lists = [{
        title: 'Added per source',
        rows: keys.map((k) => ({ name: k, added: count(sources[k].added) || 0, detail: (count(sources[k].added) || 0) + ' added · ' + (count(sources[k].count) || 0) + ' in the run' }))
          .sort((a, b) => b.added - a.added)
          .map((r) => ({ name: r.name, detail: r.detail })),
      }];
      const samples = keys.flatMap((k) => (Array.isArray(sources[k].added_sample) ? sources[k].added_sample.slice(0, 3).map((s) => ({ name: String(s).slice(0, 90), detail: k })) : []));
      if (samples.length) lists.push({ title: 'Examples of what was added', rows: samples });
      return { figures, lists, note: `Read from ${REG}/sync-diff.json, written ${diff.generated || 'at no recorded time'} by the comparison step.` };
    },
  },
  {
    id: 'old',
    short: 'Stale',
    title: 'What is old and must go',
    why: 'Records the comparison says are gone from their source, and postings old enough that they should not be shown. This step only reads: no stage of the nightly run deletes anything.',
    stages: [],
    read(root) {
      const diff = readJson(root, `${REG}/sync-diff.json`);
      const jobs = readJson(root, `${DATA}/jobs-live.json`);
      const figures = [];
      const lists = [];
      if (diff && diff.sources) {
        const keys = Object.keys(diff.sources);
        const removed = keys.reduce((n, k) => n + (count(diff.sources[k].removed) || 0), 0);
        figures.push(figure('records removed at the source since the previous run', removed));
        const rows = keys.filter((k) => count(diff.sources[k].removed)).map((k) => ({ name: k, detail: diff.sources[k].removed + ' removed' }));
        if (rows.length) lists.push({ title: 'Removed per source', rows });
      }
      if (jobs && Array.isArray(jobs.jobs)) {
        const today = jobs.meta && jobs.meta.generated ? new Date(jobs.meta.generated) : new Date();
        const age = (j) => { const d = new Date(j.posted_date); return isNaN(d.getTime()) ? null : Math.round((today - d) / 86400000); };
        const old = jobs.jobs.filter((j) => { const a = age(j); return a != null && a > 60; });
        figures.push(figure('postings older than 60 days still shipped', old.length, old.length ? 'listed below' : 'none'));
        if (old.length) lists.push({ title: 'The oldest postings still in the file', rows: old.slice(0, 12).map((j) => ({ name: (j.title || 'untitled') + ' · ' + (j.company || 'no company'), detail: j.posted_date + ' · ' + age(j) + ' days old' })) });
      }
      return { figures, lists, note: figures.length ? 'Read from the comparison file and the shipped jobs file. Nothing here deletes: a removal is a decision for whoever runs the pipeline.' : 'No comparison file and no jobs file were found, so nothing is known about what is old.' };
    },
  },
  {
    id: 'derived',
    short: 'Derived',
    title: 'Everything the catalogue is the source of, rebuilt',
    why: 'These two stages run last among the ones that read the catalogue, after every stage that writes it - on 15 December the archive removed one internship after the CV index had been built from 316 rows, and the run committed an index that disagreed with its own catalogue. Six files are generated from the catalogue rather than exported with it: the per-course shards, the skill map, the CV index and its browser engine, the earth pins, the roadmap ladders and the instructor file. Until the 15 December defect nothing in the nightly wrote any of them, so the catalogue moved and they did not. These stages rebuild them, ask for every card photograph at the size a card draws it, hold the index to the shards that complete its rows, and then hold three of the rebuilt files to the catalogue they came from; the rest are held by the node suite. Two of these stages came out of failures the suite itself reported rather than out of a decision: the internships copies the writer would write are repaired after the settle, and the unbacked ceiling is lowered to what the run measured - a move written into the commit message, so the commit that ships the data is the commit that says why.',
    stages: ['Write this run\'s record', 'Every closed posting has two answers', 'Settle every file derived from the data', 'The settle left nothing unsettled', 'Repair the internships copies the writer would write', 'Lower the unbacked ceiling to what this run measured', 'Every card photograph is asked for at card size', 'Every row the index names is a row a shard can complete', 'The derived files are what the catalogue produces'],
    read(root) {
      const figures = [];
      const shards = path.join(root, DATA, 'course-shards');
      if (fs.existsSync(shards)) figures.push(figure('shard files', fs.readdirSync(shards).filter((f) => f.endsWith('.json')).length));
      const skills = readJson(root, `${DATA}/skill-courses.json`);
      if (skills && skills.skills) figures.push(figure('skills the map answers for', Object.keys(skills.skills).length));
      const pins = readJson(root, `${DATA}/earth-pins.json`);
      if (pins && pins.pins) figures.push(figure('countries on the globe', pins.pins.length));
      const ladders = readJson(root, `${DATA}/track-ladders.json`);
      if (ladders && ladders.families) figures.push(figure('ladders', ladders.families.length));
      const instructors = readJson(root, `${DATA}/course-instructors.json`);
      if (instructors && instructors.courses) figures.push(figure('courses with an instructor', Object.keys(instructors.courses).length));
      return { figures, lists: [], note: 'Read from the files the rebuild writes, in this checkout.' };
    },
  },
  {
    id: 'record',
    short: 'Report',
    title: 'The run record',
    why: 'The report the run writes about itself, the commit of the data it produced, and the artefact kept when a run fails. This is what the rest of this page reads.',
    stages: [],
    read(root) {
      const rep = readJson(root, `${DATA}/run-report.json`);
      const figures = [];
      if (rep && rep.generatedAt) {
        figures.push(figure('the report was written', String(rep.generatedAt).slice(0, 16).replace('T', ' ')));
        const checks = Array.isArray(rep.checks) ? rep.checks : [];
        figures.push(figure('checks in the report', checks.length));
        figures.push(figure('passed', checks.filter((c) => String(c.state).toUpperCase() === 'PASS').length));
        figures.push(figure('warned', checks.filter((c) => String(c.state).toUpperCase() === 'WARN').length));
      }
      return { figures, lists: [], note: rep ? `Read from ${DATA}/run-report.json, the shipped copy.` : 'The run report is not in this build, so the run record cannot be read.' };
    },
  },
  {
    id: 'counts',
    short: 'Counts',
    title: 'The counts check, and the floor it raises',
    why: 'The check that can stop a commit: the numbers the site prints must match the files it serves. It leaves no file behind, so its verdict exists only where it was run, here or in a CI log. The raise that follows writes the new floor from what this run shipped.',
    stages: ['Verify data counts before committing', 'Move the floor to what this run shipped'],
    read(root) {
      const floor = readJson(root, `${REG}/data-floor.json`);
      const counts = readJson(root, `${DATA}/counts.json`);
      const figures = [];
      const lists = [];
      const table = floor && floor.counts ? floor.counts : (floor && floor.floors ? floor.floors : null);
      if (table && typeof table === 'object') {
        const keys = Object.keys(table);
        figures.push(figure('counts with a floor', keys.length));
        lists.push({
          title: 'Floors, and where the shipped count stands',
          rows: keys.map((k) => {
            const entry = table[k];
            const floorValue = typeof entry === 'number' ? entry : count(entry && (entry.floor != null ? entry.floor : entry.min));
            const now = counts ? count(counts[k]) : null;
            const gap = floorValue != null && now != null ? now - floorValue : null;
            return {
              name: k,
              detail: (now != null ? 'now ' + now.toLocaleString() : 'not in counts.json') +
                (floorValue != null ? ' · floor ' + floorValue.toLocaleString() : '') +
                (gap != null ? (gap >= 0 ? ' · ' + gap.toLocaleString() + ' above' : ' · ' + Math.abs(gap).toLocaleString() + ' BELOW') : ''),
            };
          }),
        });
      }
      return { figures, lists, note: 'Press Verify now below to run both checks here and see what they print.' };
    },
  },
  {
    id: 'gate',
    short: 'Gate',
    title: 'The repository\'s own tests, on this tree',
    /* Two guards, each correct: the server must run on the demo database, and the suite must never
       touch it. They collide only locally, because the walk hands every command the server's own
       environment and that environment names the demo databases. The scrub belongs here, in the step
       that needs it, rather than in the workflow: in CI the step names its own disposable databases,
       so nothing there needs unsetting, and a workflow line that unsets the names it just declared
       reads as a contradiction to anyone checking it. */
    envUnset: ['MYSQL_DB', 'MONGO_DB'],
    envWhy: 'the suite refuses the demo database names and the walk hands every command the server\'s environment, which names them; unsetting the two names is what lets the suite run at all on such a machine, and in CI the step names its own disposable databases so nothing changes there',
    /* CI runs the tests in two jobs, so the gate runs them in two steps and neither is a stand-in for
       the other. The node suite runs with no database at all - MONGO_URI is unset for that command
       alone, exactly as the node job has no service - and the database-backed suites run after it
       against their own two databases, which is the Data Path job's own command. One command could
       not do both: it would either hand the node suite a database CI never gives it, or leave the
       database suites unrun while the gate still read green. */
    walkCommands: [
      'env -u MONGO_URI npm test',
      'node scripts/local/gate-databases.js',
    ],
    budgetMs: 360000,
    budgetWhy: 'measured by hand on this tree on 17 December: 212 s wall for 1,546 tests, and 117 s five minutes later on the same tree - the suite\'s own duration varies by nearly a factor of two, so six minutes is twice the slower number. A slower machine is not read as a hung suite, a suite that hangs is still caught in six rather than ten, and an overrun is still killed and still says so.',
    why: 'The pipeline\'s own checks are weaker than the node suite: the 15 December run passed every gate it had and committed a tree thirteen of the repository\'s tests reject. This stage runs the suite before the commit, so a night cannot ship a tree its own tests refuse. It writes nothing; it only refuses.',
    /* The capture step belongs to this stage and sits right after it: it exists to keep the tree a
       failing test step leaves behind, so a person can read the rows the failure names. It writes an
       artifact and touches no data. */
    stages: ['The repository\'s own tests pass on this tree', 'Keep the built tree'],
    /* The gate's closing line, printed where a person reads whether it passed. A green that covered
       the node suite and a green that covered the node suite and the database suite are different
       claims, and without this they look identical unless someone reads the log. */
    closing(lines) {
      /* stdout only: the run echoes each command before it starts, and a command whose text named a
         count would otherwise be counted as one. */
      const text = (lines || []).filter((l) => !l.stream || l.stream === 'stdout').map((l) => l.text || '').join('\n');
      const totals = [...text.matchAll(/# tests (\d+)/g)].map((m) => Number(m[1]));
      const covered = totals.reduce((sum, n) => sum + n, 0);
      const ran = /\[api tests\] databases: MySQL (\S+), MongoDB (\S+)/.exec(text);
      if (ran) return 'the gate covered ' + covered + ' tests: the node suite, then the database suite against ' + ran[1] + ' and ' + ran[2] + '.';
      const skipped = /\[api tests\] skipped: ([^\n]+)/.exec(text);
      if (skipped) {
        return 'the gate covered ' + covered + ' tests and THE DATABASE SUITE DID NOT RUN: ' + skipped[1].trim()
          + '. Create its databases with node scripts/local/test-databases.js --seed and run the gate again.';
      }
      return 'the gate covered ' + covered + ' tests and printed no database-suite line at all, so what it covered there is unknown.';
    },
    read() { return { figures: [], lists: [], note: 'A pass or a failure, and nothing in the tree to read: the tests are the reading.' }; },
  },
  {
    id: 'commit',
    short: 'Commit',
    title: 'The commit and the artefact',
    why: 'The run commits the data it produced, and keeps the run report as an artefact when a run fails. This is how the other runner leaves a record: the workflow commits, and the page reads it back.',
    stages: ['Commit Updated Catalog Data', 'Keep the run report on failure'],
    read(root) {
      const rep = readJson(root, `${DATA}/run-report.json`);
      const counts = readJson(root, `${DATA}/counts.json`);
      const figures = [];
      if (rep && rep.generatedAt) figures.push(figure('the report in this checkout was written', String(rep.generatedAt).slice(0, 16).replace('T', ' ')));
      if (counts && counts.generated) figures.push(figure('the projection in this checkout was written', String(counts.generated).slice(0, 16).replace('T', ' ')));
      return { figures, lists: [], note: 'The commit itself is a git action: this page shows the files it left, not the commit log.' };
    },
  }
];

/**
 * Which of a step's commands the button may run.
 *
 * The workflow raises the recorded floor as part of a run it then commits, so pressing a button
 * must not do it: that would quietly change a committed file. It is held back and named on the
 * step, rather than run and then apologised for.
 */
const HELD_BACK = [
  { match: /git\s+(add|commit|push)\b/, why: 'this commits and pushes the data. The button never commits or pushes: that is the step that belongs to the workflow, and to whoever runs it on GitHub.', neverRun: true },
  { match: /^\s*(cp|mv|rm)\b/, why: 'this writes inside the checkout. The workflow does it as part of a run it then commits, so the button leaves it alone.', writesInTree: true },
  { match: /--raise\b/, why: 'this raises the recorded floor, which is a committed file. The workflow does it as part of a run it then commits, so the button leaves it alone.' },
  { match: /--sync\b/, why: 'this moves the recorded floor to what a run shipped, which is a committed file, and it is only safe on a run whose gates have all passed. The button leaves it to the workflow.' },
  { match: /--record\b/, why: 'this records merges in the registry and rewrites the catalogue the seed reads, which are committed files. The button leaves it to the workflow, which commits them with the data they describe.' },
  { match: /--prune\b/, why: 'this deletes duplicate-registry entries the export has shipped, which is a committed file. The button leaves it to the workflow.' },
  { match: /rebuild-derived\.js/, why: 'this rewrites six files derived from the catalogue, all of them committed. The button leaves it to the workflow, which commits them with the catalogue they describe.' },
];

/**
 * Where a copy, a move or a removal writes.
 *
 * The rule the button keeps is about the checkout: a command that writes inside it is the workflow's
 * to run, because the workflow commits what it wrote. A command that writes outside it - the copy the
 * comparison needs, into /tmp - is not a tree write at all, and holding it back made the walk stop at
 * a comparison whose input the button had refused to create. So the destinations are read out of the
 * command and the rule is applied to them: inside the checkout, held back; outside, run.
 *
 * A word starting with a dash is a flag, and the destination of cp and mv is the last argument, which
 * is how both are written in the workflow this page reads.
 */
function writeDestinations(command, root) {
  const dests = [];
  /* A line ending in a backslash continues the command: the destination of the copy in the
     workflow's comparison stage is on the second half of such a line. */
  String(command || '').replace(/\\\r?\n/g, ' ').split(/\r?\n/).forEach((raw) => {
    const words = raw.trim().split(/\s+/).filter(Boolean).filter((w) => !w.startsWith('-'));
    if (!words.length) return;
    const verb = words[0];
    if (verb !== 'cp' && verb !== 'mv' && verb !== 'rm') return;
    const args = words.slice(1).map((w) => w.replace(/^['"]|['"]$/g, ''));
    if (verb === 'rm') args.forEach((a) => dests.push(a));
    else if (args.length >= 2) dests.push(args[args.length - 1]);
    else args.forEach((a) => dests.push(a));
  });
  return dests;
}

function writesInsideTree(command, root) {
  return writeDestinations(command, root).some((dest) => {
    if (!dest) return false;
    const abs = path.isAbsolute(dest) ? path.normalize(dest) : path.resolve(root, dest);
    return abs === path.normalize(root) || abs.startsWith(path.normalize(root) + path.sep);
  });
}

function commandsOf(stages, root) {
  const runnable = [];
  const heldBack = [];
  /* The walk runs the whole stage list, minus the one thing that is never a local action: the commit.
     It is the pipeline rather than a press, so a stage that rewrites a committed file is its work -
     the difference is that the walk leaves what it wrote in the tree for a person to review and
     commit, and says so, instead of committing it the way the workflow does. */
  const walk = [];
  stages.forEach((s) => {
    const command = s.command;
    if (!command || /^uses:/.test(command)) return;
    const never = HELD_BACK.find((h) => h.neverRun && h.match.test(command));
    const held = HELD_BACK.find((h) => h.match.test(command) && (!h.writesInTree || writesInsideTree(command, root)));
    if (held) heldBack.push({ command, why: held.why });
    else runnable.push(command);
    /* The commit is named as held back for the button and left out of the walk as well: it is the one
       action that is never local, so the walk ends before it rather than doing it. */
    if (!never) walk.push(command);
  });
  return { runnable, heldBack, walk };
}

/** Every stage parsed from the workflow, with each one placed under the step that claims it. */
function stepsState(root) {
  const state = pipeline.pipelineState(root);
  const byName = new Map(state.stages.map((s) => [s.name, s]));
  const claimed = new Set();
  const steps = STEPS.map((step, index) => {
    const stages = step.stages.map((name) => byName.get(name)).filter(Boolean);
    stages.forEach((s) => claimed.add(s.name));
    const read = (() => { try { return step.read(root) || {}; } catch (e) { return { figures: [], lists: [], note: 'This step could not be read: ' + e.message }; } })();
    const verdicts = stages.map((s) => String((s.verdict && s.verdict.state) || 'none'));
    const ran = stages.filter((s) => s.lastRanAt).length;
    const wrote = stages.filter((s) => s.lastWrittenAt).length;
    let stepState = 'no record';
    if (verdicts.includes('fail')) stepState = 'failed';
    else if (verdicts.includes('warn')) stepState = 'warned';
    else if (verdicts.includes('pass')) stepState = 'passed';
    else if (ran || wrote) stepState = 'ran, no verdict';
    return {
      id: step.id,
      number: index + 1,
      title: step.title,
      short: step.short || step.title,
      why: step.why,
      state: stepState,
      stageCount: stages.length,
      stagesRan: ran,
      stagesWrote: wrote,
      stages: stages.map((s) => ({ number: s.number, name: s.name, file: s.file, verdict: s.verdict, lastRanAt: s.lastRanAt, lastRanFrom: s.lastRanFrom, lastWrittenAt: s.lastWrittenAt, command: s.command })),
      budgetMs: step.budgetMs || DEFAULT_COMMAND_BUDGET_MS,
      budgetWhy: step.budgetWhy || '',
      envUnset: Array.isArray(step.envUnset) ? step.envUnset.slice() : [],
      closing: typeof step.closing === 'function' ? step.closing : null,
      envWhy: step.envWhy || '',
      commands: commandsOf(stages, root).runnable,
      heldBack: commandsOf(stages, root).heldBack,
      /* A step may name the commands its walk runs, and only the gate does: CI runs the tests in two
         jobs, so the gate runs them in two commands, and the workflow's single line cannot express
         both. Every other step walks the workflow's own commands, which is the default. */
      walkCommands: Array.isArray(step.walkCommands) && step.walkCommands.length ? step.walkCommands.slice() : commandsOf(stages, root).walk,
      figures: Array.isArray(read.figures) ? read.figures.filter((f) => f && f.value !== null && f.value !== undefined) : [],
      lists: Array.isArray(read.lists) ? read.lists.filter((l) => l && l.rows && l.rows.length) : [],
      note: read.note || '',
      canRun: stages.some((s) => s.command && !/^uses:/.test(s.command)),
    };
  });
  const unplaced = state.stages.filter((s) => !claimed.has(s.name));
  return {
    readAt: state.readAt,
    source: state.source,
    workflow: state.workflow,
    steps,
    unplaced,
    summary: {
      steps: steps.length,
      withARecord: steps.filter((s) => ['passed', 'warned', 'failed'].includes(s.state)).length,
      ranNoVerdict: steps.filter((s) => s.state === 'ran, no verdict').length,
      withoutARecord: steps.filter((s) => s.state === 'no record').length,
      stages: state.stages.length,
      unplacedStages: unplaced.length,
    },
    provenance: state.provenance,
    notes: state.notes,
  };
}

module.exports = { STEPS, stepsState, providerRows, DEFAULT_COMMAND_BUDGET_MS };
