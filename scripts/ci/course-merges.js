#!/usr/bin/env node
'use strict';
/*
 * The merge pass, committed, so the catalogue and the map it feeds are written by one run.
 *
 * THE DEFECT THIS CLOSES. The MIT term merge was run by hand: it dropped a term's row into its
 * newest term, wrote the dropped ids into the survivor's `mergedFrom`, and wrote
 * database/registry/merged-course-ids.json plus the browser copy frontend/js/course-ids.js from
 * them. No committed script wrote any of the three, so the harvest re-added every dropped id on the
 * next fetch and nothing noticed: on 15 December the catalogue carried 109 ids the map calls merged
 * away, and 80 pairs of two cards for one course. tests/course-drift-guards.test.js and
 * scripts/ci/verify-course-duplicates.js are the two checks that caught it.
 *
 * THE RULE, MEASURED BEFORE IT IS USED. Two rows are one course when the host of their enrolment
 * URL, the course number in its path and the normalised title all match. That rule was measured in
 * scripts/ci/verify-course-duplicates.js against the 10,069-row catalogue of 11 December: the host
 * and the number alone produced 119 false pairs (1.050 "Engineering Mechanics I" and "Solid
 * Mechanics" reuse a number across years), and adding the title left 3 pairs, all of them the real
 * defect. The survivor is the newest term, because that is the term a student should open; the
 * older row's own values are carried onto it where the survivor is empty, and the older id is
 * recorded in mergedFrom so a saved roadmap or favourite keeps resolving.
 *
 * WHAT IS WRITTEN WHERE.
 *   database/registry/course-corrections.json  a `removed` entry per dropped id, with mergedInto and
 *                                              the reason: this is what the seed filters on, so a
 *                                              re-harvest that writes the row again is filtered
 *   database/registry/courses-catalog.json     the survivor with the carried fields and mergedFrom;
 *   database/mongodb/courses-catalog.json        the dropped row gone from both copies the fetch writes
 *   database/registry/merged-course-ids.json   regenerated from the survivors' mergedFrom and the
 *                                              corrections document, so it cannot disagree with them
 *   frontend/js/course-ids.js                  the browser copy of that map, regenerated with it
 *   database/registry/known-duplicate-courses.json
 *                                              a pair parked between the merge being recorded and the
 *                                              export shipping it; deleted once the shipped catalogue
 *                                              no longer holds the pair
 *
 *   node scripts/ci/course-merges.js --apply    apply the merges already recorded (nightly, after the fetch)
 *   node scripts/ci/course-merges.js --record   decide the pairs the duplicate guard finds, record them,
 *                                               then apply (nightly, before --apply; a person may run it too)
 *   node scripts/ci/course-merges.js --prune    delete known-duplicate entries whose pair has shipped
 *   node scripts/ci/course-merges.js --check    compare and write nothing; exit 1 on drift
 *
 * --check is the gate. It does not re-derive the merge rule; it holds the four files to each other:
 * every recorded merge is applied in the seed's input, the map is what the catalogue's mergedFrom and
 * the corrections document say it is, and the browser copy is that map.
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');
const REGISTRY = path.join(ROOT, 'database', 'registry');
const CATALOGUE = path.join(REGISTRY, 'courses-catalog.json');
const SHIPPED = path.join(ROOT, 'frontend', 'data', 'courses-catalog.json');
const CORRECTIONS = path.join(REGISTRY, 'course-corrections.json');
const MAP = path.join(REGISTRY, 'merged-course-ids.json');
const BROWSER = path.join(ROOT, 'frontend', 'js', 'course-ids.js');
const KNOWN = path.join(REGISTRY, 'known-duplicate-courses.json');

const { isEmpty } = require(path.join(ROOT, 'backend', 'lib', 'course-enrichment.js'));
const { recordDropped } = require(path.join(ROOT, 'backend', 'lib', 'catalogue-copies.js'));
const { duplicateGroups, courseKey } = require(path.join(ROOT, 'scripts', 'ci', 'verify-course-duplicates.js'));

const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));

/**
 * Follow a merged-away id to the row that answers for it. A survivor that is itself merged away
 * would be a chain, and frontend/js/course-ids.js resolves one hop at a time on purpose: the map
 * must name the row a page can actually draw.
 */
function resolveId(id, alias) {
    let key = String(id == null ? '' : id);
    for (let hop = 0; hop < 10; hop += 1) {
        const next = alias[key];
        if (next === undefined || String(next) === key) return key;
        key = String(next);
    }
    return key;
}
const writeJson = (file, value) => fs.writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`, 'utf8');

/** Fields a merge may carry: what a card shows, not the identity of the row it came from. */
const CARRIED_FIELDS = [
    // track and faculty are what place a course on the map, so a merge that leaves the survivor
    // without them takes the course off the field its own row named: 24.01 Classics of Western
    // Philosophy lost both when its older term was merged into the newer one, and the field map
    // drew the survivor on the unplaced core until this line existed
    'title', 'description', 'skills', 'thumbnail', 'level', 'duration', 'certificate', 'language',
    'track', 'faculty',
    'rating', 'reviewsCount', 'startDate', 'endDate', 'source_url', 'topics', 'courseNumber',
    'asTaughtIn', 'license', 'licenseUrl', 'licenseSource', 'region', 'isFree', 'enrolledCount',
];
/** The identity of the row itself; a merge never moves these onto the survivor. */
const NEVER_CARRIED = new Set(['id', 'enrollmentUrl', 'mergedFrom', 'provider', 'platform']);

const termsOf = (row) => {
    const sources = [String(row && row.asTaughtIn ? row.asTaughtIn : ''), String((row && row.enrollmentUrl) || '')];
    for (const text of sources) {
        const named = /\b(spring|summer|fall|winter|january|iap)\s+(\d{4})\b/i.exec(text);
        if (named) return { season: named[1].toLowerCase(), year: Number(named[2]) };
        const inPath = /-(spring|summer|fall|winter|january|iap)-(\d{4})\b/i.exec(text);
        if (inPath) return { season: inPath[1].toLowerCase(), year: Number(inPath[2]) };
    }
    return null;
};

const SEASON_RANK = { january: 1, iap: 2, spring: 3, summer: 4, fall: 5, winter: 6 };

/** the newest term wins; a row with no term is older than one with a term; then the fuller row */
function newerTerm(a, b) {
    const ta = termsOf(a);
    const tb = termsOf(b);
    if (ta && tb) {
        if (ta.year !== tb.year) return ta.year > tb.year;
        const sa = SEASON_RANK[ta.season] || 0;
        const sb = SEASON_RANK[tb.season] || 0;
        if (sa !== sb) return sa > sb;
    } else if (ta || tb) {
        return Boolean(ta);
    }
    const filled = (row) => Object.keys(row || {}).filter((k) => !isEmpty(row[k])).length;
    if (filled(a) !== filled(b)) return filled(a) > filled(b);
    return String(a.id) < String(b.id);
}

/** the fields the survivor takes from the dropped row, and the values it takes */
function carryOf(survivor, dropped) {
    const carried = [];
    for (const field of CARRIED_FIELDS) {
        if (NEVER_CARRIED.has(field)) continue;
        if (!isEmpty(survivor[field])) continue;
        if (isEmpty(dropped[field])) continue;
        carried.push(field);
    }
    return carried;
}

function applyCarry(survivor, dropped, carried) {
    for (const field of carried) {
        survivor[field] = Array.isArray(dropped[field]) ? dropped[field].slice() : dropped[field];
    }
}

/**
 * {droppedId: {survivor, reason}} from all three places a merge is recorded.
 *
 * The map is the record: an id in it was merged away, whether the merge was decided by this pass
 * tonight or by the term merge in December, and the fetch brings it back every night either way.
 * The corrections document and the known-duplicate registry are the other two halves: the seed
 * filters on the first, and the duplicate guard reads the second while a pair waits on the export.
 */
function recordedMerges(corrections, known, alias) {
    const merges = new Map();
    for (const entry of corrections.removed || []) {
        if (!entry || !entry.mergedInto) continue;
        merges.set(String(entry.id), { survivor: String(entry.mergedInto), reason: String(entry.reason || '') });
    }
    for (const entry of (known && known.pairs) || []) {
        const merge = (entry && entry.merge) || {};
        if (!merge.dropped || !merge.survivor) continue;
        if (merges.has(String(merge.dropped))) continue;
        merges.set(String(merge.dropped), { survivor: String(merge.survivor), reason: String(entry.key || '') });
    }
    for (const [dropped, survivor] of Object.entries(alias || {})) {
        if (merges.has(String(dropped))) continue;
        merges.set(String(dropped), { survivor: String(survivor), reason: 'recorded in merged-course-ids.json' });
    }
    // every survivor resolves through the map, so no merge points at a row that is itself merged away
    for (const merge of merges.values()) merge.survivor = resolveId(merge.survivor, alias || {});
    return merges;
}

/**
 * Apply every recorded merge to the seed's input.
 * @returns {{rows: object[], removed: string[], carried: Map<string,string[]>}}
 */
function applyMerges(rows, merges) {
    const byId = new Map(rows.map((row) => [String(row.id), row]));
    const removed = [];
    const carried = new Map();
    for (const [droppedId, merge] of merges) {
        const survivor = byId.get(merge.survivor);
        if (!survivor) {
            throw new Error(`${droppedId} is recorded as merged into ${merge.survivor}, and no row with that id exists: the merge would point a saved roadmap at nothing`);
        }
        const dropped = byId.get(droppedId);
        if (dropped) {
            const fields = carryOf(survivor, dropped);
            applyCarry(survivor, dropped, fields);
            carried.set(droppedId, fields);
            // an id this row answered for now answers for the survivor: dropping it without moving
            // its mergedFrom entries would break the saved roadmap that resolves through them
            if (!Array.isArray(survivor.mergedFrom)) survivor.mergedFrom = [];
            for (const entry of dropped.mergedFrom || []) {
                const id = String(entry && entry.id ? entry.id : entry);
                if (!id || id === String(survivor.id)) continue;
                const known = survivor.mergedFrom.some((have) => String(have && have.id ? have.id : have) === id);
                if (!known) survivor.mergedFrom.push(entry);
            }
            removed.push(droppedId);
            byId.delete(droppedId);
        }
        // the survivor states what it answers for, whether or not the dropped row came back tonight
        if (!Array.isArray(survivor.mergedFrom)) survivor.mergedFrom = [];
        const already = survivor.mergedFrom.some((entry) => String(entry && entry.id ? entry.id : entry) === droppedId);
        if (!already) {
            const term = (dropped && dropped.asTaughtIn) || '';
            survivor.mergedFrom.push(term ? { id: droppedId, term: String(term) } : { id: droppedId });
        }
    }
    const kept = rows.filter((row) => !removed.includes(String(row.id)));
    return { rows: kept, removed, carried };
}

/** the alias map the catalogue and the corrections document imply */
function mapFrom(rows, corrections) {
    const alias = {};
    for (const row of rows) {
        if (!Array.isArray(row.mergedFrom)) continue;
        for (const entry of row.mergedFrom) {
            const id = String(entry && entry.id ? entry.id : entry);
            if (id) alias[id] = String(row.id);
        }
    }
    for (const entry of corrections.removed || []) {
        if (entry && entry.mergedInto) alias[String(entry.id)] = String(entry.mergedInto);
    }
    const sorted = {};
    for (const key of Object.keys(alias).sort()) sorted[key] = alias[key];
    return sorted;
}

function mapDocument(alias, note) {
    return {
        note: note || 'ids merged away by the MIT term merge, mapped to the surviving row; a saved roadmap or favourite stores an id and must keep resolving through this map. Generated by the merge pass, never edited by hand.',
        count: Object.keys(alias).length,
        alias,
    };
}

/** rewrite only the literal in the browser copy, so its header prose is not touched */
function browserCopyOf(current, alias) {
    const marker = 'window.HYT_COURSE_ALIASES = ';
    const at = current.indexOf(marker);
    if (at === -1) throw new Error('frontend/js/course-ids.js no longer carries window.HYT_COURSE_ALIASES, so the map cannot be written into it');
    const start = at + marker.length;
    const end = current.indexOf(';\n', start);
    if (end === -1) throw new Error('frontend/js/course-ids.js does not end its map with a semicolon and a newline');
    return `${current.slice(0, start)}${JSON.stringify(alias)}${current.slice(end)}`;
}

/**
 * Drop the field fixes for rows a merge has taken out of the catalogue.
 *
 * `removed` is the filter the seed and the catalogue writer apply, so an entry there stays: it is
 * what keeps a row the fetch brings back every night out of the catalogue. The `corrections` array
 * is the other thing - a per-row fix (a language the source states, a description that is a title) -
 * and a fix keyed to an id nobody can see is a fact about a row that does not exist. It was also
 * reported as "not in the catalogue" by every check that walks the list, which reads as a typo and
 * costs a run to interpret. The row is gone, so its fix goes with it, and removed-rows-dropped.json
 * records who took it and when.
 *
 * @returns {{doc: object, pruned: string[]}}
 */
function pruneCorrections(corrections, removedIds) {
    const gone = new Set((removedIds || []).map(String));
    const list = Array.isArray(corrections && corrections.corrections) ? corrections.corrections : [];
    const pruned = list.filter((entry) => gone.has(String(entry && entry.id))).map((entry) => String(entry.id));
    if (!pruned.length) return { doc: corrections, pruned };
    return {
        doc: Object.assign({}, corrections, { corrections: list.filter((entry) => !gone.has(String(entry && entry.id))) }),
        pruned,
    };
}

/** decide the pairs the duplicate guard finds, and write the decision where the pipeline reads it */
function record(rows, corrections, known, today) {
    const groups = duplicateGroups(rows);
    const map = readJson(MAP).alias || {};
    const survivors = new Set(Object.values(map).map(String));
    const entries = new Map((known.pairs || []).map((entry) => [String(entry.key), entry]));
    const removed = new Map((corrections.removed || []).map((entry) => [String(entry.id), entry]));
    const decisions = [];
    for (const [key, group] of groups) {
        if (entries.has(key)) continue; // already recorded, and --apply is what carries it
        // a survivor that already answers for a merged id keeps the job, so a merge never moves a
        // row out from under the ids a student's saved plan already resolves through
        // a row the map already merged away cannot survive this one: it would make the survivor an
        // alias, and a saved id resolves one hop
        const candidates = group.filter((row) => !(String(row.id) in map));
        if (!candidates.length) continue;
        const stable = candidates.filter((row) => survivors.has(String(row.id)));
        let survivor = null;
        if (stable.length === 1) survivor = stable[0];
        if (!survivor) {
            survivor = candidates.slice(1).reduce((best, row) => (newerTerm(row, best) ? row : best), candidates[0]);
        }
        const dropped = group.filter((row) => String(row.id) !== String(survivor.id));
        if (!dropped.length) continue;
        const carried = [];
        for (const row of dropped) {
            for (const field of carryOf(survivor, row)) if (!carried.includes(field)) carried.push(field);
            if (!removed.has(String(row.id))) {
                removed.set(String(row.id), {
                    id: String(row.id),
                    enrollmentUrl: row.enrollmentUrl,
                    reason: `the same course as ${survivor.id} (${key}): the newest term survives, the older term's row was merged into it`,
                    removed: today,
                    mergedInto: String(survivor.id),
                });
            }
        }
        entries.set(key, {
            key,
            ids: group.map((row) => String(row.id)).sort(),
            status: 'pending-export',
            merge: {
                dropped: String(dropped[0].id),
                survivor: String(survivor.id),
                carried: carried.length ? carried : ['mergedFrom'],
                recorded: today,
            },
        });
        decisions.push({ key, survivor: String(survivor.id), dropped: dropped.map((row) => String(row.id)), carried });
    }
    const pairs = [...entries.values()].sort((a, b) => String(a.key).localeCompare(String(b.key)));
    return {
        corrections: Object.assign({}, corrections, { removed: [...removed.values()] }),
        known: Object.assign({}, known, { count: pairs.length, pairs }),
        decisions,
    };
}

function prune(known, shippedRows) {
    const groups = duplicateGroups(shippedRows);
    const kept = (known.pairs || []).filter((entry) => groups.has(String(entry.key)));
    const dropped = (known.pairs || []).length - kept.length;
    return { known: Object.assign({}, known, { count: kept.length, pairs: kept }), dropped };
}

function check() {
    const problems = [];
    const registryRows = readJson(CATALOGUE);
    const corrections = readJson(CORRECTIONS);
    const known = readJson(KNOWN);
    const mapDoc = readJson(MAP);
    const merges = recordedMerges(corrections, known, mapDoc.alias || {});
    const registryIds = new Set(registryRows.map((row) => String(row.id)));

    for (const [dropped, merge] of merges) {
        if (registryIds.has(dropped)) problems.push(`${dropped} is recorded as merged into ${merge.survivor} and is still in database/registry/courses-catalog.json, the seed's input`);
        if (!registryIds.has(merge.survivor)) problems.push(`${dropped} is recorded as merged into ${merge.survivor}, and the seed's input holds no such row`);
    }
    const implied = mapFrom(registryRows, corrections);
    const recorded = mapDoc.alias || {};
    const impliedKeys = Object.keys(implied).sort();
    const recordedKeys = Object.keys(recorded).sort();
    const missing = impliedKeys.filter((id) => !(id in recorded));
    const extra = recordedKeys.filter((id) => !(id in implied));
    const wrong = impliedKeys.filter((id) => id in recorded && String(recorded[id]) !== String(implied[id]));
    if (missing.length) problems.push(`${missing.length} merged-away id(s) are recorded in the catalogue or the corrections document and not in merged-course-ids.json (first: ${missing.slice(0, 5).join(', ')})`);
    if (extra.length) problems.push(`${extra.length} id(s) are in merged-course-ids.json and no row or correction names them (first: ${extra.slice(0, 5).join(', ')})`);
    if (wrong.length) problems.push(`${wrong.length} id(s) resolve to a different row in the map than the catalogue says (first: ${wrong.slice(0, 5).map((id) => `${id}: map ${recorded[id]} / catalogue ${implied[id]}`).join('; ')})`);
    if (Number(mapDoc.count) !== recordedKeys.length) problems.push(`merged-course-ids.json says ${mapDoc.count} alias(es) and carries ${recordedKeys.length}`);
    const browser = browserCopyOf(fs.readFileSync(BROWSER, 'utf8'), recorded);
    if (browser !== fs.readFileSync(BROWSER, 'utf8')) problems.push('frontend/js/course-ids.js is not the map in merged-course-ids.json');
    return problems;
}

function main() {
    const args = process.argv.slice(2);
    const want = (flag) => args.includes(flag);
    const today = new Date().toISOString().slice(0, 10);

    if (want('--check')) {
        const problems = check();
        if (problems.length) {
            for (const problem of problems) console.error(`COURSE-MERGES ${problem}`);
            console.error('COURSE-MERGES the merge map, the catalogue and the corrections document disagree; run node scripts/ci/course-merges.js --apply');
            process.exit(1);
        }
        const mapDoc = readJson(MAP);
        console.log(`ok course merges: ${mapDoc.count} merged-away id(s), none of them in the seed's input, and the browser copy is the same map`);
        return;
    }

    if (want('--prune')) {
        const known = readJson(KNOWN);
        const result = prune(known, readJson(SHIPPED));
        if (result.dropped) writeJson(KNOWN, result.known);
        console.log(`[merges] pruned ${result.dropped} known-duplicate entr${result.dropped === 1 ? 'y' : 'ies'} whose pair the shipped catalogue no longer holds; ${result.known.count} left`);
        return;
    }

    if (!want('--apply') && !want('--record')) {
        console.error([
            'usage: node scripts/ci/course-merges.js [--apply|--record|--prune|--check]',
            '',
            '  --apply   remove the rows the recorded merges cover from the catalogue and the shipped excerpt,',
            '            rewrite the map and the browser copy. This is the command that takes a merged-away',
            '            row out of the seed input, and the one --check names when it refuses.',
            '  --record  decide the pairs the duplicate guard finds, record them, then apply (nightly).',
            '  --prune   housekeeping on known-duplicate-courses.json only, after the export: it drops the',
            '            entries whose pair the shipped catalogue no longer holds. It does NOT remove merged',
            '            rows from the catalogue or the shipped excerpt, and when no pair has shipped it writes',
            '            nothing and exits 0 on a tree --check still refuses. That refusal wants --apply.',
            '  --check   compare and write nothing; exit 1 on drift.',
        ].join('\n'));
        process.exit(2);
    }

    const registryRows = readJson(CATALOGUE);
    const corrections = readJson(CORRECTIONS);
    const known = readJson(KNOWN);

    let nextCorrections = corrections;
    let nextKnown = known;
    let newRecords = 0;
    if (want('--record')) {
        const decided = record(registryRows, corrections, known, today);
        nextCorrections = decided.corrections;
        nextKnown = decided.known;
        newRecords = decided.decisions.length;
        for (const decision of decided.decisions) {
            console.log(`[merges] ${decision.key}: ${decision.dropped.join(', ')} -> ${decision.survivor}${decision.carried.length ? ` (carried ${decision.carried.join(', ')})` : ''}`);
        }
        if (decided.decisions.length) {
            writeJson(CORRECTIONS, nextCorrections);
            writeJson(KNOWN, nextKnown);
        }
        console.log(`[merges] recorded ${decided.decisions.length} new pair(s)`);
    }

    const merges = recordedMerges(nextCorrections, nextKnown, readJson(MAP).alias || {});
    const applied = applyMerges(registryRows, merges);
    writeJson(CATALOGUE, applied.rows);
    /* A row the merge took out carries a per-row fix nobody can apply any more. `removed` stays -
       it is the filter that keeps the row out when the fetch brings it back - and the fix goes. */
    const pruned = pruneCorrections(nextCorrections, applied.removed);
    if (pruned.pruned.length) {
        nextCorrections = pruned.doc;
        writeJson(CORRECTIONS, nextCorrections);
        console.log(`[merges] dropped ${pruned.pruned.length} correction(s) for rows this run merged away: ${pruned.pruned.slice(0, 5).join(', ')}${pruned.pruned.length > 5 ? ', ...' : ''}`);
    }
    /* A merge takes rows out of the catalogue and lists them as removals, so the guard that refuses
     * a removal whose row the catalogue does not hold sees an id no catalogue has. It reads the
     * writers' own record to tell a removal that was applied from an id that was never real, and a
     * merge is a writer: without this line, run 63's own merge (mit-learn-3345 into mit-learn-117452)
     * read as a typo and stopped the night at its test step. */
    if (applied.removed.length) {
        const recordedDrops = recordDropped(
            applied.removed.map((id) => ({ id, reason: `merged into ${(merges.get(String(id)) || {}).survivor || 'another row'}` })),
            { root: ROOT, today }
        );
        if (recordedDrops.added) console.log(`[merges] recorded ${recordedDrops.added} merged-away id(s) in the writers' dropped record`);
    }
    const alias = mapFrom(applied.rows, nextCorrections);
    const mapDoc = readJson(MAP);
    writeJson(MAP, mapDocument(alias, mapDoc.note));
    const currentBrowser = fs.readFileSync(BROWSER, 'utf8');
    fs.writeFileSync(BROWSER, browserCopyOf(currentBrowser, alias), 'utf8');
    // the count the floor needs: a decided merge is the one reason a run may ship fewer rows, so
    // scripts/ci/data-floor.js --sync is told how many this run removed and refuses a fall any
    // larger than that
    const at = args.indexOf('--report');
    const report = at === -1 ? '/tmp/course-merges-applied.json' : args[at + 1];
    if (report) {
        fs.writeFileSync(report, `${JSON.stringify({
            removed: applied.removed.length,
            /* The ids, not only the count. A removal this run recorded names a row the merge has just
             * taken out of the catalogue, so by the time the export asks "did this removal find its
             * row" the answer is that it did - the merge found it and removed it. Without the ids the
             * export can only see a removal pointing at a row no catalogue holds, which is exactly the
             * shape of a stale entry, and it stops the night. */
            removedIds: applied.removed,
            rows: applied.rows.length,
            mapped: Object.keys(alias).length,
            recorded: want('--record') ? newRecords : 0,
            at: new Date().toISOString(),
        }, null, 2)}\n`, 'utf8');
    }
    /* The ids, not only the count. A merge takes a row out of the catalogue and answers for it from
       the survivor, so the survivor's mergedFrom is where the record lives - but a run that folds 125
       rows and prints "125" leaves the reader to open a 38 MB file and diff it by hand to find out
       which. On 24 December 23 rows were missing from the tree a run built and this line, and the
       merge report it writes to /tmp, were the only records of what the pass had done. */
    const folded = applied.removed.slice(0, 25).join(', ');
    console.log(`[merges] applied ${applied.removed.length} merge(s) to the seed's input, ${applied.rows.length} row(s) left, ${Object.keys(alias).length} merged-away id(s) mapped${applied.removed.length ? `: ${folded}${applied.removed.length > 25 ? `, and ${applied.removed.length - 25} more` : ''}` : ''}`);
}

if (require.main === module) {
    try {
        main();
    } catch (err) {
        console.error('[merges] failed:', err.message);
        process.exit(1);
    }
}

module.exports = { applyMerges, recordedMerges, mapFrom, mapDocument, browserCopyOf, record, prune, check, newerTerm, carryOf, pruneCorrections };
