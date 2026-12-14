/* Search uses the catalogue rail, menus, labels and stored record fields. It owns only the
   query's filter state, so choices here do not change the Courses board.

   Every facet is a list of checkboxes, not one dropdown. The reader asked to be able to specify
   several things at once - two disciplines, three sub-tracks - and a dropdown can only ever say
   one thing. Selections inside a facet are OR (any of the ticked disciplines), and the facets are
   AND with each other and with the query, which is what "narrow the results" means.

   The count beside an option is what the reader would get if they ticked it now: it is computed
   with every other active facet applied and this one ignored. A count that ignored the other
   filters would promise rows the page then refuses to show. */
(function (window, document) {
    'use strict';
    /* 'skills' is a filter without a list of its own: the catalogue holds thousands of distinct
       skill strings, so a checkbox per skill would be a wall. It arrives from a track card
       (?skills=a|b), narrows the results the same way every other facet does, and shows what it is
       doing as a chip the reader can clear. */
    const keys = ['discipline', 'subtrack', 'region', 'language', 'provider', 'skills', 'sort'];
    const multiKeys = keys.filter(key => key !== 'sort');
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
        /* a row carries many skills, so this source answers with a list; every other source answers
           with one value and matches() treats both the same way */
        skills: row => (Array.isArray(row.skills) ? row.skills : []).map(text).filter(Boolean),
    };
    const format = (key, value) => key === 'discipline' && window.hytFacultyLabel
        ? window.hytFacultyLabel(value) : key === 'subtrack' ? display(value) : value;
    const rail = document.getElementById('search-facets');
    if (!rail) return;

    const lists = Object.fromEntries(multiKeys.map(key => [key, rail.querySelector(`[data-facet="${key}"]`)]));
    const sortField = rail.querySelector('[name="sort"]');
    const params = new URL(window.location.href).searchParams;
    let saved = {};
    try { saved = JSON.parse(window.localStorage.getItem(storageKey) || '{}') || {}; } catch (_) {}

    /* One value or a list, from the address bar first, then the saved state. An older saved record
       holds a bare string per facet; it is read as a list of one so a reader's stored choice is not
       thrown away by this change. */
    const asList = (value) => {
        if (Array.isArray(value)) return value.filter(Boolean);
        return text(value) ? String(value).split(/[|,]/).map(text).filter(Boolean) : [];
    };
    const state = Object.fromEntries(keys.map(key => {
        if (params.has(key)) return [key, key === 'sort' ? text(params.get(key)) : asList(params.getAll(key).join(','))];
        return [key, key === 'sort' ? text(saved[key] || '') : asList(saved[key])];
    }));
    if (!['', 'az', 'track'].includes(state.sort)) state.sort = '';
    if (sortField) sortField.value = state.sort;

    function write(query) {
        const url = new URL(window.location.href);
        if (query) url.searchParams.set('q', query); else url.searchParams.delete('q');
        for (const key of keys) {
            url.searchParams.delete(key);
            const value = state[key];
            if (Array.isArray(value)) { if (value.length) url.searchParams.set(key, value.join(',')); }
            else if (value) url.searchParams.set(key, value);
        }
        try {
            if (url.href !== window.location.href) window.history.replaceState(window.history.state, '', url);
            window.localStorage.setItem(storageKey, JSON.stringify(state));
        } catch (_) {}
    }

    const matches = (row, key, value) => {
        const held = sources[key](row);
        return Array.isArray(held) ? held.indexOf(value) !== -1 : held === value;
    };
    const passes = (row, skipKey) => multiKeys.every(key => {
        if (key === skipKey) return true;
        const chosen = state[key];
        return !chosen.length || chosen.some(value => matches(row, key, value));
    });

    function options(rows) {
        renderSkillChips();
        for (const key of multiKeys) {
            const list = lists[key];
            if (!list || key === 'skills') continue;
            const counts = new Map();
            for (const row of rows) {
                if (!passes(row, key)) continue;
                const value = sources[key](row);
                if (value) counts.set(value, (counts.get(value) || 0) + 1);
            }
            /* A ticked value with nothing left under it still gets a row: hiding it would silently
               drop the reader's choice, and the zero is the honest answer to "what does this do now". */
            for (const chosen of state[key]) if (!counts.has(chosen)) counts.set(chosen, 0);
            const signature = JSON.stringify([...counts].sort());
            if (list.dataset.options !== signature) {
                list.dataset.options = signature;
                list.replaceChildren(...[...counts.keys()]
                    .sort((a, b) => format(key, a).localeCompare(format(key, b)))
                    .map(value => {
                        const id = `search-facet-${key}-${String(value).replace(/[^a-zA-Z0-9_-]/g, '_')}`;
                        const row = document.createElement('label');
                        row.className = 'hyt-facet-check';
                        row.setAttribute('for', id);
                        const box = document.createElement('input');
                        box.type = 'checkbox';
                        box.id = id;
                        box.name = key;
                        box.value = value;
                        box.checked = state[key].includes(value);
                        const name = document.createElement('span');
                        name.className = 'hyt-facet-check-name';
                        name.textContent = format(key, value);
                        const count = document.createElement('span');
                        count.className = 'hyt-facet-check-count';
                        count.textContent = counts.get(value).toLocaleString('en-US');
                        row.append(box, name, count);
                        return row;
                    }));
            }
        }
        if (window.hytFilterRail) window.hytFilterRail.sync();
    }

    /* The skills a card brought in, as chips. Each one can be cleared on its own, and clearing the
       last one leaves the rail exactly as it was before the card was pressed. */
    function renderSkillChips() {
        const host = lists.skills;
        if (!host) return;
        const chosen = state.skills || [];
        const item = host.closest('.hyt-filter-item');
        if (item) item.style.display = chosen.length ? '' : 'none';
        const signature = chosen.join('|');
        if (host.dataset.chips === signature) return;
        host.dataset.chips = signature;
        host.replaceChildren(...chosen.map(value => {
            const chip = document.createElement('button');
            chip.type = 'button';
            chip.className = 'opp-filter-chip';
            chip.setAttribute('data-skill-remove', value);
            chip.setAttribute('aria-label', 'Remove the skill filter ' + value);
            chip.textContent = value + ' \u00d7';
            return chip;
        }));
    }

    function apply(rows, ignored = []) {
        return sort(rows.filter(row => multiKeys.every(key => {
            if (ignored.includes(key)) return true;
            const chosen = state[key];
            return !chosen.length || chosen.some(value => matches(row, key, value));
        })));
    }

    function sort(rows) {
        const result = rows.slice();
        if (state.sort === 'az') result.sort((a, b) => text(a.title || a.name).localeCompare(text(b.title || b.name)));
        if (state.sort === 'track') result.sort((a, b) => text(a.track || a.faculty || a.department).localeCompare(text(b.track || b.faculty || b.department)));
        return result;
    }

    function active() { return multiKeys.some(key => state[key].length > 0); }
    const input = document.getElementById('unified-search-input');

    rail.addEventListener('change', function (event) {
        const key = event.target.name;
        if (key === 'sort') {
            state.sort = event.target.value;
            window.runUnifiedSearch();
            return;
        }
        if (!multiKeys.includes(key)) return;
        const chosen = new Set(state[key]);
        if (event.target.checked) chosen.add(event.target.value); else chosen.delete(event.target.value);
        state[key] = [...chosen];
        window.runUnifiedSearch();
    });

    rail.addEventListener('click', function (event) {
        const chip = event.target && event.target.closest ? event.target.closest('[data-skill-remove]') : null;
        if (!chip) return;
        const value = chip.getAttribute('data-skill-remove');
        state.skills = (state.skills || []).filter(v => v !== value);
        window.runUnifiedSearch();
    });

    const reset = rail.querySelector('.hyt-filter-reset-btn');
    if (reset) reset.addEventListener('click', function () {
        multiKeys.forEach(key => { state[key] = []; });
        state.sort = '';
        if (sortField) sortField.value = '';
        window.runUnifiedSearch();
    });

    const button = document.getElementById('search-facets-toggle');
    if (button) button.addEventListener('click', function () {
        button.setAttribute('aria-expanded', String(rail.classList.toggle('is-open')));
    });

    window.HYT_SEARCH_FACETS = {
        options, apply, active, sort,
        selected: key => Array.isArray(state[key]) ? state[key].length > 0 : Boolean(state[key]),
        write: () => write(text(input ? input.value : '')),
    };
})(window, document);
