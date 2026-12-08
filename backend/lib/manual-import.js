'use strict';
/*
 * Import a CSV of factual cards.
 *
 * The Egypt lane produces hundreds of cards as facts only - a title, a subject label and a link,
 * with no description and no image, because the platforms that run them grant no republication
 * licence. Nobody is going to type those into a form one at a time, so the admin takes a CSV.
 *
 * The rule this module exists to keep: an imported row is exactly as strict as a typed one. Every
 * row goes through the same normaliseEntry, the same link check and the same validateRow the single
 * entry form uses, and every row is written with its provenance - which file it came from, who
 * imported it, and which page its facts were read from.
 *
 * All or nothing. Every row is validated first and nothing is written until all of them pass, so a
 * file with one bad row writes no rows at all and says which line failed and why. A silent partial
 * import is the failure mode this design refuses.
 *
 * Re-importing the same file updates rather than duplicates: a row's id is derived from its URL, so
 * the second import replaces the first and keeps the original author and date.
 */

const manual = require('./manual-postings');

// Column names as they arrive, mapped to the fields the validator already knows. A file may name
// its columns however its author likes as long as one of these words is in the header.
const ALIASES = {
    title: ['title', 'name', 'course', 'course title', 'job title', 'role', 'programme', 'program'],
    provider: ['provider', 'institution', 'organisation', 'organization', 'company', 'university', 'provider name'],
    url: ['url', 'link', 'website', 'course url', 'link out', 'page', 'href'],
    kind: ['kind', 'row kind', 'entry kind'],
    track: ['subject', 'subject label', 'category', 'track', 'topic', 'field'],
    language: ['language', 'lang'],
    level: ['level', 'difficulty'],
    region: ['region'],
    country: ['country'],
    free: ['free', 'price', 'cost'],
    provider_type: ['provider type', 'type'],
    facts_read_from: ['facts read from', 'source', 'source url', 'source page', 'provenance'],
    note: ['note', 'notes', 'comment'],
};

function headerKey(value) {
    return String(value || '')
        .toLowerCase()
        .replace(/[_\s]+/g, ' ')
        .replace(/^\uFEFF/, '')
        .trim();
}

function columnMap(header) {
    const map = {};
    header.forEach((cell, index) => {
        const name = headerKey(cell);
        for (const [field, names] of Object.entries(ALIASES)) {
            if (map[field] === undefined && names.includes(name)) map[field] = index;
        }
    });
    return map;
}

/** A small RFC4180 reader: quotes, doubled quotes, embedded newlines, CRLF, and a BOM. */
function parseCsv(text) {
    const clean = String(text || '').replace(/^\uFEFF/, '');
    const rows = [];
    let row = [];
    let cell = '';
    let quoted = false;
    for (let i = 0; i < clean.length; i += 1) {
        const ch = clean[i];
        if (quoted) {
            if (ch === '"') {
                if (clean[i + 1] === '"') { cell += '"'; i += 1; } else { quoted = false; }
            } else {
                cell += ch;
            }
            continue;
        }
        if (ch === '"') { quoted = true; continue; }
        if (ch === ',') { row.push(cell); cell = ''; continue; }
        if (ch === '\r') continue;
        if (ch === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; continue; }
        cell += ch;
    }
    if (cell.length || row.length) { row.push(cell); rows.push(row); }
    const filled = rows.filter((cells) => cells.some((value) => String(value).trim() !== ''));
    if (!filled.length) return { header: [], rows: [] };
    return { header: filled[0], rows: filled.slice(1) };
}

/**
 * Match a value against a vocabulary the validator already enforces, ignoring case and spacing.
 * "beginner" is the same level as "Beginner"; a value that is not in the list is left exactly as
 * the file wrote it, so it fails validation and shows up in the row report rather than being
 * quietly replaced with the nearest thing.
 */
function inVocabulary(value, allowed) {
    const text = String(value || '').trim();
    if (!text) return '';
    const hit = allowed.find((word) => word.toLowerCase() === text.toLowerCase());
    return hit || text;
}

function words(text) {
    // "Mahara-Tech" and "MaharaTech" are the same name, so a hyphen is not a difference: the
    // words are compared on letters and digits alone.
    return String(text || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').match(/[a-z0-9]{3,}/g) || [];
}

/** True when the file's title shares almost nothing with the page's own title. */
function titleMismatch(title, pageTitle, kind) {
    // A provider row is named, not titled: its name is not a claim about the page's title.
    if (!title || !pageTitle || kind === 'provider') return false;
    const page = new Set(words(pageTitle));
    const wanted = words(title);
    if (!wanted.length) return false;
    const hits = wanted.filter((word) => page.has(word)).length;
    return hits / wanted.length < 0.5;
}

function sameUrl(a, b) {
    const clean = (value) => String(value || '')
        .replace(/^https?:\/\//i, '')
        .replace(/\/$/, '')
        .toLowerCase();
    return clean(a) === clean(b);
}

/** Run an async function over items with a fixed number in flight, results in input order. */
async function mapLimit(items, limit, worker) {
    const out = new Array(items.length);
    let next = 0;
    const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
        while (next < items.length) {
            const index = next;
            next += 1;
            out[index] = await worker(items[index], index);
        }
    });
    await Promise.all(runners);
    return out;
}

/**
 * Read a CSV and import it.
 *
 * options: { csv, filename, actor, kind, now, dryRun, concurrency, check }
 * Returns { ok, errors, results, added, updated, written, filename } where results is one entry per
 * input row: { line, url, ok, id?, errors? }.
 */
async function importCsv(root, options = {}) {
    const actor = String(options.actor || '').trim();
    const filename = String(options.filename || 'import.csv');
    if (!actor) {
        return { ok: false, errors: ['say who is importing: an imported row names its author'], results: [], written: 0, filename };
    }
    const now = options.now === undefined ? Date.now() : options.now;
    const check = options.check || ((url) => manual.checkUrl(url, { now }));
    const defaultKind = String(options.kind || 'course').toLowerCase();

    const { header, rows } = parseCsv(options.csv);
    if (!header.length) return { ok: false, errors: ['the file has no header row'], results: [], written: 0, filename };
    const map = columnMap(header);
    const missing = ['title', 'provider', 'url'].filter((field) => map[field] === undefined);
    if (missing.length) {
        return {
            ok: false,
            errors: [`the file needs a title, a provider and a url column; it has: ${header.join(', ')}`],
            results: [],
            written: 0,
            filename,
        };
    }

    const prepared = rows.map((cells, index) => {
        const get = (field) => (map[field] === undefined ? '' : String(cells[map[field]] === undefined ? '' : cells[map[field]]).trim());
        return {
            line: index + 2, // the header is line 1, as a spreadsheet counts
            entry: {
                kind: inVocabulary(get('kind') || defaultKind, manual.KINDS).toLowerCase(),
                title: get('title'),
                provider: get('provider'),
                url: get('url'),
                track: get('track'),
                language: get('language'),
                level: inVocabulary(get('level'), manual.LEVELS),
                region: inVocabulary(get('region'), manual.REGIONS),
                free: inVocabulary(get('free'), ['free', 'paid']).toLowerCase(),
                note: get('note'),
                providerType: inVocabulary(get('provider_type'), manual.PROVIDER_TYPES).toLowerCase(),
                factsReadFrom: get('facts_read_from') || get('url'),
            },
        };
    });

    const batch = `import-${new Date(now).toISOString().slice(0, 10)}-${filename.replace(/[^a-z0-9]+/gi, '-').slice(0, 40)}`;
    const built = [];
    const results = await mapLimit(prepared, Math.max(1, Number(options.concurrency) || 8), async (item) => {
        const { line, entry } = item;
        const normalised = manual.normaliseEntry(entry);
        if (!normalised.ok) return { line, url: entry.url, ok: false, errors: normalised.errors };

        let checked;
        try {
            checked = await check(normalised.entry.url);
        } catch (err) {
            checked = { ok: false, reason: err.message };
        }
        if (!checked || !checked.ok) {
            return { line, url: entry.url, ok: false, errors: [`the URL does not resolve: ${(checked && checked.reason) || 'no answer'}`] };
        }

        // The link answering does not prove the title in the file is the page's title, and a card
        // with a plausible wrong title is the failure this whole path exists to prevent. So the
        // page's own title is compared, with one exception that the sites themselves force: when a
        // course page redirects to a login or enrolment page, the title there is about the login,
        // not the course. That check could not run, so it must not be treated as a check that
        // failed. A mismatch on the same page blocks the row; a mismatch across a redirect marks
        // the row unverifiable and says where it landed; an explicit acceptance, line by line,
        // lets a human who has looked at it carry the row and records who accepted it.
        let unverifiable = null;
        const titleProblem = titleMismatch(normalised.entry.title, checked.pageTitle, normalised.entry.kind);
        if (titleProblem) {
            const redirected = sameUrl(checked.finalUrl, normalised.entry.url) === false;
            const accepted = new Set((options.accept || []).map((line) => Number(line)));
            if (redirected) {
                unverifiable = { pageTitle: checked.pageTitle, finalUrl: checked.finalUrl, why: 'the site redirected, so the page could not be checked against the title' };
            } else if (!accepted.has(item.line)) {
                return {
                    line,
                    url: entry.url,
                    ok: false,
                    errors: [`the page calls itself "${String(checked.pageTitle).slice(0, 120)}", which does not match the title in the file. Fix the title, or accept this line explicitly once you have looked at it`],
                };
            } else {
                unverifiable = { pageTitle: checked.pageTitle, finalUrl: checked.finalUrl, why: `accepted by ${actor} after review` };
            }
        }

        const meta = {
            addedBy: actor,
            addedAt: new Date(now).toISOString(),
            factsReadFrom: normalised.entry.factsReadFrom,
            note: normalised.entry.note,
            importedFrom: filename,
            importBatch: batch,
            titleUnverified: unverifiable ? unverifiable : '',
            editedBy: '',
            editedAt: '',
        };
        const verification = { checkedAt: checked.checkedAt, status: checked.status, finalUrl: checked.finalUrl, note: checked.note };
        const row = manual.buildRow(normalised.entry, { manual: meta, verification, finalUrl: checked.finalUrl });
        const errors = manual.validateRow(row);
        if (errors.length) return { line, url: entry.url, ok: false, errors };
        built.push({ line, row });
        return { line, url: entry.url, ok: true, id: row.id, title: row.title || row.name || '', kind: row.kind, unverifiable };
    });

    const failed = results.filter((result) => !result.ok);
    if (failed.length) {
        return {
            ok: false,
            errors: [`${failed.length} of ${results.length} row(s) failed validation; nothing was written`],
            results,
            written: 0,
            filename,
        };
    }
    if (options.dryRun) {
        return { ok: true, dryRun: true, results, written: 0, wouldWrite: built.length, filename };
    }

    const doc = manual.readDoc(root);
    const byId = new Map(doc.rows.map((row) => [row.id, row]));
    let added = 0;
    let updated = 0;
    for (const { row } of built) {
        const existing = byId.get(row.id);
        if (existing) {
            row.manual.addedBy = (existing.manual && existing.manual.addedBy) || actor;
            row.manual.addedAt = (existing.manual && existing.manual.addedAt) || row.manual.addedAt;
            row.manual.editedBy = actor;
            row.manual.editedAt = new Date(now).toISOString();
            updated += 1;
        } else {
            added += 1;
        }
        byId.set(row.id, row);
    }

    const next = { generated: doc.generated, note: doc.note, rows: [...byId.values()] };
    const guarded = manual.guardDoc(next, root);
    if (guarded.failures.length) {
        return { ok: false, errors: guarded.failures, results, written: 0, filename };
    }
    manual.writeDoc(root, next);
    return { ok: true, results, added, updated, written: added + updated, filename, file: manual.manualPath(root) };
}

module.exports = { ALIASES, parseCsv, columnMap, mapLimit, importCsv };
