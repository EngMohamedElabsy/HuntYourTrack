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
 *   3. frontend/data/cv-index.json           scripts/build-cv-index.js
 *      frontend/js/cv-engine.js              the same builder: the index the CV matcher reads and
 *                                            the browser copy of the matcher itself
 *   4. frontend/data/earth-pins.json         scripts/build/earth-pins.js
 *      the globe's pins and the provider totals they are counted from
 *   5. frontend/data/track-ladders.json      tools-roadmap/build.py
 *      the 31 ladders, generated from the catalogue: every step names a course id and copies that
 *      row's own title and provider, which is why a provider whose spelling moved left the shipped
 *      plan red
 *   6. frontend/data/course-instructors.json scripts/ingestion/coursera-instructors.js
 *      who teaches each Coursera course, from Coursera's own public API; a row the fetch just added
 *      has no name until this runs
 *
 * The checks that hold these files to the catalogue are the node suite (tests/course-shards,
 * tests/skill-courses-honest, tests/cv-index, tests/earth-pins, tests/course-instructors,
 * tests/date-fields, tests/field-map-placement) and scripts/ci/verify-course-shards.js +
 * scripts/ci/verify-ladder-build.js, which the nightly runs after this step. This script only
 * rebuilds; it never decides whether the result is right.
 *
 *   node scripts/build/rebuild-derived.js
 *   node scripts/build/rebuild-derived.js --skip-network   # everything except the Coursera read
 */
const { spawnSync } = require('child_process');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');

const STEPS = [
    {
        name: 'course shards',
        command: [process.execPath, 'scripts/build/course-shards.js'],
        writes: 'frontend/data/course-shards/',
    },
    {
        name: 'skill courses',
        command: [process.execPath, 'scripts/build/skill-courses.js'],
        writes: 'frontend/data/skill-courses.json',
    },
    {
        name: 'cv index and browser engine',
        command: [process.execPath, 'scripts/build-cv-index.js'],
        writes: 'frontend/data/cv-index.json, frontend/js/cv-engine.js',
    },
    {
        name: 'earth pins',
        command: [process.execPath, 'scripts/build/earth-pins.js'],
        writes: 'frontend/data/earth-pins.json',
    },
    {
        name: 'roadmap ladders',
        command: ['python3', 'tools-roadmap/build.py'],
        writes: 'frontend/data/track-ladders.json',
    },
    {
        name: 'coursera instructors',
        command: [process.execPath, 'scripts/ingestion/coursera-instructors.js'],
        writes: 'frontend/data/course-instructors.json',
        network: true,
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
