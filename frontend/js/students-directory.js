/* HuntYourTrack · the students who published a profile
   ---------------------------------------------------------------------------
   One job: draw the list of published profiles and say how many there are.

   Two answers, one shape. Where there is a server, GET /profiles reads the published rows and
   nothing else - a student who has not published has no row, so they cannot appear here even as a
   name - and the count is that query's own count, so the sentence above the list and the list
   itself cannot disagree.

   Where there is no server (the deployed site is the static `frontend/` folder on GitHub Pages)
   the page reads data/students.json, the demo directory that ships with the site, built by
   scripts/build/students-demo.js. It is the same body /profiles answers with, so the same code
   draws it, and the page says in one sentence that these are the demo accounts. That file also
   carries each profile's own payload, so a card opens the person through a fragment link
   (profile.html#p=...) that needs no server, no account and no network - a short link would 404
   here, which is why the demo rows do not use one.

   What this page never does: print a count for people it cannot show, or say "nobody has
   published" when the truth is that it could not read the list. Those are two different sentences
   and only one of them is a fact about the students.
   =========================================================================== */
(function (window, document) {
    'use strict';

    var SHARE = window.HYT_PROFILE_SHARE || null;

    function serverOn() {
        return !!(window.HYT_API_CONFIG && window.HYT_API_CONFIG.useServer === true);
    }

    function apiBase() {
        var c = window.HYT_API_CONFIG;
        return (c && c.baseUrl ? String(c.baseUrl) : '/api/v1').replace(/\/+$/, '');
    }

    /* The shipped data directory, resolved the way every other catalogue page resolves it: one
       level up from /pages/, the folder itself at the root. */
    function dataBase() {
        return /\/pages\//.test(String(window.location.pathname)) ? '../data/' : 'data/';
    }

    function h(tag, cls, text) {
        var el = document.createElement(tag);
        if (cls) el.className = cls;
        if (text !== undefined && text !== null) el.textContent = text;
        return el;
    }

    function initials(name) {
        var parts = String(name || '').trim().split(/\s+/).filter(Boolean);
        if (!parts.length) return '?';
        return (parts[0].charAt(0) + (parts.length > 1 ? parts[parts.length - 1].charAt(0) : '')).toUpperCase();
    }

    function pageUrl() {
        return String(window.location.href).split('#')[0].split('?')[0];
    }

    function profileLink(id) {
        return pageUrl().replace(/students\.html$/, 'profile.html') + '?p=' + encodeURIComponent(id);
    }

    /* A demo row opens through its own payload: the fragment carries the profile, so the card works
       on a host with no server. The short link above needs one, and would answer "this link does not
       open a profile" here - a dead end on the one page whose whole job is to open people. */
    function demoLink(payload) {
        if (!SHARE || !payload) return '';
        return SHARE.link(pageUrl().replace(/students\.html$/, 'profile.html'), String(payload));
    }

    /* Search is a filter over what this page already read, never a second query: the directory
       answers from the same rows whether you arrive by name or by link, so a profile the owner
       switched off cannot be found here while its link is closed, or the other way round. */
    function normalise(value) {
        var text = String(value || '');
        try { text = text.normalize('NFD').replace(/[\u0300-\u036f]/g, ''); } catch (e) { /* older engines */ }
        return text.toLowerCase().replace(/\s+/g, ' ').trim();
    }

    function matches(person, query) {
        var q = normalise(query);
        if (!q) return true;
        var hay = normalise([person.name, person.department, person.faculty, person.track, person.country].filter(Boolean).join(' '));
        return q.split(' ').every(function (word) { return hay.indexOf(word) !== -1; });
    }

    /* ── the two narrowing controls ─────────────────────────────────────────────
       A directory of people is narrowed by where they are and what they study, which is what the
       rows already carry: a country, and the faculty the profile is filed under. Both lists are
       built from the rows this page read, so an option is a value somebody on the list actually
       holds and its number is that value's own count - never a value that would answer with
       nothing. */
    function regionOf(person) {
        return String((person && person.country) || '').trim();
    }

    function typeOf(person) {
        return String((person && person.faculty) || '').trim();
    }

    function typeLabel(value) {
        var labels = window.HYT_LABELS;
        if (labels && typeof labels.facultyLabel === 'function') return labels.facultyLabel(value);
        return String(value || '');
    }

    function optionsFor(rows, pick) {
        var counts = {};
        (rows || []).forEach(function (person) {
            var value = pick(person);
            if (!value) return;
            counts[value] = (counts[value] || 0) + 1;
        });
        return Object.keys(counts).map(function (value) {
            return { value: value, count: counts[value] };
        }).sort(function (a, b) { return b.count - a.count || a.value.localeCompare(b.value); });
    }

    function filtersOf(state) {
        var f = (state && state.filters) || initialFilters;
        return {
            q: String(f.q !== undefined ? f.q : currentQuery || '').trim(),
            region: String(f.region || ''),
            type: String(f.type || '')
        };
    }

    function filtersActive(f) {
        return !!(f && (f.q || f.region || f.type));
    }

    /* One predicate, three answers: the name the reader typed, where the person is, and what they
       study. A control left alone constrains nothing, so a reader who touches none of them gets the
       whole directory. */
    function matchesFilters(person, f) {
        if (!matches(person, f && f.q)) return false;
        if (f && f.region && regionOf(person) !== f.region) return false;
        if (f && f.type && typeOf(person) !== f.type) return false;
        return true;
    }

    function filterPhrase(f) {
        var bits = [];
        if (f.q) bits.push('"' + f.q + '"');
        if (f.region) bits.push(f.region);
        if (f.type) bits.push(typeLabel(f.type));
        return bits.join(' \u00b7 ');
    }

    /* The count line, filtered or not. The unfiltered wording comes from the caller, because the
       two builds are not counting the same thing: on the server it is how many students published,
       and on the demo build it is how many profiles ship with the copy. Borrowing the published
       wording on the demo build made the count claim a choice those six people never made, one
       line under a lede saying they did not make it. */
    function filterCountLine(shown, total, f, base, noneText) {
        if (!filtersActive(f)) return (base || countLine)(total);
        var phrase = filterPhrase(f);
        if (!shown) return (noneText || 'No profile matches') + (phrase ? ' ' + phrase : '') + '.';
        return shown + ' of ' + total + (total === 1 ? ' matches ' : ' match ') + phrase + '.';
    }

    function searchCountLine(shown, total, query, base, noneText) {
        return filterCountLine(shown, total, { q: String(query || '').trim() }, base, noneText);
    }

    function countLine(n) {
        if (!n) return 'No student has published a profile yet.';
        if (n === 1) return '1 student has published a profile.';
        return n + ' students have published a profile.';
    }

    /* The demo copy. It says what the list is and why it is these people, and it never borrows the
       sentence above: nobody in this file chose to publish, so saying they did would be the one
       claim this page must not make. */
    function demoCountLine(n) {
        if (!n) return 'No demo profile ships with this copy of the site.';
        if (n === 1) return '1 demo profile ships with this copy of the site.';
        return n + ' demo profiles ship with this copy of the site.';
    }

    /* The lede is one line, not a paragraph. What the list is, said once: these rows are the demo
       accounts the build ships, and the sentence stops there. */
    function demoLede() {
        return 'The demo accounts: the profiles that ship with this copy of the site.';
    }

    /* A read that failed says only that. The lede above the list makes a claim about who is in it,
       and a page that could not read the list has no standing to make it. */
    function failedLede() {
        return 'The list could not be read.';
    }

    /* The shipped file, read into the two facts this page prints: the rows it can draw, and whether
       they are the demo's. A file whose shape is wrong is a failed read, not an empty directory:
       the two are different sentences and only one of them is true. */
    function directoryOf(file) {
        if (!file || typeof file !== 'object' || Array.isArray(file) || !Array.isArray(file.profiles)) {
            return { ok: false, reason: 'shape' };
        }
        var rows = [];
        file.profiles.forEach(function (person) {
            if (!person || typeof person !== 'object') return;
            if (!String(person.name || '').trim()) return;
            rows.push(person);
        });
        return { ok: true, demo: file.demo === true, rows: rows };
    }

    /* A count of zero is not printed on a card: an empty profile reads as new, not as failing. */
    function chips(person) {
        var row = h('div', 'sd-counts');
        [['achievements', 'achievement'], ['certificates', 'certificate'], ['courses', 'course']].forEach(function (pair) {
            var n = Number(person[pair[0]]) || 0;
            if (!n) return;
            row.appendChild(h('span', 'sd-chip', n + ' ' + pair[1] + (n === 1 ? '' : 's')));
        });
        if (person.track) {
            var done = Number(person.done) || 0;
            var steps = Number(person.steps) || 0;
            if (steps) row.appendChild(h('span', 'sd-chip', person.track + ' · ' + done + ' of ' + steps + ' steps'));
            else row.appendChild(h('span', 'sd-chip', person.track));
        }
        return row;
    }

    function face(person) {
        var box = h('span', 'sd-face');
        if (person.photo) {
            var img = document.createElement('img');
            img.src = person.photo;
            img.alt = '';
            img.loading = 'lazy';
            box.appendChild(img);
        } else {
            box.textContent = initials(person.name);
        }
        return box;
    }

    function row(person, demo) {
        var card = h('a', 'sys-card sd-row');
        card.href = (demo && person.payload ? demoLink(person.payload) : '') || profileLink(person.id);
        card.appendChild(face(person));
        var body = h('div', 'sd-body');
        body.appendChild(h('span', 'sd-name', person.name || 'A student'));
        /* Department and country only: the faculty travels as a slug ('computers-ai'), and a slug in
           a directory row reads as a database field rather than as a person's course of study. The
           profile page labels it properly. */
        var meta = [person.department, person.country].filter(Boolean).join(' · ');
        if (meta) body.appendChild(h('span', 'sd-meta', meta));
        body.appendChild(chips(person));
        card.appendChild(body);
        return card;
    }

    function empty(title, body, action) {
        var card = h('section', 'sys-empty pf-empty-page');
        card.appendChild(h('h2', 'sys-empty__title', title));
        card.appendChild(h('p', 'sys-empty__body', body));
        if (action) {
            var actions = h('div', 'pf-empty-actions');
            /* A control that goes somewhere is a link; one that re-reads is a button. The failed
               read used to offer "Reload", which made the same request and failed the same way. */
            var control = action.onClick
                ? h('button', 'sys-btn sys-btn--primary', action.label)
                : h('a', 'sys-btn sys-btn--primary', action.label);
            if (action.onClick) {
                control.type = 'button';
                control.addEventListener('click', action.onClick);
            } else {
                control.href = action.href;
            }
            actions.appendChild(control);
            card.appendChild(actions);
        }
        return card;
    }

    /* The list below came from the file the site ships, not from the server. Saying "this copy has
       no server" would be false here - there is one, it did not answer - so this sentence says
       which list it is and why, in one line. */
    function serverFailedLede(status) {
        return 'The server did not answer' + (status ? ' (HTTP ' + status + ')' : '')
            + ', so this is the demo directory that ships with the site.';
    }

    /* The heading says the same thing as the lede. On the demo build nobody published, so a
       heading reading "Students who published a profile" over the demo lede was the same
       contradiction one line higher up. */
    function demoTitle() { return 'Students in this demo'; }

    /* The tab title and the share card carry the same sentence as the heading, so they move with
       it: a demo build whose tab says "Students who published a profile" is the same false claim
       one surface further out. */
    function setTitle(text) {
        var title = document.getElementById('pf-title');
        if (title && text) title.textContent = text;
        if (document && text) document.title = 'HuntYourTrack \u00b7 ' + text;
    }

    function setLede(text) {
        var lede = document.getElementById('sd-lede');
        if (lede && text) lede.textContent = text;
    }

    /* The two selects, drawn from the rows in hand. A filter with one value is not a choice, so it
       is not drawn and the state it carried is dropped: a stale filter behind a hidden control
       would hide rows with nothing on the page to bring them back. Returns the filters in force. */
    function paintOne(selectId, wrapId, options, label, chosen, allLabel) {
        var select = document.getElementById(selectId);
        var wrap = document.getElementById(wrapId);
        if (!select || !wrap) return '';
        if (options.length < 2) {
            wrap.hidden = true;
            select.innerHTML = '';
            return '';
        }
        var keep = options.some(function (o) { return o.value === chosen; }) ? chosen : '';
        var total = options.reduce(function (t, o) { return t + o.count; }, 0);
        wrap.hidden = false;
        select.innerHTML = '<option value="">' + esc(allLabel) + ' (' + total + ')</option>' +
            options.map(function (o) {
                return '<option value="' + esc(o.value) + '"' + (o.value === keep ? ' selected' : '') + '>' +
                    esc(label(o.value)) + ' (' + o.count + ')</option>';
            }).join('');
        select.value = keep;
        return keep;
    }

    function paintFilters(rows, filters) {
        var next = { q: filters.q, region: filters.region, type: filters.type };
        next.region = paintOne('sd-region', 'sd-region-wrap', optionsFor(rows, regionOf),
            function (v) { return v; }, next.region, 'All regions');
        next.type = paintOne('sd-type', 'sd-type-wrap', optionsFor(rows, typeOf),
            typeLabel, next.type, 'All types');
        return next;
    }

    function esc(value) {
        return String(value === undefined || value === null ? '' : value)
            .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    }

    /* The controls exist only when they can do something. A directory with nothing published in
       it has nothing to search, and a name box above "No student has published a profile yet" asks
       a question the page has already answered. They appear as soon as there is a row to narrow,
       and they stay while a filter is on, so a filtered-empty state can still be cleared. */
    function setControls(visible) {
        var controls = document.getElementById('sd-controls');
        if (controls) controls.hidden = !visible;
    }

    function draw(state) {
        var count = document.getElementById('sd-count');
        var list = document.getElementById('sd-list');
        if (!count || !list) return;
        count.hidden = false;
        lastState = state;
        state.filters = paintFilters(state.profiles || [], filtersOf(state));
        var filters = state.filters;
        currentQuery = filters.q;
        var visible = (state.profiles || []).filter(function (person) { return matchesFilters(person, filters); });
        setControls((state.profiles || []).length > 0 || filtersActive(filters));
        list.textContent = '';

        if (state.kind === 'unreadable') {
            setLede(failedLede());
            count.textContent = 'The directory could not be read.';
            list.appendChild(empty('The directory did not load',
                'The page asked for the profiles that ship with this site and did not get them back. '
                + 'Nothing here says the directory is empty: it says the list could not be read. '
                + 'Try again below: this re-reads the file, it does not reload the page.',
                { label: 'Try again', onClick: boot }));
            return;
        }
        if (state.kind === 'failed') {
            setLede(failedLede());
            count.textContent = 'The directory could not be read.';
            list.appendChild(empty('The directory did not load',
                'The server did not answer' + (state.status ? ' (HTTP ' + state.status + ')' : '') + ', and the copy of the '
                + 'directory that ships with this site could not be read either. Nothing here says the directory is empty: '
                + 'it says the list could not be read.',
                { label: 'Try the server again', onClick: boot }));
            return;
        }
        if (state.kind === 'demo') {
            setTitle(demoTitle());
            setLede(state.serverFailed !== undefined ? serverFailedLede(state.serverFailed) : demoLede());
            if (!state.profiles.length) {
                count.textContent = demoCountLine(0);
                list.appendChild(empty('This copy of the site ships no demo profiles',
                    'The demo directory that ships with this build is empty, so there is nothing to list here.'));
                return;
            }
            count.textContent = filterCountLine(visible.length, state.profiles.length, filters,
                demoCountLine, 'No demo profile matches');
            if (filtersActive(filters) && !visible.length) {
                list.appendChild(empty('Nothing matches those filters',
                    'Only the demo profiles that ship with this copy of the site are listed here.',
                    { label: 'Clear the filters', onClick: clearFilters }));
                return;
            }
            visible.forEach(function (person) { list.appendChild(row(person, true)); });
            return;
        }
        setTitle('Students who published a profile');
        count.textContent = filterCountLine(visible.length, state.published, filters,
            countLine, 'No published profile matches');
        if (filtersActive(filters) && !visible.length) {
            list.appendChild(empty('Nothing matches those filters',
                'Only students who published a profile appear here.',
                { label: 'Clear the filters', onClick: clearFilters }));
            return;
        }
        if (!state.profiles.length) {
            /* The empty card below already says the directory is empty in its own words, so the
               count line above it printed the same sentence a second time. The card carries the
               message; the count line goes while there is nothing to count. */
            count.hidden = true;
            list.appendChild(empty('No student has published a profile yet',
                'Students appear here when they publish from their profile.'));
            return;
        }
        visible.forEach(function (person) { list.appendChild(row(person, false)); });
    }

    /* The static path: the shipped file answers /profiles. A 404, a body that is not JSON, or a
       document of the wrong shape is an unreadable directory and says so. */
    function readShippedRows() {
        var url = dataBase() + 'students.json';
        return window.fetch(url, { cache: 'no-cache', headers: { Accept: 'application/json' } })
            .then(function (res) {
                if (!res.ok) throw new Error('students.json ' + res.status);
                return res.json();
            })
            .then(function (file) {
                var dir = directoryOf(file);
                return dir.ok ? dir.rows : null;
            })
            .catch(function () { return null; });
    }

    function readShipped() {
        readShippedRows().then(function (rows) {
            if (rows === null) { draw({ kind: 'unreadable' }); return; }
            draw({ kind: 'demo', profiles: rows });
        });
    }

    /* A refused read is not the end of the page. The directory the site ships is already on this
       host, so the reader gets a list and a sentence saying where it came from, instead of a
       "reload" that makes the same request and fails the same way - which is what a reader reports
       as the page being broken. */
    function serverFailed(status) {
        readShippedRows().then(function (rows) {
            if (rows && rows.length) { draw({ kind: 'demo', profiles: rows, serverFailed: status }); return; }
            draw({ kind: 'failed', status: status });
        });
    }

    /* ── the three controls, one filter state ────────────────────────────────────
       Typing a name or picking a region or a type narrows the same list. The three answers live in
       the address, so a filtered directory can be pasted to somebody else and a pasted one reopens
       filtered. */
    function readAddress() {
        var out = { q: '', region: '', type: '' };
        try {
            var params = new URLSearchParams(window.location.search);
            out.q = params.get('q') || '';
            out.region = params.get('region') || '';
            out.type = params.get('type') || '';
        } catch (e) { /* no address: the controls still filter */ }
        return out;
    }

    function writeAddress(filters) {
        try {
            var url = new URL(window.location.href);
            [['q', filters.q], ['region', filters.region], ['type', filters.type]].forEach(function (pair) {
                if (pair[1]) url.searchParams.set(pair[0], pair[1]);
                else url.searchParams.delete(pair[0]);
            });
            window.history.replaceState(null, '', url.toString());
        } catch (e) { /* the filters still work without the address */ }
    }

    function applyFilterChange() {
        if (!lastState) return;
        draw(lastState);
        writeAddress(filtersOf(lastState));
    }

    /* Every control back to "everything", in one press: the box, both selects, the address. */
    function clearFilters() {
        var input = document.getElementById('sd-search');
        if (input) input.value = '';
        ['sd-region', 'sd-type'].forEach(function (id) {
            var sel = document.getElementById(id);
            if (sel) sel.value = '';
        });
        currentQuery = '';
        if (!lastState) return;
        lastState.filters = { q: '', region: '', type: '' };
        draw(lastState);
        writeAddress(lastState.filters);
    }

    function wireControls() {
        initialFilters = readAddress();
        currentQuery = initialFilters.q;
        var input = document.getElementById('sd-search');
        if (input) {
            if (initialFilters.q) input.value = initialFilters.q;
            input.addEventListener('input', function () {
                currentQuery = input.value;
                if (!lastState) return;
                var f = filtersOf(lastState);
                f.q = input.value;
                lastState.filters = f;
                applyFilterChange();
            });
        }
        [['sd-region', 'region'], ['sd-type', 'type']].forEach(function (pair) {
            var sel = document.getElementById(pair[0]);
            if (!sel) return;
            sel.addEventListener('change', function () {
                if (!lastState) return;
                var f = filtersOf(lastState);
                f[pair[1]] = sel.value;
                lastState.filters = f;
                applyFilterChange();
            });
        });
    }

    function boot() {
        wireControls();
        if (!serverOn()) { readShipped(); return; }
        window.fetch(apiBase() + '/profiles', { headers: { Accept: 'application/json' } })
            .then(function (res) {
                return res.json().catch(function () { return {}; }).then(function (json) { return { ok: res.ok, status: res.status, json: json }; });
            })
            .then(function (out) {
                if (!out.ok || !out.json || !Array.isArray(out.json.profiles)) { serverFailed(out.status); return; }
                draw({ kind: 'ok', published: Number(out.json.published) || 0, profiles: out.json.profiles });
            })
            .catch(function () { serverFailed(0); });
    }

    /* The two pure readings above, for the test that proves the shipped file and the page agree.
       Nothing below runs without a document, so requiring this file in Node answers those two and
       stops. */
    var lastState = null;
    /* The query the page is showing. It lives here as well as on the state object because the
       first draw happens before the controls are wired: a pasted ?q= would otherwise be dropped
       by the fetch that answers afterwards. */
    var currentQuery = '';
    /* The filters a pasted address asked for, before any rows have been read: the first draw
       seeds itself from these, so a shared ?region=Egypt opens on Egypt. */
    var initialFilters = { q: '', region: '', type: '' };

    var API = {
        directoryOf: directoryOf,
        matches: matches,
        matchesFilters: matchesFilters,
        optionsFor: optionsFor,
        filtersOf: filtersOf,
        regionOf: regionOf,
        typeOf: typeOf,
        filterCountLine: filterCountLine,
        searchCountLine: searchCountLine,
        demoTitle: demoTitle,
        countLine: countLine,
        demoCountLine: demoCountLine,
        demoLede: demoLede,
        failedLede: failedLede,
        serverFailedLede: serverFailedLede,
        dataBase: dataBase
    };

    if (!document || !document.createElement) {
        if (typeof module !== 'undefined' && module.exports) module.exports = API;
        return;
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
    else boot();
})(typeof window !== 'undefined' ? window : { HYT_API_CONFIG: null, location: { pathname: '' } },
   typeof document !== 'undefined' ? document : null);
