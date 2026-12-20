/*
 * The provider page's fast path: fetch one shard, not the whole registry.
 *
 * provider.html needs one provider row: its name, its facts, the courses the catalogue files under
 * it and the sentence that says why it has none. frontend/data/provider-shards/<NN>.json holds a
 * slice of the registry keyed by the provider's slug, so the page can ask for one file of about
 * thirty kilobytes instead of providers.json (2.1 MB) and the two files beside it.
 *
 * Nothing here is allowed to break the page. Every failure - the shard missing, the network
 * failing, the JSON being unreadable, the slug not being in the shard it should be in - resolves to
 * null, and the caller then takes the path it took before this file existed: the three files.
 *
 * The hash and the shard count must match scripts/build/provider-shards.js exactly; the guard
 * (scripts/ci/verify-provider-shards.js) fails when the shipped shards disagree with the shipped
 * registry, and the builder and this file read the same constant.
 */
(function (root, factory) {
    const api = factory();
    if (typeof module === 'object' && module.exports) module.exports = api;
    if (root) root.HYT_PROVIDER_SHARD = api;
}(typeof window !== 'undefined' ? window : null, function () {
    'use strict';

    /* Must equal SHARD_COUNT in scripts/build/provider-shards.js. */
    const SHARD_COUNT = 256;

    function hashId(id) {
        let hash = 0x811c9dc5;
        const text = String(id);
        for (let i = 0; i < text.length; i += 1) {
            hash ^= text.charCodeAt(i);
            hash = Math.imul(hash, 0x01000193) >>> 0;
        }
        return hash >>> 0;
    }

    function shardName(slug) {
        const n = hashId(slug) % SHARD_COUNT;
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
     * Resolve one provider from its shard.
     *
     * @returns {Promise<{record: object|null, generated: string, source: string, shard: string}>}
     *          record is null whenever the caller should fall back; source says what happened, for
     *          the console and for tests: 'shard' | 'shard-missing-id' | 'shard-http' |
     *          'shard-error' | 'no-id'
     */
    async function load(slug, options) {
        const opts = options || {};
        const doFetch = opts.fetchImpl || (typeof fetch === 'function' ? fetch : null);
        const base = typeof opts.base === 'string' ? opts.base : assetPrefix();
        if (slug === undefined || slug === null || String(slug) === '') {
            return { record: null, generated: '', source: 'no-id', shard: '' };
        }
        if (!doFetch) return { record: null, generated: '', source: 'shard-error', shard: '' };
        const shard = shardName(slug);
        const url = `${base}data/provider-shards/${shard}`;
        try {
            const res = await doFetch(url);
            if (!res || !res.ok) return { record: null, generated: '', source: 'shard-http', shard };
            const doc = await res.json();
            if (!doc || typeof doc !== 'object' || !doc.providers) {
                return { record: null, generated: '', source: 'shard-error', shard };
            }
            const record = doc.providers[String(slug)];
            if (!record) return { record: null, generated: '', source: 'shard-missing-id', shard };
            return { record, generated: String(doc.generated || ''), source: 'shard', shard };
        } catch (err) {
            return { record: null, generated: '', source: 'shard-error', shard };
        }
    }

    return { hashId, shardName, load, SHARD_COUNT };
}));
