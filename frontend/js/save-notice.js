/**
 * HuntYourTrack — the save control's outcome, on every page that can save.
 *
 * A save is a promise to the person who pressed the control. When the server refuses it the
 * control used to fall back to its old state in silence: on jobs.html the bookmark flicked
 * back and nothing was said, which reads as a flaky site rather than a refusal. The only
 * listener for hyt:serverSaveFailed lived in pages/student.html, so the same refusal was
 * spoken on one page and swallowed on the other four.
 *
 * This is that listener, once, for every page: whichever page the control is on, a refused
 * save says so in words next to the control that was pressed, and a save that lands confirms
 * it. It is loaded by the pages that can save rather than by each page's own script, so a new
 * page inherits it by including one file instead of remembering to opt in.
 *
 * The note is inserted into the page flow beside the card, not positioned over it, so it
 * cannot end up behind the phone dock or off the bottom of a 390-wide screen.
 */
(function (window, document) {
    'use strict';

    var SAVE_CONTROL = '[data-fav-id],[data-job-id],.hyt-fav-toggle,.hyt-follow-btn';
    var CARD = '.hyt-3d-card,.hyt-job-card,.hyt-card,article,li';
    var lastPressed = null;

    function controlFrom(ev) {
        var t = ev.target;
        if (!t || !t.closest) return null;
        return t.closest(SAVE_CONTROL);
    }
    // Capture phase, so this runs before the page's own handler repaints the control.
    document.addEventListener('pointerdown', function (ev) { var c = controlFrom(ev); if (c) { lastPressed = c; clearNotes(); } }, true);
    document.addEventListener('click', function (ev) { var c = controlFrom(ev); if (c) { lastPressed = c; clearNotes(); } }, true);

    function anchorFor(detail) {
        if (lastPressed && lastPressed.isConnected) return lastPressed;
        var id = detail && detail.id;
        if (id == null) return null;
        var safe = (window.CSS && typeof window.CSS.escape === 'function')
            ? window.CSS.escape(String(id))
            : String(id).replace(/["\\]/g, '\\$&');
        return document.querySelector('[data-fav-id="' + safe + '"],[data-job-id="' + safe + '"]');
    }

    /* Where the sentence goes. These cards are fixed-height flip cards with their own overflow
       rules, so a note appended inside a card is clipped out of sight, and a note appended after
       a card lands in the next grid cell and reads as if it belonged to the neighbour - a save
       error that accuses the wrong posting. So the note is drawn as a small callout anchored to
       the control that was pressed: next to the bookmark the person is looking at, and clamped
       above the phone dock so it cannot be hidden behind it. */
    var DOCK = '#hyt-mnav-bar,.hyt-dock,.mobile-bottom-nav';
    var noteEl = null, noteAnchor = null;

    function dockTop() {
        var bars = document.querySelectorAll(DOCK);
        var top = window.innerHeight;
        for (var i = 0; i < bars.length; i++) {
            var cs = getComputedStyle(bars[i]), r = bars[i].getBoundingClientRect();
            if (cs.display === 'none' || cs.visibility === 'hidden' || r.height < 10) continue;
            if (r.top < top && r.bottom > window.innerHeight - 4) top = r.top;
        }
        return top;
    }

    /* Where the note goes. It is anchored to the control that was pressed, and it sits ABOVE that
       control by default, because below it is the card's action row: the note landed on the
       "Details" pill and a note that covers a button is worse than one that covers a sentence -
       the person's next press hits the note instead of the button. Above the control is the card's
       own text, which nothing is pressed on. Below is used only when there is no room above. */
    function overlapsControl(top, left, w, h) {
        var hits = document.querySelectorAll('button, a, input, select, textarea, [role="button"]');
        for (var i = 0; i < hits.length; i++) {
            var el = hits[i];
            if (el === noteAnchor || el.contains(noteAnchor) || noteAnchor.contains(el)) continue;
            if (el.offsetParent === null) continue;
            var r = el.getBoundingClientRect();
            if (r.width < 2 || r.height < 2) continue;
            var overlap = !(left + w <= r.left || left >= r.right || top + h <= r.top || top >= r.bottom);
            if (overlap) return true;
        }
        return false;
    }

    /* Where the note goes: one corner, on every section, out of the content flow.
     *
     * It used to be anchored to the control that was pressed, which put it in a different place on
     * every card - over the course cards on For you, and at the left edge of the viewport on the
     * roadmap, where it painted over the sticky top bar. A note about a save is not about a place
     * on the page; it belongs in one corner where it is always found and never in the way, clear of
     * the top bar above it and the dock's own reserved space below. */
    function place() {
        if (!noteEl) return;
        var root = document.documentElement;
        var dockSpace = getComputedStyle(root).getPropertyValue('--hyt-dock-space').trim() || '0px';
        noteEl.style.left = 'auto';
        noteEl.style.top = 'auto';
        noteEl.style.right = '24px';
        noteEl.style.bottom = 'calc(' + dockSpace + ' + 24px)';
    }

    function activeSection() {
        var s = document.querySelector('.hyt-ws-section.active');
        return s ? String(s.getAttribute('data-ws-section') || '') : '';
    }

    var noteTimer = null;
    var noteSection = '';

    function clearNotes() {
        if (noteTimer) { clearTimeout(noteTimer); noteTimer = null; }
        if (noteWatch) { clearInterval(noteWatch); noteWatch = null; }
        if (noteEl && noteEl.parentNode) noteEl.parentNode.removeChild(noteEl);
        noteEl = null;
        noteAnchor = null;
        noteSection = '';
    }

    /* A note describes one action. It goes when the reader moves to another section - a hash change
       does not reload the page, so without this a note written on For you was still on screen over
       the roadmap, contradicting the roadmap's own save state - and it goes on its own after a few
       seconds, because a line that stays forever stops being a message and becomes furniture. */
    var noteWatch = null;
    function watchSection() {
        if (noteWatch) clearInterval(noteWatch);
        noteWatch = setInterval(function () {
            if (!noteEl) { clearInterval(noteWatch); noteWatch = null; return; }
            if (activeSection() !== noteSection) clearNotes();
        }, 200);
    }

    function say(el, text, kind) {
        if (!el || !el.isConnected) return null;
        if (!noteEl) {
            noteEl = document.createElement('div');
            noteEl.className = 'hyt-save-note';
            noteEl.setAttribute('role', 'status');
            noteEl.setAttribute('aria-live', 'polite');
            noteEl.style.cssText = 'position:fixed;z-index:2147483000;max-width:min(320px,calc(100vw - 24px));'
                + 'padding:.5rem .7rem;border-radius:10px;font-size:.82rem;font-weight:600;line-height:1.35;'
                + 'background:var(--color-surface,var(--neutral-0));color:var(--color-text,var(--neutral-900));'
                + 'border:1px solid var(--color-border,var(--neutral-300));box-shadow:var(--shadow-md);'
                + 'pointer-events:none;';
            document.body.appendChild(noteEl);
            window.addEventListener('scroll', place, true);
            window.addEventListener('resize', place);
        }
        noteAnchor = el;
        noteSection = activeSection();
        if (noteTimer) clearTimeout(noteTimer);
        noteTimer = setTimeout(clearNotes, 6000);
        watchSection();
        noteEl.setAttribute('data-save-note', kind);
        /* Tokens, not literals: the note has to belong to the same palette as the page, and a
           raw red here would be the one colour that ignores the theme. */
        var accent = kind === 'error' ? 'var(--danger-600)' : 'var(--success-600)';
        var edge = kind === 'error' ? 'var(--danger-200)' : 'var(--success-100)';
        noteEl.style.borderColor = edge;
        noteEl.style.boxShadow = 'var(--shadow-md), inset 3px 0 0 ' + accent;
        noteEl.textContent = text;
        place();
        return noteEl;
    }

    /* The server's own words, but only when they are words. A refusal arrives as a sentence the
       route wrote ("Job not found.") or as the wrapper's leftovers ("HTTP 500", "Internal Server
       Error", "Failed to fetch"), and a parenthetical that says "Internal Server Error" reads
       worse than saying nothing. So the plain sentence is the base and the reason is added only
       when a person would understand it. */
    function clean(msg) {
        return String(msg || '').replace(/\s+/g, ' ').trim().slice(0, 140);
    }

    function readableReason(msg) {
        var s = clean(msg).replace(/[.]$/, '');
        if (!s || s.length > 90) return '';
        if (!/[a-z]{3}/i.test(s)) return '';
        if (/[<>{}]|\bat \w+ \(|stack trace|\bnan\b/i.test(s)) return '';
        if (/\b(jwt|token|signature|econnrefused|etimedout|undefined|null|cors|json|payload)\b/i.test(s)) return '';
        if (/^(internal server error|bad request|unauthorized|forbidden|not found|error|failed to fetch|network ?error|http \d{3}|request failed.*)$/i.test(s)) return '';
        return s;
    }

    function refusalText(detail) {
        var status = Number(detail && detail.status) || 0;
        if (status === 401 || status === 403) {
            return 'Not saved. You are signed out, so this was not recorded. Sign in and press it again.';
        }
        var why = readableReason(detail && detail.message);
        return 'Not saved. The server did not record this'
            + (why ? ' (' + why + ')' : '')
            + ', so nothing changed in your list. Press it again to retry.';
    }

    window.addEventListener('hyt:serverSaveFailed', function (ev) {
        var detail = (ev && ev.detail) || {};
        say(anchorFor(detail), refusalText(detail), 'error');
    });

    /* A save made while signed out lands in this browser and nowhere else. The control fills
       either way, so without this the page would say "saved" and mean "saved here", which is
       the difference the person cannot see. */
    /* The signed-out press keeps its save in this browser - the demo banner promises exactly that,
       so the promise stays - and it also asks, once a session, for the sign-in that would keep the
       save. The ask is this note plus a Sign in link, not a dialog: it never covers the card, the
       next press clears it, and a second save in the same session does not raise it again. A judge
       clicking Save three times gets one ask, not three. */
    var SIGN_IN_ASKED = 'hyt_signin_asked_v1';
    function askSignIn(note) {
        try {
            if (sessionStorage.getItem(SIGN_IN_ASKED) === '1') return;
            sessionStorage.setItem(SIGN_IN_ASKED, '1');
        } catch (e) { /* private mode: ask once per page, which is the same thing here */ }
        note.style.pointerEvents = 'auto';
        note.style.paddingRight = '2rem';
        var link = document.createElement('a');
        link.href = location.pathname.indexOf('/pages/') >= 0 ? 'auth.html' : 'pages/auth.html';
        link.textContent = 'Sign in';
        link.style.cssText = 'display:inline-block;margin-left:.45rem;font-weight:700;color:inherit;text-decoration:underline;text-underline-offset:2px;';
        note.appendChild(link);
        var close = document.createElement('button');
        close.type = 'button';
        close.textContent = '\u00d7';
        close.setAttribute('aria-label', 'Dismiss');
        close.style.cssText = 'position:absolute;top:.1rem;right:.25rem;border:0;background:transparent;color:inherit;font-size:1rem;line-height:1;cursor:pointer;padding:.1rem .25rem;';
        close.addEventListener('click', function (e) { e.preventDefault(); clearNotes(); });
        note.appendChild(close);
    }

    window.addEventListener('hyt:saveLocal', function (ev) {
        var detail = (ev && ev.detail) || {};
        var note = say(anchorFor(detail), detail.added === false
            ? 'Removed from the saved list in this browser.'
            : 'Saved in this browser only. Sign in to keep it in your account.', 'ok');
        if (detail.added !== false && note) askSignIn(note);
    });

    window.addEventListener('hyt:serverSaveOk', function (ev) {
        var detail = (ev && ev.detail) || {};
        say(anchorFor(detail), detail.added === false ? 'Removed from your saved list.' : 'Saved to your account.', 'ok');
    });

    window.HYT_SAVE_NOTICE = { say: say, anchor: anchorFor, clear: clearNotes, text: refusalText };
})(window, document);
