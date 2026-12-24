'use strict';
/**
 * When two internship rows are the same posting, decided by what a reader can open.
 *
 * On 24 December frontend/data/opportunities.json held 307 rows and the page showed the same
 * Cloudflare internship twice in one row with different descriptions. All 307 applyUrls were
 * distinct, so a key on the link removes nothing: the duplicates are one posting carrying two
 * links, written by two harvests that each had their own id for it (opp-gh-cloudflare-8245197 and
 * opp-cloudflare-8245197).
 *
 * The key is the thing a student sees on the card: the title, the organisation, and the place.
 *   - Two rows that state DIFFERENT places are different postings. Amazon's "2027 Area Manager
 *     Intern, Amazon Operations" is one posting in Egypt and three in Saudi Arabia, and collapsing
 *     the four into one would delete two real jobs.
 *   - A row that states no place cannot contradict one that does, so it joins it. That is the
 *     Cloudflare shape: one twin says "North America" and the other says nothing.
 *   - Inside a group with the same place, the requisition does NOT split the rows. Two requisitions
 *     for one role in one place is a re-list, and the second card is the duplicate. Across groups it
 *     is the opposite: a different requisition with a different place is a different posting. The
 *     requisition is right inside a group and wrong across one, which is the opposite of what a
 *     reader of the ids would guess.
 *
 * Measured on the committed file: 307 rows -> 299 postings, 8 duplicates, 7 groups.
 */

const normalise = (value) => String(value === undefined || value === null ? '' : value)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

/** the title and organisation a card states, normalised */
function postingTitleOrg(row) {
    return `${normalise(row && row.title)}\u0000${normalise(row && row.orgName)}`;
}

/** the place a card states, normalised; '' when it states none */
function postingPlace(row) {
    const place = row && (row.region || row.location || row.country);
    return normalise(place);
}

/**
 * The postings in a list, one entry per posting, with the ids that were folded into each.
 *
 * The first row of a group survives, because the callers that matter merge in precedence order
 * (the curated record before the fetched one) and the survivor should be the record that was there
 * first. A caller that knows better can pass `prefer`, which returns the row to keep.
 *
 * @param {object[]} rows
 * @param {{prefer?: (a: object, b: object) => object}} [options]
 * @returns {{rows: object[], groups: {ids: string[], kept: string}[], dropped: string[]}}
 */
function dedupePostings(rows, options = {}) {
    const list = Array.isArray(rows) ? rows.filter((row) => row && typeof row === 'object') : [];
    const parent = list.map((_, index) => index);
    const find = (index) => {
        let at = index;
        while (parent[at] !== at) {
            parent[at] = parent[parent[at]];
            at = parent[at];
        }
        return at;
    };
    const union = (a, b) => {
        const ra = find(a);
        const rb = find(b);
        if (ra !== rb) parent[ra] = rb;
    };
    const byTitleOrg = new Map();
    list.forEach((row, index) => {
        const key = postingTitleOrg(row);
        if (!byTitleOrg.has(key)) byTitleOrg.set(key, []);
        byTitleOrg.get(key).push(index);
    });
    for (const indexes of byTitleOrg.values()) {
        if (indexes.length < 2) continue;
        for (let i = 0; i < indexes.length; i += 1) {
            for (let j = i + 1; j < indexes.length; j += 1) {
                const a = postingPlace(list[indexes[i]]);
                const b = postingPlace(list[indexes[j]]);
                // two stated places that differ are two postings; anything else is one
                if (a && b && a !== b) continue;
                union(indexes[i], indexes[j]);
            }
        }
    }
    const groups = new Map();
    list.forEach((row, index) => {
        const root = find(index);
        if (!groups.has(root)) groups.set(root, []);
        groups.get(root).push(index);
    });
    const kept = [];
    const dropped = [];
    const folded = [];
    for (const indexes of groups.values()) {
        let survivor = indexes[0];
        if (typeof options.prefer === 'function' && indexes.length > 1) {
            /* `prefer` returns the row to keep, as its contract above says. This read the return
               value as an index, so every row of a group was named as dropped while one of them
               was kept: the caller got 11 names for 5 folds. No caller passed `prefer` until the
               repair did, so the fault had never run. */
            for (const index of indexes) {
                if (options.prefer(list[survivor], list[index]) === list[index]) survivor = index;
            }
        }
        kept.push(list[survivor]);
        const ids = indexes.map((index) => String(list[index].id || ''));
        if (indexes.length > 1) folded.push({ ids, kept: ids[indexes.indexOf(survivor)] });
        for (const index of indexes) {
            if (index === survivor) continue;
            dropped.push(String(list[index].id || ''));
        }
    }
    return { rows: kept, groups: folded, dropped };
}

/**
 * The groups in a list that are the same posting, for a guard to name.
 * @param {object[]} rows
 * @returns {string[][]} one entry per group of two or more ids, each sorted
 */
function duplicateGroups(rows) {
    return dedupePostings(rows).groups.map((group) => [...group.ids].sort());
}

/**
 * The row of a group that tells a reader more, for callers that would otherwise keep whichever row
 * happened to be first. A folded duplicate leaves one card behind, and on 24 December the first row
 * of the Cloudflare pair carried no description at all while its twin carried the posting's own.
 * @param {object} a
 * @param {object} b
 * @returns {object} the row with the longer description, or `a` when they are equal
 */
function preferRicher(a, b) {
    const length = (row) => String((row && row.desc) || '').length;
    return length(b) > length(a) ? b : a;
}

module.exports = { dedupePostings, duplicateGroups, postingTitleOrg, postingPlace, preferRicher, normalise };
