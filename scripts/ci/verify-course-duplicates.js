/*
 * Fail the build when the catalogue holds the same course twice, or when a pair is parked here
 * with no merge recorded behind it.
 *
 * One defect put two cards for MIT 1.040 Project Management in the catalogue: the OpenCourseWare
 * scrape and the MIT Learn feed each produced a row for the same subject, one for the spring-2009
 * term and one for spring-2004. Neither row was wrong on its own, and every cheap identity rule
 * misses it, so the rule below is the one that was measured to work:
 *
 *   host of enrollmentUrl + the course number in its path + the normalised title
 *
 * What was measured on the shipped catalogue before choosing it (10,069 rows, 11 Dec):
 *
 *   provider + title + level                76 extra rows in 59 groups, all different courses
 *                                           that share a title, e.g. two Coursera courses both
 *                                           called "Google Workspace ..."
 *   provider + title + level + language     62 extra rows in 50 groups, same story
 *   identical enrollmentUrl                  8 extra rows in  6 groups, and every one is a
 *                                           programme index page several courses enrol through
 *   identical source_url                     0 extra rows: the harvest already gives each row
 *                                           its own page
 *   host + course number                   119 extra rows in 94 groups, and the samples are
 *                                           different subjects that reuse a number across years
 *                                           (1.050 "Engineering Mechanics I" and "Solid
 *                                           Mechanics"), so a number alone is not an identity
 *   host + number + title                    3 extra rows in  3 groups, and all three are the
 *                                           defect: an OCW scrape row and a mit-learn feed row
 *                                           for the same subject in different terms
 *
 * Level and language are deliberately not part of the identity: the scraped row carries them and
 * the feed row does not, so including them would make the two rows look different, which is the
 * bug wearing a disguise.
 *
 * What this cannot see, and says so rather than guessing: a course whose URL carries no number
 * has no identity here, so a duplicate of it is not caught. That is most providers. The rule
 * covers the shape that produced the defect, which is one provider read twice.
 *
 * A pair cannot be fixed by editing the shipped catalogue, because the export writes those files
 * from the database and the next run would put the rows back. So a pair that exists today is
 * named in database/registry/known-duplicate-courses.json with a status of pending-export, and
 * this check refuses to accept that name unless the merge is recorded where the pipeline reads it:
 *
 *   - the corrections document has a `removed` entry for the dropped id, with mergedInto naming
 *     the survivor, which is what the seed filters on;
 *   - the registry catalogue no longer holds the dropped id, and still holds the survivor, so the
 *     seed's input already carries the merged row;
 *   - the pair is what the shipped catalogue still holds, so an entry cannot describe a pair that
 *     is not there.
 *
 * The last one means the list can only shrink: once the export has written the merged catalogue,
 * the pair is gone from the shipped files and the entry must be deleted in that same commit.
 *
 * What this check fails on:
 *
 *   - a pair in the catalogue that the registry does not name              -> red, with both ids
 *   - a named pair with no merge recorded in the corrections document      -> red, a parked pair
 *   - a named pair whose dropped id is still in the registry catalogue     -> red, the merge was
 *                                                                            recorded and not applied
 *   - a registry entry with no pair behind it                             -> red, the list shrinks
 *   - a registry entry whose ids are not the pair's ids                    -> red, so an edit to the
 *                                                                            baseline cannot hide a row
 *
 *   node scripts/ci/verify-course-duplicates.js
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');
const CATALOGUE = path.join(ROOT, 'frontend', 'data', 'courses-catalog.json');
const KNOWN = path.join(ROOT, 'database', 'registry', 'known-duplicate-courses.json');
const CORRECTIONS = path.join(ROOT, 'database', 'registry', 'course-corrections.json');
const REGISTRY_CATALOGUE = path.join(ROOT, 'database', 'registry', 'courses-catalog.json');

/** lowercase, strip punctuation, collapse whitespace: "Project  Management" -> "project management" */
function normaliseTitle(value) {
    return String(value || '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, ' ')
        .trim();
}

function hostOf(url) {
    try {
        return new URL(String(url || '').trim()).host.replace(/^www\./, '').toLowerCase();
    } catch (error) {
        return '';
    }
}

/**
 * The course number a URL carries, as "1.040": OCW paths look like /courses/1-040-project-management-spring-2009/.
 * A one- or two-digit department and a two- or three-digit number, so 18.01 and 1.040 both land.
 */
function courseNumber(url) {
    const match = String(url || '').match(/(?:^|\/)(\d{1,2})[-.](\d{2,3})[-.]/);
    return match ? `${match[1]}.${match[2]}` : '';
}

/**
 * The identity of a row, or '' when the row's URL cannot prove one. Empty means "not checked",
 * never "unique": a row with no number in its URL is out of this check's reach by design.
 */
function courseKey(row) {
    if (!row) return '';
    const host = hostOf(row.enrollmentUrl);
    const number = courseNumber(row.enrollmentUrl) || courseNumber(row.source_url);
    const title = normaliseTitle(row.title);
    if (!host || !number || !title) return '';
    return `${host}#${number}#${title}`;
}

/**
 * @param {object[]} rows catalogue rows
 * @returns {Map<string, object[]>} identity -> rows carrying it, for identities carried twice or more
 */
function duplicateGroups(rows) {
    const byKey = new Map();
    for (const row of Array.isArray(rows) ? rows : []) {
        const key = courseKey(row);
        if (!key) continue;
        if (!byKey.has(key)) byKey.set(key, []);
        byKey.get(key).push(row);
    }
    const duplicated = new Map();
    for (const [key, group] of byKey) if (group.length > 1) duplicated.set(key, group);
    return duplicated;
}

/**
 * @param {object[]} rows the shipped catalogue rows
 * @param {{pairs?: object[], count?: number}} known the registry document
 * @param {{removed?: Map<string, object>, registryIds?: Set<string>}} pipeline where the merge is
 *        recorded and what the seed's own input holds
 * @returns {string[]} problems; empty means every duplicate is a named, recorded, unexported merge
 */
function verify(rows, known, pipeline) {
    const problems = [];
    const groups = duplicateGroups(rows);
    const entries = (known && Array.isArray(known.pairs) ? known.pairs : []).slice();
    const removed = (pipeline && pipeline.removed) || new Map();
    const registryIds = (pipeline && pipeline.registryIds) || null;
    const byKey = new Map();
    for (const entry of entries) {
        const key = String((entry && entry.key) || '');
        if (!key) {
            problems.push('a registry entry has no key, so it cannot name the pair it allows');
            continue;
        }
        if (byKey.has(key)) problems.push(`${key}: named twice in the registry`);
        byKey.set(key, entry);
    }

    for (const [key, group] of groups) {
        const ids = group.map((row) => String(row.id)).sort();
        const entry = byKey.get(key);
        if (!entry) {
            problems.push(`${key}: ${ids.join(' and ')} are the same course and the registry does not name the pair`);
            continue;
        }
        const named = (Array.isArray(entry.ids) ? entry.ids.map(String) : []).sort();
        if (named.join('|') !== ids.join('|')) {
            problems.push(`${key}: the registry names ${named.join(' and ')}, the catalogue holds ${ids.join(' and ')}`);
        }
    }

    for (const [key, entry] of byKey) {
        if (!groups.has(key)) {
            problems.push(`${key}: the registry allows a duplicate the catalogue no longer holds (${(entry.ids || []).join(' and ')}); delete the entry`);
            continue;
        }
        const merge = entry.merge || {};
        const dropped = String(merge.dropped || '');
        const survivor = String(merge.survivor || '');
        if (!dropped || !survivor) {
            problems.push(`${key}: named with no merge recorded, so nothing stops the pair shipping forever`);
            continue;
        }
        const correction = removed.get(dropped);
        if (!correction || String(correction.mergedInto || '') !== survivor) {
            problems.push(`${key}: ${dropped} is not recorded as merged into ${survivor} in database/registry/course-corrections.json, which is what the seed filters on`);
        }
        if (registryIds) {
            if (registryIds.has(dropped)) {
                problems.push(`${key}: ${dropped} is still in database/registry/courses-catalog.json, the seed's input, so the merge is recorded and not applied`);
            }
            if (!registryIds.has(survivor)) {
                problems.push(`${key}: the survivor ${survivor} is not in database/registry/courses-catalog.json`);
            }
        }
    }

    if (known && Number(known.count) !== entries.length) {
        problems.push(`the registry says ${known.count} pair(s) and lists ${entries.length}`);
    }
    return problems;
}

function loadInputs() {
    const catalogue = JSON.parse(fs.readFileSync(CATALOGUE, 'utf8'));
    const rows = Array.isArray(catalogue) ? catalogue : catalogue.courses || [];
    const known = JSON.parse(fs.readFileSync(KNOWN, 'utf8'));
    const corrections = JSON.parse(fs.readFileSync(CORRECTIONS, 'utf8'));
    const registryRows = JSON.parse(fs.readFileSync(REGISTRY_CATALOGUE, 'utf8'));
    const pipeline = {
        removed: new Map((corrections.removed || []).map((entry) => [String(entry.id), entry])),
        registryIds: new Set((Array.isArray(registryRows) ? registryRows : []).map((row) => String(row.id))),
    };
    return { rows, known, pipeline };
}

function main() {
    const { rows, known, pipeline } = loadInputs();
    const problems = verify(rows, known, pipeline);
    if (problems.length) {
        for (const problem of problems) console.error(`DUPLICATE-COURSE ${problem}`);
        console.error(`DUPLICATE-COURSE ${problems.length} problem(s): a second card for one course is a defect the catalogue cannot explain, and a named pair has to have its merge recorded where the seed reads it`);
        process.exit(1);
    }
    const groups = duplicateGroups(rows);
    const pending = (known.pairs || []).length;
    console.log(`ok course duplicates: ${groups.size} pair(s) in ${rows.length} catalogue row(s), ${pending} of them recorded as merged in the seed's input and waiting on the export, and no pair the registry does not name`);
}

if (require.main === module) main();

module.exports = { verify, duplicateGroups, courseKey, courseNumber, hostOf, normaliseTitle, loadInputs, main, CATALOGUE, KNOWN, CORRECTIONS, REGISTRY_CATALOGUE };
