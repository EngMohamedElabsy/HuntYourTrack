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

    function place() {
        if (!noteEl || !noteAnchor || !noteAnchor.isConnected) return;
        var a = noteAnchor.getBoundingClientRect();
        var box = noteEl.getBoundingClientRect();
        var margin = 12, gap = 8;
        var vw = window.innerWidth, vh = Math.min(window.innerHeight, dockTop());
        var left = Math.min(Math.max(margin, a.left + a.width / 2 - box.width / 2), vw - box.width - margin);
        var top = a.bottom + gap;
        if (top + box.height > vh - gap) top = a.top - box.height - gap;
        if (top < margin) top = Math.max(margin, vh - box.height - gap);
        noteEl.style.left = Math.round(left) + 'px';
        noteEl.style.top = Math.round(top) + 'px';
    }

    function clearNotes() {
        if (noteEl && noteEl.parentNode) noteEl.parentNode.removeChild(noteEl);
        noteEl = null; noteAnchor = null;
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
    window.addEventListener('hyt:saveLocal', function (ev) {
        var detail = (ev && ev.detail) || {};
        say(anchorFor(detail), detail.added === false
            ? 'Removed from the saved list in this browser.'
            : 'Saved in this browser only. Sign in to keep it in your account.', 'ok');
    });

    window.addEventListener('hyt:serverSaveOk', function (ev) {
        var detail = (ev && ev.detail) || {};
        say(anchorFor(detail), detail.added === false ? 'Removed from your saved list.' : 'Saved to your account.', 'ok');
    });

    window.HYT_SAVE_NOTICE = { say: say, anchor: anchorFor, clear: clearNotes, text: refusalText };
})(window, document);
