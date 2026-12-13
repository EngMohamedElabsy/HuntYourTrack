/* Search uses the catalogue rail, menus, labels and stored record fields. It owns
   only the query's filter state, so choices here do not change the Courses board. */
(function (window, document) {
    'use strict';
    const keys = ['discipline', 'subtrack', 'region', 'language', 'provider', 'sort'];
    const storageKey = 'hyt_search_facets_v1';
    const text = value => String(value == null ? '' : value).trim();
    const labels = window.HYT_LABELS || {};
    const display = value => (labels.labelCase ? labels.labelCase(value) : value);
    const region = value => text(value) === 'USA' ? 'United States' : text(value);
    const sources = {
        discipline: row => text(row.faculty || row.discipline || row.facultyTrack),
        subtrack: row => text(row.track || row.subtrack),
        region: row => region(row.region || row.country),
        language: row => labels.language ? labels.language(row.language) : text(row.language),
        provider: row => text(row.provider || row.orgName || row.orgNameEn || row.company || row.name),
    };
    const format = (key, value) => key === 'discipline' && window.hytFacultyLabel
        ? window.hytFacultyLabel(value) : key === 'subtrack' ? display(value) : value;
    const rail = document.getElementById('search-facets');
    if (!rail) return;
    const fields = Object.fromEntries(keys.map(key => [key, rail.querySelector(`[name="${key}"]`)]));
    const params = new URL(window.location.href).searchParams;
    let saved = {};
    try { saved = JSON.parse(window.localStorage.getItem(storageKey) || '{}') || {}; } catch (_) {}
    const state = Object.fromEntries(keys.map(key => [key, (keys.some(k => params.has(k)) ? params.get(key) : saved[key]) || '']));
    if (!['', 'az', 'track'].includes(state.sort)) state.sort = '';
    fields.sort.value = state.sort;
    function write(query) {
        const url = new URL(window.location.href);
        if (query) url.searchParams.set('q', query); else url.searchParams.delete('q');
        for (const key of keys) {
            if (state[key]) url.searchParams.set(key, state[key]); else url.searchParams.delete(key);
        }
        try {
            if (url.href !== window.location.href) window.history.replaceState(window.history.state, '', url);
            window.localStorage.setItem(storageKey, JSON.stringify(state));
        } catch (_) {}
    }
    function options(rows) {
        for (const [key, valueFor] of Object.entries(sources)) {
            const select = fields[key];
            const counts = new Map();
            for (const row of rows) {
                const value = valueFor(row);
                if (value) counts.set(value, (counts.get(value) || 0) + 1);
            }
            if (state[key] && !counts.has(state[key])) counts.set(state[key], 0);
            const signature = JSON.stringify([...counts]);
            if (select.dataset.options !== signature) {
                select.dataset.options = signature;
                select.replaceChildren(select.options[0], ...[...counts.keys()].sort((a,b) => format(key,a).localeCompare(format(key,b)))
                    .map(value => new Option(`${format(key,value)} (${counts.get(value).toLocaleString('en-US')})`, value)));
            }
            select.value = state[key];
        }
        if (window.hytFilterRail) window.hytFilterRail.sync();
    }
    function apply(rows, ignored = []) {
        return sort(rows.filter(row => Object.entries(sources).every(([key, valueFor]) => ignored.includes(key) || !state[key] || valueFor(row) === state[key])));
    }
    function sort(rows) {
        const result = rows.slice();
        if (state.sort === 'az') result.sort((a,b) => text(a.title || a.name).localeCompare(text(b.title || b.name)));
        if (state.sort === 'track') result.sort((a,b) => text(a.track || a.faculty || a.department).localeCompare(text(b.track || b.faculty || b.department)));
        return result;
    }
    function active() { return Object.keys(sources).some(key => Boolean(state[key])); }
    const input = document.getElementById('unified-search-input');
    rail.addEventListener('change', function (event) {
        const key = event.target.name;
        if (!Object.prototype.hasOwnProperty.call(fields, key)) return;
        state[key] = event.target.value;
        window.runUnifiedSearch();
    });
    rail.querySelector('.hyt-filter-reset-btn').addEventListener('click', function () {
        keys.forEach(key => { state[key] = ''; fields[key].value = ''; });
        window.runUnifiedSearch();
    });
    const button = document.getElementById('search-facets-toggle');
    button.addEventListener('click', function () {
        button.setAttribute('aria-expanded', String(rail.classList.toggle('is-open')));
    });
    window.HYT_SEARCH_FACETS = { options, apply, active, sort, selected: key => Boolean(state[key]), write: () => write(text(input.value)) };
})(window, document);
