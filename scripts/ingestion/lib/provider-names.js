'use strict';
/*
 * A course joins its provider by name, and the name arrives from whoever wrote the course.
 *
 * On 15 December the nightly guard refused to commit a harvest that carried "NVIDIA" beside
 * "Nvidia", "École Polytechnique" beside "École polytechnique", and one provider name that resolved
 * to no provider at all. Nothing in the writer had ever compared the two: the source's spelling went
 * into the catalogue as it arrived, and the guard found the second provider the following morning.
 * The same fault was rediscoverable every night, so it is corrected here, where the row is written.
 *
 * Two rules, and only two:
 *
 *   a name the provider list already holds is written in the list's spelling. Case and surrounding
 *   space are not identity, and the registry does not get renamed by a board's capitals.
 *
 *   a name the list does not hold gets a row with that name and no website. The website is owed to
 *   the provider-registry work, and a guessed domain is worse than an empty field: a reader who
 *   follows an invented link lands somewhere that has nothing to do with the provider.
 */

/**
 * The spelling the provider list uses, keyed two ways: by the name lowercased and trimmed, and by the
 * provider's slug.
 *
 * The name key alone is not enough, and the nightly of 15 December proved it. "University of
 * California San Diego" and "University of California, San Diego" are one provider whose names differ
 * by a comma, so no case-insensitive name match sees them as the same, while both slug to
 * university-of-california-san-diego. The row this writer created for the first collided with the
 * second's slug and the seed refused the whole registry on a duplicate id. A slug is what the seed
 * keys on, so a slug is what the writer has to compare.
 */
function providerNameIndex(rows) {
    const byName = new Map();
    for (const row of Array.isArray(rows) ? rows : []) {
        const name = typeof row === 'string' ? row : row && row.name;
        if (typeof name !== 'string') continue;
        const trimmed = name.trim();
        if (!trimmed) continue;
        const slug = (row && typeof row === 'object' && typeof row.slug === 'string' && row.slug.trim()) || slugFor(trimmed);
        // the first spelling seen wins: the shipped list is read before the registry, so a provider
        // already on the site keeps the spelling the site already prints
        if (!byName.has(trimmed.toLowerCase())) byName.set(trimmed.toLowerCase(), trimmed);
        if (slug && !byName.has(slug)) byName.set(slug, trimmed);
        const folded = slugKey(trimmed);
        if (folded && !byName.has(folded)) byName.set(folded, trimmed);
    }
    return byName;
}

/**
 * The names the file the seed reads actually holds, keyed the way the index is keyed.
 *
 * THE INDEX AND THE FILE ARE NOT THE SAME LIST, and the nightly of 17 December proved it. The index
 * is built from three files - the shipped list, the seed's file, and the curated provider registry -
 * so a name can be "known" to the join and still be absent from the file the seed fills the provider
 * table from. Two names were exactly that: "Harvard Business School Online" and "Proko" are both in
 * the curated registry, so the writer found them known, created no row, and the catalogue shipped
 * with two providers the site cannot resolve. The guard was right and the writer was reading the
 * wrong list. "Known" has to mean "in the file the seed reads", so that is what this answers, and
 * the index keeps doing the only other job it has: spelling.
 */
function providerHeldNames(rows) {
    const held = new Set();
    for (const row of Array.isArray(rows) ? rows : []) {
        const name = typeof row === 'string' ? row : row && row.name;
        if (typeof name !== 'string') continue;
        const trimmed = name.trim();
        if (!trimmed) continue;
        held.add(trimmed.toLowerCase());
        /* THE WHOLE NAME, NOT THE 48-CHARACTER CUT. Two different institutions can agree for their
         * first 48 characters - "International Institute of Information Technology, Hyderabad" and
         * "... Bangalore" do - and the cut is a slug budget, not an identity. On 20 December the cut
         * was used here as identity, so the second of the pair was treated as already held, no row
         * was created for it, and the counts guard refused the run on a name with no provider. A
         * spelling that differs only in punctuation still matches, because the whole-name slugs are
         * equal for "University of California San Diego" and "University of California, San Diego". */
        const whole = slugKey(trimmed, 0);
        if (whole) held.add(whole);
    }
    return held;
}

/** the list's spelling for a name, or the name as it arrived when the list does not hold it */
function canonicalProviderName(name, index) {
    const raw = String(name === null || name === undefined ? '' : name).trim();
    if (!raw) return '';
    if (!index || typeof index.get !== 'function') return raw;
    // by name first, then by slug: a name that differs only in punctuation is the same provider, and
    // the slug is the identity the seed enforces
    return index.get(raw.toLowerCase()) || index.get(slugFor(raw)) || index.get(slugKey(raw)) || raw;
}

function slugBase(name, max) {
    const slug = String(name || '')
        .toLowerCase()
        .replace(/&/g, ' and ')
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '');
    return max ? slug.slice(0, max) : slug;
}

function slugFor(name) {
    return slugBase(name, 48);
}

/**
 * A slug no other provider holds.
 *
 * THE 48-CHARACTER CUT IS NOT AN IDENTITY. On 16 December the fetch created "International Institute
 * of Information Technology, Hyderabad" and "International Institute of Information Technology
 * Bangalore": two institutions whose names agree for their first 48 characters, so both slugged to
 * international-institute-of-information-technolog and the seed refused the whole registry on a
 * duplicate id, three steps after the fetch that wrote it, with the export, the derived rebuild and
 * the commit all skipped. Two different institutions are two providers, so the second keeps a slug of
 * its own: the whole name when that is free, a number when it is not. The cut stays, because a short
 * id is what a URL wants; what changes is that it is no longer allowed to collide.
 */
function uniqueSlug(name, taken) {
    const base = slugFor(name);
    if (!taken || typeof taken.has !== 'function' || !taken.has(base)) return base;
    const whole = slugBase(name, 0);
    if (whole !== base && !taken.has(whole)) return whole;
    let n = 2;
    while (taken.has(base + '-' + n)) n += 1;
    return base + '-' + n;
}

/**
 * The same slug with the accents folded out, for comparison only.
 *
 * "Ecole Polytechnique" and "École Polytechnique" are one provider to any reader, and this repository
 * already ships the accented one, so a source that drops the accent would create a second provider
 * under a second slug. The fold is here and not in slugFor because it belongs in the key and never in
 * what ships: the row keeps the name with its accents, and only the comparison ignores them.
 */
function slugKey(name, max) {
    return slugBase(String(name || '').normalize('NFD').replace(/[\u0300-\u036f]/g, ''), max === undefined ? 48 : max);
}

/**
 * The row a provider with no website is owed, in the shape of the file the seed reads:
 * database/registry/providers.json, a list whose rows carry name, slug, type, country, region,
 * website, logo_url, has_courses, course_count and site_reachable. Nothing is invented to fill it:
 * the website is empty and says it is owed, the country and region are empty rather than guessed
 * from the name, and site_reachable is false because nobody has asked.
 */
function owedProviderRow(name, slug) {
    const trimmed = String(name || '').trim();
    return {
        name: trimmed,
        slug: slug || slugFor(trimmed),
        /* 'other' rather than '', because the seed has a closed vocabulary for this field and maps
         * anything outside it - including the empty string - to 'other' (backend/seed/seed.js:122).
         * An owed provider written with '' therefore came back from the export as 'other' and the two
         * copies of providers.json disagreed, which the export's directional check refused on run 55:
         * "2 row(s) disagree, first microsoft-learn-2: type - frontend/data has \"other\",
         * database/registry has \"\"". The word for "not recorded" in that vocabulary is 'other', so
         * the row says it at the point it is created. */
        type: 'other',
        country: '',
        region: '',
        website: '',
        logo_url: '',
        has_courses: true,
        course_count: 0,
        site_reachable: false,
        websiteOwedTo: 'provider-registry',
    };
}

/**
 * Write every course row's provider in the list's spelling, and answer the rows that had to be
 * created for names the list did not hold, each in the shape of the seed's provider file.
 */
function applyProviderNames(rows, index, held) {
    const created = [];
    const known = new Set();
    const taken = new Set();
    /* When the caller says which names the seed's own file holds, that is the set that decides
     * whether a row is owed: the index also carries the curated registry, and a name only the
     * curated registry holds is a name the site cannot resolve. Without it the index decides, which
     * is what every caller did before 17 December. */
    const heldNames = held && typeof held.has === 'function' ? new Set(held) : null;
    /* a copy, so a name this run has just created is not created again by the next row that
     * names it, and the caller's set is not changed by a writer */
    for (const [key, name] of index || []) {
        if (!heldNames) known.add(name.toLowerCase());
        /* every key that is shaped like a slug is one: the index is keyed by the name lowercased and
         * by the slug, and only the second of those can collide with a slug this run would allocate */
        if (/^[a-z0-9]+(-[a-z0-9]+)*$/.test(String(key))) taken.add(String(key));
    }
    const out = (Array.isArray(rows) ? rows : []).map((row) => {
        if (!row || typeof row !== 'object') return row;
        if (typeof row.provider !== 'string' || !row.provider.trim()) return row;
        const canonical = canonicalProviderName(row.provider, index);
        const key = canonical.toLowerCase();
        const keyed = slugKey(canonical, 0);
        if (heldNames ? !(heldNames.has(key) || heldNames.has(keyed)) : !known.has(key)) {
            known.add(key);
            if (heldNames) {
                heldNames.add(key);
                if (keyed) heldNames.add(keyed);
            }
            const slug = uniqueSlug(canonical, taken);
            taken.add(slug);
            created.push(owedProviderRow(canonical, slug));
        }
        return canonical === row.provider ? row : { ...row, provider: canonical };
    });
    return { rows: out, created };
}

/**
 * The pairs of provider rows that share one slug, if any.
 *
 * A slug is what the seed keys on, and a registry that lists an id twice is refused whole - which is
 * how the 16 December run died inside the seed. The writer allocates a unique slug now, so this is
 * the last gate before the file is written, not the repair: it names both providers so the run stops
 * at the step that produced the collision, with a sentence a person can act on.
 */
function duplicateProviderSlugs(rows) {
    const seen = new Map();
    const pairs = [];
    for (const row of Array.isArray(rows) ? rows : []) {
        const slug = String((row && row.slug) || '').trim();
        if (!slug) continue;
        const name = String((row && row.name) || '');
        if (!seen.has(slug)) seen.set(slug, name);
        else if (String(seen.get(slug)).toLowerCase() !== name.toLowerCase()) pairs.push({ slug, first: seen.get(slug), second: name });
    }
    return pairs;
}

module.exports = { providerNameIndex, providerHeldNames, canonicalProviderName, owedProviderRow, applyProviderNames, uniqueSlug, duplicateProviderSlugs, slugFor };
