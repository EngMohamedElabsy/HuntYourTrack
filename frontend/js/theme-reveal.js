/* The theme switch arrives as light, not as a repaint.
 *
 * The toggle used to flip data-theme in place, so the page changed under your eyes with nothing
 * moving. This wraps the theme change in a View Transition whose new frame is clipped by one circle
 * growing out of the point that was pressed: the light (or the dark) arrives from the pixel you
 * clicked, and the circle keeps growing until it covers the screen.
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
 *  - the circle starts at the pointer that asked for the change. A keyboard press or a script has
 *    no pointer behind it, so that starts at the control's centre, and a change with neither starts
 *    at the middle of the viewport. All three branches are finite numbers; a NaN radius paints no
 *    circle at all, which would be a theme switch that silently loses its reveal.
 *  - the circle is a clip-path on the one new snapshot, not a mask. A mask whose gradient is rebuilt
 *    every frame is main-thread paint on a full-screen snapshot: that is what made this stutter,
 *    arrive in 400px steps, leave an arc mid-screen and tear back to the old theme for a frame.
 *  - it never writes the theme itself. The caller still does that; this only decides whether the
 *    change is wrapped in the reveal, and the pre-paint bootstrap is untouched.
 *  - the sweep class and the circle's geometry come off on the transition's own signal, and on a
 *    clock as well, because a transition that never reports finished would otherwise leave the
 *    mask on the document for the rest of the session.
 */
(function (window, document) {
    'use strict';

    var SWEEP_CLASS = 'hyt-reveal-sweep';
    /* One duration at every width. It used to be 1120ms on a desktop, 940 on a phone and 520 in the
       tablet band, and the reason was the soft mask edge: the leading edge travelled the same pixels
       per frame, so a 390px screen broke the gradient into visible steps and needed a longer clock to
       hide them. The edge is a crisp clip-path now, applied by the compositor, so distance no longer
       sets a floor and the same number reads the same on a phone and a desktop. 500ms is a
       transition rather than a wait. One to two seconds is what he asked for, so the change reads as
       an effect rather than a flicker; 1400ms sits inside that band without reaching for the far end.
       The reveal is a compositor-driven clip, so a longer clock costs no extra paint, and the last
       frame of the animation is already full coverage, so length can never leave it half-done. */
    var REVEAL_MS = 1400;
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
       the panel's rows call setHytTheme from a click that is not on one of the bar controls. The
       same press carries the coordinates the circle starts from: the pointer is where the person
       looked, and the control's centre is only the fallback for a change with no pointer behind it. */
    var lastPress = 0;
    var lastPoint = null;
    document.addEventListener('pointerdown', function (e) {
        lastPress = Date.now();
        if (e && isFinite(e.clientX) && isFinite(e.clientY)) lastPoint = { x: e.clientX, y: e.clientY, t: lastPress };
    }, true);
    document.addEventListener('keydown', function () { lastPress = Date.now(); }, true);
    function activated() {
        try {
            if (window.navigator && navigator.userActivation && navigator.userActivation.isActive) return true;
        } catch (e) {}
        return lastPress > 0 && (Date.now() - lastPress) < 1000;
    }

    function control() {
        if (lastControl && document.documentElement.contains(lastControl) && lastControl.getBoundingClientRect().width) return lastControl;
        var ids = ['hyt-theme-btn', 'hyt-theme-toggle', 'theme-btn-icon'];
        for (var i = 0; i < ids.length; i++) {
            var el = document.getElementById(ids[i]);
            if (el && el.getBoundingClientRect().width) return el;
        }
        return null;
    }

    /* Where the circle starts. The pointer that made the change comes first, so a click on the left
       edge of the button starts at the left edge and a click in the middle of the page starts in the
       middle of the page. Then the control's centre, for a keyboard press or a script with no
       pointer; then the middle of the viewport. This used to be the control's centre always, which
       put the origin 15px from a click on the button and 640px from a click in the middle of a 1440
       screen. */
    function origin() {
        if (lastPoint && (Date.now() - lastPoint.t) < 1200) return { x: lastPoint.x, y: lastPoint.y };
        var el = control();
        var r = el ? el.getBoundingClientRect() : null;
        if (r && isFinite(r.left) && isFinite(r.top) && r.width && r.height) {
            return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
        }
        return { x: window.innerWidth / 2, y: window.innerHeight / 2 };
    }

    /* The distance from the origin to the farthest viewport corner, plus two pixels. The circle has
       to cover the screen on its last frame; a pixel short is an arc left in the corner. */
    function radius(x, y) {
        var w = window.innerWidth, h = window.innerHeight;
        var far = Math.hypot(Math.max(x, w - x), Math.max(y, h - y));
        if (!isFinite(far) || far <= 0) far = Math.max(w, h) * 1.5;
        return Math.ceil(far) + 2;
    }

    function run(mutate) {
        var mode = prefs().themeTransition;
        var wants = (mode === undefined || mode === 'sweep') ? 'sweep' : mode;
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
        if (wants === 'sweep') {
            var o = origin();
            root.style.setProperty('--hyt-reveal-x', o.x + 'px');
            root.style.setProperty('--hyt-reveal-y', o.y + 'px');
            root.style.setProperty('--hyt-reveal-r', radius(o.x, o.y) + 'px');
            root.style.setProperty('--hyt-theme-dur', REVEAL_MS + 'ms');
            cleanup = ['--hyt-reveal-x', '--hyt-reveal-y', '--hyt-reveal-r', '--hyt-theme-dur'];
            root.classList.add(SWEEP_CLASS);
        }
        try {
            var transition = document.startViewTransition(once);
            if (transition && transition.finished && transition.finished.then) transition.finished.then(clean, clean);
            setTimeout(clean, REVEAL_MS + 400);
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

    window.HYTThemeReveal = { run: run, reducedMotion: reducedMotion, origin: origin, radius: radius };
})(window, document);
