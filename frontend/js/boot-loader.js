/*
 * HuntYourTrack - boot loader.
 *
 * Loaded from <head> of every page, before the stylesheets, so two things happen before
 * the first paint: the saved theme is put on <html> (the same one key and the same
 * attribute the rest of the app uses, see 404.html), and the overlay is in the document
 * with the right surface colour already resolved. No flash of the wrong theme, and no
 * second frame where the page is briefly naked.
 *
 * It never blocks anything and it never stays: the overlay goes when the document has
 * finished loading, and a hard cap takes it away even if the load event never arrives.
 * Everything is wrapped so a failure here leaves the page exactly as it was.
 */
(function (window, document) {
    'use strict';

    /* Short enough not to feel like waiting, long enough that a local load does not flash
       the overlay on and off. Then a 240ms fade that matches the stylesheet. */
    var MIN_VISIBLE_MS = 500;
    var MAX_VISIBLE_MS = 8000;
    var FADE_MS = 240;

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
    try {
        var saved = window.localStorage.getItem('hyt_theme');
        if (saved) document.documentElement.setAttribute('data-theme', saved);
    } catch (e) {
        /* storage blocked: the page keeps the theme the markup already carries */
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
            '<linearGradient id="hytBootA" x1="4" y1="42" x2="59" y2="22" gradientUnits="userSpaceOnUse">' +
            '<stop offset="0%" stop-color="#0EA5E9"/><stop offset="35%" stop-color="#BAE6FD"/><stop offset="100%" stop-color="#FFFFFF"/>' +
            '</linearGradient>' +
            '</defs>' +
            /* the loop the head travels: a closed rounded square around the letter */
            '<path class="hyt-boot-ring" d="M 60 16 L 78 16 A 26 26 0 0 1 104 42 L 104 78 A 26 26 0 0 1 78 104 L 42 104 A 26 26 0 0 1 16 78 L 16 42 A 26 26 0 0 1 42 16 Z"/>' +
            /* the brand letter, the same paths the nav mark draws */
            '<g transform="translate(60 60) scale(0.86) translate(-32 -32)">' +
            '<g transform="skewX(-9) translate(8, 0)">' +
            '<path d="M12 16C12 11.6 15.6 8 20 8H24V48C24 52.4 20.4 56 16 56H12V16Z" fill="url(#hytBootL)"/>' +
            '<path d="M22 28C27 23 34 22 39 24V33C34 31 27 32 22 36V28Z" fill="url(#hytBootR)"/>' +
            '<path d="M37 8H45C47.2 8 49 9.8 49 12V48C49 52.4 45.4 56 41 56H37V8Z" fill="url(#hytBootR)"/>' +
            '</g>' +
            '<path d="M5.5 39.5C13.5 31.5 29.5 27.5 43.5 26.8L41.8 20.6L59.2 27.2L44.2 38.4L44.8 32.1C31.2 32.8 17.5 36.2 8.2 42.6C5.8 44.1 3.7 41.3 5.5 39.5Z" fill="url(#hytBootA)"/>' +
            '</g>' +
            '</svg>' +
            '<span class="hyt-boot-head" aria-hidden="true">' +
            '<span class="hyt-boot-glow"></span>' +
            '<svg viewBox="0 0 14 14" aria-hidden="true" focusable="false">' +
            '<path d="M2.2 2 L12.6 7 L2.2 12 L5.4 7 Z" fill="currentColor"/>' +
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

    /* Called by the load event, by the hard cap, or by anything that wants the page back. */
    function hide() {
        if (state === 'leaving' || state === 'gone' || !overlay) return;
        state = 'leaving';
        var waited = now() - startedAt;
        if (waited < MIN_VISIBLE_MS) {
            window.setTimeout(fade, MIN_VISIBLE_MS - waited);
        } else {
            fade();
        }
    }

    /* components.js:createSitePreloader() returns early while #hyt-site-preloader is in the
       document, and its HYT_LOADER.hide() only writes a class on whatever it finds under that
       id. Holding that id here keeps the old rotating-arrow preloader from painting underneath
       this one, without editing components.js or style.css, which belong to other work in
       flight. The placeholder stays for the life of the page; it is empty and hidden. */
    function claimOldPreloaderId() {
        var root = document.documentElement;
        if (!root || document.getElementById('hyt-site-preloader')) return;
        var placeholder = document.createElement('span');
        placeholder.id = 'hyt-site-preloader';
        placeholder.hidden = true;
        placeholder.setAttribute('data-hyt-boot-supersedes', 'components.js');
        root.appendChild(placeholder);
    }

    function show() {
        var root = document.documentElement;
        if (!root) return;
        claimOldPreloaderId();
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
        if (document.readyState === 'complete') {
            hide();
        } else {
            window.addEventListener('load', hide, { once: true });
        }
        /* A resource that never settles must not leave the overlay up. */
        window.setTimeout(hide, Math.max(MAX_VISIBLE_MS, MIN_VISIBLE_MS + 2000));
        /* Restored from the back/forward cache: the document is already painted. */
        window.addEventListener('pageshow', function (event) {
            if (event.persisted) remove();
        });
    }

    try {
        show();
        arm();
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
