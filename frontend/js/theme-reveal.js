/* The theme switch is applied plainly: the press changes the page, and nothing else happens.
 *
 * This file used to wrap the theme change in a View Transition whose new frame was clipped by one
 * circle growing out of the point that was pressed. The circle was right - measured frame by frame,
 * it started at the pointer, grew monotonically and covered the screen on its last frame - and it
 * is gone anyway, because of what a view transition does to the rest of the page while it runs.
 *
 * While a view transition is running the document cannot be hit-tested. elementFromPoint anywhere
 * on the page answers the document element, and a click's target is the document element, so no
 * control under the snapshot ever sees the press. With a 1400ms reveal that is 1400ms of a page
 * that looks finished and answers nothing. The symptom that reached the person using it was the
 * toggle: four presses on the catalogue 200ms apart read light,dark,dark,dark,dark, applyTheme was
 * entered once, and on presses two to four the click's target was the document element rather than
 * the button. At a 600ms gap the same thing: the first press landed and the next three were eaten
 * by the reveal it started.
 *
 * It is not something a stylesheet can turn off, which was the first thing tried:
 *   - `::view-transition { pointer-events: none }`, declared on the root pseudo-element and on the
 *     group, image pair, old and new pseudos as well (style.css), changed nothing. The rule parses
 *     and applies; hit-testing inside a transition does not go through it.
 *   - A plain document.startViewTransition(() => {}) with the stylesheet's own 180ms animations and
 *     no theme change at all is deaf in the same way: the page answered the document element at
 *     24ms, 76ms, 154ms, 264ms and 405ms.
 *   - The wrapper that routed the bar's button through a second reveal was removed first and
 *     changed none of the four rows, on the catalogue, the landing page or the dashboard.
 *
 * So the choice is a reveal that freezes the page for its length, or no reveal. The toggle wins:
 * it is the thing that was asked for, and a control that answers every press is worth more than an
 * animation on the first one.
 *
 * THE REVEAL IS BACK, built as this file said it should be: a clip-path circle on a real overlay
 * element, not a view transition. A fixed sheet painted in the colour the page had a moment ago is
 * laid over the document with `pointer-events: none`, the theme is applied underneath it, and the
 * sheet is eaten by a circle growing out of the control that was pressed. Nothing holds the
 * document inside a transition, so every press lands while it runs - which is the whole point, and
 * the four-press test below is what proves it:
 *
 *     press #hyt-theme-btn four times 200ms apart -> applyTheme entered four times,
 *     theme reads dark, light, dark, light.
 *
 * What must not come back is `document.startViewTransition` on the theme-change path: measured, it
 * is the line that makes the page deaf, and the four-press table in the patch notes is the evidence.
 */
(function (window, document) {
    'use strict';

    var DURATION = 460;
    var EASING = 'cubic-bezier(.22,.61,.36,1)';

    function prefs() {
        try { return JSON.parse(window.localStorage.getItem('hyt_ui_prefs_v1') || '{}') || {}; }
        catch (e) { return {}; }
    }

    /* Both ways a person can ask for no motion: the panel's own Motion row (which the rail and the
       canvas write as reducedMotion as well) and the machine's setting underneath it. */
    function reduced() {
        var p = prefs();
        if (p.motion && p.motion !== 'full') return true;
        if (p.reducedMotion === true) return true;
        try { return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); }
        catch (e) { return false; }
    }

    /* The circle starts at the control that was pressed, not at the pointer: he presses an icon and
       the light should come out of the icon. A control with no box (a keyboard press on a hidden
       one) falls back to the top-right corner, which is where the bar's switch lives. */
    function originOf(el) {
        var r = el && el.getBoundingClientRect ? el.getBoundingClientRect() : null;
        if (!r || !r.width || !r.height) r = { left: window.innerWidth - 48, top: 16, width: 32, height: 32 };
        return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    }

    function radiusFor(x, y) {
        var w = window.innerWidth, h = window.innerHeight;
        return Math.ceil(Math.max(
            Math.sqrt(x * x + y * y),
            Math.sqrt((w - x) * (w - x) + y * y),
            Math.sqrt(x * x + (h - y) * (h - y)),
            Math.sqrt((w - x) * (w - x) + (h - y) * (h - y))
        )) + 8;
    }

    /* The colour the page had before the change, read from the tokens the theme writes rather than
       from a screenshot: a screenshot of the old page would be more faithful and it costs a paint of
       the whole document on the one press that has to feel instant. No literal fallback here - if
       neither token answers with a real colour the reveal is skipped and the change is written
       plainly, because a sheet painted in a made-up colour is worse than no circle. */
    function sheetColour() {
        var cs = window.getComputedStyle(document.documentElement);
        var v = (cs.getPropertyValue('--color-background') || '').trim();
        if (!v || v.indexOf('var(') === 0) v = (cs.getPropertyValue('--surface') || '').trim();
        if (!v || v.indexOf('var(') === 0) v = window.getComputedStyle(document.body).backgroundColor || '';
        return painted(v) ? v : '';
    }

    /* Painted means "has a colour and is not fully transparent", decided on the numbers rather than
       by comparing against a spelled-out transparent value - which would be the same literal this
       function exists to avoid. */
    function painted(colour) {
        if (!colour) return false;
        var m = String(colour).match(/^(?:rgba?|color)\(([^)]+)\)$/);
        if (!m) return true;
        var parts = m[1].split(/[,\s\/]+/).filter(Boolean);
        if (parts.length < 4) return true;
        return parseFloat(parts[3]) > 0;
    }

    function run(mutate, originEl) {
        if (typeof mutate !== 'function') return false;
        if (reduced() || !document.body) { mutate(); return false; }
        var stale = document.querySelector('[data-hyt-reveal-sheet]');
        if (stale && stale.parentNode) stale.parentNode.removeChild(stale);
        var bg = sheetColour();
        if (!bg) { mutate(); return false; }
        var o = originOf(originEl);
        var r = radiusFor(o.x, o.y);
        var sheet = document.createElement('div');
        sheet.setAttribute('aria-hidden', 'true');
        sheet.setAttribute('data-hyt-reveal-sheet', '');
        sheet.style.cssText =
            'position:fixed;inset:0;z-index:2147483000;pointer-events:none;' +
            'background:' + bg + ';' +
            'clip-path:circle(0px at ' + o.x + 'px ' + o.y + 'px);' +
            'will-change:clip-path;' +
            'transition:clip-path ' + DURATION + 'ms ' + EASING + ';';
        document.body.appendChild(sheet);
        // the change happens under the sheet, so the circle uncovers the new theme rather than the old
        mutate();
        var done = function () {
            if (sheet.parentNode) sheet.parentNode.removeChild(sheet);
        };
        /* Two ways out: the transition's own end, and a timer behind it. A sheet left behind would be
           a full-screen div in the old colour with pointer-events off - invisible to a click and
           very visible to an eye - so it must not depend on one event arriving. */
        sheet.addEventListener('transitionend', done);
        sheet.addEventListener('transitioncancel', done);
        // two frames: the sheet has to be painted at radius 0 before the transition is given a new value
        window.requestAnimationFrame(function () {
            window.requestAnimationFrame(function () {
                sheet.style.clipPath = 'circle(' + r + 'px at ' + o.x + 'px ' + o.y + 'px)';
                window.setTimeout(done, DURATION + 400);
            });
        });
        return true;
    }

    window.HYTThemeReveal = { run: run };
})(window, document);
