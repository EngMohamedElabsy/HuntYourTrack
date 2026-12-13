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

    /* The count line, filtered or not. The unfiltered wording comes from the caller, because the
       two builds are not counting the same thing: on the server it is how many students published,
       and on the demo build it is how many profiles ship with the copy. Borrowing the published
       wording on the demo build made the count claim a choice those six people never made, one
       line under a lede saying they did not make it. */
    function searchCountLine(shown, total, query, base, noneText) {
        var q = String(query || '').trim();
        if (!q) return (base || countLine)(total);
        if (!shown) return (noneText || 'No profile matches') + ' "' + q + '".';
        return shown + ' of ' + total + (total === 1 ? ' matches' : ' match') + ' "' + q + '".';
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

    function demoLede() {
        return 'The demo accounts. This copy of the site has no server, so the directory lists the profiles that ship with the demo; '
            + 'on the full site it lists only students who published their own, and nobody who did not choose to.';
    }

    /* A read that failed says only that. The lede above the list makes a claim about who is in it,
       and a page that could not read the list has no standing to make it. */
    function failedLede() {
        return 'The list could not be read. Nothing here says the directory is empty: it says the page could not read it.';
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
       which list it is and why. */
    function serverFailedLede(status) {
        return 'The server did not answer' + (status ? ' (HTTP ' + status + ')' : '')
            + ', so this is the demo directory that ships with the site: the profiles that come with the build, '
            + 'not students who published on this server. Nobody on this list chose to publish.';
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

    function draw(state) {
        var count = document.getElementById('sd-count');
        var list = document.getElementById('sd-list');
        if (!count || !list) return;
        count.hidden = false;
        lastState = state;
        var query = String(state.query !== undefined ? state.query : currentQuery);
        currentQuery = query;
        var visible = state.profiles ? state.profiles.filter(function (person) { return matches(person, query); }) : [];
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
                    'The demo directory that ships with this build is empty, so there is nothing to list here. '
                    + 'On the full site a student appears after they publish their own profile.'));
                return;
            }
            count.textContent = searchCountLine(visible.length, state.profiles.length, query,
                demoCountLine, 'No demo profile matches');
            if (query && !visible.length) {
                list.appendChild(empty('Nothing matches that name',
                    'Only the demo profiles that ship with this copy of the site are listed here.',
                    { label: 'Clear the search', onClick: clearSearch }));
                return;
            }
            visible.forEach(function (person) { list.appendChild(row(person, true)); });
            return;
        }
        setTitle('Students who published a profile');
        count.textContent = searchCountLine(visible.length, state.published, query,
            countLine, 'No published profile matches');
        if (query && !visible.length) {
            list.appendChild(empty('Nothing matches that name',
                'Only students who published a profile appear here.',
                { label: 'Clear the search', onClick: clearSearch }));
            return;
        }
        if (!state.profiles.length) {
            /* The empty card below already says the directory is empty in its own words, so the
               count line above it printed the same sentence a second time. The card carries the
               message; the count line goes while there is nothing to count. */
            count.hidden = true;
            list.appendChild(empty('No student has published a profile yet',
                'A student appears here after they publish their own profile, from the profile page. '
                + 'Nothing is listed until then, and nobody is listed without choosing to be.'));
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

    /* The search box. Typing filters; the query is kept in the address so a filtered directory
       can be pasted to somebody else, and a pasted one reopens filtered. */
    function clearSearch() {
        var input = document.getElementById('sd-search');
        if (input) input.value = '';
        currentQuery = '';
        if (lastState) { lastState.query = ''; draw(lastState); }
        try {
            var url = new URL(window.location.href);
            url.searchParams.delete('q');
            window.history.replaceState(null, '', url.toString());
        } catch (e) { /* no history: the box still clears */ }
    }

    function wireSearch() {
        var input = document.getElementById('sd-search');
        if (!input) return;
        var initial = '';
        try { initial = new URLSearchParams(window.location.search).get('q') || ''; } catch (e) { initial = ''; }
        if (initial) input.value = initial;
        currentQuery = initial;
        if (lastState) lastState.query = initial;
        input.addEventListener('input', function () {
            currentQuery = input.value;
            if (!lastState) return;
            lastState.query = input.value;
            draw(lastState);
            try {
                var url = new URL(window.location.href);
                if (input.value) url.searchParams.set('q', input.value);
                else url.searchParams.delete('q');
                window.history.replaceState(null, '', url.toString());
            } catch (e) { /* the filter still works without the address */ }
        });
    }

    function boot() {
        wireSearch();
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
       first draw happens before the search box is wired: a pasted ?q= would otherwise be dropped
       by the fetch that answers afterwards. */
    var currentQuery = '';

    var API = { directoryOf: directoryOf, matches: matches, searchCountLine: searchCountLine, demoTitle: demoTitle, countLine: countLine, demoCountLine: demoCountLine, demoLede: demoLede, failedLede: failedLede, serverFailedLede: serverFailedLede, dataBase: dataBase };

    if (!document || !document.createElement) {
        if (typeof module !== 'undefined' && module.exports) module.exports = API;
        return;
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
    else boot();
})(typeof window !== 'undefined' ? window : { HYT_API_CONFIG: null, location: { pathname: '' } },
   typeof document !== 'undefined' ? document : null);
