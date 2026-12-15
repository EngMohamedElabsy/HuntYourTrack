/*
 * The detail page's fast path: fetch one shard, not the whole catalogue.
 *
 * details.html needs one course row. frontend/data/course-shards/<NN>.json holds a slice of
 * frontend/data/courses-catalog.json, keyed by the course id, so the page can ask for one file of
 * about a hundred kilobytes instead of the 1.77 MB gzipped catalogue.
 *
 * Nothing here is allowed to break the page. Every failure - the shard missing, the network
 * failing, the JSON being unreadable, the id not being in the shard it should be in - resolves to
 * null, and the caller then takes the path it took before this file existed: the full catalogue.
 *
 * The hash and the shard count must match scripts/build/course-shards.js exactly; the guard
 * (scripts/ci/verify-course-shards.js) fails the build when the shipped shards disagree with the
 * shipped catalogue, and a test asserts the two implementations of the hash agree.
 */
(function (root, factory) {
    const api = factory();
    if (typeof module === 'object' && module.exports) module.exports = api;
    if (root) root.HYT_COURSE_SHARD = api;
}(typeof window !== 'undefined' ? window : null, function () {
    'use strict';

    /* Must equal SHARD_COUNT in scripts/build/course-shards.js; the guard reads that constant and
     * fails the build when the shipped files do not match it. 128 is what holds a shard under the
     * guard's 200 KB gzipped ceiling at 32,587 catalogue rows. */
    const SHARD_COUNT = 128;

    function hashId(id) {
        let hash = 0x811c9dc5;
        const text = String(id);
        for (let i = 0; i < text.length; i += 1) {
            hash ^= text.charCodeAt(i);
            hash = Math.imul(hash, 0x01000193) >>> 0;
        }
        return hash >>> 0;
    }

    function shardName(id) {
        const n = hashId(id) % SHARD_COUNT;
        return `${String(n).padStart(2, '0')}.json`;
    }

    // the same rule catalog-store.js uses for its own data fetches: a page under /pages/ reads
    // ../data, anything at the root reads data
    function assetPrefix() {
        if (typeof window === 'undefined') return '';
        if (typeof window.getAssetPrefix === 'function') return window.getAssetPrefix();
        if (typeof window.HYT_ASSET_PREFIX === 'string') return window.HYT_ASSET_PREFIX;
        if (window.location && typeof window.location.pathname === 'string'
            && window.location.pathname.includes('/pages/')) return '../';
        return '';
    }

    /**
     * Resolve one course from its shard.
     *
     * @returns {Promise<{record: object|null, source: string, shard: string}>} record is null
     *          whenever the caller should fall back; source says what happened, for the console
     *          and for tests: 'shard' | 'shard-missing-id' | 'shard-http' | 'shard-error' | 'no-id'
     */
    async function load(id, options) {
        const opts = options || {};
        const doFetch = opts.fetchImpl || (typeof fetch === 'function' ? fetch : null);
        const base = typeof opts.base === 'string' ? opts.base : assetPrefix();
        if (id === undefined || id === null || String(id) === '') return { record: null, source: 'no-id', shard: '' };
        if (!doFetch) return { record: null, source: 'shard-error', shard: '' };
        const shard = shardName(id);
        const url = `${base}data/course-shards/${shard}`;
        try {
            const res = await doFetch(url);
            if (!res || !res.ok) return { record: null, source: 'shard-http', shard };
            const doc = await res.json();
            if (!doc || typeof doc !== 'object') return { record: null, source: 'shard-error', shard };
            const record = doc[String(id)];
            if (!record) return { record: null, source: 'shard-missing-id', shard };
            return { record, source: 'shard', shard };
        } catch (err) {
            return { record: null, source: 'shard-error', shard };
        }
    }

    return { hashId, shardName, load, SHARD_COUNT };
}));
