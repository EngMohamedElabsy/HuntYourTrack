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
    /* The arc travels the same distance whatever the width, so the same 520ms that reads clearly on
       a 390px phone crosses a 1440px desktop in a blink. Above the app's own 960px breakpoint it
       runs 1.8x longer; below it nothing changed. */
    var PHONE_MS = 520;
    var DESKTOP_MS = 940;
    function durationMs() { return window.innerWidth > 960 ? DESKTOP_MS : PHONE_MS; }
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

    function run(mutate) {
        var mode = prefs().themeTransition;
        var wants = (mode === undefined || mode === 'sweep') ? 'sweep' : mode;
        var el = anchor();
        var root = document.documentElement;
        /* A reveal already in flight wins. The workspace shell wraps the same top bar button in its
           own reveal before this file ever sees the click, so starting a second View Transition
           inside that one only gets the first one skipped. The theme change still has to happen, so
           it happens plainly and the reveal that is already running carries it. */
        if (root.classList.contains(SWEEP_CLASS) || root.classList.contains('hyt-reveal-fade')) {
            mutate();
            return false;
        }
        if (typeof document.startViewTransition !== 'function' || reducedMotion() || wants === 'none') {
            mutate();
            return false;
        }
        /* Boot calls applyTheme with no one behind it. Revealing that is not an effect anyone asked
           for, and it costs the page its hit-testing until the transition ends. */
        if (!activated()) {
            mutate();
            return false;
        }
        /* The change runs exactly once: a transition that throws after its callback has already run
           must not toggle the theme a second time on the way out. */
        var ran = false;
        var once = function () { if (ran) return undefined; ran = true; return mutate(); };
        var cleanup = [];
        var done = false;
        function clean() {
            if (done) return;
            done = true;
            root.classList.remove(SWEEP_CLASS);
            cleanup.forEach(function (prop) { root.style.removeProperty(prop); });
        }
        if (wants === 'sweep' && el) {
            var r = el.getBoundingClientRect();
            var x = r.left + r.width / 2;
            var y = r.top + r.height / 2;
            var far = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y));
            root.style.setProperty('--hyt-reveal-x', x + 'px');
            root.style.setProperty('--hyt-reveal-y', y + 'px');
            root.style.setProperty('--hyt-reveal-r', Math.ceil(far) + 'px');
            root.style.setProperty('--hyt-theme-dur', durationMs() + 'ms');
            cleanup = ['--hyt-reveal-x', '--hyt-reveal-y', '--hyt-reveal-r', '--hyt-theme-dur'];
            root.classList.add(SWEEP_CLASS);
        }
        try {
            var transition = document.startViewTransition(once);
            if (transition && transition.finished && transition.finished.then) transition.finished.then(clean, clean);
            setTimeout(clean, durationMs() + 300);
        } catch (e) {
            clean();
            once();
            return false;
        }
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

    window.HYTThemeReveal = { run: run, reducedMotion: reducedMotion };
})(window, document);
