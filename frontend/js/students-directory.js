/* HuntYourTrack · the students who published a profile
   ---------------------------------------------------------------------------
   One job: draw the list of published profiles and say how many there are.

   What it draws is what the server returns from GET /profiles, which reads the published rows and
   nothing else - a student who has not published has no row, so they cannot appear here even as a
   name. The count is the same query's COUNT(*), so the sentence above the list and the list itself
   cannot disagree, which is the failure this page exists to avoid.

   On a build with no server there is no store, so the page says that in a sentence instead of
   drawing an empty list that would read as "nobody has published".
   =========================================================================== */
(function (window, document) {
    'use strict';

    function serverOn() {
        return !!(window.HYT_API_CONFIG && window.HYT_API_CONFIG.useServer === true);
    }

    function apiBase() {
        var c = window.HYT_API_CONFIG;
        return (c && c.baseUrl ? String(c.baseUrl) : '/api/v1').replace(/\/+$/, '');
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

    function profileLink(id) {
        var base = String(window.location.href).split('#')[0].split('?')[0];
        return base.replace(/students\.html$/, 'profile.html') + '?p=' + encodeURIComponent(id);
    }

    function countLine(n) {
        if (!n) return 'No student has published a profile yet.';
        if (n === 1) return '1 student has published a profile.';
        return n + ' students have published a profile.';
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

    function row(person) {
        var card = h('a', 'sys-card sd-row');
        card.href = profileLink(person.id);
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
            var link = h('a', 'sys-btn sys-btn--primary', action.label);
            link.href = action.href;
            actions.appendChild(link);
            card.appendChild(actions);
        }
        return card;
    }

    function draw(state) {
        var count = document.getElementById('sd-count');
        var list = document.getElementById('sd-list');
        if (!count || !list) return;
        list.textContent = '';

        if (state.kind === 'static') {
            count.textContent = 'This copy of the site has no server.';
            list.appendChild(empty('The directory needs the app running on a server',
                'On the static copy there is nowhere to keep a published profile, so there is no list to read. '
                + 'A student can still send their profile: the link they make carries it inside the link itself.'));
            return;
        }
        if (state.kind === 'failed') {
            count.textContent = 'The directory could not be read.';
            list.appendChild(empty('The directory did not load',
                'The server did not answer. Reload the page to try again.',
                { label: 'Reload', href: 'students.html' }));
            return;
        }
        count.textContent = countLine(state.published);
        if (!state.profiles.length) {
            list.appendChild(empty('No student has published a profile yet',
                'A student appears here after they publish their own profile, from the profile page. '
                + 'Nothing is listed until then, and nobody is listed without choosing to be.'));
            return;
        }
        state.profiles.forEach(function (person) { list.appendChild(row(person)); });
    }

    function boot() {
        if (!serverOn()) { draw({ kind: 'static' }); return; }
        window.fetch(apiBase() + '/profiles', { headers: { Accept: 'application/json' } })
            .then(function (res) {
                return res.json().catch(function () { return {}; }).then(function (json) { return { ok: res.ok, json: json }; });
            })
            .then(function (out) {
                if (!out.ok || !out.json || !Array.isArray(out.json.profiles)) { draw({ kind: 'failed' }); return; }
                draw({ kind: 'ok', published: Number(out.json.published) || 0, profiles: out.json.profiles });
            })
            .catch(function () { draw({ kind: 'failed' }); });
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
    else boot();
})(window, document);
