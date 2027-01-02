#!/usr/bin/env node
'use strict';
/*
 * Rebuild everything the catalogue is the source of, in one step, in the right order.
 *
 * WHY THIS EXISTS. The 15 December harvest rewrote the catalogue and committed a tree thirteen of
 * the repository's own tests reject: the per-course shards still described the previous catalogue,
 * skill-courses.json and cv-index.json still carried 11 December's date, the earth pins counted
 * 5,347 providers against 5,372, the roadmap ladders still spelled two providers the way the
 * previous catalogue did, and nine Coursera rows the fetch had just added had no instructor. Not
 * one of those files is written by the nightly, and not one is written by the export either: they
 * are derived from the catalogue, by six separate tools, and nothing ran them.
 *
 * The rule this step enforces is one line long: a file derived from the catalogue is rebuilt in the
 * run that writes the catalogue, or it is not shipped at all. So this runs after
 * `npm run data:export`, which is the step that writes frontend/data/courses-catalog.json, and
 * before the commit.
 *
 *   1. frontend/data/course-shards/          scripts/build/course-shards.js
 *      the one row a detail page fetches, keyed by course id (16 files, ~100 KB each)
 *   2. frontend/data/skill-courses.json      scripts/build/skill-courses.js
 *      for each skill, the course the catalogue offers for it, and "none" where it offers none
 *   3. frontend/data/cv-index.json           scripts/build/build-cv-index.js
 *      frontend/js/cv-engine.js              the same builder: the index the CV matcher reads and
 *                                            the browser copy of the matcher itself
 *   4. frontend/data/earth-pins.json         scripts/build/earth-pins.js
 *      the globe's pins and the provider totals they are counted from
 *   5. frontend/data/track-ladders.json      scripts/roadmap/build.py
 *      the 31 ladders, generated from the catalogue: every step names a course id and copies that
 *      row's own title and provider, which is why a provider whose spelling moved left the shipped
 *      plan red
 *   6. frontend/data/course-instructors.json scripts/ingestion/coursera-instructors.js
 *      who teaches each Coursera course, from Coursera's own public API; a row the fetch just added
 *      has no name until this runs
 *   7. frontend/data/provider-shards/        scripts/build/provider-shards.js
 *      the rows providers.html reads instead of providers.json; the run above rewrites the provider
 *      directory and the coverage totals, so a shard set nobody rebuilt is a page printing names
 *      and counts the registry no longer holds
 *   8. frontend/data/job-titles.json         scripts/build/build-job-titles.js
 *      the index the topbar dropdown reads instead of the 2.9MB board; the export above rewrites
 *      jobs-live.json, and an index left behind offers postings that are gone and hides live ones
 *   9. docs/reference/roadmaps/COMPUTERS_AND_AI_ROADMAP_TREE.md  scripts/ci/roadmap-tree-doc.js
 *      the page that prints the ladders step by step; it has to be written in the run that moves
 *      the ladders, or it keeps claiming the steps and courses of a plan that has changed
 *  10. database/registry/{courses,internships}/index.json  scripts/build/registry-index-counts.js
 *      the counts each index says its file holds; the courses index said 34,300 while the catalogue
 *      held 34,589, and nothing wrote the number back because nothing ever ran
 *
 * The checks that hold these files to the catalogue are the node suite (tests/course-shards,
 * tests/skill-courses-honest, tests/cv-index, tests/earth-pins, tests/course-instructors,
 * tests/date-fields, tests/field-map-placement, tests/job-titles-index) and the checks that run
 * after this step: scripts/ci/verify-course-shards.js, scripts/ci/verify-provider-shards.js,
 * scripts/ci/verify-ladder-build.js, scripts/build/build-job-titles.js --check and
 * scripts/ci/roadmap-tree-doc.js --check. This script only rebuilds; it never decides whether the
 * result is right.
 *
 *   node scripts/build/rebuild-derived.js
 *   node scripts/build/rebuild-derived.js --skip-network   # everything except the Coursera read
 */
const { spawnSync } = require('child_process');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');

const STEPS = [
    {
        /* First, because the shards below are written from frontend/data/courses-catalog.json: a run
         * that sized the catalogue after them would ship 128 shards still asking Coursera's proxy for
         * the full-size photograph, which is half of what a card page loads. */
        name: 'card photograph sizes',
        command: [process.execPath, 'scripts/build/size-card-photos.js', '--enforce'],
        writes: 'frontend/data/courses-catalog.json, frontend/data/course-shards/',
    },
    {
        name: 'course shards',
        command: [process.execPath, 'scripts/build/course-shards.js'],
        writes: 'frontend/data/course-shards/',
    },
    {
        /* The list page's fields, one array per row, written from the catalogue so the page can
         * count, group, filter and search without loading 8 MB of description and photograph URLs.
         * Rebuilt here for the same reason the shards are: it summarises the catalogue, so a run
         * that writes the catalogue and not this leaves a page describing the previous one. */
        name: 'catalogue index',
        command: [process.execPath, 'scripts/build/catalogue-index.js'],
        writes: 'frontend/data/catalogue-index.json',
    },
    {
        name: 'skill courses',
        command: [process.execPath, 'scripts/build/skill-courses.js'],
        writes: 'frontend/data/skill-courses.json',
    },
    {
        name: 'cv index and browser engine',
        command: [process.execPath, 'scripts/build/build-cv-index.js'],
        writes: 'frontend/data/cv-index.json, frontend/js/cv-engine.js',
    },
    {
        name: 'earth pins',
        command: [process.execPath, 'scripts/build/earth-pins.js'],
        writes: 'frontend/data/earth-pins.json',
    },
    {
        name: 'roadmap ladders',
        command: ['python3', 'scripts/roadmap/build.py'],
        writes: 'frontend/data/track-ladders.json',
    },
    {
        name: 'coursera instructors',
        command: [process.execPath, 'scripts/ingestion/coursera-instructors.js'],
        writes: 'frontend/data/course-instructors.json',
        network: true,
    },
    {
        name: 'provider shards',
        command: [process.execPath, 'scripts/build/provider-shards.js'],
        writes: 'frontend/data/provider-shards/',
    },
    {
        name: 'job titles',
        command: [process.execPath, 'scripts/build/build-job-titles.js'],
        writes: 'frontend/data/job-titles.json',
    },
    {
        /* The providers page's internship and posting counts. It reads providers.json, opportunities.json
           and jobs-live.json and writes one small file, and nothing in any workflow ran it: on 26 December
           the page claimed 318 internships and 2,480 jobs while the files held 301 and 2,266, and the
           numbers had frozen at the day it was last built by hand. A derived file with no producer is a
           file that drifts, and it drifts quietly because the only reader is a page. */
        name: 'provider mix',
        command: [process.execPath, 'scripts/build/provider-mix.js'],
        writes: 'frontend/data/provider-mix.json',
    },
    {
        /* After the ladders above: this page is written from frontend/data/track-ladders.json, so a
         * run that rebuilt the ladders and stopped here would leave the page describing the plan
         * that was there before it. */
        name: 'roadmap tree page',
        command: [process.execPath, 'scripts/ci/roadmap-tree-doc.js'],
        writes: 'docs/reference/roadmaps/COMPUTERS_AND_AI_ROADMAP_TREE.md',
    },
    {
        /* Last, because every count above has been rewritten by this point: the two registry indexes
         * say how many rows the catalogue and the postings hold, and nothing kept them true - the
         * courses index said 34,300 while the catalogue held 34,589 and no step wrote it back. */
        name: 'registry index counts',
        command: [process.execPath, 'scripts/build/registry-index-counts.js'],
        writes: 'database/registry/courses/index.json, database/registry/internships/index.json',
    },
    {
        /* counts.json is a count over the shipped files, and the export is not the last hand to
         * touch them: opportunities:health and jobs:health run after it and move a posting the
         * board no longer lists out of the file, so the export's figure described a list that no
         * longer existed by the time the guard read it. On 2 January the run died at
         * "drawableInternships: counts.json and the files it counts disagree (324 vs 317)" for
         * exactly that reason - the export counted 324, the archive removed seven, and nothing
         * wrote the number back. It runs last here, after every step that can change a counted
         * file, and it is the same producer the export calls, so the guard now compares one
         * definition against itself rather than two hands' arithmetic. */
        name: 'counts',
        command: [process.execPath, 'scripts/build/write-counts.js'],
        writes: 'frontend/data/counts.json',
    },
];

function main() {
    const skipNetwork = process.argv.includes('--skip-network');
    const ran = [];
    for (const step of STEPS) {
        if (skipNetwork && step.network) {
            console.log(`[derived] skipping ${step.name}: it reads the network and --skip-network was passed`);
            continue;
        }
        const [bin, ...args] = step.command;
        const run = spawnSync(bin, args, { cwd: ROOT, stdio: 'inherit' });
        if (run.error) {
            console.error(`[derived] ${step.name} could not start: ${run.error.message}`);
            console.error(`[derived] ${step.writes} is now out of date with the catalogue, and the commit must not happen`);
            process.exit(1);
        }
        if (run.status !== 0) {
            console.error(`[derived] ${step.name} failed with status ${run.status}: ${step.writes} still describes an older catalogue`);
            process.exit(run.status || 1);
        }
        ran.push(step.writes);
    }
    console.log(`[derived] rebuilt ${ran.length} derived file(s): ${ran.join(', ')}`);
}

if (require.main === module) {
    try {
        main();
    } catch (err) {
        console.error('[derived] failed:', err.message);
        process.exit(1);
    }
}

module.exports = { STEPS };
