/* HuntYourTrack · the student's public profile
   ---------------------------------------------------------------------------
   One page, three readers:

     - the student, signed in, who sees their profile as a visitor will see it and adds to it here;
     - a friend or a company who opened a shared link, who sees the snapshot the link carries and
       nothing else;
     - a visitor who opened the page with no link, who is told what the page is for.

   Where the data comes from, and why:
     - the account (name, department, faculty, country, bio, photo) — the same record the workspace
       reads, so the photo a student set in Settings is the photo here;
     - the onboarding answers (track) and the plan for that track (steps) — the account's own work;
     - a profile record of its own, `hyt_profile_v1::<user>`, for the four lists a student types by
       hand. In server mode new achievements and certificates live on the account;
       older browser entries and hand-entered courses and links stay in the browser.

   What it never does: write to the account, the plan or the saved list, or put anything about the
   reader into the page. A shared link is untrusted input — every string in it is set as text and
   every URL is checked by js/profile-share.js before it becomes an href or an image source.
   =========================================================================== */
(function (window, document) {
    'use strict';

    var SHARE = window.HYT_PROFILE_SHARE;
    if (!SHARE || !document.getElementById('pf-col-main')) return;

    var RECORD_KEY = 'hyt_profile_v1';
    var SESSION_KEYS = ['hyt_session_user', 'hyt_mock_user', 'hyt_user'];
    var ROADMAP_PREFIX = 'hyt_roadmap_v2::';
    var FAVORITES_KEY = 'hyt_favorites_v1';

    /* The account's own photo budget, the one js/workspace-dock.js keeps for Settings: the server
       refuses anything over 200,000 characters and the page has always handed it 60,000. */
    var PHOTO_MAX = 60000;
    /* What a link can carry. A 96px JPEG at 0.7 is 2-4 KB, which leaves the rest of the budget for
       the profile itself; anything larger is dropped by the codec rather than sent broken. */
    var THUMB_MAX = 96;

    /* The four lists, in the order a reader meets them. `from` is the column that says who a thing
       came from: an achievement's recogniser, a certificate's issuer, a course's provider. */
    var KINDS = {
        achievements: { label: 'Achievement', title: 'What you did', from: 'Who recognised it', heading: 'Achievements' },
        certificates: { label: 'Certificate', title: 'What it is for', from: 'Who issued it', heading: 'Certificates' },
        courses: { label: 'Course', title: 'Course name', from: 'Who ran it', heading: 'Courses taken' },
        links: { label: 'Link', title: 'What to call it', from: '', heading: 'Links' }
    };
    var LIST_KEYS = ['achievements', 'certificates', 'courses'];
    var ALL_KEYS = ['achievements', 'certificates', 'courses', 'links'];

    var state = {
        mode: 'none',      // owner | visitor | self | none | broken | loading | gone
        user: null,        // the signed-in account, when there is one
        record: null,      // the hand-entered lists
        model: null,       // what the page draws
        reason: '',        // why a link did not open
        lastLink: '',
        accountItems: { achievements: [], certificates: [] },
        /* The row the add form is currently editing, when it is editing one: { kind, accountId }.
           Add and Remove existed and nothing let a student correct a row they had already saved. */
        editing: null
    };

    /* ── storage ────────────────────────────────────────────────────────────── */

    function readJson(key) {
        try {
            var raw = window.localStorage.getItem(key);
            return raw ? JSON.parse(raw) : null;
        } catch (err) {
            return null;
        }
    }

    function writeJson(key, value) {
        try {
            window.localStorage.setItem(key, JSON.stringify(value));
            return true;
        } catch (err) {
            return false;
        }
    }

    function readSession() {
        for (var i = 0; i < SESSION_KEYS.length; i++) {
            try {
                var raw = window.sessionStorage.getItem(SESSION_KEYS[i])
                    || window.localStorage.getItem(SESSION_KEYS[i]);
                if (!raw) continue;
                var user = JSON.parse(raw);
                if (user && typeof user === 'object' && (user.email || user.name || user.role)) return user;
            } catch (err) { /* keep looking */ }
        }
        return null;
    }

    /* The plan and the saved list are keyed the way the modules that write them key them:
       js/roadmap-graph.js by account id, js/catalog-store.js by email. Read with the same
       expression, or the profile counts a different person's work. */
    function roadmapKey(user) {
        var id = user.id || user.userId || user.email || user.username || 'guest';
        return String(id).replace(/[^A-Za-z0-9._@-]/g, '_').slice(0, 80);
    }

    function savedKey(user) {
        var email = user && user.email ? String(user.email).toLowerCase().replace(/[^a-z0-9@._-]/g, '') : 'guest';
        return FAVORITES_KEY + '_' + email;
    }

    function recordKey(user) {
        return RECORD_KEY + '::' + roadmapKey(user);
    }

    function blankRecord() {
        return { v: 1, achievements: [], certificates: [], courses: [], links: [], updatedAt: 0 };
    }

    function readRecord(user) {
        var raw = readJson(recordKey(user));
        var record = blankRecord();
        if (!raw || typeof raw !== 'object') return record;
        ALL_KEYS.forEach(function (key) {
            if (!Array.isArray(raw[key])) return;
            raw[key].forEach(function (item) {
                if (!item || typeof item !== 'object') return;
                var clean = {
                    title: String(item.title || '').slice(0, 120),
                    from: String(item.from || '').slice(0, 80),
                    year: String(item.year || '').slice(0, 9),
                    url: String(item.url || '').slice(0, 400)
                };
                if (clean.title || (key === 'links' && clean.url)) record[key].push(clean);
            });
        });
        record.updatedAt = Number(raw.updatedAt) || 0;
        return record;
    }

    function saveRecord() {
        state.record.updatedAt = Date.now();
        return writeJson(recordKey(state.user), state.record);
    }

    /* ── the account's own work, counted ────────────────────────────────────── */

    /* Every plan this account keeps, summed. A plan is a canvas of boxes and a map of the ones the
       student marked done (js/roadmap-graph.js), and js/profile-plan.js applies that file's own
       rule to it: achievements are in neither number, a done record for a box that left the plan is
       not counted, and a plan with no boxes reports nothing. */
    function planProgress(user) {
        var prefix = ROADMAP_PREFIX + roadmapKey(user) + '::';
        var out = { done: 0, total: 0, tracks: [] };
        var PLAN = window.HYT_PROFILE_PLAN;
        if (!PLAN) return out;
        try {
            for (var i = 0; i < window.localStorage.length; i++) {
                var key = window.localStorage.key(i);
                if (!key || key.indexOf(prefix) !== 0) continue;
                var progress = PLAN.progressOf(readJson(key));
                if (!progress) continue;
                out.done += progress.done;
                out.total += progress.total;
                out.tracks.push({ track: (readJson(key) || {}).track || '', done: progress.done, total: progress.total });
            }
        } catch (err) { /* storage unavailable: nothing to count */ }
        return out;
    }

    function savedCount(user) {
        var favs = readJson(savedKey(user));
        if (!favs || typeof favs !== 'object') return 0;
        var courses = Array.isArray(favs.courses) ? favs.courses.length : 0;
        var opps = Array.isArray(favs.opportunities) ? favs.opportunities.length : 0;
        return courses + opps;
    }

    /* ── the model the page draws ───────────────────────────────────────────── */

    function accountTrack(user, plan) {
        var onboarding = user && user.onboarding && typeof user.onboarding === 'object' ? user.onboarding : null;
        if (onboarding && onboarding.careerTrack) return String(onboarding.careerTrack).slice(0, 80);
        /* No answers yet: the plan's own track is the next best thing the account holds, and it
           is the student's own choice rather than a guess about them. */
        for (var i = 0; i < plan.tracks.length; i++) {
            if (plan.tracks[i].track) return String(plan.tracks[i].track).slice(0, 80);
        }
        return '';
    }

    function modelFromAccount(user, record) {
        var plan = planProgress(user);
        return {
            id: String(user.id || user.email || ''),
            at: Date.now(),
            name: user.name || '',
            department: user.department || '',
            faculty: user.faculty || '',
            country: user.country || '',
            bio: user.bio || '',
            track: accountTrack(user, plan),
            steps: plan.total,
            done: plan.done,
            achievements: record.achievements.concat(state.accountItems.achievements),
            certificates: record.certificates.concat(state.accountItems.certificates),
            courses: record.courses,
            links: record.links,
            /* Checked the same way a link's photo is checked: the demo account store accepts any
               string for avatarUrl, and an <img src> is not the place to find that out. */
            photo: SHARE.safeImage(user.avatarUrl)
        };
    }

    /* ── small DOM helpers ──────────────────────────────────────────────────── */

    function h(tag, cls, text) {
        var node = document.createElement(tag);
        if (cls) node.className = cls;
        if (text !== undefined && text !== null) node.textContent = String(text);
        return node;
    }

    function initials(name) {
        var words = String(name || '').trim().split(/\s+/).filter(Boolean);
        if (!words.length) return '?';
        var first = words[0].charAt(0);
        var last = words.length > 1 ? words[words.length - 1].charAt(0) : '';
        return (first + last).toUpperCase();
    }

    function dateText(ms) {
        var date = new Date(Number(ms) || Date.now());
        try {
            return date.toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' });
        } catch (err) {
            return date.toISOString().slice(0, 10);
        }
    }

    /* How old a snapshot is, in words. "Snapshot taken 3 days ago" is a fact a reader can use;
       "2026-12-12T14:02:11Z" is a timestamp they have to work out. The wording follows the same
       ladder the admin surfaces use for how long ago a figure was read. */
    function agoText(ms) {
        var then = Number(ms) || 0;
        if (!then) return '';
        var mins = Math.floor((Date.now() - then) / 60000);
        if (mins <= 0) return 'just now';
        if (mins < 60) return mins + (mins === 1 ? ' minute ago' : ' minutes ago');
        var hours = Math.floor(mins / 60);
        if (hours < 24) return hours + (hours === 1 ? ' hour ago' : ' hours ago');
        var days = Math.floor(hours / 24);
        if (days < 31) return days + (days === 1 ? ' day ago' : ' days ago');
        return 'on ' + dateText(then);
    }

    function setStatus(id, text) {
        var node = document.getElementById(id);
        if (node) node.textContent = text;
    }

    function facultyLabel(value) {
        if (!value) return '';
        return window.HYT_LABELS && window.HYT_LABELS.facultyLabel ? window.HYT_LABELS.facultyLabel(value) : String(value);
    }

    /* ── the profile card ───────────────────────────────────────────────────── */

    function photoNode(model) {
        var box = h('div', 'pf-photo');
        if (model.photo) {
            var img = document.createElement('img');
            img.src = model.photo;
            img.alt = model.name ? model.name + ', profile photo' : 'Profile photo';
            img.loading = 'lazy';
            img.decoding = 'async';
            img.referrerPolicy = 'no-referrer';
            box.appendChild(img);
        } else {
            box.appendChild(h('span', 'pf-initials', initials(model.name)));
            box.setAttribute('data-empty', '1');
        }
        return box;
    }

    function metaLine(model) {
        var bits = [];
        if (model.department) bits.push(model.department);
        var faculty = facultyLabel(model.faculty);
        if (faculty && faculty !== model.department) bits.push(faculty);
        if (model.country) bits.push(model.country);
        return bits.join(' · ');
    }

    /* What the plan line says, and why it says only what the records hold. The done count comes
       from the student's own marks (state.done in the plan record); a link made before this page
       read that store carries no count, and then the line says the plan's size rather than
       inventing a zero. */
    function planLine(model) {
        if (!model.steps) return 'No plan built for it yet';
        var planned = model.steps === 1 ? '1 step planned' : model.steps + ' steps planned';
        if (typeof model.done !== 'number') return planned;
        if (!model.done) return 'None of the ' + (model.steps === 1 ? 'step' : model.steps + ' steps') + ' marked done yet';
        return model.done + ' of ' + model.steps + ' ' + (model.steps === 1 ? 'step' : 'steps') + ' done';
    }

    function profileCard(model) {
        var card = h('article', 'sys-card pf-card');

        var ident = h('div', 'pf-ident');
        ident.appendChild(photoNode(model));
        var body = h('div', 'pf-ident-body');
        body.appendChild(h('h2', 'pf-name', model.name || 'A student'));
        var meta = metaLine(model);
        if (meta) body.appendChild(h('p', 'pf-meta', meta));
        if (model.bio) body.appendChild(h('p', 'pf-bio', model.bio));
        if (model.links.length) {
            var links = h('ul', 'pf-chips');
            model.links.forEach(function (link) {
                var item = h('li');
                var a = h('a', 'pf-chip', link.title);
                a.href = link.url;
                a.target = '_blank';
                a.rel = 'noopener noreferrer nofollow';
                item.appendChild(a);
                links.appendChild(item);
            });
            body.appendChild(links);
        }
        ident.appendChild(body);
        card.appendChild(ident);

        if (model.track || model.steps) {
            var track = h('div', 'pf-track');
            var trackText = h('div', 'pf-track-text');
            trackText.appendChild(h('p', 'pf-track-label', 'Track'));
            trackText.appendChild(h('p', 'pf-track-name', model.track || 'No track named yet'));
            trackText.appendChild(h('p', 'pf-track-steps', planLine(model)));
            track.appendChild(trackText);
            card.appendChild(track);
        }

        var tiles = h('div', 'sys-tiles pf-tiles');
        [['achievements', 'Achievements'], ['certificates', 'Certificates'], ['courses', 'Courses'], ['links', 'Links']]
            .forEach(function (pair) {
                var tile = h('div', 'sys-tile');
                tile.appendChild(h('span', 'sys-tile__value', String(model[pair[0]].length)));
                tile.appendChild(h('span', 'sys-tile__label', pair[1]));
                tiles.appendChild(tile);
            });
        card.appendChild(tiles);

        if (state.mode === 'owner') {
            var saved = savedCount(state.user);
            card.appendChild(h('p', 'pf-account-note',
                saved
                    ? 'Your account also holds ' + saved + (saved === 1 ? ' saved item' : ' saved items') + '. Saved items stay on your account and are not in the link.'
                    : 'Saved items and your plan stay on your account; the link carries only what is on this page.'));
        }
        return card;
    }

    /* ── a section: three rows or an empty line ─────────────────────────────── */

    function emptyRow(key) {
        if (state.mode === 'owner') {
            return h('p', 'pf-empty-row', 'Nothing here yet. Add one with the form on this page and it appears here straight away.');
        }
        return h('p', 'pf-empty-row', key === 'certificates' ? 'No certificates listed.' : 'Nothing listed here.');
    }

    function rowNode(key, item, index) {
        var li = h('li', 'pf-row');
        var main = h('div', 'pf-row-main');
        main.appendChild(h('p', 'pf-row-title', item.title || item.url));
        var bits = [item.from, item.year].filter(Boolean);
        if (bits.length) main.appendChild(h('p', 'pf-row-meta', bits.join(' · ')));
        /* A row that carries a link says so where the eye already is, rather than only when the
           pointer lands on it: a reader should know there is something to open at a glance. */
        if (item.url) {
            var badge = h('span', 'hyt-tag-pill pf-row-kind', 'Link');
            main.appendChild(badge);
        }
        li.appendChild(main);
        /* The row's controls sit in one cell: on a phone they share the line under the title
           instead of the Remove button dropping to a line of its own. */
        var actions = h('div', 'pf-row-actions');
        if (item.url) {
            var a = h('a', 'pf-row-link', 'Open');
            a.href = item.url;
            a.target = '_blank';
            a.rel = 'noopener noreferrer nofollow';
            actions.appendChild(a);
        }
        if (state.mode === 'owner' && item.accountId) {
            var edit = h('button', 'sys-btn sys-btn--ghost sys-btn--sm pf-edit', 'Edit');
            edit.type = 'button';
            edit.setAttribute('aria-label', 'Edit ' + (item.title || 'this row'));
            edit.addEventListener('click', function () { startEdit(key, item); });
            actions.appendChild(edit);
        }
        if (state.mode === 'owner') {
            var remove = h('button', 'sys-btn sys-btn--ghost sys-btn--sm pf-remove', 'Remove');
            remove.type = 'button';
            remove.setAttribute('aria-label', 'Remove ' + (item.title || 'this row'));
            remove.addEventListener('click', function () { removeItem(key, index, item, remove); });
            actions.appendChild(remove);
        }
        li.appendChild(actions);
        return li;
    }

    function sectionNode(key) {
        var meta = KINDS[key];
        var rows = state.model[key];
        var card = h('section', 'sys-card pf-section');
        var head = h('div', 'sys-card__head');
        head.appendChild(h('h2', 'sys-card__title', meta.heading));
        head.appendChild(h('span', 'sys-badge', rows.length ? String(rows.length) : 'Empty'));
        card.appendChild(head);
        if (key === 'certificates') {
            card.appendChild(h('p', 'pf-note', 'Added by the student. HuntYourTrack has not checked these.'));
        }
        if (!rows.length) {
            card.appendChild(emptyRow(key));
            return card;
        }
        var list = h('ul', 'pf-rows');
        rows.forEach(function (item, index) { list.appendChild(rowNode(key, item, index)); });
        card.appendChild(list);
        return card;
    }

    /* ── the three states that are not a profile ────────────────────────────── */

    function noneCard() {
        var card = h('section', 'sys-empty pf-empty-page');
        card.appendChild(h('h2', 'sys-empty__title', 'A student\'s profile opens on this page'));
        card.appendChild(h('p', 'sys-empty__body',
            'When a student sends you their profile, the link they send opens here and shows what they '
            + 'have done: the track they are on, the courses they took, their certificates and their '
            + 'achievements. The profile travels inside the link, so nothing about anyone is stored on this page.'));
        var carries = h('ul', 'pf-carries');
        ['The track they are on, and how much of a plan they have built for it.',
            'The courses they took, and the certificates they hold.',
            'Their achievements, and the links they chose to add.'].forEach(function (line) {
            carries.appendChild(h('li', null, line));
        });
        card.appendChild(carries);
        var actions = h('div', 'pf-empty-actions');
        /* The way out of this page depends on who is reading it. "Sign in to see your own" was
           shown to everybody, including an account that is already signed in - the same sign-in
           prompt a role mismatch used to produce, and the same misreading: a signed-in person
           looking at a form that asks them to sign in. A signed-in reader gets the door to their
           own workspace instead, and only a browser with no session is offered a sign-in. */
        var mine = null;
        try {
            mine = JSON.parse(localStorage.getItem('hyt_session_user') || localStorage.getItem('hyt_user') || 'null');
        } catch (err) { mine = null; }
        var role = mine && mine.role ? String(mine.role).toLowerCase() : '';
        var own = role === 'admin'
            ? { href: 'admin.html', label: 'Open the admin console' }
            : (role === 'employer'
                ? { href: 'employer.html', label: 'Open the employer workspace' }
                : (role ? { href: 'student.html', label: 'Open your dashboard' } : null));
        var signIn = h('a', 'sys-btn sys-btn--primary', own ? own.label : 'Sign in to see your own');
        signIn.href = own ? own.href : 'auth.html';
        var browse = h('a', 'sys-btn sys-btn--secondary', 'Browse courses');
        browse.href = 'courses.html';
        /* Every other account page that says "this is not your page" carries the quiet way back to
           the site beside its one real press. This card had only the way onward, so a reader who
           wanted neither the console nor the catalogue had to use the browser's back button. */
        var back = h('a', 'sys-btn sys-btn--ghost', 'Back to the site');
        back.href = '../index.html';
        actions.appendChild(signIn);
        actions.appendChild(browse);
        actions.appendChild(back);
        card.appendChild(actions);
        return card;
    }

    function brokenCard() {
        var card = h('section', 'sys-empty pf-empty-page');
        card.appendChild(h('h2', 'sys-empty__title', 'This link did not open'));
        var why = 'The profile it carried could not be read. A long link is sometimes cut in half by the '
            + 'app it was pasted into, and a link made by a newer version of the site may use a shape '
            + 'this page does not know yet.';
        if (state.reason === 'version') {
            why = 'This link was made by a newer version of HuntYourTrack than this page. Open it on the '
                + 'current site, or ask the student to copy the link again.';
        }
        card.appendChild(h('p', 'sys-empty__body', why));
        var actions = h('div', 'pf-empty-actions');
        var again = h('a', 'sys-btn sys-btn--primary', 'Ask for the link again');
        again.href = 'index.html';
        actions.appendChild(again);
        card.appendChild(actions);
        return card;
    }

    function loadingCard() {
        var card = h('section', 'sys-empty pf-empty-page');
        card.appendChild(h('h2', 'sys-empty__title', 'Opening the link'));
        card.appendChild(h('p', 'sys-empty__body', 'Reading the profile from the server.'));
        return card;
    }

    /* A switched-off link and a link that never existed answer with the same 404, on purpose, and
       this card does not add a word that would tell them apart: telling them apart would let
       anyone test whether a given student ever published, which is the fact the switch takes back. */
    function goneCard() {
        var card = h('section', 'sys-empty pf-empty-page');
        card.appendChild(h('h2', 'sys-empty__title', 'This link does not open a profile'));
        card.appendChild(h('p', 'sys-empty__body',
            'A student can switch a link off at any time, and a link that was typed by hand or cut in '
            + 'half lands here too. Ask them for a fresh one.'));
        var actions = h('div', 'pf-empty-actions');
        var home = h('a', 'sys-btn sys-btn--primary', 'What HuntYourTrack is');
        home.href = 'index.html';
        actions.appendChild(home);
        card.appendChild(actions);
        return card;
    }

    /* The read did not come back. That is not an answer about the profile, so this card must not
       borrow the dead-link sentence: a company holding a good link was being told the student had
       switched it off. A 404 is final and lands on goneCard; a timeout, a dropped connection or a
       5xx lands here, after one retry, and says only what is true - the page could not check. */
    function unreadCard() {
        var card = h('section', 'sys-empty pf-empty-page');
        card.appendChild(h('h2', 'sys-empty__title', 'This link could not be checked'));
        card.appendChild(h('p', 'sys-empty__body',
            'The profile did not load, so this page cannot say whether the link still works. '
            + 'That is different from a link the student switched off.'));
        var actions = h('div', 'pf-empty-actions');
        var again = h('button', 'sys-btn sys-btn--primary', 'Try again');
        again.type = 'button';
        again.addEventListener('click', function () {
            if (state.lastLink) openShortLink(state.lastLink);
        });
        actions.appendChild(again);
        card.appendChild(actions);
        return card;
    }

    function snapshotStamp(model) {
        var stamp = h('p', 'sys-stamp');
        stamp.appendChild(h('strong', null, 'Snapshot taken ' + agoText(model.at) + '. '));
        stamp.appendChild(document.createTextNode(
            state.mode === 'self'
                ? 'This is the link you sent: it shows what your profile said when you copied it, not what it says now.'
                : 'It shows what this profile said when the student copied the link. Their live profile may be newer.'));
        return stamp;
    }

    function selfBar() {
        var bar = h('div', 'pf-self-bar');
        bar.appendChild(h('p', 'pf-self-text', 'You are looking at your own shared link.'));
        var edit = h('a', 'sys-btn sys-btn--secondary sys-btn--sm', 'Edit your profile');
        edit.href = 'profile.html';
        bar.appendChild(edit);
        return bar;
    }

    /* ── render ─────────────────────────────────────────────────────────────── */

    function renderHead() {
        var eyebrow = document.getElementById('pf-eyebrow');
        var title = document.getElementById('pf-title');
        var lede = document.getElementById('pf-lede');
        if (state.mode === 'owner') {
            eyebrow.textContent = 'Your public profile';
            title.textContent = 'What a visitor sees';
            lede.textContent = 'This is your profile as somebody you send it to will read it. Everything below is yours to add, '
                + 'and it appears here the moment you add it.';
            return;
        }
        if (state.mode === 'none') {
            eyebrow.textContent = 'Student profile';
            title.textContent = 'Shared profiles land here';
            lede.textContent = 'A profile a student sends opens on this page, on any device, with no account needed.';
            return;
        }
        if (state.mode === 'loading') {
            eyebrow.textContent = 'Student profile';
            title.textContent = 'Opening the link';
            lede.textContent = 'Reading the profile the link points at.';
            return;
        }
        if (state.mode === 'gone') {
            eyebrow.textContent = 'Student profile';
            title.textContent = 'A link that did not open';
            lede.textContent = 'This link does not open a profile.';
            return;
        }
        if (state.mode === 'broken') {
            eyebrow.textContent = 'Student profile';
            title.textContent = 'A link that did not open';
            lede.textContent = 'Nothing was changed and nothing was lost: this page could not read what the link carried.';
            return;
        }
        if (state.mode === 'unread') {
            eyebrow.textContent = 'Student profile';
            title.textContent = 'A link that could not be checked';
            lede.textContent = 'The profile did not load. Nothing here says the link is off.';
            return;
        }
        eyebrow.textContent = 'Student profile';
        title.textContent = (state.model && state.model.name) || 'A student';
        lede.textContent = 'Shared with you from HuntYourTrack.';
    }

    function shareSummary() {
        var model = state.model;
        var bits = [];
        [['achievements', 'achievement'], ['certificates', 'certificate'], ['courses', 'course'], ['links', 'link']]
            .forEach(function (pair) {
                var n = model[pair[0]].length;
                if (!n) return;
                bits.push(n + ' ' + pair[1] + (n === 1 ? '' : 's'));
            });
        if (!bits.length) {
            return 'Nothing added yet, so the link carries your name, your track and your plan.';
        }
        var list = bits.length > 1 ? bits.slice(0, -1).join(', ') + ' and ' + bits[bits.length - 1] : bits[0];
        return 'The link will carry ' + list + '.';
    }

    function renderMain() {
        var host = document.getElementById('pf-col-main');
        host.textContent = '';
        if (state.mode === 'none') { host.appendChild(noneCard()); return; }
        if (state.mode === 'broken') { host.appendChild(brokenCard()); return; }
        if (state.mode === 'loading') { host.appendChild(loadingCard()); return; }
        if (state.mode === 'gone') { host.appendChild(goneCard()); return; }
        if (state.mode === 'unread') { host.appendChild(unreadCard()); return; }
        if (state.mode === 'self') host.appendChild(selfBar());
        if (state.mode === 'visitor' || state.mode === 'self') host.appendChild(snapshotStamp(state.model));
        host.appendChild(profileCard(state.model));
        LIST_KEYS.forEach(function (key) { host.appendChild(sectionNode(key)); });
        var summary = document.getElementById('pf-share-summary');
        if (summary) summary.textContent = shareSummary();
        if (state.mode === 'owner') {
            host.appendChild(h('p', 'pf-foot-note',
                'Links you send carry a copy of this page. Editing it later does not change a link that has already been sent.'));
        }
    }

    /* ── the owner's side: send, photo, add ─────────────────────────────────── */

    function encodeImage(img, maxDim, quality) {
        var scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        var w = Math.max(1, Math.round(img.width * scale));
        var h2 = Math.max(1, Math.round(img.height * scale));
        var canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h2;
        var ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, w, h2);
        return canvas.toDataURL('image/jpeg', quality);
    }

    function loadImage(src) {
        return new Promise(function (resolve, reject) {
            var img = new Image();
            img.onload = function () { resolve(img); };
            img.onerror = function () { reject(new Error('That image could not be read.')); };
            img.src = src;
        });
    }

    /* One decode, two sizes: the account keeps a 160px copy inside the budget Settings already
       uses, and the link takes a 96px copy that fits in a URL. This is the same step-down idea as
       js/workspace-dock.js compressAvatarFile, done here because that file is the workspace shell
       (it draws a rail and a bar this page does not have) and because a link needs the second size. */
    function preparePhoto(file) {
        if (!file || !/^image\//.test(file.type)) return Promise.reject(new Error('Choose an image file (PNG, JPG or WebP).'));
        return new Promise(function (resolve, reject) {
            var reader = new FileReader();
            reader.onload = function () { resolve(reader.result); };
            reader.onerror = function () { reject(new Error('That file could not be read.')); };
            reader.readAsDataURL(file);
        }).then(loadImage).then(function (img) {
            var steps = [[160, 0.82], [160, 0.7], [128, 0.72], [128, 0.6], [96, 0.6], [64, 0.55]];
            var account = '';
            for (var i = 0; i < steps.length; i++) {
                account = encodeImage(img, steps[i][0], steps[i][1]);
                if (account.length <= PHOTO_MAX) break;
            }
            if (account.length > PHOTO_MAX) throw new Error('That photo could not be made small enough to save. Try a simpler picture, or paste a link to one instead.');
            return { account: account, thumb: encodeImage(img, THUMB_MAX, 0.7) };
        });
    }

    /* The copy of the photo a link can carry: a pasted link travels as itself, an uploaded file
       travels as a thumbnail. Anything else travels as nothing, and the share card says so. */
    function photoForLink(photo) {
        if (!photo) return Promise.resolve('');
        if (/^https:\/\//i.test(photo)) return Promise.resolve(photo);
        return loadImage(photo).then(function (img) {
            return encodeImage(img, THUMB_MAX, 0.7);
        }).catch(function () { return ''; });
    }

    function copyText(text) {
        if (window.navigator && window.navigator.clipboard && window.navigator.clipboard.writeText) {
            return window.navigator.clipboard.writeText(text).then(function () { return true; }).catch(function () { return false; });
        }
        return Promise.resolve(false);
    }

    function shareCard() {
        var card = h('section', 'sys-card pf-side-card');
        card.appendChild(h('h2', 'sys-card__title', 'Send this profile'));
        card.appendChild(h('p', 'pf-side-body',
            'The link carries this profile inside it, so it opens on a phone or a laptop that has never '
            + 'seen this site. Anyone you send it to can read it, and a link you have already sent keeps '
            + 'the copy it was made from.'));

        var actions = h('div', 'pf-side-actions');
        var copy = h('button', 'sys-btn sys-btn--primary', 'Copy link');
        copy.type = 'button';
        copy.id = 'pf-copy-link';
        var open = h('button', 'sys-btn sys-btn--secondary', 'Open the link');
        open.type = 'button';
        open.id = 'pf-open-link';
        actions.appendChild(copy);
        actions.appendChild(open);
        card.appendChild(actions);

        /* What the link will carry, counted from what is on the page: the honest answer to
           "what am I sending", and it is why this card is never an empty promise. */
        var summary = h('p', 'pf-note', shareSummary());
        summary.id = 'pf-share-summary';
        card.appendChild(summary);

        var status = h('p', 'pf-status', '');
        status.id = 'pf-share-status';
        status.setAttribute('role', 'status');
        card.appendChild(status);

        var fallback = h('div', 'pf-copy-fallback');
        fallback.id = 'pf-copy-fallback';
        fallback.hidden = true;
        var field = document.createElement('input');
        field.type = 'text';
        field.readOnly = true;
        field.id = 'pf-copy-field';
        field.className = 'sys-input';
        field.setAttribute('aria-label', 'Your profile link');
        fallback.appendChild(field);
        fallback.appendChild(h('p', 'pf-note', 'This browser would not copy for you. Select the link above and copy it by hand.'));
        card.appendChild(fallback);

        copy.addEventListener('click', function () { makeLink(true); });
        open.addEventListener('click', function () { makeLink(false); });
        return card;
    }

    function makeLink(shouldCopy) {
        var copyBtn = document.getElementById('pf-copy-link');
        if (copyBtn) copyBtn.disabled = true;
        setStatus('pf-share-status', 'Packing the link…');
        return payloadForShare().then(function (built) {
            if (!built.payload) {
                setStatus('pf-share-status', 'This profile is too long to fit in a link. Shorten a description or remove an item, then copy again.');
                return;
            }
            var url = SHARE.link(window.location.href, built.payload);
            state.lastLink = url;
            var note = built.dropped.indexOf('photo') >= 0
                ? ' Your photo did not fit, so the link shows your initials.'
                : '';
            if (!shouldCopy) {
                window.open(url, '_blank', 'noopener');
                setStatus('pf-share-status', 'Opened in a new tab: that is exactly what the person you send it to will see.' + note);
                return;
            }
            return copyText(url).then(function (ok) {
                if (ok) {
                    setStatus('pf-share-status', 'Copied. Paste it in a message. The link is ' + Math.round(url.length / 1024 * 10) / 10 + ' KB.' + note);
                    return;
                }
                var box = document.getElementById('pf-copy-fallback');
                var field = document.getElementById('pf-copy-field');
                if (box && field) {
                    box.hidden = false;
                    field.value = url;
                    field.focus();
                    field.select();
                }
                setStatus('pf-share-status', 'This browser would not copy for you, so the link is in the box below.' + note);
            });
        }).catch(function (err) {
            setStatus('pf-share-status', String((err && err.message) || 'The link could not be made.'));
        }).then(function () {
            var btn = document.getElementById('pf-copy-link');
            if (btn) btn.disabled = false;
        });
    }

    function photoCard() {
        var card = h('section', 'sys-card pf-side-card');
        card.appendChild(h('h2', 'sys-card__title', 'Your photo'));
        var current = state.model.photo ? 'Your photo is set.' : 'No photo yet, so your profile shows your initials.';
        card.appendChild(h('p', 'pf-side-body', current));

        var form = h('form', 'pf-form');
        form.id = 'pf-photo-form';
        form.setAttribute('novalidate', 'novalidate');

        var field = h('div', 'sys-field');
        var label = h('label', 'sys-label', 'Paste a link to an image');
        label.setAttribute('for', 'pf-photo-url');
        field.appendChild(label);
        var input = document.createElement('input');
        input.type = 'url';
        input.id = 'pf-photo-url';
        input.className = 'sys-input';
        input.placeholder = 'https://example.com/photo.jpg';
        input.autocomplete = 'off';
        field.appendChild(input);
        form.appendChild(field);

        var actions = h('div', 'pf-side-actions');
        var useLink = h('button', 'sys-btn sys-btn--secondary sys-btn--sm', 'Use this link');
        useLink.type = 'submit';
        actions.appendChild(useLink);
        form.appendChild(actions);
        card.appendChild(form);

        var uploadField = h('div', 'sys-field pf-upload-field');
        var uploadLabel = h('label', 'sys-label', 'Or upload a file');
        uploadLabel.setAttribute('for', 'pf-photo-file');
        uploadField.appendChild(uploadLabel);
        var file = document.createElement('input');
        file.type = 'file';
        file.id = 'pf-photo-file';
        file.accept = 'image/png,image/jpeg,image/webp';
        uploadField.appendChild(file);
        uploadField.appendChild(h('p', 'pf-note', 'Up to 2 MB. The file is shrunk in this browser and saved with your account; the link carries a 96px copy of it.'));
        card.appendChild(uploadField);

        var status = h('p', 'pf-status', '');
        status.id = 'pf-photo-status';
        status.setAttribute('role', 'status');
        card.appendChild(status);

        if (state.model.photo) {
            var remove = h('button', 'sys-btn sys-btn--ghost sys-btn--sm', 'Remove photo');
            remove.type = 'button';
            remove.addEventListener('click', function () { applyPhoto('', 'Photo removed.'); });
            card.appendChild(remove);
        }

        form.addEventListener('submit', function (event) {
            event.preventDefault();
            var value = String(input.value || '').trim();
            var safe = SHARE.safeImage(value);
            if (!safe || !/^https:\/\//i.test(safe)) {
                setStatus('pf-photo-status', 'A photo link has to start with https:// and point at an image.');
                return;
            }
            applyPhoto(safe, 'Saved. Your profile uses it now.');
        });

        file.addEventListener('change', function (event) {
            var chosen = event.target.files && event.target.files[0];
            if (!chosen) return;
            if (chosen.size > 2 * 1024 * 1024) {
                setStatus('pf-photo-status', 'That photo is ' + (chosen.size / 1048576).toFixed(1) + ' MB. The limit is 2 MB.');
                event.target.value = '';
                return;
            }
            setStatus('pf-photo-status', 'Shrinking the photo…');
            preparePhoto(chosen).then(function (sizes) {
                return applyPhoto(sizes.account, 'Saved. Your profile uses it now.');
            }).catch(function (err) {
                setStatus('pf-photo-status', String((err && err.message) || 'That photo could not be used.'));
                event.target.value = '';
            });
        });

        return card;
    }

    function applyPhoto(value, message) {
        setStatus('pf-photo-status', 'Saving…');
        if (!window.HYT_API || typeof window.HYT_API.updateProfile !== 'function') {
            setStatus('pf-photo-status', 'A photo is saved with your account, and this page cannot reach it right now.');
            return Promise.resolve();
        }
        return window.HYT_API.updateProfile({ avatarUrl: value }).then(function (user) {
            state.user = user || state.user;
            state.model.photo = SHARE.safeImage(state.user.avatarUrl);
            renderMain();
            renderSide();
            setStatus('pf-photo-status', message);
        }).catch(function (err) {
            setStatus('pf-photo-status', String((err && err.message) || 'The photo was not saved.'));
        });
    }

    function addCard() {
        var card = h('section', 'sys-card pf-side-card');
        card.appendChild(h('h2', 'sys-card__title', 'Add to your profile'));
        card.appendChild(h('p', 'pf-side-body', 'Type it in by hand. A title is required; the year and the link are yours to leave out.'));

        var form = h('form', 'pf-form');
        form.id = 'pf-add-form';
        form.setAttribute('novalidate', 'novalidate');

        var typeField = h('div', 'sys-field');
        var typeLabel = h('label', 'sys-label', 'What you are adding');
        typeLabel.setAttribute('for', 'pf-add-type');
        typeField.appendChild(typeLabel);
        var select = document.createElement('select');
        select.id = 'pf-add-type';
        ALL_KEYS.forEach(function (key) {
            var option = document.createElement('option');
            option.value = key;
            option.textContent = KINDS[key].label;
            select.appendChild(option);
        });
        typeField.appendChild(select);
        form.appendChild(typeField);

        var titleField = h('div', 'sys-field');
        var titleLabel = h('label', 'sys-label', KINDS.achievements.title);
        titleLabel.setAttribute('for', 'pf-add-title');
        titleField.appendChild(titleLabel);
        var title = document.createElement('input');
        title.type = 'text';
        title.id = 'pf-add-title';
        title.className = 'sys-input';
        title.maxLength = 120;
        title.autocomplete = 'off';
        titleField.appendChild(title);
        form.appendChild(titleField);

        var fromField = h('div', 'sys-field');
        fromField.id = 'pf-add-from-field';
        var fromLabel = h('label', 'sys-label', KINDS.achievements.from);
        fromLabel.setAttribute('for', 'pf-add-from');
        fromField.appendChild(fromLabel);
        var from = document.createElement('input');
        from.type = 'text';
        from.id = 'pf-add-from';
        from.className = 'sys-input';
        from.maxLength = 80;
        from.autocomplete = 'off';
        fromField.appendChild(from);
        form.appendChild(fromField);

        var yearField = h('div', 'sys-field');
        yearField.id = 'pf-add-year-field';
        var yearLabel = h('label', 'sys-label', 'Year');
        yearLabel.setAttribute('for', 'pf-add-year');
        yearField.appendChild(yearLabel);
        var year = document.createElement('input');
        year.type = 'text';
        year.id = 'pf-add-year';
        year.className = 'sys-input';
        year.maxLength = 9;
        year.inputMode = 'numeric';
        year.placeholder = String(new Date().getFullYear());
        yearField.appendChild(year);
        form.appendChild(yearField);

        var urlField = h('div', 'sys-field');
        var urlLabel = h('label', 'sys-label', 'Link (optional)');
        urlLabel.setAttribute('for', 'pf-add-url');
        urlField.appendChild(urlLabel);
        var url = document.createElement('input');
        url.type = 'url';
        url.id = 'pf-add-url';
        url.className = 'sys-input';
        url.maxLength = 400;
        url.autocomplete = 'off';
        url.placeholder = 'https://';
        urlField.appendChild(url);
        form.appendChild(urlField);

        var actions = h('div', 'pf-side-actions');
        var submit = h('button', 'sys-btn sys-btn--primary', 'Add');
        submit.type = 'submit';
        actions.appendChild(submit);
        form.appendChild(actions);

        var status = h('p', 'pf-status', '');
        status.id = 'pf-add-status';
        status.setAttribute('role', 'status');
        form.appendChild(status);
        card.appendChild(form);

        function syncLabels() {
            var kind = KINDS[select.value] || KINDS.achievements;
            titleLabel.textContent = kind.title;
            fromLabel.textContent = kind.from;
            var isLink = select.value === 'links';
            fromField.hidden = isLink;
            yearField.hidden = isLink;
            urlLabel.textContent = isLink ? 'Address (https://)' : 'Link (optional)';
            url.required = isLink;
            title.placeholder = isLink ? 'Portfolio' : '';
        }
        select.addEventListener('change', syncLabels);
        syncLabels();

        form.addEventListener('submit', function (event) {
            event.preventDefault();
            var kind = select.value;
            var entry = {
                title: title.value.trim().slice(0, 120),
                from: from.value.trim().slice(0, 80),
                year: year.value.trim().slice(0, 9),
                url: ''
            };
            var rawUrl = String(url.value || '').trim();
            if (rawUrl) {
                var safe = SHARE.safeUrl(rawUrl);
                if (!safe) {
                    setStatus('pf-add-status', 'A link has to start with http:// or https://.');
                    return;
                }
                entry.url = safe;
            }
            if (kind === 'links') {
                if (!entry.url) {
                    setStatus('pf-add-status', 'A link needs an address.');
                    return;
                }
                if (!entry.title) entry.title = entry.url.replace(/^https?:\/\//i, '').slice(0, 60);
            } else if (!entry.title) {
                setStatus('pf-add-status', 'Give it a title first.');
                title.focus();
                return;
            }
            if (state.model[kind].length >= SHARE.LIMITS.rows && kind !== 'links') {
                setStatus('pf-add-status', 'That is as many as a profile holds (' + SHARE.LIMITS.rows + '). Remove one to add another.');
                return;
            }
            if (kind === 'links' && state.record.links.length >= SHARE.LIMITS.links) {
                setStatus('pf-add-status', 'A profile holds up to ' + SHARE.LIMITS.links + ' links. Remove one to add another.');
                return;
            }
            if (serverOn() && (kind === 'achievements' || kind === 'certificates')) {
                if (entry.url && !/^https:\/\//i.test(entry.url)) {
                    setStatus('pf-add-status', 'An account evidence link has to start with https://.');
                    return;
                }
                if (entry.year && !/^\d{4}(-\d{2})?$/.test(entry.year)) {
                    setStatus('pf-add-status', 'Enter a four-digit year or leave the year blank.');
                    return;
                }
                var editing = state.editing && state.editing.accountId ? state.editing : null;
                submit.disabled = true;
                setStatus('pf-add-status', editing ? 'Saving your changes…' : 'Saving to your account…');
                var call = editing
                    ? profileItemsCall('PATCH', '/' + encodeURIComponent(editing.accountId), {
                        profile_kind: kind === 'achievements' ? 'achievement' : 'certificate',
                        title: entry.title, issuer: entry.from, finished: entry.year, link: entry.url
                    })
                    : profileItemsCall('POST', '', {
                        profile_kind: kind === 'achievements' ? 'achievement' : 'certificate',
                        title: entry.title, issuer: entry.from, finished: entry.year, link: entry.url
                    });
                call.then(function (body) {
                    var saved = accountItem(body.achievement);
                    if (editing) {
                        state.accountItems[editing.kind] = state.accountItems[editing.kind]
                            .map(function (row) { return row.accountId === saved.accountId ? saved : row; });
                        state.editing = null;
                        submit.textContent = 'Add';
                    } else {
                        state.accountItems[kind].push(saved);
                    }
                    redrawOwnerItems();
                    form.reset();
                    syncLabels();
                    setStatus('pf-add-status', editing ? 'Saved. The row is what you typed now.' : 'Added to your account. No published link was changed.');
                }).catch(function (err) {
                    setStatus('pf-add-status', err.message || 'The account did not save this item.');
                }).finally(function () { submit.disabled = false; });
                return;
            }
            state.record[kind].push(entry);
            if (!saveRecord()) {
                state.record[kind].pop();
                setStatus('pf-add-status', 'This browser would not save it. Nothing was added.');
                return;
            }
            state.model = modelFromAccount(state.user, state.record);
            renderMain();
            title.value = '';
            from.value = '';
            year.value = '';
            url.value = '';
            setStatus('pf-add-status', 'Added. It is on your profile now.');
            title.focus();
        });

        return card;
    }

    function removeItem(key, index, item, button) {
        if (item.accountId) {
            button.disabled = true;
            profileItemsCall('DELETE', '/' + encodeURIComponent(item.accountId)).then(function () {
                state.accountItems[key] = state.accountItems[key].filter(function (row) { return row.accountId !== item.accountId; });
                redrawOwnerItems();
            }).catch(function (err) {
                button.disabled = false;
                setStatus('pf-add-status', err.message || 'This item was not removed from your account.');
            });
            return;
        }
        var removed = state.record[key].splice(index, 1);
        if (!saveRecord()) {
            state.record[key].splice(index, 0, removed[0]);
            setStatus('pf-share-status', 'This browser would not save the change. Nothing was removed.');
            return;
        }
        state.model = modelFromAccount(state.user, state.record);
        renderMain();
    }

    /* ── the short link: the one a company can open ────────────────────────────
       A fragment link carries the profile inside itself, which is the only thing that works on a
       build with no server. On the app there is a store, so the link can be a short id the server
       answers: the same payload, kept in a row, with a switch that stops it opening. Publishing is
       that row and nothing else - it lists the student nowhere, nothing about it is searchable, and
       switching it off leaves a link that reads exactly like a link that never existed. */
    function serverOn() {
        return !!(window.HYT_API_CONFIG && window.HYT_API_CONFIG.useServer === true);
    }

    function apiBase() {
        var c = window.HYT_API_CONFIG;
        return (c && c.baseUrl ? String(c.baseUrl) : '/api/v1').replace(/\/+$/, '');
    }

    function bearer() {
        try {
            return window.sessionStorage.getItem('hyt_token') || window.localStorage.getItem('hyt_token') || '';
        } catch (err) { return ''; }
    }

    function accountItem(row) {
        if (!row || !row.id) throw new Error('The account did not return a saved item.');
        return { accountId: row.id, title: row.title, from: row.issuer, year: row.finished,
            url: SHARE.safeUrl(row.evidence_url) };
    }

    function redrawOwnerItems() {
        state.model = modelFromAccount(state.user, state.record);
        renderMain();
    }

    /* Edit: put the row's own values back into the form and remember which row it is. The form
       keeps one submit path, so a correction is saved the same way an addition is - it just goes to
       the row's own id instead of creating a second one. */
    function startEdit(key, item) {
        var form = document.getElementById('pf-add-form');
        if (!form) return;
        state.editing = { kind: key, accountId: item.accountId };
        var type = document.getElementById('pf-add-type');
        if (type) { type.value = key; type.dispatchEvent(new Event('change')); }
        var title = document.getElementById('pf-add-title');
        var from = document.getElementById('pf-add-from');
        var year = document.getElementById('pf-add-year');
        var url = document.getElementById('pf-add-url');
        if (title) title.value = item.title || '';
        if (from) from.value = item.from || '';
        if (year) year.value = item.year || '';
        if (url) url.value = item.url || '';
        var submit = form.querySelector('button[type="submit"]');
        if (submit) submit.textContent = 'Save changes';
        setStatus('pf-add-status', 'Editing this row. Save changes, or add a new one instead by clearing the title.');
        form.scrollIntoView({ block: 'center' });
        if (title) title.focus();
    }

    function profileItemsCall(method, suffix, body) {
        return accountCall('/achievements' + suffix, method, body);
    }

    function loadAccountItems() {
        return profileItemsCall('GET', '?profile=1').then(function (body) {
            if (!Array.isArray(body.achievements)) throw new Error('The account did not return a list.');
            var items = { achievements: [], certificates: [] };
            body.achievements.forEach(function (row) {
                if (row.profile_kind === 'achievement') items.achievements.push(accountItem(row));
                if (row.profile_kind === 'certificate') items.certificates.push(accountItem(row));
            });
            state.accountItems = items;
            redrawOwnerItems();
        });
    }

    function publishCall(method, body) {
        return accountCall('/profile/publish', method, body);
    }

    function accountCall(path, method, body) {
        var headers = { Accept: 'application/json' };
        var token = bearer();
        if (token) headers.Authorization = 'Bearer ' + token;
        if (body) headers['Content-Type'] = 'application/json';
        return window.fetch(apiBase() + path, {
            method: method,
            headers: headers,
            body: body ? JSON.stringify(body) : undefined
        }).then(function (res) {
            return res.json().catch(function () { return {}; }).then(function (json) {
                if (!res.ok) throw new Error(json && json.error ? json.error : 'The server answered ' + res.status + '.');
                return json;
            });
        });
    }

    /* The link the server answers. Built from the page's own address, so it is right on 127.0.0.1,
       on a LAN address and behind a proxy alike. */
    function shortLinkFor(id) {
        var base = String(window.location.href).split('#')[0].split('?')[0];
        return base + '?p=' + encodeURIComponent(id);
    }

    /* One place that turns the page into a payload, used by both kinds of link: the fragment one
       that carries the profile and the short one that points at it. Two builders would be two
       shapes, and the second would eventually show something the first would not. */
    function payloadForShare() {
        var model = state.model;
        return photoForLink(model.photo).then(function (photo) {
            return SHARE.build({
                id: model.id,
                at: Date.now(),
                name: model.name,
                department: model.department,
                faculty: model.faculty,
                country: model.country,
                bio: model.bio,
                track: model.track,
                steps: model.steps,
                done: model.done,
                achievements: model.achievements,
                certificates: model.certificates,
                courses: model.courses,
                links: model.links,
                photo: photo
            });
        });
    }

    function linkCard() {
        var card = h('section', 'sys-card pf-side-card');
        card.appendChild(h('h2', 'sys-card__title', 'A link that works anywhere'));

        if (!serverOn()) {
            card.appendChild(h('p', 'pf-side-body',
                'A short link that opens from any device needs the app running on a server, and this is '
                + 'the static copy of the site: there is nothing here to keep a published profile. Use '
                + 'Copy link above instead. The link it makes carries the profile inside itself, so it '
                + 'still opens on a phone or a laptop that has never seen this site.'));
            return card;
        }

        card.appendChild(h('p', 'pf-side-body',
            'This makes a short link that the server answers, so it opens on any device and you can '
            + 'switch it off here. It shows what this page shows now: your name, your photo, your track '
            + 'and how far along it you are, your achievements, certificates, courses and the links you '
            + 'added. Not your email, not your phone, not your saved items, and nothing you have not put '
            + 'on this page.'));

        /* A paragraph, not an input: an input scrolls a long URL out of sight, and a link a student
           cannot read is a link they cannot check before they send it. This one wraps, and Copy is
           what puts it on the clipboard. */
        var field = h('p', 'pf-short-link');
        field.id = 'pf-short-link';
        field.hidden = true;
        field.setAttribute('aria-label', 'Your short profile link');
        card.appendChild(field);

        var actions = h('div', 'pf-side-actions');
        var make = h('button', 'sys-btn sys-btn--primary', 'Create the link');
        make.type = 'button';
        make.id = 'pf-publish-link';
        var stop = h('button', 'sys-btn sys-btn--secondary', 'Switch it off');
        stop.type = 'button';
        stop.id = 'pf-unpublish-link';
        stop.hidden = true;
        actions.appendChild(make);
        actions.appendChild(stop);
        card.appendChild(actions);

        var status = h('p', 'pf-status', '');
        status.id = 'pf-publish-status';
        status.setAttribute('role', 'status');
        card.appendChild(status);

        function showLink(id, publishedAt) {
            field.textContent = shortLinkFor(id);
            field.hidden = false;
            stop.hidden = false;
            make.textContent = 'Make a new link';
            if (publishedAt) {
                var age = agoText(Date.parse(publishedAt));
                if (age) setStatus('pf-publish-status', 'This link is live. It was made ' + age + '.');
            }
        }

        function hideLink() {
            field.textContent = '';
            field.hidden = true;
            stop.hidden = true;
            make.textContent = 'Create the link';
        }

        make.addEventListener('click', function () {
            make.disabled = true;
            setStatus('pf-publish-status', 'Publishing…');
            payloadForShare().then(function (built) {
                if (!built.payload) {
                    setStatus('pf-publish-status', 'This profile is too long to fit in a link. Shorten a description or remove an item, then try again.');
                    return null;
                }
                return publishCall('POST', { payload: built.payload }).then(function (out) {
                    showLink(out.id, '');
                    copyText(shortLinkFor(out.id));
                    setStatus('pf-publish-status',
                        'Published. The link is in the box and on your clipboard. Anyone who opens it reads '
                        + 'this profile; it is not listed anywhere and it does not come up in a search.');
                });
            }).catch(function (err) {
                setStatus('pf-publish-status', String((err && err.message) || 'That did not go through.'));
            }).then(function () { make.disabled = false; });
        });

        stop.addEventListener('click', function () {
            stop.disabled = true;
            setStatus('pf-publish-status', 'Switching it off…');
            publishCall('DELETE').then(function () {
                hideLink();
                setStatus('pf-publish-status',
                    'Switched off. That link no longer opens for anyone, and it now shows the same page a '
                    + 'link that never existed shows.');
            }).catch(function (err) {
                setStatus('pf-publish-status', String((err && err.message) || 'That did not go through.'));
            }).then(function () { stop.disabled = false; });
        });

        /* The link already made, so a student who comes back finds the live one instead of making a
           second and wondering which they sent. */
        publishCall('GET').then(function (out) {
            if (out && out.id) showLink(out.id, out.publishedAt);
        }).catch(function () {});
        return card;
    }

    function renderSide() {
        var host = document.getElementById('pf-col-side');
        host.textContent = '';
        if (state.mode !== 'owner') return;
        host.appendChild(linkCard());
        host.appendChild(shareCard());
        host.appendChild(photoCard());
        host.appendChild(addCard());
    }

    function render() {
        renderHead();
        renderMain();
        renderSide();
        document.body.setAttribute('data-pf-mode', state.mode);
    }

    /* ── boot ───────────────────────────────────────────────────────────────── */

    /* A short link is an id in the query string; a fragment link carries the profile itself. When
       both are present the fragment wins, because it needs no network and cannot 404. */
    function sharedLinkId() {
        try {
            var id = new URLSearchParams(window.location.search).get('p');
            return id ? String(id).trim() : '';
        } catch (err) { return ''; }
    }

    /* The page a stranger gets: read the payload from the server, decode it with the same codec the
       fragment link uses, and draw it in the same visitor view. A 404 is one mode with one sentence,
       whatever the reason the server gave. */
    /* One read. The result says which kind of answer it is, because they are not the same fact:
       'gone' means the server answered and the link does not open; 'unread' means there was no
       answer at all. Only the first may be shown as a dead link, and the second is retried once
       before the page says even that. */
    function readShortLink(id) {
        return window.fetch(apiBase() + '/profiles/' + encodeURIComponent(id), { headers: { Accept: 'application/json' } })
            .then(function (res) {
                if (res.status === 404 || res.status === 410) return { kind: 'gone' };
                if (!res.ok) return { kind: 'unread', status: res.status };
                return res.json().then(function (json) {
                    var decoded = json && json.payload ? SHARE.decode(json.payload) : null;
                    if (!decoded || !decoded.ok) return { kind: 'gone' };
                    return { kind: 'ok', profile: decoded.profile };
                }, function () { return { kind: 'unread', status: res.status }; });
            })
            .catch(function () { return { kind: 'unread', status: 0 }; });
    }

    function openShortLink(id) {
        state.mode = 'loading';
        state.lastLink = id;
        render();
        readShortLink(id).then(function (first) {
            if (first.kind === 'ok' || first.kind === 'gone') return first;
            return readShortLink(id);
        }).then(function (out) {
            if (out.kind === 'ok') {
                state.model = out.profile;
                var mine = state.user && String(state.user.id || state.user.email || '') === String(out.profile.id || '');
                state.mode = mine ? 'self' : 'visitor';
                render();
                return;
            }
            state.mode = out.kind === 'gone' ? 'gone' : 'unread';
            render();
        });
    }

    function boot() {
        var payload = SHARE.read(window.location.href);
        state.user = readSession();

        if (payload) {
            var decoded = SHARE.decode(payload);
            if (!decoded.ok) {
                state.mode = 'broken';
                state.reason = decoded.reason;
            } else {
                state.model = decoded.profile;
                var mine = state.user && String(state.user.id || state.user.email || '') === String(decoded.profile.id || '');
                state.mode = mine ? 'self' : 'visitor';
            }
            render();
            return;
        }

        /* Before the owner view: a student who opens someone else's short link sees that profile,
           not their own. */
        var shortId = sharedLinkId();
        if (shortId && serverOn()) { openShortLink(shortId); return; }

        if (state.user && String(state.user.role || '').toLowerCase() === 'student') {
            state.mode = 'owner';
            state.record = readRecord(state.user);
            state.model = modelFromAccount(state.user, state.record);
            render();
            if (serverOn()) {
                var submit = document.querySelector('#pf-add-form button[type=submit]');
                if (submit) submit.disabled = true;
                loadAccountItems().catch(function () {
                    setStatus('pf-add-status', 'Your account items could not be loaded. Refresh before adding another.');
                    return false;
                }).then(function (ok) { if (submit && ok !== false) submit.disabled = false; });
            }
            return;
        }

        state.mode = 'none';
        render();
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
    else boot();
})(window, document);
