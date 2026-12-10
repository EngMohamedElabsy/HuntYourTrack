'use strict';
/**
 * The course catalogue's platform column, as evidence of how a provider's courses were read.
 *
 * Every row in the catalogue carries the platform the course came from (Coursera, edX,
 * FutureLearn...). When every course row the catalogue holds for a provider names a platform, the
 * platform is the connector that read those courses: the provider's own site was not the source,
 * and a row typed 'unknown' answers a question the catalogue already answers. 66 providers are in
 * that position while the coverage record's verdict for them says 'none', because that harvest
 * looked for course pages on the providers' own sites and did not consider the platform catalogue.
 *
 * One rule, one place. scripts/admin/build-provider-connectors.js (which ships
 * frontend/data/provider-connectors.json) and backend/seed/connectors.js (which fills the
 * provider_connectors table) both call this module, so the shipped file and the database cannot
 * derive different labels from the same evidence. scripts/verify/connector-seed-proof.js replays
 * the seed's own decision over the whole directory from these same functions.
 *
 * The evidence is the registry copy of the catalogue, because that is the file the seed inserts:
 * both consumers read the same rows. A missing or empty catalogue throws rather than returning an
 * empty map, since an empty map would quietly put those 66 providers back to 'unknown'.
 */
const fs = require('fs');
const path = require('path');

const CATALOGUE_FILE = path.join(__dirname, '..', '..', 'database', 'registry', 'courses-catalog.json');

/** The name key both sides match on: the catalogue writes the provider name as the directory does. */
function key(value) {
    return String(value || '').trim().toLowerCase();
}

function readCatalogue(file) {
    const target = file || CATALOGUE_FILE;
    const doc = JSON.parse(fs.readFileSync(target, 'utf-8'));
    const rows = Array.isArray(doc) ? doc : (doc && doc.courses);
    if (!Array.isArray(rows) || !rows.length) {
        throw new Error(`${target} holds no course rows: the platform labels cannot be derived from it`);
    }
    return rows;
}

/**
 * Per provider: how many course rows the catalogue holds, and which platforms those rows name.
 * Keyed by the provider name the catalogue writes, lowercased and trimmed.
 */
function platformRows(rows) {
    const byProvider = new Map();
    for (const row of rows || []) {
        const name = key(row && row.provider);
        if (!name) continue;
        if (!byProvider.has(name)) byProvider.set(name, { rows: 0, platforms: new Map() });
        const entry = byProvider.get(name);
        entry.rows += 1;
        const platform = String((row && row.platform) || '').trim();
        if (!platform) continue;
        entry.platforms.set(platform, (entry.platforms.get(platform) || 0) + 1);
    }
    return byProvider;
}

/**
 * The platform evidence for one provider, or null when its rows do not all name a platform.
 * A provider with no course row at all has no evidence here, which is not the same as "no platform".
 */
function reachFor(byProvider, name) {
    const entry = byProvider instanceof Map ? byProvider.get(key(name)) : null;
    if (!entry || !entry.rows) return null;
    const named = [...entry.platforms.values()].reduce((total, n) => total + n, 0);
    if (named !== entry.rows) return null;
    const platforms = [...entry.platforms.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
    return { rows: entry.rows, platforms };
}

/** What the row says in place of a board: the platform, and how many of the provider's rows it covers. */
function labelOf(reach) {
    if (!reach) return '';
    const parts = reach.platforms.map(([platform, n]) => (reach.platforms.length === 1
        ? `${platform} (${n} course row${n === 1 ? '' : 's'})`
        : `${platform} (${n} of ${reach.rows})`));
    return `platform catalogue: ${parts.join(', ')}`;
}

module.exports = { CATALOGUE_FILE, key, readCatalogue, platformRows, reachFor, labelOf };
