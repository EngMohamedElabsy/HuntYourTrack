/*
 * Remove a certificate key the provider pass invented, from every copy of the catalogue.
 *
 * The shipped copy follows the record's own key list (backend/lib/dataset-shapes.js ordered()), so
 * a course whose source publishes no certificate ships no certificate key. The MIT OCW row
 * builder used to put `certificate: ""` on every record, which left the key on the copies that do
 * not follow a key list, and the nightly failed with
 *   COPY-DRIFT database/registry/courses-catalog.json: ... 1 that differ in content
 * The builder is fixed (the field is written only when the source grants a certificate), but
 * mergeRows keeps a field the provider row stops producing, so a key already on a copy survives
 * every later run until something removes it once.
 *
 * The criterion is narrow: a copy's value is exactly "" and the shipped row for the same id has no
 * certificate key at all. A row whose shipped counterpart carries "" keeps it, a row with a real
 * certificate is never touched, and a row the shipped copy does not hold is left alone.
 *
 * Every copy is compared against the shipped rows read once at the start, never against another
 * copy after it has been repaired: a copy that was wrong for a different reason must not be
 * blessed by this pass. Running it twice removes nothing the second time.
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');
const SHIPPED = path.join(ROOT, 'frontend', 'data', 'courses-catalog.json');
/* Two copies, not three: database/mongodb/courses-catalog.json was deleted by 60c3d498 and a writer
   that still lists it is a writer that puts 61 MB back the first time it runs. */
const COPIES = [
    path.join(ROOT, 'frontend', 'data', 'courses-catalog.json'),
    path.join(ROOT, 'database', 'registry', 'courses-catalog.json'),
];

function readRows(file) {
    const doc = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (Array.isArray(doc)) return doc;
    for (const key of ['records', 'items', 'data', 'courses']) {
        if (Array.isArray(doc[key])) return doc[key];
    }
    throw new Error(`${file} holds no array of rows`);
}

/**
 * Drop the invented key from `rows`, comparing each row against the shipped rows given. Returns
 * the ids it changed; the caller decides whether to write.
 */
function repairRows(rows, shippedRows) {
    const shipped = new Map();
    for (const row of shippedRows) {
        if (row && row.id !== undefined && row.id !== null) shipped.set(String(row.id), row);
    }
    const removed = [];
    for (const row of rows) {
        if (!row || row.id === undefined || row.id === null) continue;
        if (!Object.prototype.hasOwnProperty.call(row, 'certificate')) continue;
        if (row.certificate !== '') continue;
        const counterpart = shipped.get(String(row.id));
        if (!counterpart) continue;
        if (Object.prototype.hasOwnProperty.call(counterpart, 'certificate')) continue;
        delete row.certificate;
        removed.push(String(row.id));
    }
    return removed;
}

/**
 * Repair every copy against the shipped rows. `shippedPath` is read once and never written from
 * this function's repaired output; `copyPaths` may include the shipped file itself, which is a
 * no-op because a row cannot both carry "" and lack the key.
 */
function repairCopies(shippedPath, copyPaths) {
    const shippedRows = readRows(shippedPath);
    const result = {};
    for (const file of copyPaths) {
        if (!fs.existsSync(file)) {
            result[file] = { removed: [], skipped: 'missing' };
            continue;
        }
        const rows = readRows(file);
        const removed = repairRows(rows, shippedRows);
        if (removed.length > 0) fs.writeFileSync(file, JSON.stringify(rows), 'utf8');
        result[file] = { removed };
    }
    return result;
}

/**
 * The same comparison as repairCopies, without writing anything: what WOULD change, per copy.
 * A deployment whose app tree is read-only uses this to report the drift it cannot repair.
 */
function detectCopies(shippedPath, copyPaths) {
    const shippedRows = readRows(shippedPath);
    const result = {};
    let total = 0;
    for (const file of copyPaths) {
        if (!fs.existsSync(file)) {
            result[file] = { removed: [], skipped: 'missing' };
            continue;
        }
        const removed = repairRows(readRows(file), shippedRows);
        total += removed.length;
        result[file] = { removed };
    }
    return { total, copies: result };
}

function relative(file) {
    return path.relative(ROOT, file).split(path.sep).join('/');
}

function main() {
    if (!fs.existsSync(SHIPPED)) {
        console.log('[registry-repair] shipped copy missing; nothing to repair');
        return { total: 0, copies: {} };
    }
    const result = repairCopies(SHIPPED, COPIES);
    let total = 0;
    for (const [file, outcome] of Object.entries(result)) {
        if (outcome.skipped) {
            console.log(`[registry-repair] ${relative(file)}: not present, skipped`);
            continue;
        }
        total += outcome.removed.length;
        console.log(`[registry-repair] ${relative(file)}: removed ${outcome.removed.length} invented certificate key(s)${outcome.removed.length ? `: ${outcome.removed.slice(0, 10).join(', ')}${outcome.removed.length > 10 ? ', ...' : ''}` : ''}`);
    }
    console.log(`[registry-repair] ${total} invented certificate key(s) removed across ${Object.keys(result).length} copies`);
    return { total, copies: result };
}

if (require.main === module) {
    try {
        main();
    } catch (err) {
        console.error('[registry-repair] failed:', err.message);
        process.exit(1);
    }
}

module.exports = { repairRows, repairCopies, detectCopies, main, SHIPPED, COPIES };
