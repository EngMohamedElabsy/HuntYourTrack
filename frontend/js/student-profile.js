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
     - the account's own reads, one per figure: GET /roadmaps for the track and how far along it
       the student is, GET /achievements for the rows and the evidence behind each one, and
       GET /saves/summary for what the account holds that the link does not carry. Each figure
       starts as a dash and is filled by the read that owns it;
     - a profile record of its own, `hyt_profile_v1::<user>`, for the four lists a student types by
       hand. In server mode new achievements and certificates live on the account;
       older browser entries and hand-entered courses and links stay in the browser.

   A visitor holding a shared link is the exception, and it is not a gap: their figures come from
   the snapshot the link carries, because that snapshot is the only record they have.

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
        editing: null,
        /* One entry per read the figures wait on, null until that read answers. A figure drawn
           from a null is a dash; a figure drawn from a zero is a zero that was read. */
        reads: { roadmaps: null, items: null, saves: null }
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
        /* The account's own column first: the wizard, an enrolment and a CV check all write it, and
           the CV check is the one that runs on an account that never answered the wizard. */
        if (user && user.careerTrack) return String(user.careerTrack).slice(0, 80);
        if (onboarding && onboarding.careerTrack) return String(onboarding.careerTrack).slice(0, 80);
        var cv = state.reads.cv;
        if (cv && cv.track && cv.track.id) return String(cv.track.id).slice(0, 80);
        /* No answers yet: the newest plan the account holds is the track they are on, and it is
           the student's own choice rather than a guess about them. */
        var read = state.reads.roadmaps;
        if (read && Array.isArray(read.roadmaps) && read.roadmaps.length) {
            var newest = read.roadmaps[0];
            if (newest && newest.track) return String(newest.track).slice(0, 80);
        }
        for (var i = 0; i < plan.tracks.length; i++) {
            if (plan.tracks[i].track) return String(plan.tracks[i].track).slice(0, 80);
        }
        return '';
    }

    /* How far along the track the student is, and which record that answer came from.
       The account's own read wins whenever it has answered, because that is the row every other
       page counts from; the browser's plan is the fallback for a build with no server behind it,
       which is the only case where the browser is the record. `answered` is false when neither has
       spoken, and then the page draws a dash rather than a zero. */
    function planTotals(user) {
        var read = state.reads.roadmaps;
        if (read && read.totals && typeof read.totals.boxes === 'number') {
            return {
                done: read.totals.done,
                total: read.totals.boxes,
                percent: read.totals.percent,
                plans: read.totals.roadmaps,
                answered: true,
                source: 'account'
            };
        }
        var plan = planProgress(user);
        if (plan.total) {
            return {
                done: plan.done,
                total: plan.total,
                percent: Math.round((plan.done * 100) / plan.total),
                plans: plan.tracks.length,
                answered: true,
                source: 'browser'
            };
        }
        /* A plan read that answered with no plans is an answer: this account has none. */
        if (read && read.totals) return { done: 0, total: 0, percent: null, plans: 0, answered: true, source: 'account' };
        return { done: 0, total: 0, percent: null, plans: 0, answered: false, source: '' };
    }

    /* The skills the wizard recorded, in the order the student chose them. Read from the account's
       own onboarding answers; an account that never answered the wizard has none, and then the
       card says so instead of drawing an empty row. */
    function accountSkills(user) {
        var onboarding = user && user.onboarding && typeof user.onboarding === 'object' ? user.onboarding : null;
        var list = onboarding && Array.isArray(onboarding.skills) ? onboarding.skills : [];
        /* No wizard answer, but a CV on the account: the skills the check found in it are what the
           page has to draw. */
        if (!list.length) {
            var cv = state.reads.cv;
            if (cv && Array.isArray(cv.skills)) list = cv.skills;
        }
        var out = [];
        list.forEach(function (raw) {
            var skill = String(raw === undefined || raw === null ? '' : raw).trim().slice(0, 60);
            if (!skill || out.indexOf(skill) >= 0) return;
            out.push(skill);
            if (out.length >= 12) return;
        });
        return out;
    }

    function modelFromAccount(user, record) {
        var plan = planProgress(user);
        var totals = planTotals(user);
        var track = accountTrack(user, plan);
        /* Where that track came from, in the account's own record: the wizard, an enrolment, or the
           CV that is on it. A track we inferred from a file is not the same claim as one the
           student chose, and the page says which it is. */
        var trackSource = user && user.careerTrackSource ? String(user.careerTrackSource) : '';
        var saves = state.reads.saves;
        return {
            id: String(user.id || user.email || ''),
            at: Date.now(),
            name: user.name || '',
            department: user.department || '',
            faculty: user.faculty || '',
            country: user.country || '',
            bio: user.bio || '',
            track: track,
            trackSource: trackSource,
            /* The slug is what the account stores; the label is what a reader can read. */
            trackName: trackLabel(track),
            steps: totals.total,
            done: totals.done,
            percent: totals.percent,
            plans: totals.plans,
            planAnswered: totals.answered,
            planSource: totals.source,
            /* What the account holds that the link does not carry. Undefined until the read
               answers, so the note says nothing rather than saying zero - except on a build with no
               server behind it, where the browser's own copy is the only record there is. */
            saved: saves && typeof saves.total === 'number'
                ? saves.total
                : (serverOn() ? undefined : savedCount(user)),
            savedTypes: saves && Array.isArray(saves.types) ? saves.types : null,
            /* What the student can do, from the skills they ticked in their first questions. It is
               the one list on this page that is theirs by name rather than by count. */
            skills: accountSkills(user),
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

    /* The add card's submit button, found at the moment it is used. The page repaints around the
       answers it waits for, so a reference kept from before an answer can point at a node the
       person is no longer looking at. */
    function setAddSubmitDisabled(disabled) {
        var submit = document.querySelector('#pf-add-form button[type=submit]');
        if (submit) submit.disabled = !!disabled;
    }

    function facultyLabel(value) {
        if (!value) return '';
        return window.HYT_LABELS && window.HYT_LABELS.facultyLabel ? window.HYT_LABELS.facultyLabel(value) : String(value);
    }

    /* A track is stored as a slug ('ai-deeplearning'). The catalogue already owns the words for
       every slug it keeps, so the page asks it rather than printing the slug at a reader. */
    function trackLabel(value) {
        if (!value) return '';
        return window.HYT_LABELS && window.HYT_LABELS.trackLabel ? window.HYT_LABELS.trackLabel(value) : String(value);
    }

    /* The day a row was finished, as the account stores it: a month ('2026-11'), a day
       ('2026-11-14') or a bare year. Anything else is not printed, because a date this page
       guessed at is a date the student did not give. */
    function finishedLabel(value) {
        var raw = String(value || '').trim();
        if (!raw) return '';
        var months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
        var month = /^(\d{4})-(\d{2})$/.exec(raw);
        if (month) {
            var m = Number(month[2]);
            return m >= 1 && m <= 12 ? months[m - 1] + ' ' + month[1] : month[1];
        }
        var day = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw);
        if (day) {
            var d = Number(day[2]);
            return d >= 1 && d <= 12 ? d + ' ' + months[d - 1] + ' ' + day[1] : day[1];
        }
        return /^\d{4}$/.test(raw) ? raw : '';
    }

    /* What stands behind a row, in the row's own words. The account stores one of three things and
       never a verdict: a file the student attached, the issuer's own page, or nothing at all. The
       page says which, so a reader can tell a checked-looking row from an unchecked one. */
    function evidenceOf(item) {
        var kind = String((item && item.evidence) || 'none');
        /* Each state has its own glyph as well as its own words, because the badge carries the
           state on its shape rather than repeating a caption under every one: a tick for a file on
           the account, an arrow for the issuer's own page, and a quotation mark for what nobody
           checked but the student. The words are still on the mark, for a reader who hovers, and
           on the badge itself for a screen reader. */
        if (kind === 'file') return { tone: 'good', glyph: '\u2713', label: 'Certificate on file', says: 'A file is kept with the account. Only the owner and a reader of their published link can open it.' };
        if (kind === 'link') return { tone: 'accent', glyph: '\u2197', label: 'Issuer link', says: 'The student added the issuer\'s own page. It is a link, not a check.' };
        return { tone: 'muted', glyph: '\u201c', label: 'Your word only', says: 'Nothing is attached, so this is what they say.' };
    }

    /* ── the profile card ───────────────────────────────────────────────────── */

    function photoNode(model) {
        var box = h('div', 'pf-photo');
        if (model.photo) {
            var img = document.createElement('img');
            /* A saved address can stop working later. When it does, the circle draws the initials
               rather than a broken-image icon, and the card's "no photo" line is what the reader
               is left with - the same fallback the top bar's avatar has. */
            img.addEventListener('error', function () {
                if (img.parentNode === box) {
                    box.textContent = '';
                    box.appendChild(h('span', 'pf-initials', initials(model.name)));
                    box.setAttribute('data-empty', '1');
                }
            }, { once: true });
            img.src = SHARE.mediaSrc(model.photo) || model.photo;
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
        if (!model.planAnswered) return '';
        if (!model.steps) return 'No roadmap saved yet';
        var planned = model.steps + (model.steps === 1 ? ' step planned' : ' steps planned');
        if (!model.done) return 'None of the ' + (model.steps === 1 ? 'step' : model.steps + ' steps') + ' marked done yet';
        return model.done + ' of ' + model.steps + ' ' + (model.steps === 1 ? 'step' : 'steps') + ' done';
    }

    function profileCard(model) {
        var card = h('article', 'hyt-panel-card pf-card');

        var ident = h('div', 'pf-ident');
        ident.appendChild(photoNode(model));
        /* The name is the page's own heading, above this card: printing it here as well made the
           page say it twice in two sizes, one under the other. What the card adds is everything
           under the name - where they study, what they wrote about themselves, their links. */
        var body = h('div', 'pf-ident-body');
        var meta = metaLine(model);
        if (meta) body.appendChild(h('p', 'pf-meta', meta));
        /* The account's photo, or the plain fact that it has none. A circle with initials is a
           fallback, not a portrait, so the card says which one this is. */
        if (!model.photo && state.mode === 'owner') {
            body.appendChild(h('p', 'pf-note pf-photo-note', 'No photo on your account yet.'));
        }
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
        /* What they are on and what they can do, as chips under the line about them: the two
           questions a reader asks before any number on this page. */
        var chips = h('ul', 'pf-chips');
        if (model.track || model.trackName) {
            var trackChip = h('li');
            var trackWords = 'Track: ' + (model.trackName || trackLabel(model.track));
            /* A track the account got from a CV, when the CV on the account now names none, came from
               an earlier CV: the chip says so rather than crediting this one. */
            if (model.trackSource === 'cv') {
              var cvNow = state.reads.cv;
              var cvNamesNone = !!(cvNow && cvNow.fileName && !(cvNow.track && cvNow.track.id));
              trackWords += cvNamesNone ? ' \u00b7 from an earlier CV' : ' \u00b7 from your CV';
            }
            else if (model.trackSource === 'enrol' || model.trackSource === 'onboarding') trackWords += ' \u00b7 the track you chose';
            trackChip.appendChild(h('span', 'sf-pill sf-pill--accent pf-track-chip', trackWords));
            chips.appendChild(trackChip);
        }
        (model.skills || []).forEach(function (skill) {
            var li = h('li');
            li.appendChild(h('span', 'pf-chip pf-skill-chip', skill));
            chips.appendChild(li);
        });
        if (chips.children.length) body.appendChild(chips);
        /* An account with nothing to say about itself says that, in its own sentence, rather than
           leaving a shape with no words in it. */
        if (!meta && !model.bio && !(model.skills || []).length) {
            body.appendChild(h('p', 'pf-bio pf-ident-empty', state.mode === 'owner'
                ? 'Nothing about you yet beyond your name. A photo and a line about yourself are added in Settings, and the skills come from your first questions.'
                : 'Nothing has been written here yet.'));
        }
        ident.appendChild(body);
        card.appendChild(ident);

        if (state.mode === 'owner') {
            /* The account's own read says what it holds; the browser's copy is what a build with no
               server behind it can count. A read that has not answered says nothing about the
               number, and still says the one thing that matters: saved items are not in the link. */
            var note;
            if (typeof model.saved === 'number') {
                var parts = (model.savedTypes || [])
                    .filter(function (t) { return t && Number(t.count) > 0; })
                    .map(function (t) { return Number(t.count) + ' ' + t.type + (Number(t.count) === 1 ? '' : 's'); });
                note = model.saved
                    ? 'Your account holds ' + model.saved + (model.saved === 1 ? ' saved item' : ' saved items')
                      + (parts.length ? ' (' + parts.join(', ') + ')' : '')
                      + '. Saved items stay on your account and are not in the link.'
                    : 'Your account holds no saved items yet. Saved items stay on your account and are not in the link.';
            } else {
                note = 'Saved items and your plan stay on your account; the link carries only what is on this page.';
            }
            card.appendChild(h('p', 'pf-account-note', note));
        }
        return card;
    }

    /* ── a section: its rows, or the sentence that says what is missing ────── */

    /* What a section says when it holds nothing. It names the thing that is missing and the one
       control that fills it, because an empty list that only says "empty" leaves the reader to
       work out what to do next. A visitor is told the same thing without the controls, since the
       controls are not theirs to press. */
    var EMPTY = {
        achievements: {
            owner: 'Nothing finished yet. Add the course, programme or award you finished with the form on this page, and it appears here.',
            visitor: 'Nothing listed here yet.'
        },
        certificates: {
            owner: 'No certificates yet. Add one with the form on this page and attach the file or the issuer\u2019s link, so a reader can see what stands behind it.',
            visitor: 'No certificates listed.'
        },
        courses: {
            owner: 'No courses added by hand. Save a course from the catalogue and it lands on your account\u2019s Saved list; add a course here only if you took it somewhere this site does not list.',
            visitor: 'No courses listed.'
        },
        links: {
            owner: 'None added yet. Add a portfolio, a repository or a profile address with the form above.',
            visitor: 'No links listed.'
        }
    };

    function emptyRow(key) {
        var meta = EMPTY[key] || EMPTY.achievements;
        var line = h('p', 'pf-empty-row sf-empty', state.mode === 'owner' ? meta.owner : meta.visitor);
        return line;
    }

    function rowNode(key, item, index) {
        var li = h('li', 'pf-row');
        var main = h('div', 'pf-row-main');
        var title = h('p', 'pf-row-title', item.title || item.url);
        main.appendChild(title);
        /* The issuer, the day it was finished and the hours the student recorded. Only the facts the
           row holds: a field that was left empty is not printed as a placeholder. */
        var bits = [item.from, finishedLabel(item.year)];
        if (typeof item.hours === 'number' && item.hours > 0) {
            bits.push(item.hours + (item.hours === 1 ? ' hour' : ' hours'));
        }
        var meta = bits.filter(Boolean);
        if (meta.length) main.appendChild(h('p', 'pf-row-meta', meta.join(' · ')));
        /* What stands behind the row, on the row itself: an account row says which of the three
           kinds of evidence it carries, and the row's own sentence says what that means. */
        if (state.mode === 'owner' && item.published === false) {
            var off = h('span', 'sf-pill sf-pill--warn pf-row-evidence', 'Not on your public profile');
            off.title = 'This row is on your record and counted by your badges, but a shared link does not carry it.';
            main.appendChild(off);
        }
        if (item.evidence) {
            /* An account row says which of the three kinds of evidence it carries - on the owner's
               own page and in a shared link alike, because the row that travels carries it. */
            var evidence = evidenceOf(item);
            var pill = h('span', 'sf-pill sf-pill--' + evidence.tone + ' pf-row-evidence', evidence.label);
            pill.title = evidence.says;
            main.appendChild(pill);
        } else if (item.url) {
            main.appendChild(h('span', 'sf-pill sf-pill--plain pf-row-kind', 'Link'));
        }
        li.appendChild(main);
        /* The row's controls sit in one cell: on a phone they share the line under the title
           instead of the Remove button dropping to a line of its own. */
        var actions = h('div', 'pf-row-actions');
        if (item.url) {
            /* "Open" said nothing about what it opened, and it sat beside "Open the file" - two
               controls with the same word and two different destinations. This one is the issuer's
               own page, so it says whose it is. */
            var who = String(item.from || '').trim();
            var label = who
                ? (who.length > 20 ? who.slice(0, 20).trim() + '\u2026 page' : who + ' page')
                : 'Issuer\u2019s page';
            var a = h('a', 'pf-row-link', label);
            a.href = item.url;
            a.target = '_blank';
            a.rel = 'noopener noreferrer nofollow';
            a.setAttribute('aria-label', 'Open ' + (who ? who + '\u2019s page' : 'the issuer\u2019s page') + ' for ' + (item.title || 'this row'));
            actions.appendChild(a);
        }
        /* The certificate the student attached, on the row that carries it. A row with a file and
           no way to open it is a row that says "certificate on file" and then asks to be believed. */
        if (item.ownerFileUrl || item.fileUrl || item.file) {
            /* The owner's controls are the card's own action buttons - the same class Edit and
               Remove carry - so this one reads as one of them instead of arriving as the only
               boxed, light-filled control on a dark page. A visitor's row keeps the link shape,
               because on that page the actions are links. */
            var file = h(item.ownerFileUrl ? 'button' : 'a',
                item.ownerFileUrl ? 'sys-btn sys-btn--ghost sys-btn--sm pf-row-file' : 'pf-row-link',
                'Open the file');
            if (item.ownerFileUrl) {
                file.type = 'button';
                file.addEventListener('click', function () { openOwnerFile(item.ownerFileUrl); });
            } else {
                file.href = item.fileUrl || item.file;
                file.target = '_blank';
                file.rel = 'noopener noreferrer';
            }
            file.setAttribute('aria-label', 'Open the file for ' + (item.title || 'this row'));
            actions.appendChild(file);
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

    /* The certificates themselves, as pictures.
     *
     * The rows are the record: a title, who issued it, and a pill saying what stands behind it. A
     * reader who wants to see the thing itself had nowhere to look - the image the student
     * uploaded was kept on the account and drawn nowhere. Only an image has a picture; a PDF keeps
     * its row and its Open control, because a PDF is not something this grid can show.
     */
    /* The bytes of a file the account holds, drawn by this page without an address the world can
       use: the session goes on the request, and the picture is a blob in this tab. */
    function ownerFileBlob(url) {
        return window.fetch(url, { headers: { Authorization: 'Bearer ' + bearer() }, credentials: 'omit' })
            .then(function (res) {
                if (!res.ok) throw new Error('That file could not be read.');
                return res.blob();
            })
            .then(function (blob) { return URL.createObjectURL(blob); });
    }

    /* The tab is opened in the click itself and pointed at the blob when the bytes arrive: a window
       opened after an await is a popup the browser blocks, and a control that appears to do nothing
       is the worst outcome there is. */
    function openOwnerFile(url) {
        var tab = null;
        try { tab = window.open('', '_blank'); } catch (err) { tab = null; }
        ownerFileBlob(url).then(function (src) {
            if (tab && !tab.closed) { tab.location = src; return; }
            var a = document.createElement('a');
            a.href = src;
            a.download = 'certificate';
            document.body.appendChild(a);
            a.click();
            a.remove();
        }).catch(function (err) {
            if (tab && !tab.closed) tab.close();
            setStatus('pf-add-status', err.message || 'That file could not be opened.');
        });
    }

    /* Every picture on this page that belongs to the account is filled in from its own bytes. A
       tile whose file has gone is removed rather than left as a broken frame. */
    function hydrateOwnerShots(host) {
        if (!host || !host.querySelectorAll) return;
        Array.prototype.forEach.call(host.querySelectorAll('img[data-own]'), function (img) {
            var url = img.getAttribute('data-own');
            if (!url) return;
            ownerFileBlob(url).then(function (src) { img.src = src; }).catch(function () {
                var tile = img.closest ? img.closest('.pf-gallery-tile') : null;
                if (tile && tile.parentNode) tile.parentNode.removeChild(tile);
            });
        });
    }

    function evidenceGallery(rows) {
        var shots = (rows || []).filter(function (row) {
            if (!row) return false;
            var address = row.fileUrl || row.file || '';
            var isImage = /^image\//i.test(String(row.fileType || '')) || (!!row.file && !row.fileType);
            return isImage && !!(address || row.ownerFileUrl);
        });
        if (!shots.length) return null;
        var wrap = h('div', 'pf-gallery-block');
        wrap.appendChild(h('p', 'pf-gallery-label', 'The files themselves'));
        var grid = h('div', 'pf-gallery');
        shots.forEach(function (row) {
            var tile = h('a', 'pf-gallery-tile');
            tile.href = row.fileUrl;
            tile.target = '_blank';
            tile.rel = 'noopener noreferrer';
            var img = h('img', 'pf-gallery-shot');
            /* A row the account owns is read with the session it already has; a row that arrived
               in somebody's link is read from the address the link carries. */
            if (row.ownerFileUrl) img.setAttribute('data-own', row.ownerFileUrl);
            else {
                /* A link made before the student withdrew the row still carries the address, and the
                   address stops answering. A broken frame would be the page claiming something the
                   server has already refused, so the tile goes. */
                img.addEventListener('error', function () {
                    var gone = img.closest ? img.closest('.pf-gallery-tile') : null;
                    if (gone && gone.parentNode) gone.parentNode.removeChild(gone);
                });
                img.src = row.fileUrl || row.file;
            }
            img.alt = (row.title || 'Certificate') + ', the file on the account';
            img.loading = 'lazy';
            img.decoding = 'async';
            tile.appendChild(img);
            /* The card under the picture is the credential, in the same words the row below uses:
               what it is, who issued it and when. A thumbnail with a title under it made a reader
               guess which certificate they were looking at; the issuer and the year are the two
               things that tell two credentials apart. */
            tile.appendChild(h('span', 'pf-gallery-caption', row.title || 'Certificate'));
            var metaBits = [row.from, finishedLabel(row.year)].filter(Boolean);
            if (metaBits.length) tile.appendChild(h('span', 'pf-gallery-meta', metaBits.join(' \u00b7 ')));
            /* What the tile does when it is pressed. The whole tile is the link, so the line is the
               label of the link rather than a second control: one control, one destination. */
            tile.appendChild(h('span', 'pf-gallery-open', 'Open the file \u2197'));
            tile.setAttribute('aria-label', 'Open the file for ' + (row.title || 'this certificate'));            grid.appendChild(tile);
        });
        wrap.appendChild(grid);
        return wrap;
    }

    /* A badge is a shape, not a table row: the achievement's own name, who issued it and when, and
       what stands behind it, on the badge. This is the gallery's information in the form he asked
       for - GitHub-style shapes rather than rows of text with a paragraph above them. */
    function badgeGrid(rows, key) {
        var grid = h('ul', 'pf-badges');
        rows.forEach(function (item, index) {
            var li = h('li', 'pf-badge');
            if (state.mode === 'owner' && item.published === false) li.className += ' is-off';
            var shape = h('span', 'pf-badge-shape');
            shape.setAttribute('aria-hidden', 'true');
            shape.innerHTML = FIGURE_ICON.badge;
            li.appendChild(shape);
            var body = h('div', 'pf-badge-body');
            body.appendChild(h('p', 'pf-badge-title', item.title || 'Achievement'));
            var bits = [item.from, finishedLabel(item.year)].filter(Boolean);
            if (bits.length) body.appendChild(h('p', 'pf-badge-meta', bits.join(' \u00b7 ')));
            /* The evidence is on every badge, including the weakest state. Absence must never be
               how the page says "unproven": a stranger reads a bare "Third place" as something the
               site checked, and the paragraph that used to say otherwise was removed because it was
               a paragraph. It rides on the badge's own shape now - one mark, in the corner of the
               shape, every time - instead of a caption line repeated under each badge. The words
               are the mark's title, and the badge's own label carries them for a screen reader. */
            var evidence = evidenceOf(item);
            li.className += ' pf-badge--' + evidence.tone;
            var evidenceWords = evidence.label + '. ' + evidence.says;
            li.setAttribute('aria-label', (item.title || 'Achievement') + '. ' + evidenceWords);
            var mark = h('span', 'pf-badge-mark pf-badge-mark--' + evidence.tone, evidence.glyph);
            mark.title = evidenceWords;
            shape.appendChild(mark);
            /* The badge replaced the row, and the row carried the only Edit and Remove a student
               had for an achievement. Dropping them here would have made the page look finished and
               left the owner unable to correct what it showed - the one thing the row existed for.
               The controls sit on the badge, in the same place, wired to the same functions. */
            if (state.mode === 'owner') body.appendChild(ownerControls(key, index, item));
            li.appendChild(body);
            grid.appendChild(li);
        });
        return grid;
    }

    /* One control group for the compact renderers. Edit only exists for a row the account holds,
       Remove for anything on the owner's own page - the same rule the row builder applies, kept in
       one function so the badge and the credential cannot drift apart from it. */
    function ownerControls(key, index, item) {
        var actions = h('div', 'pf-row-actions pf-compact-actions');
        if (item.accountId) {
            var edit = h('button', 'sys-btn sys-btn--ghost sys-btn--sm pf-edit', 'Edit');
            edit.type = 'button';
            edit.setAttribute('aria-label', 'Edit ' + (item.title || 'this row'));
            edit.addEventListener('click', function () { startEdit(key, item); });
            actions.appendChild(edit);
        }
        var remove = h('button', 'sys-btn sys-btn--ghost sys-btn--sm pf-remove', 'Remove');
        remove.type = 'button';
        remove.setAttribute('aria-label', 'Remove ' + (item.title || 'this row'));
        remove.addEventListener('click', function () { removeItem(key, index, item, remove); });
        actions.appendChild(remove);
        return actions;
    }

    /* A certificate is a credential, and credentials are read as a list: who issued it, what it is,
       the year, and the one link out. One line each, so ten of them are ten lines rather than ten
       cards. */
    function credentialList(rows, key) {
        var list = h('ul', 'pf-credentials');
        rows.forEach(function (item, index) {
            var li = h('li', 'pf-credential');
            /* The issuer and the name are one block, because they are one fact: what the credential
               is, and who issued it. Pushed into three fixed columns they read as three unrelated
               things sharing a line. */
            var text = h('div', 'pf-credential-text');
            if (item.from) text.appendChild(h('span', 'pf-credential-issuer', item.from));
            text.appendChild(h('span', 'pf-credential-name', item.title || 'Certificate'));
            li.appendChild(text);
            var year = finishedLabel(item.year);
            if (year) li.appendChild(h('span', 'pf-credential-year', year));
            var href = item.url || item.ownerFileUrl || item.fileUrl || item.file || '';
            if (href) {
                /* The label says where the link goes: the issuer's page is a different promise from
                   a file on the account, and "Open" says neither. */
                var external = /^https?:/i.test(href);
                var a = h('a', 'pf-credential-link', external ? (item.from ? item.from + ' page' : 'Issuer page') : 'File');
                a.href = href;
                a.rel = 'noopener noreferrer nofollow';
                a.target = '_blank';
                a.setAttribute('aria-label', 'Open ' + (item.title || 'the certificate') + (external ? (item.from ? ' on ' + item.from + '\u2019s page' : ' on the issuer\u2019s page') : ' on the account'));
                li.appendChild(a);
            }
            if (state.mode === 'owner') li.appendChild(ownerControls(key, index, item));
            list.appendChild(li);
        });
        return list;
    }

    function sectionNode(key) {
        var meta = KINDS[key];
        var rows = state.model[key];
        /* A list with nothing in it is not a card. "Courses taken" was a full-width card holding a
           dashed box and a sentence apologising for being empty; the form that adds a course is
           directly above it, so the card appears only when there is a course to show. The other two
           lists keep their empty card: they are the page's own content, and their empty sentence is
           the one that says how a row gets there. */
        if (key === 'courses' && !rows.length) return null;
        /* Achievements are badges and certificates are a catalogue, the way a profile site lists
           them: a shape per achievement carrying its own name, issuer and evidence, and one
           compact line per credential with the issuer, the year and the link out. Both are the
           same record as the rows they replace - nothing here is read from a private column. */
        var compact = key === 'achievements' ? badgeGrid(rows, key) : key === 'certificates' ? credentialList(rows, key) : null;
        if (compact) {
            var compactCard = h('section', 'hyt-panel-card pf-section');
            var compactHead = h('div', 'hyt-section-head');
            compactHead.appendChild(h('h2', 'pf-section-title', meta.heading));
            compactHead.appendChild(h('span', 'sf-pill sf-pill--plain pf-section-count', rows.length ? String(rows.length) : 'Empty'));
            compactCard.appendChild(compactHead);
            compactCard.appendChild(rows.length ? compact : emptyRow(key));
            return compactCard;
        }
        var card = h('section', 'hyt-panel-card pf-section');
        var head = h('div', 'hyt-section-head');
        head.appendChild(h('h2', 'pf-section-title', meta.heading));
        head.appendChild(h('span', 'sf-pill sf-pill--plain pf-section-count', rows.length ? String(rows.length) : 'Empty'));
        card.appendChild(head);
        /* The sentence explains the evidence gallery, so it belongs to the first of the two lists
           that actually has rows: printed on both cards it said the same thing twice within a
           screen of itself, and printed on an empty card it explained a gallery that was not there.
           The lists are drawn in this order, so achievements is the first candidate. */
        /* No sentence about our evidence model on a student's own list. A reader who wants to know
           what stands behind a row asks the row: the badge carries its own evidence (a file, the
           issuer's page, or nothing), and the page does not explain itself above it. His note of
           22 December, on the frame: too much talk. */
        if (!rows.length) {
            card.appendChild(emptyRow(key));
            return card;
        }
        var gallery = (key === 'achievements' || key === 'certificates') ? evidenceGallery(rows) : null;
        if (gallery) card.appendChild(gallery);
        var list = h('ul', 'pf-rows');
        rows.forEach(function (item, index) { list.appendChild(rowNode(key, item, index)); });
        card.appendChild(list);
        return card;
    }

    /* ── the four figures ───────────────────────────────────────────────────── */
    /*
       The profile is read for four things: how far the track has come, and what the student has
       finished, certified and linked. Each one is drawn as a dash before the read that owns it
       answers, and filled by that read alone - so a slow /roadmaps leaves the roadmap figure a dash
       while the achievements figure beside it is already a number. A visitor's figures come from the
       snapshot their link carries, which is the only record they have.
     */
    var FIGURES = [
        { key: 'roadmap', label: 'Roadmap', icon: 'roadmaps' },
        { key: 'achievements', label: 'Achievements', icon: 'badge' },
        { key: 'certificates', label: 'Certificates', icon: 'cv' },
        /* "Links" read as the link this page makes, so the row said "No links yet" directly above a
           card showing a live one. This figure counts the link rows a student added to the record,
           and its label now says so. */
        { key: 'links', label: 'Links added', icon: 'saved' }
    ];

    var FIGURE_ICON = {
        roadmaps: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9 4 3 6v14l6-2 6 2 6-2V4l-6 2z"/><path d="M9 4v14M15 6v14"/></svg>',
        badge: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="9" r="6"/><path d="M8.6 14.6 7 22l5-3 5 3-1.6-7.4"/></svg>',
        cv: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/><path d="M9 13h6M9 17h4"/></svg>',
        saved: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M10 13a5 5 0 0 0 7.1 0l3-3a5 5 0 0 0-7.1-7.1L11 5"/><path d="M14 11a5 5 0 0 0-7.1 0l-3 3a5 5 0 0 0 7.1 7.1L13 19"/></svg>'
    };

    /* One figure, one source. A value of undefined means the read has not answered, and that is
       drawn as a dash; a zero is a number that was read and is drawn as a zero. */
    function figureValue(key) {
        var model = state.model;
        var owner = state.mode === 'owner';
        if (key === 'roadmap') {
            if (owner && !model.planAnswered) return { value: undefined, caption: '' };
            /* A dash, and no line under it. The dash says the read found no plan, and the one
               control that makes a plan sits directly under the row (pf-figure-action), so a
               caption saying "No roadmap saved yet" said the dash again in a second size. */
            if (!model.steps) return { value: '\u2014', caption: '' };
            /* A shared link carries the boxes and the done count, not a percentage: the two numbers
               it does carry are what the share of them is, so the figure is worked out from those
               rather than printed as a dash beside a caption that already knows the answer. */
            var percent = model.percent;
            if (percent === null || percent === undefined) {
                percent = Math.round((Number(model.done || 0) * 100) / model.steps);
            }
            return {
                value: percent + '%',
                /* The done count rides on the value as a small suffix rather than as a second line,
                   so all four cards hold one block and the row is level at both edges. It is still
                   the student's own fact, not a caption explaining a number. */
                unit: model.done + ' of ' + model.steps + ' ' + (model.steps === 1 ? 'step' : 'steps')
            };
        }
        /* The items read is the account's answer, and only a build with an account behind it has
           one. On the published site there is no server to answer, so the browser's own record is
           the record: gating the count on a read that can never land left every figure a dash for
           a student who had just added four rows, on the one build a company will open. */
        if (owner && serverOn() && !state.reads.items) return { value: undefined, caption: '' };
        var rows = model[key] || [];
        /* No caption for a zero. "0 / Nothing finished yet" and "0 / None added yet" put the
           figure and its explanation on the same card, and the card below this row is the panel
           that already says what stands behind a row. A figure with a number keeps the line that
           says what the number is evidence of. */
        var caption = '';
        return { value: String(rows.length), caption: caption };
    }

    function renderFigures() {
        var host = document.getElementById('pf-figures');
        if (!host || !state.model) return;
        if (state.mode === 'none' || state.mode === 'broken' || state.mode === 'loading'
            || state.mode === 'gone' || state.mode === 'unread') { host.hidden = true; return; }
        host.hidden = false;
        host.textContent = '';
        FIGURES.forEach(function (figure) {
            var shown = figureValue(figure.key);
            var card = h('div', 'hyt-kpi-card');
            var icon = h('div', 'hyt-kpi-icon-badge');
            icon.setAttribute('aria-hidden', 'true');
            icon.innerHTML = FIGURE_ICON[figure.icon];
            card.appendChild(icon);
            card.appendChild(h('div', 'hyt-kpi-label', figure.label));
            var value = h('div', 'hyt-kpi-value', shown.value === undefined ? '\u2014' : shown.value);
            value.id = 'pf-figure-' + figure.key;
            if (shown.unit) value.appendChild(h('span', 'pf-figure-unit', shown.unit));
            card.appendChild(value);
            /* First paint, real number. The count-up that runs on every figure in the product is
               right on a dashboard and wrong here: a stranger who catches "0 achievements" beside a
               list holding one has been told something false by the page whose only job is to be
               believed. settle() alone does not stop a tween the page-wide scan has already
               started, so the row is completed here and again on the next frame, which is when the
               scan runs. */
            if (window.HYT_COUNT && typeof window.HYT_COUNT.settle === 'function') {
                window.HYT_COUNT.settle(value);
            }
            if (shown.caption) card.appendChild(h('div', 'hyt-kpi-caption', shown.caption));
            host.appendChild(card);
        });
        if (window.HYT_COUNT && typeof window.HYT_COUNT.settleAll === 'function') {
            window.HYT_COUNT.settleAll();
            window.requestAnimationFrame(function () {
                if (window.HYT_COUNT && typeof window.HYT_COUNT.settleAll === 'function') window.HYT_COUNT.settleAll();
            });
        }
        /* A dash is an honest answer, and a reader who wants a number needs the one control that
           makes one. The line sits under the row, where the figure it belongs to is. */
        var old = document.getElementById('pf-figure-action');
        if (old) old.remove();
        if (state.mode === 'owner' && state.model.planAnswered && !state.model.steps) {
            var line = h('p', 'pf-figure-action');
            var build = h('a', null, 'Build the roadmap for your track');
            build.href = 'roadmap.html';
            line.appendChild(build);
            line.id = 'pf-figure-action';
            host.parentNode.insertBefore(line, host.nextSibling);
        }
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

    /* One line of small type, not a card. The box that used to hold three sentences was built for
       three sentences: one short line inside it read as a leftover. */
    function snapshotStamp(model) {
        var stamp = h('p', 'pf-snapshot');
        stamp.appendChild(document.createTextNode('Snapshot from ' + agoText(model.at) + '.'));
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
        var title = document.getElementById('pf-title');
        var lede = document.getElementById('pf-lede');
        if (!title || !lede) return;
        /* The head is the profile's own name where there is one: this page is what a company opens,
           and the first line of it should be who the person is rather than the name of the page. */
        if (state.mode === 'owner') {
            title.textContent = (state.model && state.model.name) || 'Your profile';
            lede.textContent = 'This is your profile as somebody you send it to will read it. Everything below is yours to add, '
                + 'and it appears here the moment you add it.';
            return;
        }
        if (state.mode === 'none') {
            title.textContent = 'Shared profiles land here';
            lede.textContent = 'A profile someone shares opens on this page, on any device, with no account needed.';
            return;
        }
        if (state.mode === 'loading') {
            title.textContent = 'Opening the link';
            lede.textContent = 'Reading the profile the link points at.';
            return;
        }
        if (state.mode === 'gone') {
            title.textContent = 'A link that did not open';
            lede.textContent = 'This link does not open a profile.';
            return;
        }
        if (state.mode === 'broken') {
            title.textContent = 'A link that did not open';
            lede.textContent = 'Nothing was changed and nothing was lost: this page could not read what the link carried.';
            return;
        }
        if (state.mode === 'unread') {
            title.textContent = 'A link that could not be checked';
            lede.textContent = 'The profile did not load. Nothing here says the link is off.';
            return;
        }
        title.textContent = (state.model && state.model.name) || 'A profile';
        /* The header says who this is and nothing else: no sentence about where the link came from. */
        lede.textContent = '';
        lede.hidden = true;
    }

    /* What the link will carry, counted the way the link itself counts.
     *
     * This sentence is a promise about a payload, so it must read the same rows payloadForShare
     * sends - the published ones. It counted every row on the record, including the rows the panel
     * above has just marked "Not on your public profile", so it promised 3 achievements for a link
     * that carried 2. One filter, two readers: publishedOnly() is what both call. */
    function shareSummary() {
        var model = state.model;
        var bits = [];
        [['achievements', 'achievement'], ['certificates', 'certificate'], ['courses', 'course'], ['links', 'link']]
            .forEach(function (pair) {
                var rows = model[pair[0]] || [];
                var n = (pair[0] === 'achievements' || pair[0] === 'certificates')
                    ? publishedOnly(rows).length
                    : rows.length;
                if (!n) return;
                bits.push(n + ' ' + pair[1] + (n === 1 ? '' : 's'));
            });
        if (!bits.length) {
            /* Not "nothing added yet": a student can hold rows that are on their record and not on
               their public profile, and the sentence has to be true about the link.
               It also has to be true about this account. The line used to promise "your name, your
               track and your plan" to every account, and the empty seat has neither a track nor a
               plan: a sentence about a payload that names things the payload does not hold is the
               same defect as a figure that has not been read. */
            var held = (model.achievements || []).length + (model.certificates || []).length;
            var carries = ['your name'];
            if (model.photo) carries.push('your photo');
            if (model.track) carries.push('your track');
            if (model.steps) carries.push('your plan');
            if ((model.skills || []).length) carries.push('your skills');
            var what = carries.length > 1
                ? carries.slice(0, -1).join(', ') + ' and ' + carries[carries.length - 1]
                : carries[0];
            return (held ? 'Nothing on your public profile yet' : 'Nothing added yet')
                + ', so the link carries ' + what + '.';
        }
        var list = bits.length > 1 ? bits.slice(0, -1).join(', ') + ' and ' + bits[bits.length - 1] : bits[0];
        return 'The link will carry ' + list + '.';
    }

    /* A repaint must not take the words out of a person's hands.
     *
     * renderMain() clears the column and draws it again, and it runs after every answer this page
     * waits for: the account read, the items read, a save. A student typing a title into the add
     * card has no idea any of that is in flight - the form sat on screen and enabled the whole
     * time - so a rebuild under their hands emptied the box and the submit then answered "Give it a
     * title first.", which blames the person for what the page did. That is live on a phone link,
     * where the account read answers seconds after the page is usable.
     *
     * So the add card is taken out of the column before the clear and put back after the redraw,
     * with its fields, its status line and the caret where the person left them. Patching only the
     * nodes the account data owns would not be enough: redrawOwnerItems() re-renders the column on
     * every items answer as well, so the form has to survive the redraw itself. */
    function holdAddCard() {
        var form = document.getElementById('pf-add-form');
        if (!form || !form.parentElement) return null;
        var active = document.activeElement;
        var caret = null;
        if (active && form.contains(active) && typeof active.selectionStart === 'number') {
            caret = { id: active.id, start: active.selectionStart, end: active.selectionEnd };
        }
        return { card: form.parentElement, caret: caret };
    }

    function putAddCardBack(held) {
        if (!held || !held.caret) return;
        var field = document.getElementById(held.caret.id);
        if (!field) return;
        try {
            field.focus({ preventScroll: true });
            field.setSelectionRange(held.caret.start, held.caret.end);
        } catch (err) { /* a field that cannot take focus still holds its value */ }
    }

    /* What the profile is still missing, in the student's own words and in one card.
     *
     * Every row is something this page can fix, and the row goes to the control that fixes it: a
     * checklist that names things a person cannot act on from here is a list of their faults. A row
     * that is already done is not drawn at all - a page of ticks says nothing a reader did not
     * already know - and a profile with nothing missing draws no card.
     *
     * It reads the model the page has just drawn, so a photo added, a row added or a track chosen
     * takes its own line off the card in the same paint.
     */
    function checklistCard(model) {
        var rows = [];
        if (!model.photo) rows.push({ what: 'Add a photo', where: '#pf-photo-form', hint: 'so a reader knows who they are reading' });
        if (!(model.courses || []).length && !(model.achievements || []).length && !(model.certificates || []).length) {
            rows.push({ what: 'Add something you finished', where: '#pf-add-form', hint: 'a course, a certificate or an award' });
        }
        if (!(model.links || []).length) rows.push({ what: 'Add a link', where: '#pf-add-form', hint: 'your GitHub, your portfolio, a project' });
        if (!model.track) rows.push({ what: 'Choose a track', where: 'roadmap.html', hint: 'the path the rest of the profile follows' });
        if (!rows.length) return null;

        var card = h('section', 'sys-card pf-checklist');
        card.appendChild(h('h2', 'sys-card__title', rows.length === 1 ? 'One thing left on your profile' : rows.length + ' things left on your profile'));
        var list = h('ul', 'pf-checklist-list');
        rows.forEach(function (row) {
            var li = h('li', 'pf-checklist-row');
            var link = h('a', 'pf-checklist-link', row.what);
            link.href = row.where;
            li.appendChild(link);
            li.appendChild(h('span', 'pf-checklist-hint', row.hint));
            list.appendChild(li);
        });
        card.appendChild(list);
        return card;
    }

    function renderMain() {
        var host = document.getElementById('pf-col-main');
        var identity = document.getElementById('pf-identity');
        var heldCard = state.mode === 'owner' ? holdAddCard() : null;
        host.textContent = '';
        if (identity) identity.textContent = '';
        /* A page with no profile to show has no figures to show either: four dashes above "this link
           did not open" would read as a profile that failed to load rather than one that never was. */
        var figures = document.getElementById('pf-figures');
        var noProfile = state.mode === 'none' || state.mode === 'broken' || state.mode === 'loading'
            || state.mode === 'gone' || state.mode === 'unread';
        if (figures) figures.hidden = noProfile;
        if (state.mode === 'none') { host.appendChild(noneCard()); return; }
        if (state.mode === 'broken') { host.appendChild(brokenCard()); return; }
        if (state.mode === 'loading') { host.appendChild(loadingCard()); return; }
        if (state.mode === 'gone') { host.appendChild(goneCard()); return; }
        if (state.mode === 'unread') { host.appendChild(unreadCard()); return; }
        /* The order is the one a reader needs: who this is and what they can do, then the figures,
           then what they finished. The identity card and the notice above it are drawn into their
           own host, which sits above the figures in the page. */
        if (identity) {
            if (state.mode === 'self') identity.appendChild(selfBar());
            /* The checklist is the first thing on the owner's own profile: it is what to do next,
               and everything under it - the photo card, the add form - is one of the things it
               points at. Below them it read as an afterthought and repeated what the empty states
               had already said. */
            if (state.mode === 'owner') {
                var checklist = checklistCard(state.model);
                if (checklist) identity.appendChild(checklist);
            }
            identity.appendChild(profileCard(state.model));
            /* The snapshot line belongs at the foot of the header, under the card, not as a caption
               between the name and the person: what a reader opens is who this is, and when the link
               was made is small print that follows the card once. */
            if (state.mode === 'visitor' || state.mode === 'self') identity.appendChild(snapshotStamp(state.model));
            /* The skills a finished step earned, between who this is and the record below: the same
               block a visitor gets on person.html, drawn by the same file from the same rows. */
            if (window.HYT_ROADMAP_SKILLS_VIEW && state.mode === 'owner') {
                /* block() answers null while the skills are not publishable - the same switch the
                   course page asks - and appendChild(null) throws. That threw here, inside the
                   render, so everything after it in this function never ran: the owner's own page
                   lost the add form and every list below the identity card. Guarded the way
                   person.html guards the same call. */
                var skillsBlock = window.HYT_ROADMAP_SKILLS_VIEW.block(state.reads.skills || [], { owner: true });
                if (skillsBlock) identity.appendChild(skillsBlock);
            }
        }
        /* The add form is the record's own first card: full width, directly above the lists it
           writes into, so what a student adds and what they already have are the same block. */
        if (state.mode === 'owner') {
            host.appendChild(heldCard ? heldCard.card : addCard());
            putAddCardBack(heldCard);
        }
        LIST_KEYS.forEach(function (key) {
            var node = sectionNode(key);
            if (node) host.appendChild(node);
        });
        hydrateOwnerShots(host);
        var summary = document.getElementById('pf-share-summary');
        if (summary) summary.textContent = shareSummary();
        if (state.mode === 'owner') {
            host.appendChild(h('p', 'pf-foot-note',
                'Links you send carry a copy of this page. Editing it later does not change a link that has already been sent.'));
        }
        /* The counts are drawn from the same record this function has just redrawn, so a row added
           or removed moves its figure in the same paint. Without this the row appeared in the list
           and the number above it kept the value it had on load until the page was reloaded. */
        renderFigures();
    }

    /* ── the owner's side: send, photo, add ─────────────────────────────────── */

    function encodeImage(img, maxDim, quality) {
        return window.HYT_PHOTO.encodeImage(img, maxDim, quality);
    }

    /* An image, decoded, and a canvas encode: both come from js/photo-prepare.js, the one copy the
       wizard uses too. This file had its own, and a third was about to be written for the wizard's
       photo - three step-downs is three places for the account's budget to drift. */
    function loadImage(src, cors) {
        return window.HYT_PHOTO.loadImage(src, cors);
    }

    /* One decode, two sizes: the account keeps a 160px copy inside the budget Settings already
       uses, and the link takes a 96px copy that fits in a URL. This is the same step-down idea as
       js/workspace-dock.js compressAvatarFile, done here because that file is the workspace shell
       (it draws a rail and a bar this page does not have) and because a link needs the second size. */
    function preparePhoto(file) {
        return window.HYT_PHOTO.prepare(file);
    }

    /* The copy of the photo a link can carry.
     *
     * Whatever the account stores - a pasted https link or an uploaded data image - the link gets
     * a 96px thumbnail, never the original: the codec's budget for a photo is 6,000 characters and
     * a 300 KB photo behind a URL is not a photo the payload can hold. The thumbnail is made on the
     * click (this runs from payloadForShare, not on load), so a profile page that is only being
     * read never pays for a canvas draw and a re-encode.
     *
     * Two ways this can still end in the URL itself, and both are honest: an image the browser
     * cannot read (a dead link), or one served without CORS - the canvas is tainted, toDataURL
     * throws, and a link to the picture is better than a profile with no face. The share card's
     * sentence about the photo follows what actually came back. */
    var THUMB_STEPS = [[THUMB_MAX, 0.7], [THUMB_MAX, 0.55], [80, 0.55], [64, 0.5]];
    var PHOTO_IN_LINK_MAX = 5800;

    function photoForLink(photo) {
        if (!photo) return Promise.resolve('');
        /* A photo the server keeps is addressed by a path; the browser needs the address to load it
           from, which is the same path made absolute against the API base. */
        var src = SHARE.mediaSrc(photo) || photo;
        return loadImage(src, true).then(function (img) {
            var smallest = '';
            for (var i = 0; i < THUMB_STEPS.length; i++) {
                var step = THUMB_STEPS[i];
                smallest = encodeImage(img, step[0], step[1]);
                if (smallest.length <= PHOTO_IN_LINK_MAX) return smallest;
            }
            /* Even the smallest step is over the budget: a link to the picture beats a broken
               payload, and the codec will refuse the payload if it still does not fit. Only an
               https link travels as itself; a stored photo has no address a stranger's browser can
               reach, so a link that carries the picture is the only honest answer. */
            return /^https:\/\//i.test(src) ? src : smallest;
        }).catch(function () {
            return /^https:\/\//i.test(src) ? src : '';
        });
    }

    function copyText(text) {
        if (window.navigator && window.navigator.clipboard && window.navigator.clipboard.writeText) {
            return window.navigator.clipboard.writeText(text).then(function () { return true; }).catch(function () { return false; });
        }
        return Promise.resolve(false);
    }

    /* A copy press answers on the button itself. The words become a tick for a moment and come back,
       so the person who pressed it sees the press land without reading the sentence underneath.

       The button keeps the width it had while it says the other thing: the tick is narrower than
       "Copy link", and a row that shrinks under the pointer moves the Open it button beside it.

       The tick is a picture and the words under it are the announcement - the status line the card
       already carries says what happened in a sentence, which is what a reader who is not looking at
       the button needs. */
    var COPY_TICK_MS = 1600;
    function markCopied(btn, label) {
        if (!btn) return;
        if (btn.dataset.copyTimer) window.clearTimeout(Number(btn.dataset.copyTimer));
        if (!btn.dataset.copyWidth) btn.dataset.copyWidth = String(btn.offsetWidth);
        btn.style.minWidth = btn.dataset.copyWidth + 'px';
        btn.classList.add('is-copied');
        btn.innerHTML = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor"'
            + ' stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'
            + '<path d="M20 6 9 17l-5-5"/></svg><span>Copied</span>';
        btn.dataset.copyTimer = String(window.setTimeout(function () {
            btn.classList.remove('is-copied');
            btn.textContent = label;
            btn.style.minWidth = '';
            btn.dataset.copyTimer = '';
        }, COPY_TICK_MS));
    }

    function shareCard() {
        var card = h('section', 'sys-card pf-side-card');
        card.appendChild(h('h2', 'sys-card__title', 'Send this profile'));
        /* Two columns, like the card above: what sending it means on the left, the two buttons and
           what the link will carry on the right. At a third of the page the buttons were crowded and
           the sentence about the link ran straight into the line about what it carries. */
        var split = h('div', 'pf-card-split');
        var explain = h('div', 'pf-card-explain');
        var controls = h('div', 'pf-card-controls');
        explain.appendChild(h('p', 'pf-side-body',
            'The link carries this profile inside it, so it opens on a phone or a laptop that has never '
            + 'seen this site. Anyone you send it to can read it, and a link you have already sent keeps '
            + 'the copy it was made from.'));
        split.appendChild(explain);
        split.appendChild(controls);
        card.appendChild(split);

        var actions = h('div', 'pf-side-actions');
        var copy = h('button', 'sys-btn sys-btn--primary', 'Copy link');
        copy.type = 'button';
        copy.id = 'pf-copy-link';
        var open = h('button', 'sys-btn sys-btn--secondary', 'Open it');
        open.type = 'button';
        open.id = 'pf-open-link';
        actions.appendChild(copy);
        actions.appendChild(open);
        controls.appendChild(actions);

        /* What the link will carry, counted from what is on the page: the honest answer to
           "what am I sending", and it is why this card is never an empty promise. It has its own
           line under the buttons now, so it is a fact about the link rather than the end of the
           sentence about it. */
        var summary = h('p', 'pf-note pf-carries-line', shareSummary());
        summary.id = 'pf-share-summary';
        controls.appendChild(summary);

        /* Whether the photo travels is a fact about the packed link, not about this page, so it is
           asked of the packer rather than guessed from the row counts: the photo is what the packer
           drops first when a profile is over the link's budget. Said here, before the student sends
           anything, so a link that shows initials is never a surprise discovered by the person who
           received it - the status line under the buttons says the same thing only after a click. */
        if (state.model && state.model.photo) {
            payloadForShare().then(function (built) {
                if (!built || !built.dropped || built.dropped.indexOf('photo') < 0) return;
                var line = document.getElementById('pf-share-summary');
                if (!line) return;
                line.textContent = line.textContent + ' Your photo does not fit in a link, so a link shows your initials.';
            }).catch(function () { /* the packer answers the click as well; nothing to add here */ });
        }

        var status = h('p', 'pf-status', '');
        status.id = 'pf-share-status';
        status.setAttribute('role', 'status');
        controls.appendChild(status);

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
        controls.appendChild(fallback);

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

        /* The two ways to set a photo sit side by side across the card: a link to an image, or a file
           from this device. Stacked in one narrow column they left half the card holding nothing. */
        var methods = h('div', 'pf-photo-methods');
        var linkMethod = h('div', 'pf-photo-method');
        var fileMethod = h('div', 'pf-photo-method');
        methods.appendChild(linkMethod);
        methods.appendChild(fileMethod);
        card.appendChild(methods);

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
        linkMethod.appendChild(form);

        var uploadField = h('div', 'sys-field pf-upload-field');
        var uploadLabel = h('label', 'sys-label', 'Upload a file');
        uploadLabel.setAttribute('for', 'pf-photo-file');
        uploadField.appendChild(uploadLabel);
        var file = document.createElement('input');
        file.type = 'file';
        file.id = 'pf-photo-file';
        file.accept = 'image/png,image/jpeg,image/webp';
        uploadField.appendChild(file);
        uploadField.appendChild(h('p', 'pf-note', 'Up to 2 MB. The file is shrunk in this browser and saved with your account; the link carries a 96px copy of it.'));
        fileMethod.appendChild(uploadField);

        var status = h('p', 'pf-status', '');
        status.id = 'pf-photo-status';
        status.setAttribute('role', 'status');
        card.appendChild(status);

        if (state.model.photo) {
            var remove = h('button', 'sys-btn sys-btn--ghost sys-btn--sm', 'Remove photo');
            remove.type = 'button';
            var removeRow = h('div', 'pf-side-actions');
            removeRow.appendChild(remove);
            remove.addEventListener('click', function () { applyPhoto('', 'Photo removed.'); });
            card.appendChild(removeRow);
        }

        form.addEventListener('submit', function (event) {
            event.preventDefault();
            var value = String(input.value || '').trim();
            var safe = SHARE.safeImage(value);
            if (!safe || !/^https:\/\//i.test(safe)) {
                setStatus('pf-photo-status', 'A photo link has to start with https://.');
                return;
            }
            /* "and point at an image" was a promise this form did not keep: the codec only checks
               that a string is shaped like an https address, so a link to a web page was accepted,
               saved, and then drew a broken image in the circle. The address is fetched here, once,
               on the press - the same thing the browser will do when it draws it - and only an
               address that decodes is saved. */
            setStatus('pf-photo-status', 'Checking that address…');
            /* A plain preload - onload/onerror on an Image(), no crossOrigin and no fetch. That is
               the check that matches what the browser will do when it draws the photo: it works for
               any host, including the many that send no CORS headers. Asking for the anonymous
               cross-origin mode here would fail on those hosts and refuse a photo that is fine. */
            loadImage(safe).then(function () {
                applyPhoto(safe, 'Saved. Your profile uses it now.');
            }).catch(function () {
                setStatus('pf-photo-status', 'That address did not load as an image. A link to a page will not work here; use a direct link to a picture.');
            });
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
            state.model = modelFromAccount(state.user, state.record);
            /* The whole page, not one card: the photo is drawn in the identity card and named in the
               figures line, and this used to call a renderSide function that has never existed in
               this file - so a saved photo threw a ReferenceError, the status line printed it, and
               nothing repainted. Everything is repainted instead, from the account the save
               answered with. */
            render();
            setStatus('pf-photo-status', message);
        }).catch(function (err) {
            setStatus('pf-photo-status', String((err && err.message) || 'The photo was not saved.'));
        });
    }

    function addCard() {
        var card = h('section', 'sys-card pf-side-card');
        card.appendChild(h('h2', 'sys-card__title', 'Add to your profile'));
        var help = h('p', 'pf-side-body', 'A title is required; the year and the link are yours to leave out.');
        help.id = 'pf-add-help';
        card.appendChild(help);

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
            /* The line above the form said "a title is required; the year and the link are yours to
               leave out" for every kind - and for a link row the address is required, which the
               form refuses without. The sentence now says what the form will do for the kind the
               select is on. */
            var help = document.getElementById('pf-add-help');
            if (help) {
                help.textContent = select.value === 'links'
                    ? 'An address is required for a link row; the name is yours to leave out.'
                    : 'A title is required; the year and the link are yours to leave out.';
            }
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

    function bearer() {
        try {
            return window.sessionStorage.getItem('hyt_token') || window.localStorage.getItem('hyt_token') || '';
        } catch (err) { return ''; }
    }

    /* One account row, as the page draws it. The evidence fields travel with the row because the
       row is where they are read: an achievement without them is a claim the page cannot label. */
    function accountItem(row) {
        if (!row || !row.id) throw new Error('The account did not return a saved item.');
        return {
            accountId: row.id,
            title: row.title,
            from: row.issuer,
            year: row.finished,
            hours: row.hours === null || row.hours === undefined ? null : Number(row.hours),
            evidence: row.evidence_type || 'none',
            /* Whether this row is on the public profile. A row with no profile_kind is on the
               student's record but not on the page a visitor opens; the owner sees it here and
               the row says so, instead of the page hiding it while /badges counts it. */
            published: Boolean(row.profile_kind),
            fileName: row.file && row.file.name ? String(row.file.name) : '',
            /* The file itself: the account keeps an image at a URL of its own (backend/lib/media.js)
               and an older row still carries its bytes, so both are read here. Without this the row
               said "certificate on file" and then had nothing a reader could press. */
            /* The public address of the picture, which answers only while the row is on the
               public profile - and the account's own read of the same bytes, which answers for the
               owner whatever the row's publication state. The owner's page draws from the second
               (an <img> cannot send the session, so the bytes are fetched and drawn as a blob); a
               visitor's page draws from the first. */
            fileUrl: row.file && row.file.url ? String(row.file.url) : '',
            ownerFileUrl: row.file && row.file.kept ? '/api/v1/achievements/' + encodeURIComponent(row.id) + '/file' : '',
            fileType: row.file && row.file.type ? String(row.file.type) : '',
            url: SHARE.safeUrl(row.evidence_url)
        };
    }

    function redrawOwnerItems() {
        state.model = modelFromAccount(state.user, state.record);
        renderMain();
        renderFigures();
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
        /* The old line told the reader to clear the title to add a new row instead. Clearing it did
           not leave the edit: the next press still saved over the same row and was refused for a
           missing title. The sentence now says only what the form does. */
        setStatus('pf-add-status', 'Editing this row. Save changes to replace it, or press Remove on the row and add a new one.');
        form.scrollIntoView({ block: 'center' });
        if (title) title.focus();
    }

    function profileItemsCall(method, suffix, body) {
        return accountCall('/achievements' + suffix, method, body);
    }

    /* The rows the profile shows: the ones the student put on their public profile. A row with no
       profile_kind is on their own record but not on this page, which is the boundary the API's
       ?profile=1 keeps, and this page is the public view of that record. */
    /* The owner's read is the account's whole record - the same rows GET /achievements answers and
       the same rows /badges counts - so the figure on this page cannot say "nothing finished" while
       the badges panel beside it says one thing was. It used to ask for ?profile=1, which is the
       visitor's slice: a row stored without a profile_kind (the achievements card's older shape, a
       seeded row) is on the record and counted by /badges, and the profile hid it. The row is drawn
       here and marked as not on the public profile, and payloadForShare sends only the published
       ones, so the boundary a link keeps is exactly what it was. */
    function loadAccountItems() {
        return profileItemsCall('GET', '').then(function (body) {
            if (!Array.isArray(body.achievements)) throw new Error('The account did not return a list.');
            var items = { achievements: [], certificates: [] };
            body.achievements.forEach(function (row) {
                var item = accountItem(row);
                /* No profile_kind is the achievements card's own default kind, not a fourth thing. */
                if (row.profile_kind === 'certificate') items.certificates.push(item);
                else items.achievements.push(item);
            });
            state.accountItems = items;
            state.reads.items = { count: body.achievements.length };
            redrawOwnerItems();
        });
    }

    /* The other two figures, each read on its own so a slow one cannot hold the others back: the
       roadmap the track block and the roadmap figure count from, and the saved summary the account
       note counts from. A read that fails leaves its own figure a dash and says nothing about the
       rest of the page. */
    function loadAccountReads() {
        var reads = [
            accountCall('/roadmaps', 'GET').then(function (body) {
                state.reads.roadmaps = body && typeof body === 'object' ? body : null;
                redrawOwnerItems();
            }).catch(function () { /* its own figure stays a dash */ }),
            accountCall('/saves/summary', 'GET').then(function (body) {
                state.reads.saves = body && typeof body === 'object' ? body : null;
                redrawOwnerItems();
            }).catch(function () { /* its own note says nothing */ }),
            /* The CV on the account. Its skills and the track they point at are the page's answer
               when the wizard was never answered: an account whose only answer about itself is a CV
               used to draw a profile with no track and no skills at all. */
            accountCall('/auth/cv', 'GET').then(function (body) {
                state.reads.cv = body && body.cv ? body.cv : null;
                redrawOwnerItems();
            }).catch(function () { /* the wizard's answers, if any, still draw */ }),
            /* The skills the roadmap has awarded this account. Its own read, so a slow or missing
               answer leaves the block with its empty sentence rather than holding up the page. */
            accountCall('/roadmap/skills', 'GET').then(function (body) {
                state.reads.skills = Array.isArray(body && body.skills) ? body.skills : [];
                redrawOwnerItems();
            }).catch(function () { state.reads.skills = []; redrawOwnerItems(); })
        ];
        return Promise.all(reads);
    }

    /* The account, from the account.
     *
     * The owner's card used to be drawn entirely from the session object this browser cached at
     * sign-in, so a photo, a name or a line about yourself that changed anywhere else never reached
     * this page: it said "No photo on your account yet" on an account that has one, which is the
     * kind of sentence that makes a page look broken to the person who owns it. One read of
     * /auth/me fills the three fields the card prints - name, photo, bio - and the answer is kept
     * as the session so the bar's own chip agrees with the card under it. A read that fails leaves
     * the cached copy alone: a page that cannot reach the server still draws the profile it was
     * given rather than an empty one. */
    function refreshAccount() {
        return accountCall('/auth/me', 'GET').then(function (body) {
            var user = body && body.user;
            if (!user || !user.name) return null;
            state.user = user;
            try {
                if (window.HYT_API && typeof window.HYT_API.setSessionUser === 'function') window.HYT_API.setSessionUser(user);
            } catch (err) { /* the card is the point; the stored copy is a convenience */ }
            if (state.mode === 'owner') {
                state.model = modelFromAccount(user, state.record);
                paintBarAccount();
                render();
            }
            return user;
        }).catch(function () { return null; });
    }

    function publishCall(method, body) {
        return accountCall('/profile/publish', method, body);
    }

    function accountCall(path, method, body) {
        var headers = { Accept: 'application/json' };
        var token = bearer();
        if (token) headers.Authorization = 'Bearer ' + token;
        if (body) headers['Content-Type'] = 'application/json';
        return window.fetch(HYT_CORE.apiBase() + path, {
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
    function publishedOnly(rows) {
        return (rows || []).filter(function (row) { return row && row.published !== false; });
    }

    function withFileAddress(row) {
        var out = {};
        Object.keys(row || {}).forEach(function (k) { out[k] = row[k]; });
        /* A picture or a document: a certificate is as often a PDF as a photograph, and a reader of
           the link is owed the same thing either way. The type travels with the address so the page
           knows whether it can draw it or only offer it. */
        if (row && row.fileUrl) {
            out.file = row.fileUrl;
            if (row.fileType) out.fileType = row.fileType;
        }
        return out;
    }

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
                skills: model.skills,
                steps: model.steps,
                done: model.done,
                /* A link carries what the student put on their public profile, not the rows their
                   record holds privately. */
                /* Each row carries the address of its picture, so the page a stranger opens draws
                   it. Only a row that is on the public profile is in this list at all, and the
                   address answers only while the row stays published. */
                achievements: publishedOnly(model.achievements).map(withFileAddress),
                certificates: publishedOnly(model.certificates).map(withFileAddress),
                courses: model.courses,
                links: model.links,
                photo: photo
            });
        });
    }

    function linkCard() {
        var card = h('section', 'sys-card pf-side-card');
        card.appendChild(h('h2', 'sys-card__title', 'A link that works anywhere'));

        /* The card is the page's width now, and it is read in two columns: what the link is on the
           left, the link itself and the two things you can do to it on the right. In one narrow
           column the address ran into the paragraph above it and the live line under it read as the
           last line of the link. */
        var split = h('div', 'pf-card-split');
        var explain = h('div', 'pf-card-explain');
        var controls = h('div', 'pf-card-controls');
        split.appendChild(explain);
        split.appendChild(controls);
        card.appendChild(split);

        if (!serverOn()) {
            explain.appendChild(h('p', 'pf-side-body',
                /* What the reader can do, not how the site is built: a public profile page does not
                   tell its visitor that it is a demo, and "the app running on a server" is a fact
                   about us that changes nothing they can act on. */
                'A short link that opens from any device is not available here. Use Copy link above '
                + 'instead: the link it makes carries the profile inside itself, so it still opens on '
                + 'a phone or a laptop that has never seen this site.'));
            return card;
        }

        explain.appendChild(h('p', 'pf-side-body',
            'This makes a short link that the server answers, so it opens on any device and you can '
            /* 23 December: the enumeration that stood here - name, photo, track, achievements,
               certificates, courses, links - listed what the page above it already shows, which is
               the padding the owner objected to on the catalogue. What a reader cannot see for
               themselves is what the link leaves out, and that stays. */
            + 'take it down here. Not your email, not your phone, not your saved items, and nothing '
            + 'you have not put on this page.'));

        /* A paragraph, not an input: an input scrolls a long URL out of sight, and a link a student
           cannot read is a link they cannot check before they send it. This one wraps, and Copy is
           what puts it on the clipboard. */
        var field = h('p', 'pf-short-link');
        field.id = 'pf-short-link';
        field.hidden = true;
        field.setAttribute('aria-label', 'Your short profile link');
        controls.appendChild(field);

        var actions = h('div', 'pf-side-actions');
        var make = h('button', 'sys-btn sys-btn--primary', 'Create the link');
        make.type = 'button';
        make.id = 'pf-publish-link';
        var stop = h('button', 'sys-btn sys-btn--secondary', 'Take it down');
        stop.type = 'button';
        stop.id = 'pf-unpublish-link';
        stop.hidden = true;
        /* Copy sits with the link it copies, and only while there is a link: the three controls a
           published link has are copy it, open it, take it down, in that order. */
        var copyShort = h('button', 'sys-btn sys-btn--secondary', 'Copy link');
        copyShort.type = 'button';
        copyShort.id = 'pf-copy-short';
        copyShort.hidden = true;
        copyShort.addEventListener('click', function () {
            var url = field.textContent || '';
            if (!url) return;
            /* The sentence follows the answer, the same way the publish path's does: a browser that
               refused the clipboard gets told to select the link instead of being told it is copied. */
            copyText(url).then(function (copied) {
                if (copied) {
                    markCopied(copyShort, 'Copy link');
                    setStatus('pf-publish-status', 'Copied. Paste it wherever you want to send it.');
                } else {
                    setStatus('pf-publish-status', 'This browser would not copy it for you. Select the link above and copy it.');
                }
            });
        });
        var openShort = h('button', 'sys-btn sys-btn--secondary', 'Open it');
        openShort.type = 'button';
        openShort.id = 'pf-open-short';
        openShort.hidden = true;
        openShort.addEventListener('click', function () {
            var url = field.textContent || '';
            if (!url) return;
            window.open(url, '_blank', 'noopener');
        });
        actions.appendChild(make);
        actions.appendChild(copyShort);
        actions.appendChild(openShort);
        actions.appendChild(stop);
        controls.appendChild(actions);

        var status = h('p', 'pf-status', '');
        status.id = 'pf-publish-status';
        status.setAttribute('role', 'status');
        controls.appendChild(status);

        function showLink(id, publishedAt) {
            field.textContent = shortLinkFor(id);
            field.hidden = false;
            stop.hidden = false;
            if (copyShort) copyShort.hidden = false;
            if (openShort) openShort.hidden = false;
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
            if (copyShort) copyShort.hidden = true;
            if (openShort) openShort.hidden = true;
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
                    /* copyText answers whether the browser took it, and the status line used to ignore
                       that answer: on a browser with no clipboard API the page said the link was on a
                       clipboard it never reached. The sentence now follows the answer. */
                    return copyText(shortLinkFor(out.id)).then(function (copied) {
                        if (copied) markCopied(copyShort, 'Copy link');
                        setStatus('pf-publish-status',
                            (copied
                                ? 'Published. The link is in the box and on your clipboard. '
                                : 'Published. The link is in the box; this browser would not copy it for you. ')
                            + 'Anyone who opens it reads this profile; it is not listed anywhere and it does not come up in a search.');
                    });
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
                    'Taken down. That link no longer opens for anyone, and it now shows the same page a '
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

    /* The row under the figures: the three things a student does to a profile they already have.
       The add form used to be the fourth card in this column, and it is what made the column 642px
       longer than the record beside it. It now sits at the top of the record, full width. */
    function renderControls() {
        var host = document.getElementById('pf-controls');
        host.textContent = '';
        if (state.mode !== 'owner') return;
        host.appendChild(linkCard());
        host.appendChild(shareCard());
        host.appendChild(photoCard());
    }

    function render() {
        renderHead();
        renderMain();
        renderFigures();
        renderControls();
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
        return window.fetch(HYT_CORE.apiBase() + '/profiles/' + encodeURIComponent(id), { headers: { Accept: 'application/json' } })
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

    /* The bar's chip belongs to the account, not to the page: a signed-in student reads their own
       name and photo in the same chip the workspace pages draw, and a visitor reads "Sign in". The
       builder draws it before this module runs; this fills it with the person it found. */
    function paintBarAccount() {
        if (!window.HYT_TOPBAR || typeof window.HYT_TOPBAR.updateAccount !== 'function') return;
        var user = state.user;
        if (!user) { window.HYT_TOPBAR.updateAccount({ signedOut: true }); return; }
        var name = String(user.name || user.fullName || '').trim();
        window.HYT_TOPBAR.updateAccount({
            user: user,
            name: name || 'Account',
            initial: String(name || user.email || 'A').charAt(0).toUpperCase(),
            href: 'student.html'
        });
    }

    function boot() {
        var payload = SHARE.read(window.location.href);
        state.user = readSession();
        paintBarAccount();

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
                refreshAccount();
                /* The button is resolved when it is used, never captured first: the page repaints
                   around the answers above, and a captured node is a detached one by the time the
                   answer lands - so the enable was written to a button nobody could press and the
                   one on screen stayed as it was. */
                setAddSubmitDisabled(true);
                loadAccountItems().catch(function () {
                    setStatus('pf-add-status', 'Your account items could not be loaded. Refresh before adding another.');
                    return false;
                }).then(function (ok) { if (ok !== false) setAddSubmitDisabled(false); });
                loadAccountReads();
            }
            return;
        }

        state.mode = 'none';
        render();
    }

    /* A link is read once, when the page boots, and a page that is already open keeps whatever it
       drew. A reader who pastes a second shared link into the same tab - or the tab they copied the
       first one from - therefore saw the first person's profile under the second person's address,
       and a broken link pasted into that tab left the previous person on screen with no word that
       the new link had failed. The fragment is re-read whenever it changes.

       A fragment that carries no payload cannot be turned back into the owner's own view in place,
       so that one case reloads: a page that quietly kept showing a stranger while its address said
       otherwise is the fault this listener exists to stop. */
    window.addEventListener('hashchange', function () {
        var next = SHARE.read(window.location.href);
        if (!next) { window.location.reload(); return; }
        var decoded = SHARE.decode(next);
        if (!decoded.ok) {
            state.model = null;
            state.mode = 'broken';
            state.reason = decoded.reason;
            render();
            return;
        }
        state.model = decoded.profile;
        var mine = state.user && String(state.user.id || state.user.email || '') === String(decoded.profile.id || '');
        state.mode = mine ? 'self' : 'visitor';
        render();
    });

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
    else boot();
})(window, document);
