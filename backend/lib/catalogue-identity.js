'use strict';
/**
 * When two catalogue rows are the same course.
 *
 * The catalogue held 34,589 rows and 2,233 groups shared a normalised title and provider. Two
 * different shapes hide in that number, and only one of them is decidable from the file:
 *
 *   1,928 extra rows sit in groups where every row shares ONE enrollmentUrl. Field by field, those
 *   rows differ only on id, startDate, endDate, verifiedAt, enrolledCount and thumbnail - one course
 *   re-listed with a new session and a fresh picture. A student looking at two cards with the same
 *   name, the same provider and the same link is looking at one course.
 *
 *   757 extra rows sit in groups whose links differ. Same title and provider, different URL: either a
 *   second session under a new link or two courses that share a name. Nothing in the file decides
 *   that, so the key does not touch them.
 *
 * THE KEY IS TITLE + PROVIDER + LINK, and the field it is built on was chosen by looking at how
 * often the alternatives are empty: on this file level is empty on 88% of rows and source_url on 85%,
 * so a key on either would be a key on nothing - the mistake `region` invited on the internship file,
 * where the place lived in `location` and region was mostly blank.
 *
 * The survivor is the newest session: the row a student can still enrol in.
 */

/* The country vocabulary is asked here and in backend/lib/dataset-files.js, from one file, so the
   two cannot disagree about whether a label is a country. */
const { isCountryLabel } = require('./region-vocabulary');

const normalise = (value) => String(value === undefined || value === null ? '' : value)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

/** the identity of a course card: what it is called, who publishes it, and where it is enrolled */
function courseIdentity(row) {
    return [
        normalise(row && row.title),
        normalise(row && (row.provider || row.providerName)),
        normalise(row && row.enrollmentUrl),
    ].join('\u0000');
}

/** the session a row states, as a sortable string; '' when it states none */
function sessionOf(row) {
    const start = String((row && (row.startDate || row.endDate)) || '');
    return start;
}

/* THE FIELDS A PAIR IS ALLOWED TO DISAGREE ABOUT, and the ones it is not.
 *
 * The rows a fold merges are one course re-listed: the doc above says they differ only on id,
 * startDate, endDate, verifiedAt, enrolledCount and thumbnail. That claim was false for 1,343 of the
 * 1,944 pairs the 25 December fold decided - they also disagreed about `track`, and the survivor
 * rule (newest session) settled every one of them silently. Two ladders lost their last stage to it
 * before anyone knew: "Agriculture, Economics and Nature" was track agriculture on the row that left
 * and fintech on the row that stayed.
 *
 * Neither value wins by rule - the Coursera row's track is the provider's own domain through our
 * table, and the other row's was assigned when the row was added - so this does not pick one. It
 * names the disagreement in the fold declaration, where the floor and a person can both read it.
 */
const SESSION_FIELDS = new Set(['id', 'startDate', 'endDate', 'verifiedAt', 'enrolledCount', 'thumbnail']);
/* The three fields the identity is built from, normalised: a pair is one course BECAUSE these agree
   once case, spacing and punctuation are set aside, so a raw difference here is cosmetic and not a
   disagreement to record (40 pairs spell their title differently and 1 spells its link differently). */
const IDENTITY_FIELDS = new Set(['title', 'provider', 'providerName', 'enrollmentUrl']);

/** The fields two rows of one course state differently, beyond the session fields above. */
function fieldsThatDisagree(group) {
    const out = new Set();
    const rows = Array.isArray(group) ? group : [];
    for (let i = 0; i < rows.length; i += 1) {
        for (let j = i + 1; j < rows.length; j += 1) {
            const a = rows[i] || {};
            const b = rows[j] || {};
            for (const field of new Set([...Object.keys(a), ...Object.keys(b)])) {
                if (SESSION_FIELDS.has(field) || IDENTITY_FIELDS.has(field)) continue;
                const va = a[field] === undefined || a[field] === null ? '' : String(a[field]).trim();
                const vb = b[field] === undefined || b[field] === null ? '' : String(b[field]).trim();
                if (va && vb && va !== vb) out.add(field);
            }
        }
    }
    return [...out].sort();
}

/** the newer of two rows of the same course: the one with the later session, then the later id */
function newerSession(a, b) {
    const sa = sessionOf(a);
    const sb = sessionOf(b);
    if (sa !== sb) return sa > sb ? a : b;
    return String((b && b.id) || '') > String((a && a.id) || '') ? b : a;
}

/**
 * Fold the rows that are one course into one row each.
 *
 * Only rows that agree on all three parts of the identity are folded, so a group whose links differ
 * is left exactly as it is. A row with no title, provider or link is never folded: an empty key is
 * not an identity, and folding on one would merge unrelated courses.
 *
 * @param {object[]} rows
 * @returns {{rows: object[], groups: {ids: string[], kept: string}[], dropped: string[]}}
 */
function dedupeCatalogue(rows) {
    const list = Array.isArray(rows) ? rows.filter((row) => row && typeof row === 'object') : [];
    const byKey = new Map();
    for (const row of list) {
        const key = courseIdentity(row);
        if (!key.replace(/\u0000/g, '').trim()) continue;
        if (!normalise(row.title) || !normalise(row.provider || row.providerName) || !normalise(row.enrollmentUrl)) continue;
        if (!byKey.has(key)) byKey.set(key, []);
        byKey.get(key).push(row);
    }
    const keep = new Set(list);
    const groups = [];
    const dropped = [];
    const folded = new Map();
    const keptGroups = [];
    for (const group of byKey.values()) {
        if (group.length < 2) continue;
        const survivor = group.reduce((best, row) => newerSession(best, row), group[0]);
        /* THE SURVIVOR KEEPS WHAT THE ROWS IT REPLACES KNEW. The newer session wins the id, and on
           24 December the newer row carried the description in 1,943 of the 1,944 groups - but a row
           with a start date beats one without, so the one group where the older row had the date kept
           the row whose description was empty and lost the text. Which row wins is a decision about
           sessions; losing a field is not, and a fold that drops the only description of a course is
           a worse outcome than the duplicate it removed. So an empty field is filled from the rows
           being folded, and a field the survivor already states is never overwritten. */
        const filled = Object.assign({}, survivor);
        for (const row of group) {
            if (row === survivor) continue;
            for (const [field, value] of Object.entries(row)) {
                const empty = filled[field] === undefined || filled[field] === null || String(filled[field]).trim() === '';
                const has = value !== undefined && value !== null && String(value).trim() !== '';
                if (empty && has) filled[field] = value;
            }
        }
        if (Object.keys(filled).length !== Object.keys(survivor).length || Object.entries(filled).some(([k, v]) => survivor[k] !== v)) {
            folded.set(survivor, filled);
        }
        const ids = group.map((row) => String(row.id || ''));
        for (const row of group) {
            if (row === survivor) continue;
            keep.delete(row);
            dropped.push(String(row.id || ''));
        }
        groups.push({ ids, kept: String(survivor.id || ''), differs: fieldsThatDisagree(group) });
        keptGroups.push({ survivor, group });
    }
    /* A FOLD MAY NOT DELETE A COUNTRY.
       Uruguay has one course, and the catalogue held it twice: the harvest's own row named the
       country and carried no description, the Coursera row carried the description and named the
       region of the world the course sits in. Keeping the Coursera row is right - it is the session
       a student can enrol in, and it is the row with the text - but the country left with the row
       the fold dropped, and country-courses.json then held 132 keys against a floor of 133. A
       country a visitor can choose is not a field like another: losing the last row that names it
       takes it off the site, which is a worse outcome than the duplicate the fold removed.
       So the survivor takes a country label when the group is about to drop the only row that names
       it - and only then. The rows disagree on a place in 1,075 other groups, all of them countries
       that many surviving rows still name; moving those would be a change to the data dressed up as
       a fix. */
    const written = (row) => folded.get(row) || row;
    const countriesKept = new Set();
    for (const row of list) {
        if (!keep.has(row)) continue;
        const region = written(row).region;
        if (isCountryLabel(region)) countriesKept.add(String(region).trim().toLowerCase());
    }
    for (const { survivor, group } of keptGroups) {
        if (isCountryLabel(written(survivor).region)) continue;
        const lost = group
            .filter((row) => row !== survivor)
            .map((row) => String(row.region === null || row.region === undefined ? '' : row.region).trim())
            .find((label) => isCountryLabel(label) && !countriesKept.has(label.toLowerCase()));
        if (!lost) continue;
        folded.set(survivor, Object.assign({}, written(survivor), { region: lost }));
        countriesKept.add(lost.toLowerCase());
    }
    return { rows: list.filter((row) => keep.has(row)).map((row) => folded.get(row) || row), groups, dropped };
}

/**
 * The declaration the floor reads: every id this pass folded, the row that survived its group, and
 * the day it happened. It is produced here, by the pass that did the folding, and never written by
 * hand - a hand-written declaration is a permission slip, a produced one is a record.
 *
 * @param {{groups: {ids: string[], kept: string}[], dropped: string[]}} result
 * @param {string} [today]
 */
function declarationOf(result, today = new Date().toISOString().slice(0, 10)) {
    const groups = Array.isArray(result && result.groups) ? result.groups : [];
    const rows = [];
    const disagreements = {};
    for (const group of groups) {
        const differs = Array.isArray(group.differs) ? group.differs : [];
        for (const field of differs) disagreements[field] = (disagreements[field] || 0) + 1;
        for (const id of group.ids) {
            if (String(id) === String(group.kept)) continue;
            const row = { id: String(id), kept: String(group.kept) };
            if (differs.length) row.differs = differs.slice();
            rows.push(row);
        }
    }
    const named = Object.keys(disagreements).sort()
        .map((field) => `${field} in ${disagreements[field]} pair(s)`).join(', ');
    return {
        note: 'every catalogue id this pass folded into another because the two rows were one course (same title, provider and enrollment link); the floor reads this so a deliberate merge is declared and an accident is still a failure'
            + (named
                ? `. A pair is expected to differ only on id, startDate, endDate, verifiedAt, enrolledCount and thumbnail, and this pass also records the fields it stated differently beyond those: ${named}. The survivor keeps its own value - neither side wins a disagreement by rule - so the count is named here rather than decided silently.`
                : ''),
        folded: today,
        disagreements,
        rows,
    };
}

/**
 * The groups in a list that are one course: same title, same provider, same enrollmentUrl, two ids.
 * Named rather than counted, because an id is what someone acts on. Used by the export's refusal and
 * by the tests that hold it, so the guard and its proof ask one function.
 *
 * @param {object[]} rows
 * @returns {string[][]} one entry per group of two or more ids, each sorted
 */
function duplicateIdentities(rows) {
    const by = new Map();
    for (const row of rows || []) {
        const key = courseIdentity(row);
        if (!key || key.split('\u0000').some((part) => !part)) continue;
        if (!by.has(key)) by.set(key, []);
        by.get(key).push(String((row && row.id) || ''));
    }
    return [...by.values()].filter((ids) => ids.length > 1).map((ids) => ids.sort());
}

/**
 * The keys two catalogue records are matched on when a fetch is merged into the catalogue, in the
 * order they are trusted.
 *
 * THE ID COMES FIRST, AND THE URL SECOND, BECAUSE A COURSE KEEPS ITS ID WHEN THE SOURCE RENAMES IT.
 * The merge used to key on `enrollmentUrl || id`, so a course Coursera renamed - same id, new slug,
 * new title - was two different keys: the stored row survived under its old url and the fetched row
 * was appended beside it. On 29 December that shipped one id twice, "Write Effective Copilot
 * Prompts" and "Intelligent Assistant & Communication" under coursera-WeSA8eTKEfG3dBL_x6licQ, and
 * the seed refused the registry it was handed. The opportunities merge in the same script had
 * already been moved from `applyUrl || id` to the id for exactly this reason; this is the catalogue
 * half of that fix.
 *
 * The url stays a key because a hand-added row and a harvested row for one course carry different
 * ids and the same page, and those are one card. A row that matches on either key is the same
 * course, which is the rule; matching on the id alone would let the url pair split.
 *
 * @param {object} row a catalogue row
 * @returns {string[]} every key this row may be recognised by, the id first
 */
const CATALOGUE_ID_KEY = 'id:';

/** True when a key from catalogueMergeKeys is the row's identity rather than its page. */
function catalogueKeyIsIdentity(key) {
    return String(key || '').startsWith(CATALOGUE_ID_KEY);
}

function catalogueMergeKeys(row) {
    if (!row || typeof row !== 'object') return [];
    const keys = [];
    const id = String(row.id || '').trim();
    if (id) keys.push(`${CATALOGUE_ID_KEY}${id}`);
    const url = String(row.enrollmentUrl || '').trim();
    if (url) keys.push(`url:${url}`);
    return keys;
}

module.exports = {
    duplicateIdentities, dedupeCatalogue, declarationOf, courseIdentity, newerSession, normalise,
    catalogueMergeKeys, catalogueKeyIsIdentity, CATALOGUE_ID_KEY };
