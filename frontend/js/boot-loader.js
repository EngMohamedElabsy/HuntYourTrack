/*
 * HuntYourTrack - boot loader.
 *
 * Loaded from <head> of every page, before the stylesheets, so two things happen before
 * the first paint: the saved theme is put on <html> (the same one key and the same
 * attribute the rest of the app uses, see 404.html), and the overlay is in the document
 * with the right surface color already resolved. No flash of the wrong theme, and no
 * second frame where the page is briefly naked.
 *
 * It never blocks anything and it never stays: the overlay goes when the document has
 * finished loading, and a hard cap takes it away even if the load event never arrives.
 * Everything is wrapped so a failure here leaves the page exactly as it was.
 */
(function (window, document) {
    'use strict';

    /* What the floor is for: the theme block runs before the first paint and the stylesheet
       lands just after it, so a load that is already cached would otherwise flash a bare
       overlay for a few milliseconds. 240ms covers that and nothing else - first contentful
       paint is ~280-320ms on the deployed link, so the veil is gone within a frame or two of
       the page being drawn. It used to be 500ms, and on top of that the exit waited for the
       arrow's 1.4s orbit to finish: that wait, not this floor, is what held the page for two
       seconds while the reader looked at a finished page through a white wash. */
    var MIN_VISIBLE_MS = 240;
    /* The entry. It is the last quarter of the same revolution, at the speed the lap was
       already traveling: the last 90deg of the same spiral, 200ms against the orbit's
       0.45deg/ms, radius closing to zero. No beat and no change of speed at the handover. */
    var SNAP_MS = 140;
    /* One revolution of the loop the arrow flies if the page outlasts the lap, so it keeps
       moving instead of standing still at the far side waiting for us. */
    var WAIT_TURN_MS = 800;
    var MAX_VISIBLE_MS = 8000;
    var FADE_MS = 160;

    /* Deterministic hold for recording, documented in the loader's report:
       ?bootloader=1 keeps the overlay up for 4s, ?bootloader=2500 for that many ms
       (clamped to 8000). It only lengthens the minimum visible time; the overlay still
       hands itself off, and the hard cap moves with it, so no value can strand it. */
    var HOLD_DEFAULT_MS = 4000;
    var HOLD_MAX_MS = 8000;

    function holdFromQuery() {
        var match = /[?&]bootloader=([^&#]*)/.exec(window.location.search || '');
        if (!match) return 0;
        var raw = match[1] || '';
        if (raw === '' || raw === '1' || raw === 'true') return HOLD_DEFAULT_MS;
        var ms = parseInt(raw, 10);
        if (!isFinite(ms) || ms <= 0) return 0;
        return Math.min(ms, HOLD_MAX_MS);
    }

    MIN_VISIBLE_MS = Math.max(MIN_VISIBLE_MS, holdFromQuery());

    var state = 'idle'; /* idle -> shown -> leaving -> gone */
    var overlay = null;
    var startedAt = 0;

    function now() {
        return window.performance && typeof window.performance.now === 'function'
            ? window.performance.now()
            : Date.now();
    }

    /* ---- theme before first paint ------------------------------------------------ */
    /* The saved theme is the one in the appearance store, and this reads it rather than the
       mirror. hyt_theme only holds whatever was resolved the last time some script applied it,
       so a reader on System (or on their own colour) had the previous answer painted here and
       the right one a moment later, when shared-shell.js finally ran: a light overlay over a
       dark page on every cold load where the OS had moved since the last apply, and on every
       page that never runs shared-shell at all.
       The resolution matches js/appearance-boot.js and shared-shell's applyAppearance, because
       three scripts writing three different answers to the same question is the bug, not the
       fix. The store is only read; the mirror is written, which is what appearance-boot.js
       already does on every apply, so i18n.js at DOMContentLoaded applies this same answer
       instead of the stale one it would otherwise have captured. */
    function isDarkHex(hex) {
        if (typeof hex !== 'string' || !/^#[0-9a-f]{6}$/i.test(hex)) return false;
        var ch = [1, 3, 5].map(function (i) {
            var v = parseInt(hex.substr(i, 2), 16) / 255;
            return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
        });
        var lum = 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
        return !(lum > 0.35);
    }

    function savedTheme() {
        var prefs = {};
        try { prefs = JSON.parse(window.localStorage.getItem('hyt_ui_prefs_v1') || '{}') || {}; }
        catch (e) { prefs = {}; }
        var theme = prefs.theme;
        if (theme === 'dark' || theme === 'light') return theme;
        if (theme === 'system') {
            try {
                return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
            } catch (e) { return 'light'; }
        }
        if (theme === 'custom') return isDarkHex(prefs.themeCustom) ? 'dark' : 'light';
        /* no store yet: the mirror is the only thing left to go on */
        try {
            var mirror = window.localStorage.getItem('hyt_theme');
            if (mirror === 'dark' || mirror === 'light') return mirror;
        } catch (e) {}
        /* Nothing stored at all: the product's default, which is NORTHWAVE and therefore dark. This
           was the fourth place a default lived and the one that kept the public pages light after
           appearance-boot and the shell had both been moved - measured on a fresh profile at 09:50,
           home/courses/internships/roadmap/auth read data-theme=light over a #080F1B page. */
        return 'dark';
    }

    /* The browser's own chrome (the address bar on a phone) is tinted by the theme-color meta.
       Two pages hardcoded a light #EEF2FF, so a reader on dark got a pale blue bar above a dark
       page, and every other page carried no meta at all and got the default light chrome. It is
       set from the same resolved answer as data-theme, read back off the surface token once the
       stylesheet can answer, so it follows the theme and any palette with it. */
    function syncThemeColor() {
        try {
            var root = document.documentElement;
            if (!root) return;
            var meta = document.querySelector('meta[name="theme-color"]');
            if (!meta) {
                meta = document.createElement('meta');
                meta.setAttribute('name', 'theme-color');
                (document.head || root).appendChild(meta);
            }
            var surface = '';
            try {
                surface = (window.getComputedStyle(root).getPropertyValue('--color-background') || '').trim();
            } catch (e) {}
            if (!surface || surface.indexOf('var(') === 0) {
                surface = root.getAttribute('data-theme') === 'dark' ? '#090d16' : '#f8fafc';
            }
            meta.setAttribute('content', surface);
        } catch (e) {}
    }

    try {
        var resolvedTheme = savedTheme();
        document.documentElement.setAttribute('data-theme', resolvedTheme);
        try { window.localStorage.setItem('hyt_theme', resolvedTheme); } catch (e) {}
        syncThemeColor();
        /* the token table lands with the stylesheets, so ask again once they are applied */
        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', syncThemeColor);
        }
        window.addEventListener('load', syncThemeColor);
    } catch (e) {
        /* storage blocked: the page keeps the theme the markup already carries */
    }

    /* ---- first load of the session, not every navigation ------------------------- */
    /* This build navigates with real page loads, so the overlay used to replay on every
       click and sit over a page the reader already knows. It belongs to a cold start of the
       tab: the first load in this session, and any deliberate reload. A plain navigation
       after that goes straight to the page. sessionStorage is per tab, so a new tab or a
       new window is cold again. */
    var SEEN_KEY = 'hyt_boot_seen';

    function isReload() {
        try {
            var entries = window.performance && window.performance.getEntriesByType
                ? window.performance.getEntriesByType('navigation')
                : null;
            var type = entries && entries.length ? entries[0].type : '';
            if (!type && window.performance && window.performance.navigation) {
                /* no Navigation Timing v2: type 1 is a reload, 0 is a navigation */
                type = window.performance.navigation.type === 1 ? 'reload' : 'navigate';
            }
            return type === 'reload';
        } catch (e) {
            return false;
        }
    }

    function claimFirstLoad() {
        try {
            var store = window.sessionStorage;
            if (!store) return true;
            if (store.getItem(SEEN_KEY) === '1') return false;
            store.setItem(SEEN_KEY, '1');
            return true;
        } catch (e) {
            /* storage blocked: one overlay per document, as before */
            return true;
        }
    }

    /* ---- the overlay ------------------------------------------------------------- */
    function markup() {
        return (
            '<div class="hyt-boot-stage">' +
            '<svg class="hyt-boot-mark" viewBox="0 0 120 120" aria-hidden="true" focusable="false">' +
            '<defs>' +
            '<linearGradient id="hytBootL" x1="12" y1="8" x2="26" y2="56" gradientUnits="userSpaceOnUse">' +
            '<stop offset="0%" stop-color="#22F5EA"/><stop offset="55%" stop-color="#06B6D4"/><stop offset="100%" stop-color="#0284C7"/>' +
            '</linearGradient>' +
            '<linearGradient id="hytBootR" x1="36" y1="8" x2="50" y2="56" gradientUnits="userSpaceOnUse">' +
            '<stop offset="0%" stop-color="#0EA5E9"/><stop offset="100%" stop-color="#1E3A8A"/>' +
            '</linearGradient>' +
            '</defs>' +
            /* the letter on its own: the two bars and the crossbar, nothing around it */
            '<g transform="translate(60 60) scale(0.86) translate(-32 -32)">' +
            '<g transform="skewX(-9) translate(8, 0)">' +
            '<path d="M12 16C12 11.6 15.6 8 20 8H24V48C24 52.4 20.4 56 16 56H12V16Z" fill="url(#hytBootL)"/>' +
            '<path d="M22 28C27 23 34 22 39 24V33C34 31 27 32 22 36V28Z" fill="url(#hytBootR)"/>' +
            '<path d="M37 8H45C47.2 8 49 9.8 49 12V48C49 52.4 45.4 56 41 56H37V8Z" fill="url(#hytBootR)"/>' +
            '</g>' +
            '</g>' +
            '</svg>' +
            /* where the arrow belongs while it is away, so the H still reads as the mark: the
               same path in the same box as the flying arrow, so the two coincide exactly */
            '<span class="hyt-boot-trace" aria-hidden="true">' +
            '<svg viewBox="5.5 20.6 53.7 23.5" aria-hidden="true" focusable="false">' +
            '<path d="M5.5 39.5C13.5 31.5 29.5 27.5 43.5 26.8L41.8 20.6L59.2 27.2L44.2 38.4L44.8 32.1C31.2 32.8 17.5 36.2 8.2 42.6C5.8 44.1 3.7 41.3 5.5 39.5Z"/>' +
            '</svg>' +
            '</span>' +
            /* the H's own arrow, in its own box at its resting place in the glyph */
            '<span class="hyt-boot-arrow" aria-hidden="true">' +
            '<svg viewBox="5.5 20.6 53.7 23.5" aria-hidden="true" focusable="false">' +
            '<defs>' +
            '<linearGradient id="hytBootA" x1="4" y1="42" x2="59" y2="22" gradientUnits="userSpaceOnUse">' +
            '<stop offset="0%" stop-color="#0EA5E9"/><stop offset="35%" stop-color="#BAE6FD"/><stop offset="100%" stop-color="#FFFFFF"/>' +
            '</linearGradient>' +
            '</defs>' +
            '<path d="M5.5 39.5C13.5 31.5 29.5 27.5 43.5 26.8L41.8 20.6L59.2 27.2L44.2 38.4L44.8 32.1C31.2 32.8 17.5 36.2 8.2 42.6C5.8 44.1 3.7 41.3 5.5 39.5Z" fill="url(#hytBootA)"/>' +
            '</svg>' +
            '</span>' +
            '</div>'
        );
    }

    function remove() {
        if (overlay && overlay.parentNode) overlay.parentNode.removeChild(overlay);
        overlay = null;
        state = 'gone';
        try {
            document.documentElement.removeAttribute('data-boot-loading');
        } catch (e) {}
    }

    function fade() {
        if (!overlay) {
            state = 'gone';
            return;
        }
        overlay.setAttribute('data-state', 'leaving');
        overlay.setAttribute('aria-hidden', 'true');
        window.setTimeout(remove, FADE_MS + 80);
    }

    /* The arrow is resting at the end of its lap. Send it home, then fade. */
    function snapHome() {
        try {
            var arrow = overlay && overlay.querySelector ? overlay.querySelector('.hyt-boot-arrow') : null;
            if (arrow) {
                arrow.classList.remove('is-waiting');
                arrow.classList.add('is-homing');
            }
            /* the faint trace of the arrow in the letter leaves before the arrow lands on it */
            if (overlay && overlay.classList) overlay.classList.add('is-homing');
        } catch (e) {}
    }

    /* If the page outlasts the lap the arrow does not stand still at the far side: it keeps
       orbiting at the same speed, on a loop that begins where the lap ends, so the two join
       without a seam. The entry then leaves from the top of that loop. */
    function watchOrbit() {
        var arrow = null;
        try {
            arrow = overlay && overlay.querySelector ? overlay.querySelector('.hyt-boot-arrow') : null;
        } catch (e) {}
        var anim = null;
        try {
            anim = arrow && arrow.getAnimations ? arrow.getAnimations()[0] : null;
        } catch (e) {}
        if (!anim) return;
        try {
            anim.finished.then(function () {
                /* The page may already be ready and simply waiting for its minimum visible
                   time, which is still a page we have to keep the arrow moving for. Only the
                   entry itself ends the orbit. */
                if (!overlay || !arrow.parentNode) return;
                try {
                    if (arrow.classList.contains('is-homing')) return;
                    arrow.classList.add('is-waiting');
                } catch (e) {}
            }, function () {});
        } catch (e) {}
    }

    /* The arrow is on the wait loop. Send it home at the top of the next revolution, which is
       the same pose the lap ends in, so the entry is always the same gesture. */
    function whenTurnDone(arrow, done) {
        var anim = null;
        try {
            anim = arrow && arrow.getAnimations ? arrow.getAnimations()[0] : null;
        } catch (e) {}
        var fired = false;
        var fire = function () {
            if (fired) return;
            fired = true;
            done();
        };
        if (!anim || anim.playState !== 'running') {
            fire();
            return;
        }
        var ct = Number(anim.currentTime) || 0;
        var left = WAIT_TURN_MS - (ct % WAIT_TURN_MS);
        window.setTimeout(fire, left);
        window.setTimeout(fire, 5000);
    }

    /* The lap is one gesture and it is never cut short. The stylesheet lands a moment after
       the overlay, so the revolution does not start when the overlay does; asking the
       animation when it is done is the only way to be exact about it. */
    function whenLapDone(done) {
        var arrow = null;
        try {
            arrow = overlay && overlay.querySelector ? overlay.querySelector('.hyt-boot-arrow') : null;
        } catch (e) {}
        var anim = null;
        try {
            anim = arrow && arrow.getAnimations ? arrow.getAnimations()[0] : null;
        } catch (e) {}
        try {
            if (arrow && arrow.classList && arrow.classList.contains('is-waiting')) {
                whenTurnDone(arrow, done);
                return;
            }
        } catch (e) {}
        if (!anim || anim.playState !== 'running') {
            done();
            return;
        }
        var fired = false;
        var fire = function () {
            if (fired) return;
            fired = true;
            done();
        };
        try {
            anim.finished.then(fire, fire);
        } catch (e) {
            fire();
        }
        /* Belt and braces: an animation that never reports finished must not hold the page. */
        window.setTimeout(fire, 5000);
    }

    /* Called by the first paint, by the load event, by the hard cap, or by anything that wants
       the page back. The page is ready the moment this runs, so the overlay goes in the same
       task: no fade, no snap, no timer. A timer here is what made the hold: on the deployed
       link the landing page's own scripts hold the main thread, so the fade timer and the
       removal timer that followed it were each pushed out by hundreds of milliseconds while
       the veil sat at full opacity over a page the reader could already see. The arrow's
       landing is kept for ?bootloader=, where the whole gesture is the point of the recording. */
    function hide() {
        if (state === 'leaving' || state === 'gone' || !overlay) return;
        state = 'leaving';
        /* The page is ready the moment this runs, so the loader stops being a hit target
           here rather than at the fade. It keeps its surface and finishes its gesture, but
           the page underneath takes hovers and clicks from now on: a loader that has
           nothing left to gate must not swallow a pointer meant for the page. Before this
           it held the whole viewport until the fade, so a hover at the rail landed on the
           overlay and the rail never opened. */
        try {
            if (overlay) overlay.style.pointerEvents = 'none';
        } catch (e) {}
        var waited = now() - startedAt;
        var wait = waited < MIN_VISIBLE_MS ? MIN_VISIBLE_MS - waited : 0;
        var finish = function () {
            /* The recording path keeps the choreography: the arrow goes home and the overlay
               fades. Waiting for the lap to come round (whenLapDone) is not part of it - that
               was 1.4s of animation on top of the floor, none of it readiness. */
            if (holdFromQuery() > 0) {
                snapHome();
                window.setTimeout(fade, SNAP_MS);
                return;
            }
            remove();
        };
        if (wait > 0) window.setTimeout(finish, wait); else finish();
    }

    function show() {
        var root = document.documentElement;
        if (!root) return;
        startedAt = now();
        overlay = document.createElement('div');
        overlay.id = 'hyt-boot-loader';
        overlay.setAttribute('role', 'status');
        overlay.setAttribute('aria-live', 'polite');
        overlay.setAttribute('aria-label', 'Loading HuntYourTrack');
        overlay.innerHTML = markup();
        root.setAttribute('data-boot-loading', '1');
        root.appendChild(overlay);
        state = 'shown';
    }

    /* ---- what takes it away ------------------------------------------------------- */
    function arm() {
        /* Ready is the document parsed and one frame painted, not every image and font
           fetched. The overlay is here to cover the first paint - the theme tokens on <html>
           and the stylesheet landing - and `load` waits for subresources that have nothing to
           do with that: on the deployed link the document was drawn at ~0.3s and `load` fired
           later, so the veil outlived the page it was covering. */
        /* No requestAnimationFrame here: the paint entry says the frame was painted, and a
           callback queued behind the page's own scripts waits for a frame that a busy main
           thread may not produce for a second - which is exactly the hold this is fixing. */
        var ready = function () { hide(); };
        /* First contentful paint is the readiness signal: it is 280-320ms on the deployed link
           while the document's own scripts run for longer, and a veil that waits for them covers
           a page the reader can already see. Read by polling the paint entries, which appear the
           moment the browser paints - an observer registered from <head> can miss the entry it
           was created for, and the fallbacks below would then hold the veil until
           DOMContentLoaded. */
        var paintSeen = function () {
            try {
                return (performance.getEntriesByType ? performance.getEntriesByType('paint') : [])
                    .some(function (entry) { return entry.name === 'first-contentful-paint'; });
            } catch (e) { return false; }
        };
        var tries = 0;
        var waitForPaint = function () {
            if (paintSeen()) { ready(); return; }
            tries += 1;
            if (tries > 40) { ready(); return; }  /* 2s: a page that paints nothing still hands off */
            window.setTimeout(waitForPaint, 50);
        };
        if (paintSeen()) ready(); else waitForPaint();
        document.addEventListener('DOMContentLoaded', ready, { once: true });
        /* If a slow script holds the parser, the load event still takes the overlay away. */
        window.addEventListener('load', hide, { once: true });
        /* A resource that never settles must not leave the overlay up. */
        window.setTimeout(hide, Math.max(MAX_VISIBLE_MS, MIN_VISIBLE_MS + 2000));
        watchOrbit();
        /* Restored from the back/forward cache: the document is already painted. */
        window.addEventListener('pageshow', function (event) {
            if (event.persisted) remove();
        });
    }

    /* Cold start of the tab, or a deliberate reload: the overlay. Any other navigation:
       the page, at once, with the theme already on <html> from the block above. An explicit
       ?bootloader= still asks for it, which is how the loader is recorded on a warm tab. */
    try {
        var cold = claimFirstLoad();
        if (isReload() || cold || holdFromQuery() > 0) {
            show();
            arm();
        }
    } catch (e) {
        /* If the overlay could not be built, the page loads exactly as it did before. */
        try {
            remove();
        } catch (ignored) {}
    }

    window.HYT_BOOT_LOADER = {
        hide: hide,
        show: function () {
            if (state === 'shown' || state === 'leaving') return;
            try {
                show();
                arm();
            } catch (e) {
                try {
                    remove();
                } catch (ignored) {}
            }
        },
        element: function () {
            return overlay;
        },
        minVisibleMs: function () {
            return MIN_VISIBLE_MS;
        }
    };
})(window, document);
