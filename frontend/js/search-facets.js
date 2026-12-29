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
    /* One idea, several spellings. The catalogue carries "Cyber Security", "Cyber security" and
       "cybersecurity" as three values, and a reader who picks one of them sees a third of the rows
       that idea actually has - 11 hidden for that one, 25 in total across the six sub-track groups
       and the provider pair. The table is written out rather than derived, and the old strings stay
       in it for good: a value saved in hyt_search_facets_v1 or linked in ?subtrack= has to keep
       resolving to the surviving spelling after the merge, or the person who bookmarked it gets an
       empty result set instead of their filter. Adding to the table is how a later duplicate is
       fixed; deleting from it is how someone's saved filter breaks. */
    const ALIASES = {
        subtrack: {
            'Cyber Security': 'cybersecurity',
            'Cyber security': 'cybersecurity',
            'cybersecurity': 'cybersecurity',
            'BlockChain': 'Blockchain',
            'Digital Marketing': 'digital-marketing',
            'eLearning': 'E-Learning',
            'Mobile development': 'mobile-development',
            'Web Development': 'web-development',
            'Artificial Intelligent': 'Artificial Intelligence'
        },
        provider: { 'Nvidia': 'NVIDIA' }
    };

    /* The value a row counts under, and the value a saved or linked choice resolves to. One
       function for both, so the list a reader sees and the filter they already had cannot disagree. */
    const canonical = (key, value) => {
        const table = ALIASES[key];
        const raw = text(value);
        return table && Object.prototype.hasOwnProperty.call(table, raw) ? table[raw] : raw;
    };

    const format = (key, value) => key === 'discipline' && window.hytFacultyLabel
        ? window.hytFacultyLabel(value) : key === 'subtrack' ? display(value) : value;
    const rail = document.getElementById('search-facets');
    if (!rail) return;

    const lists = Object.fromEntries(multiKeys.map(key => [key, rail.querySelector(`[data-facet="${key}"]`)]));

    /* ── a section is a row until it is opened ────────────────────────────────
       The rail drew every list open at once: five lists, 1,559px of them inside an 834px box, and
       the reader met a wall of ticks before he had asked for one. He described the shape he wants
       in his own words - a row you press, a search inside it, your ticks counted beside it - so
       each section with a list of options is one row: its name, how many of its values are ticked,
       and a chevron that says it opens. The list and the find box live inside the body and are
       only in the page's layout while the section is open.
       Closed is the state on every load and it is not remembered: a remembered open section is a
       wall the reader did not ask for on the next visit. Several sections may be open at once,
       because choosing a discipline and then a region is one act of filtering, not two.
       "Results from" is not a list of options - it is two switches that decide what kind of result
       is being looked at - and "Sort by" is a menu, so neither gets a row or a count. */
    const sections = {};
    function section(key) {
        if (sections[key]) return sections[key];
        const list = lists[key];
        if (!list) return null;
        const item = list.closest('.hyt-filter-item');
        if (!item) return null;
        const label = item.querySelector('.hyt-filter-item-label');
        if (!label) return null;

        const head = document.createElement('button');
        head.type = 'button';
        head.className = 'hyt-facet-head';
        head.setAttribute('aria-expanded', 'false');
        head.setAttribute('aria-controls', 'search-facet-body-' + key);
        /* One glyph per section, from the product's own set (js/icons.js) rather than a second
           vocabulary drawn for the rail: the book for a field of study, the ladder for a
           sub-track, the globe for a region, the speech bubble for a language, the building for a
           provider. Small enough to sit on a one-line row, and drawn by the same function that
           draws every other icon in the dashboard. */
        const icon = document.createElement('span');
        icon.className = 'hyt-facet-icon';
        icon.setAttribute('aria-hidden', 'true');
        const glyph = { discipline: 'courses', subtrack: 'roadmap', region: 'globe', language: 'speech', provider: 'building' }[key];
        if (glyph && window.HYT_ICONS && window.HYT_ICONS.svg) icon.innerHTML = window.HYT_ICONS.svg(glyph, 15);
        const name = document.createElement('span');
        name.className = 'hyt-filter-item-label';
        name.textContent = text(label.textContent);
        const count = document.createElement('span');
        count.className = 'hyt-facet-count';
        count.hidden = true;
        const chevron = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        chevron.setAttribute('class', 'hyt-facet-chevron');
        chevron.setAttribute('width', '12');
        chevron.setAttribute('height', '12');
        chevron.setAttribute('viewBox', '0 0 24 24');
        chevron.setAttribute('fill', 'none');
        chevron.setAttribute('stroke', 'currentColor');
        chevron.setAttribute('stroke-width', '2');
        chevron.setAttribute('stroke-linecap', 'round');
        chevron.setAttribute('stroke-linejoin', 'round');
        chevron.setAttribute('aria-hidden', 'true');
        const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        path.setAttribute('d', 'm6 9 6 6 6-6');
        chevron.appendChild(path);
        if (icon.innerHTML) head.append(icon);
        head.append(name, count, chevron);

        const body = document.createElement('div');
        body.className = 'hyt-facet-body';
        body.id = 'search-facet-body-' + key;
        body.setAttribute('aria-hidden', 'true');

        /* Inside the open section: the field and, beside it, the arrow that opens that section's own
           list. Typing narrows the list and the same list is behind the arrow, so the two routes
           reach one set of options - the reader can spell what he wants or pick it by hand. */
        const inner = document.createElement('div');
        inner.className = 'hyt-facet-inner';
        const findRow = document.createElement('div');
        findRow.className = 'hyt-facet-findrow';
        const more = document.createElement('button');
        more.type = 'button';
        more.className = 'hyt-facet-more';
        more.setAttribute('aria-expanded', 'false');
        more.setAttribute('aria-controls', 'search-facet-options-' + key);
        more.setAttribute('aria-label', 'Open the ' + text(label.textContent).toLowerCase() + ' list');
        const moreIcon = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        moreIcon.setAttribute('width', '14'); moreIcon.setAttribute('height', '14');
        moreIcon.setAttribute('viewBox', '0 0 24 24'); moreIcon.setAttribute('fill', 'none');
        moreIcon.setAttribute('stroke', 'currentColor'); moreIcon.setAttribute('stroke-width', '2');
        moreIcon.setAttribute('stroke-linecap', 'round'); moreIcon.setAttribute('stroke-linejoin', 'round');
        moreIcon.setAttribute('aria-hidden', 'true');
        const morePath = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        morePath.setAttribute('d', 'm6 9 6 6 6-6');
        moreIcon.appendChild(morePath);
        more.appendChild(moreIcon);
        const optionsWrap = document.createElement('div');
        optionsWrap.className = 'hyt-facet-options';
        optionsWrap.id = 'search-facet-options-' + key;
        const optionsInner = document.createElement('div');
        optionsInner.className = 'hyt-facet-options-inner';

        label.replaceWith(head);
        list.parentNode.insertBefore(body, list);
        optionsInner.appendChild(list);
        optionsWrap.appendChild(optionsInner);
        findRow.appendChild(more);
        inner.append(findRow, optionsWrap);
        body.appendChild(inner);

        const showOptions = (show) => {
            optionsWrap.classList.toggle('is-shown', show);
            more.setAttribute('aria-expanded', show ? 'true' : 'false');
        };
        more.addEventListener('click', () => showOptions(!optionsWrap.classList.contains('is-shown')));

        head.addEventListener('click', () => {
            const open = head.getAttribute('aria-expanded') === 'true';
            head.setAttribute('aria-expanded', open ? 'false' : 'true');
            body.setAttribute('aria-hidden', open ? 'true' : 'false');
            item.classList.toggle('is-open', !open);
            /* The list is there when the section opens. It used to wait for a keystroke or the
               arrow, which left an open section showing a field and nothing to pick from - the
               "strange thing" he pressed and saw. The list has a fixed height and scrolls inside
               itself, which is what keeps the panel short however many values a section holds. */
            showOptions(!open);
            /* the panel is only as tall as what is open inside it: with every section closed there
               is nothing to scroll and nothing to clear, so the room the dock needs is not reserved
               (see .hyt-facet-open-room in css/search-rail.css). Without this the closed panel on a
               phone kept 132px of empty card under Reset - the dead space he called "not tight". */
            syncRoom();
        });

        sections[key] = { head, body, count, item };
        return sections[key];
    }

    /* How tall the panel may get is filter-rail.js's measurement, not this file's: it owns the
       panel, the footer and the dock numbers. What this file knows is when a section changed, which
       is when the question is worth asking again. */
    function syncRoom() {
        if (window.hytFilterRail && window.hytFilterRail.room) window.hytFilterRail.room();
    }
    window.addEventListener('resize', syncRoom);

    /* The number beside a closed row is the number of values ticked inside it, and it is absent
       when nothing is ticked: a zero beside a section says "this filter is doing nothing", which is
       what the empty list under it already says. */
    function paintCount(key) {
        const s = sections[key];
        if (!s) return;
        const n = Array.isArray(state[key]) ? state[key].length : 0;
        s.count.textContent = n ? String(n) : '';
        s.count.hidden = !n;
    }
    /* The control is not always inside the rail: filter-rail.js lifts the sort out of it into the
       tabs row at desktop width (.hyt-filter-item-moved), so a listener on the rail never saw the
       sort change - the select moved, the state did not, and the choice was gone on the next load.
       The field is looked for across the document, and the change listener asks whether the control
       that moved is one of this rail's own. */
    const sortField = rail.querySelector('[name="sort"]') || document.querySelector('[name="sort"]');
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
    /* A saved or linked value is put through the same table as the rows, so "Cyber Security" in a
       bookmark lands on the surviving "cybersecurity" and shows that filter's rows rather than an
       empty page with a ticked box reading zero. */
    for (const key of multiKeys) state[key] = state[key].map(value => canonical(key, value));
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
        return Array.isArray(held) ? held.some(one => canonical(key, one) === value) : canonical(key, held) === value;
    };
    const passes = (row, skipKey) => multiKeys.every(key => {
        if (key === skipKey) return true;
        const chosen = state[key];
        return !chosen.length || chosen.some(value => matches(row, key, value));
    });

    /* A facet can hold a list longer than a person will scroll: the provider facet carries 1,282
       values, 44,267 pixels of them inside a 216-pixel box, and the list is honest - every one of
       those providers has a course, and narrowing to a discipline collapses it to 3. What is
       missing is a way in, so this is one input that hides rows. It never changes what the facet
       holds: the boxes are only hidden, never unticked, so a provider the input is hiding is still
       applied. A ticked provider is never hidden either, because a filter a reader cannot see is
       the fault this file already refuses elsewhere - the tick stays on screen while it is on. */
    const facetFind = { provider: '' };

    function findInput(list, key) {
        const item = list.closest('.hyt-filter-item');
        if (!item) return null;
        let wrap = item.querySelector('[data-facet-find]');
        if (!wrap) {
            wrap = document.createElement('label');
            wrap.className = 'hyt-facet-filter';
            wrap.setAttribute('data-facet-find', key);
            const hidden = document.createElement('span');
            hidden.className = 'hyt-sr';
            hidden.textContent = 'Find a ' + key + ' in this list';
            const box = document.createElement('input');
            box.type = 'search';
            box.id = 'search-facet-find-' + key;
            box.autocomplete = 'off';
            box.placeholder = 'Find a ' + key;
            box.value = facetFind[key] || '';
            box.addEventListener('input', () => {
                facetFind[key] = box.value;
                const item = list.closest('.hyt-filter-item');
                const options = item && item.querySelector('.hyt-facet-options');
                /* typing is a way into the list, so it opens the list: a reader who spells a name
                   and sees nothing move would think the search did nothing */
                if (options && !options.classList.contains('is-shown')) {
                    options.classList.add('is-shown');
                    const more = item.querySelector('.hyt-facet-more');
                    if (more) more.setAttribute('aria-expanded', 'true');
                }
                narrow(list, key);
            });
            wrap.setAttribute('for', box.id);
            wrap.append(hidden, box);
            /* inside the open body, in the row beside the arrow: the field is part of the list it
               narrows and is not in the page's layout at all while the section is closed */
            const row = item.querySelector('.hyt-facet-findrow');
            if (row) row.insertBefore(wrap, row.firstChild);
            else if (list && list.parentNode) list.parentNode.insertBefore(wrap, list);
            else item.appendChild(wrap);
        }
        return wrap;
    }

    function narrow(list, key) {
        const query = text(facetFind[key]).toLowerCase();
        let shown = 0;
        for (const row of list.children) {
            if (!row.matches || !row.matches('.hyt-facet-check')) continue;
            const box = row.querySelector('input[type="checkbox"]');
            const name = text((row.querySelector('.hyt-facet-check-name') || row).textContent).toLowerCase();
            const keep = !query || name.indexOf(query) !== -1 || (box && box.checked);
            row.hidden = !keep;
            if (keep) shown++;
        }
        const item = list.closest('.hyt-filter-item');
        let none = item && item.querySelector('[data-facet-none]');
        if (!shown && query) {
            if (!none) {
                none = document.createElement('p');
                none.className = 'hyt-facet-none';
                none.setAttribute('data-facet-none', key);
                list.after(none);
            }
            none.textContent = 'No ' + key + ' in this list matches "' + text(facetFind[key]) + '". Clear the box to see them all.';
        } else if (none) {
            none.remove();
        }
    }

    function item_note(list, key) {
        const item = list.closest('.hyt-filter-item');
        return item ? item.querySelector('[data-facet-empty="' + key + '"]') : null;
    }

    function addNote(list, key) {
        const note = document.createElement('p');
        note.className = 'hyt-facet-none';
        note.setAttribute('data-facet-empty', key);
        list.after(note);
        return note;
    }

    function options(rows) {
        renderSkillChips();
        for (const key of multiKeys) {
            const list = lists[key];
            if (!list || key === 'skills') continue;
            section(key);
            paintCount(key);
            const counts = new Map();
            for (const row of rows) {
                if (!passes(row, key)) continue;
                const value = canonical(key, sources[key](row));
                if (value) counts.set(value, (counts.get(value) || 0) + 1);
            }
            /* A ticked value with nothing left under it still gets a row: hiding it would silently
               drop the reader's choice, and the zero is the honest answer to "what does this do now". */
            for (const chosen of state[key]) if (!counts.has(chosen)) counts.set(chosen, 0);
            /* WHICH ROWS EXIST, NOT HOW MANY EACH ONE HOLDS.
               This used to key the rebuild on the counts, so a single tick - which changes every
               number in the list - replaced every row in every list. That is a list rebuilt under
               the reader's hand: the box they just ticked is a different element a frame later, the
               keyboard focus goes with the old one, and a pointer that was over a row is over
               nothing. It is also why a case that ticks four boxes spent its whole budget: each
               tick waited for a control the page kept replacing. A tick changes the numbers, so
               the numbers are what gets written; the rows are rebuilt only when the set of values
               itself changes. */
            const values = [...counts.keys()]
                .sort((a, b) => format(key, a).localeCompare(format(key, b)));
            const signature = JSON.stringify(values);
            if (list.dataset.options === signature) {
                for (const row of list.querySelectorAll('.hyt-facet-check')) {
                    const box = row.querySelector('input');
                    const cell = row.querySelector('.hyt-facet-check-count');
                    if (!box || !cell) continue;
                    const text = (counts.get(box.value) || 0).toLocaleString('en-US');
                    if (cell.textContent !== text) cell.textContent = text;
                }
            } else {
                list.dataset.options = signature;
                list.replaceChildren(...values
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
            /* A ticked value with nothing under it, with the other filters as they are, says so in
               a sentence instead of leaving the reader with an empty page and a box reading zero. */
            let empty = item_note(list, key);
            const dead = state[key].filter(chosen => !counts.get(chosen));
            if (dead.length) {
                if (!empty) empty = addNote(list, key);
                empty.textContent = dead.length === 1
                    ? '"' + format(key, dead[0]) + '" matches nothing with your other filters. Untick it to widen the search.'
                    : dead.length + ' ticked values match nothing with your other filters. Untick them to widen the search.';
            } else if (empty) {
                empty.remove();
            }

            /* Every section that holds a list of options carries the field, drawn once and then
               kept, so a rebuild after a tick does not lose what was typed. It used to be the
               provider list alone, past twelve options; he asked for a search inside each section
               and named the provider one as the shape he wanted, not as the only place it belongs.
               It sits inside the open body, so a closed section carries no field at all. */
            if (counts.size) {
                findInput(list, key);
                narrow(list, key);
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

    const isFacetField = (el) => !!el && (rail.contains(el) || (typeof el.id === 'string' && el.id.indexOf('search-facet-') === 0));
    document.addEventListener('change', function (event) {
        const target = event.target;
        if (!isFacetField(target)) return;
        const key = target.name;
        if (key === 'sort') {
            state.sort = target.value;
            window.runUnifiedSearch();
            /* The sort is not in the bar at every width, so the bar's own sync cannot have seen this
               change; the Reset's visibility is asked for directly. */
            if (window.hytFilterRail && typeof window.hytFilterRail.sync === 'function') window.hytFilterRail.sync();
            return;
        }
        if (!multiKeys.includes(key)) return;
        const chosen = new Set(state[key]);
        if (target.checked) chosen.add(target.value); else chosen.delete(target.value);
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
        const open = rail.classList.toggle('is-open');
        button.setAttribute('aria-expanded', String(open));
        /* The panel is on the screen now, so its content has a top to measure from - and on a phone
           an opening that would land cramped brings itself up first. */
        if (open && window.hytFilterRail && window.hytFilterRail.reveal) window.hytFilterRail.reveal(rail, button);
        syncRoom();
    });

    window.HYT_SEARCH_FACETS = {
        options, apply, active, sort,
        selected: key => Array.isArray(state[key]) ? state[key].length > 0 : Boolean(state[key]),
        write: () => write(text(input ? input.value : '')),
    };

    /* The rail's Reset is shown by filter-rail.js when something in the bar is on, and the question it
       asks is whether a select has moved off its first value or a text field holds something. This
       page's facets are ticked boxes, which that test does not count, and the one select it does count
       - the sort - is lifted out of the bar at desktop width. So the button stayed hidden however many
       facets a reader ticked, and the page answers the question itself. internships.html answers the
       same way for its chip row. */
    window.hytRailFilterOn = function () { return active(); };
})(window, document);
