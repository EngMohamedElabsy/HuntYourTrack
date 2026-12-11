/* The theme switch arrives as light, not as a repaint.
 *
 * The toggle used to flip data-theme in place, so the page changed under your eyes with nothing
 * moving. This wraps the theme change in a View Transition whose new frame is masked by a circle
 * growing out of the theme control: the light (or the dark) sweeps across the page from the
 * control you pressed.
 *
 * It hooks window.hytI18n.applyTheme, which is what the top bar button, the mobile nav button,
 * the dropdown rows and setHytTheme all end up calling, so one file covers every page that
 * carries a theme control instead of one patch per page.
 *
 * The rules it obeys:
 *  - reduced motion, either the panel's Motion row or the operating system's setting, means no
 *    reveal at all: the theme changes instantly, exactly as before.
 *  - no startViewTransition, or a transition already running, means the same instant switch. A
 *    missing effect is fine; a half-revealed page is not.
 *  - the reveal is only for a switch a person made. applyTheme also runs once at boot to put the
 *    stored theme on the page, and wrapping that put the whole workspace inside a View Transition
 *    for the first second of its life - during a transition the document renders from snapshots
 *    and hit-testing does not resolve to real elements, so the dock was dead until it ended. A
 *    switch with no user activation behind it changes plainly.
 *  - it never writes the theme itself. The caller still does that; this only decides whether the
 *    change is wrapped in the reveal, and the pre-paint bootstrap is untouched.
 *  - the sweep class and the circle's geometry come off on the transition's own signal, and on a
 *    clock as well, because a transition that never reports finished would otherwise leave the
 *    mask on the document for the rest of the session.
 */
(function (window, document) {
    'use strict';

    var SWEEP_CLASS = 'hyt-reveal-sweep';
    /* 520ms below the shell breakpoint broke up on a phone: the leading edge travels the same number
       of pixels per frame, and on a 390px screen that is 6.9% of the width against 1.9% on a desktop,
       so the soft edge landed in visible steps. A phone now runs the desktop's 940ms, which puts it at
       3.8%. The tablet band keeps the 520 it has always had, because that width is the one surface
       that was reported as reading correctly and there is no reason to move it while fixing another. */
    var PHONE_MS = 940;    /* up to 640: a phone in portrait */
    var TABLET_MS = 520;   /* 641 to 960: the band that already read as smooth */
    var DESKTOP_MS = 1120; /* above 960 */
    function durationMs() {
        var w = window.innerWidth;
        if (w <= 640) return PHONE_MS;
        if (w <= 960) return TABLET_MS;
        return DESKTOP_MS;
    }
    var lastControl = null;

    function prefs() {
        try { return JSON.parse(localStorage.getItem('hyt_ui_prefs_v1') || '{}') || {}; }
        catch (e) { return {}; }
    }

    function motionMode() {
        var p = prefs();
        if (p.motion === undefined) return p.reducedMotion ? 'reduced' : 'full';
        return p.motion;
    }

    function reducedMotion() {
        if (motionMode() !== 'full') return true;
        try {
            if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return true;
        } catch (e) {}
        return false;
    }

    function isThemeControl(el) {
        if (!el || el.nodeType !== 1) return false;
        if (el.id === 'hyt-theme-btn' || el.id === 'hyt-theme-toggle' || el.id === 'theme-btn-icon') return true;
        var onclick = el.getAttribute && el.getAttribute('onclick');
        return !!(onclick && /toggleTheme|toggleAppTheme|setAppTheme|setHytTheme/.test(onclick));
    }

    /* Remember the control that was actually pressed, so the circle starts where the finger was
       even when several theme controls exist on the page (bar, dropdown, mobile nav). */
    document.addEventListener('click', function (e) {
        var node = e.target;
        while (node && node !== document) {
            if (isThemeControl(node)) { lastControl = node; return; }
            node = node.parentNode;
        }
    }, true);

    /* A theme change is a person's act when the browser still holds the activation from their
       press, or when a press landed just before the call. The two are checked together because
       the panel's rows call setHytTheme from a click that is not on one of the bar controls. */
    var lastPress = 0;
    document.addEventListener('pointerdown', function () { lastPress = Date.now(); }, true);
    document.addEventListener('keydown', function () { lastPress = Date.now(); }, true);
    function activated() {
        try {
            if (window.navigator && navigator.userActivation && navigator.userActivation.isActive) return true;
        } catch (e) {}
        return lastPress > 0 && (Date.now() - lastPress) < 1000;
    }

    function anchor() {
        if (lastControl && document.documentElement.contains(lastControl) && lastControl.getBoundingClientRect().width) return lastControl;
        var ids = ['hyt-theme-btn', 'hyt-theme-toggle', 'theme-btn-icon'];
        for (var i = 0; i < ids.length; i++) {
            var el = document.getElementById(ids[i]);
            if (el && el.getBoundingClientRect().width) return el;
        }
        return null;
    }

    /* ── the reveal is an overlay, not a view transition ─────────────────────────────────────────
     * A View Transition renders the page from snapshots while it runs, and during that window
     * hit-testing does not resolve to real elements: measured 250ms into a reveal, elementFromPoint
     * at a provider row returned HTML.ltr-layout hyt-reveal-sweep and a coordinate click there did
     * nothing. The page was deaf to input for 1120ms at desktop and 940 on a phone, plus cleanup -
     * over a second after every theme switch, and again at boot.
     *
     * Ending the transition on the press is not a fix: the pointerdown has already been routed to
     * <html>, the pointerup lands elsewhere, and the browser will not compose a click across two
     * targets. Measured, the first click was still lost.
     *
     * So the reveal no longer uses a view transition at all. The theme flips at once, and a
     * full-viewport div painted in the OLD ground colour is laid over it with a hole that grows
     * from the control that was pressed, so the new theme spreads out of the button. The div is
     * pointer-events: none for its entire life, which is a structural guarantee rather than care:
     * it is not in the hit-test tree, so it cannot take a click. */
    function groundColour() {
        try { return getComputedStyle(document.documentElement).getPropertyValue('--surface').trim(); } catch (e) { return ''; }
    }

    function playReveal(x, y, oldGround, ms, fade) {
        if (!oldGround) return null;
        var el = document.createElement('div');
        el.className = 'hyt-reveal-overlay';
        el.setAttribute('aria-hidden', 'true');
        el.style.cssText = 'position:fixed;inset:0;z-index:2147483000;pointer-events:none;background:' + oldGround + ';will-change:mask-image;';
        (document.body || document.documentElement).appendChild(el);
        var far = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y)) + 60;
        var t0 = 0;
        var done = false;
        function finish() { if (done) return; done = true; if (el.parentNode) el.parentNode.removeChild(el); }
        function frame(t) {
            if (!t0) t0 = t;
            var p = Math.min(1, (t - t0) / ms);
            var eased = 1 - Math.pow(1 - p, 3);
            var r = eased * far;
            var feather = 30 + r * 0.06;
            if (fade) {
                el.style.opacity = String(1 - p);
            } else {
                var mask = 'radial-gradient(circle at ' + x + 'px ' + y + 'px, transparent ' + Math.max(0, r - feather) + 'px, black ' + r + 'px)';
                el.style.webkitMaskImage = mask;
                el.style.maskImage = mask;
            }
            if (p < 1) window.requestAnimationFrame(frame); else finish();
        }
        window.requestAnimationFrame(frame);
        /* A tab that is hidden mid-reveal stops painting frames, and an overlay left behind would
           cover the page forever. The clock is the backstop, as it was for the transition class. */
        setTimeout(finish, ms + 400);
        return el;
    }

    function run(mutate) {
        var mode = prefs().themeTransition;
        var wants = (mode === undefined || mode === 'sweep') ? 'sweep' : mode;
        if (reducedMotion() || wants === 'none') { mutate(); return false; }
        /* Boot calls applyTheme with no one behind it: an overlay then would flash a full screen of
           the old ground over a page nobody has looked at yet. A switch with no press changes
           plainly, exactly as before. */
        if (!activated()) { mutate(); return false; }
        var el = anchor();
        var r = el ? el.getBoundingClientRect() : null;
        var x = r && r.width ? r.left + r.width / 2 : window.innerWidth / 2;
        var y = r && r.width ? r.top + r.height / 2 : 48;
        var old = groundColour();
        mutate();
        playReveal(x, y, old, durationMs());
        return true;
    }

    function patch(i18n) {
        if (!i18n || i18n.__hytRevealPatched) return false;
        var original = i18n.applyTheme;
        if (typeof original !== 'function') return false;
        i18n.applyTheme = function () {
            var self = this;
            var args = arguments;
            return run(function () { return original.apply(self, args); });
        };
        i18n.__hytRevealPatched = true;
        return true;
    }

    /* i18n.js is loaded before this file on every page that carries a control, but if the script
       order ever changes, pick it up on DOMContentLoaded instead of silently doing nothing. */
    if (!patch(window.hytI18n)) {
        document.addEventListener('DOMContentLoaded', function () { patch(window.hytI18n); });
    }

    window.HYTThemeReveal = { run: run, reducedMotion: reducedMotion, play: playReveal, ground: groundColour, duration: durationMs };
})(window, document);
