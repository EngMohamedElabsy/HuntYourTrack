'use strict';
const { classifyPage } = require('../../scripts/ci/manual-link-health.js');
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

const fs = require('fs');
const path = require('path');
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

// A subject column that carries an audience, a programme's own name or a department is not a
// subject. The card prints what the provider labels as a category; anything else is blanked, and
// what was blanked is kept in the row's provenance so nothing disappears silently.
const AUDIENCE = /^(post[\s-]?graduates?|graduates?|undergraduates?|students?|faculty( members)?|professionals?|employees|teachers?|kids|children|school students)$/i;
const PROGRAMME_WORDS = /\b(programme|program|initiative|ambassador|academy|scholarship|diploma|grant|bootcamp|camp)\b/i;
// "Embedded Systems" is a subject, not a department: the split rule is about a subject cell that
// holds a faculty name or two labels joined by a slash, not about a field of study.
const DEPARTMENT_SPLIT = /\s\/\s|\b(department|faculty:)\b/i;

function subjectProblem(subject) {
    const text = String(subject || '').trim();
    if (!text) return '';
    if (AUDIENCE.test(text)) return 'it names an audience, not a subject';
    if (PROGRAMME_WORDS.test(text)) return 'it names a programme, not a subject';
    if (DEPARTMENT_SPLIT.test(text)) return 'it names a department or a programme track, not a subject';
    return '';
}

function hostOfUrl(url) {
    try {
        return new URL(String(url)).host.toLowerCase().replace(/^www\./, '');
    } catch (err) {
        return '';
    }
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
 * The provider names the site already knows: the shipped registry plus any manual provider row.
 * A course row is refused when its provider is in neither, because inventing a provider per row is
 * how a catalogue fills with near-duplicates of organisations it already holds under another name.
 */
function knownProviders(root) {
    const names = new Set();
    // The registry is what keeps a row from inventing a provider per line. Without it every row is
    // either refused as unknown or lands under a near-duplicate name, so its absence fails here.
    const file = path.join(root, 'frontend', 'data', 'providers.json');
    let registry;
    try {
        registry = JSON.parse(fs.readFileSync(file, 'utf-8'));
    } catch (err) {
        const why = err.code === 'ENOENT' ? 'the provider registry is not there' : `the provider registry could not be read (${err.code || err.message})`;
        throw new Error(`[manual-import] ${why}: ${file}`);
    }
    const rows = Array.isArray(registry) ? registry : (registry.providers || []);
    for (const row of rows) {
        const name = String((row && row.name) || '').trim().toLowerCase();
        if (name) names.add(name);
    }
    try {
        const doc = manual.readDoc(root);
        for (const row of doc.rows || []) {
            if (row && row.kind === 'provider') {
                const name = String(row.name || '').trim().toLowerCase();
                if (name) names.add(name);
            }
        }
    } catch (err) {
        /* an unreadable manual file is reported by the write step, not here */
    }
    return names;
}

/**
 * Read a CSV and import it.
 *
 * options: { csv, filename, actor, kind, now, dryRun, concurrency, check }
 * Returns { ok, errors, results, added, updated, written, filename } where results is one entry per
 * input row: { line, url, ok, id?, errors? }.
 */
/**
 * When one course arrives with two links, the more specific link wins: an address that identifies
 * an item (a query, a deeper path) beats a page that lists many. Two equally specific links keep
 * the one that came first in the file, so the choice does not depend on the order of a network run.
 */
function specificity(url) {
    const text = String(url || '');
    let score = 0;
    if (/\?[^=]+=/.test(text)) score += 10;
    const path = text.replace(/^https?:\/\/[^/]+/i, '').replace(/[?#].*$/, '');
    score += path.split('/').filter(Boolean).length * 2;
    if (/\/(index|default|home)(\.(php|html?|aspx))?$/i.test(path)) score -= 6;
    if (/\/(categories?|tracks?|programs?|courses)\b/i.test(path) && !/\?[^=]+=/.test(text)) score -= 4;
    return score;
}

/** Keep one row per identity, choosing the better link rather than the last one written. */
function dedupeBuilt(built) {
    const byId = new Map();
    const dropped = [];
    for (const item of built) {
        const seen = byId.get(item.row.id);
        if (!seen) { byId.set(item.row.id, item); continue; }
        const keepNew = specificity(item.row.enrollmentUrl || item.row.website) > specificity(seen.row.enrollmentUrl || seen.row.website);
        const [winner, loser] = keepNew ? [item, seen] : [seen, item];
        byId.set(item.row.id, winner);
        dropped.push({
            line: loser.line,
            title: loser.row.title || loser.row.name || '',
            provider: loser.row.provider || loser.row.name || '',
            droppedUrl: loser.row.enrollmentUrl || loser.row.website || '',
            keptUrl: winner.row.enrollmentUrl || winner.row.website || '',
        });
    }
    return { rows: [...byId.values()], dropped };
}

/** The manual file with these rows merged in, without touching the disk. */
function mergeInto(doc, built, actor, now) {
    const byId = new Map((doc.rows || []).map((row) => [row.id, row]));
    for (const { row } of built) {
        const existing = byId.get(row.id);
        if (existing) {
            row.manual.addedBy = (existing.manual && existing.manual.addedBy) || actor;
            row.manual.addedAt = (existing.manual && existing.manual.addedAt) || row.manual.addedAt;
            row.manual.editedBy = actor;
            row.manual.editedAt = new Date(now).toISOString();
        }
        byId.set(row.id, row);
    }
    return { generated: doc.generated, note: doc.note, rows: [...byId.values()] };
}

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

    const providerMap = options.providerMap || {};
    const mapped = new Map();
    for (const [from, to] of Object.entries(providerMap)) mapped.set(String(from).trim().toLowerCase(), String(to).trim());
    const known = options.requireKnownProvider === false ? null : knownProviders(root);

    const prepared = rows.map((cells, index) => {
        const get = (field) => (map[field] === undefined ? '' : String(cells[map[field]] === undefined ? '' : cells[map[field]]).trim());
        const rawProvider = get('provider');
        const target = mapped.get(rawProvider.toLowerCase()) || rawProvider;
        return {
            providerLabel: rawProvider,
            providerMappedTo: target === rawProvider ? '' : target,
            line: index + 2, // the header is line 1, as a spreadsheet counts
            entry: {
                kind: inVocabulary(get('kind') || defaultKind, manual.KINDS).toLowerCase(),
                title: get('title'),
                provider: target,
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
    const handChecked = {};
    for (const [host, note] of Object.entries(options.handChecked || {})) {
        handChecked[String(host).toLowerCase().replace(/^www\./, '')] = String(note);
    }

    const built = [];
    const results = await mapLimit(prepared, Math.max(1, Number(options.concurrency) || 8), async (item) => {
        const { line, entry, providerLabel, providerMappedTo } = item;
        const blanked = {};
        if (entry.level && !manual.LEVELS.includes(entry.level)) {
            blanked.level = entry.level;
            entry.level = '';
        }
        const subjectWhy = subjectProblem(entry.track);
        if (subjectWhy) {
            blanked.subject = entry.track;
            blanked.subjectWhy = subjectWhy;
            entry.track = '';
        }
        if (known && entry.kind !== 'provider' && !known.has(String(entry.provider || '').trim().toLowerCase())) {
            return {
                line,
                url: entry.url,
                ok: false,
                errors: [`no provider record named "${providerLabel}". Add the provider first, or map the label to the registry name`],
            };
        }
        const normalised = manual.normaliseEntry(entry);
        if (!normalised.ok) return { line, url: entry.url, ok: false, errors: normalised.errors };

        let checked;
        try {
            checked = await check(normalised.entry.url);
        } catch (err) {
            checked = { ok: false, reason: err.message };
        }
        let handCheckNote = '';
        if (!checked || !checked.ok) {
            // A site can refuse this tool and still serve a person. When the operator has checked it
            // by hand and said so, the row lands carrying that evidence rather than an assumption,
            // and only for the host named. Every other site keeps the plain link check.
            handCheckNote = handChecked[hostOfUrl(entry.url)] || '';
            if (!handCheckNote) {
                return { line, url: entry.url, ok: false, errors: [`the URL does not resolve: ${(checked && checked.reason) || 'no answer'}`] };
            }
            checked = { ok: true, checkedAt: new Date(now).toISOString().slice(0, 10), status: 0, finalUrl: entry.url, pageTitle: '', handChecked: true };
        }

        // The link answering does not prove the title in the file is the page's title, and a card
        // with a plausible wrong title is the failure this whole path exists to prevent. So the
        // page's own title is compared, with one exception that the sites themselves force: when a
        // course page redirects to a login or enrolment page, the title there is about the login,
        // not the course. That check could not run, so it must not be treated as a check that
        // failed. A mismatch on the same page blocks the row; a mismatch across a redirect marks
        // the row unverifiable and says where it landed; an explicit acceptance, line by line,
        // lets a human who has looked at it carry the row and records who accepted it.
        let unverifiable = handCheckNote
            ? { pageTitle: '', finalUrl: entry.url, why: `the tool could not reach it; hand checked: ${handCheckNote}` }
            : null;
        const titleProblem = !handCheckNote && titleMismatch(normalised.entry.title, checked.pageTitle, normalised.entry.kind);
        if (titleProblem) {
            const redirected = sameUrl(checked.finalUrl, normalised.entry.url) === false;
            // A category or programme listing is the provider's own page: its title names the
            // institution, not the course, so it cannot confirm the title and cannot contradict it.
            // The page may name the provider by the label the file used rather than the registry's
            // full name ("ITIDA" against "Information Technology Industry Development Agency").
            const providerWords = words(normalised.entry.provider).concat(words(providerLabel));
            const pageNamesProvider = words(checked.pageTitle).some((word) => providerWords.includes(word));
            const accepted = new Set((options.accept || []).map((line) => Number(line)));
            if (redirected) {
                unverifiable = { pageTitle: checked.pageTitle, finalUrl: checked.finalUrl, why: 'the site redirected, so the page could not be checked against the title' };
            } else if (pageNamesProvider) {
                unverifiable = { pageTitle: checked.pageTitle, finalUrl: checked.finalUrl, why: 'the page is the provider own listing, so it names the institution rather than this item' };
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
            providerLabel: providerMappedTo ? providerLabel : '',
            providerMappedTo: providerMappedTo || '',
            handChecked: handCheckNote,
            blanked: Object.keys(blanked).length ? blanked : '',
            titleUnverified: unverifiable ? unverifiable : '',
            editedBy: '',
            editedAt: '',
        };
        /* The verdict, stamped by the same rule the health pass uses: where the request landed, not
           what status it returned. Without it a new import recreates the state the 457 rows were in -
           a status standing in for a check, and "checked" printed for a page that answered at a
           sign-in wall. */
        const verification = {
            checkedAt: checked.checkedAt,
            status: checked.status,
            finalUrl: checked.finalUrl,
            verdict: classifyPage(
                { status: checked.status, finalUrl: checked.finalUrl, pageTitle: checked.pageTitle || '', text: checked.text || '' },
                { title: normalised.entry.title || normalised.entry.name || '' },
                1,
            ),
            note: checked.handChecked ? `hand checked: ${handCheckNote}` : checked.note,
        };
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
    const deduped = dedupeBuilt(built);
    built.length = 0;
    built.push(...deduped.rows);
    const collapsed = deduped.dropped;

    if (options.dryRun) {
        // A dry run that skipped the guard would promise a write the guard then refuses. So the
        // merged document is built in memory and guarded, and a collision with a collected row is
        // reported here, before anything is written.
        const preview = mergeInto(manual.readDoc(root), built, actor, now);
        const guarded = manual.guardDoc(preview, root, { pendingCounts: true });
        return {
            ok: guarded.failures.length === 0,
            dryRun: true,
            errors: guarded.failures,
            results,
            written: 0,
            wouldWrite: guarded.failures.length ? 0 : built.length,
            collapsed,
            filename,
        };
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
    /* Guarded for every row rule, and not for the published figures: the rows are not on disk yet,
       and counts.json is written from the files by the export, so it cannot describe them until
       after this write. The count comparison runs on the written file (npm run data:export). */
    const guarded = manual.guardDoc(next, root, { pendingCounts: true });
    if (guarded.failures.length) {
        return { ok: false, errors: guarded.failures, results, written: 0, filename };
    }
    manual.writeDoc(root, next);
    return { ok: true, results, added, updated, written: added + updated, collapsed, filename, file: manual.manualPath(root), countsStale: true };
}

module.exports = { ALIASES, parseCsv, columnMap, mapLimit, importCsv };
