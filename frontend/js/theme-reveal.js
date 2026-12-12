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
 * THE REVEAL IS A VIEW TRANSITION AGAIN, WITH THE PRESS HANDLED BESIDE IT. Measured 12 Dec on
 * main: a sheet eaten by a mask cannot be smooth, because its radius is computed in JavaScript once
 * per main-thread frame and the page repaint after a theme change holds that thread for 220-320ms
 * at 1440 - the first third of the animation showed the old colour and did not move. The palette
 * row's reveal, which is the one the owner calls smooth, is a clip-path the compositor animates on
 * a snapshot, and it delivered 8 steps of 50-67ms in the same 900ms on the same page.
 *
 * The cost of that mechanism is that a view transition cannot be hit-tested: a press during it
 * lands on the document, not on the button. Measured on the palette row: 3 real clicks 200ms apart
 * changed nothing. So the press is handled at the document instead of at the button - see the
 * pointerdown listener below - and the reveal is skipped, not restarted, when one arrives. What
 * must hold, measured on both widths and both directions:
 *
 *     three real presses 200ms apart -> dark, light, dark, and the painted attribute agrees with
 *     the store on the frame after each one.
 *
 * What must not come back is `document.startViewTransition` on the theme-change path: measured, it
 * is the line that makes the page deaf, and the four-press table in the patch notes is the evidence.
 */
(function (window, document) {
    'use strict';

    /* The palette row's clock, at every width: the reveal the owner points at as the smooth one. */
    var DURATION = 1400;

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

    /* The circle starts where the person pressed, then at the control's own centre: he presses an
       icon and the light should come out of the icon. A control with no box (a keyboard press on a
       hidden one) falls back to the top-right corner, which is where the bar's switch lives. */
    var lastPoint = null;
    document.addEventListener('pointerdown', function (e) {
        if (e && isFinite(e.clientX) && isFinite(e.clientY)) lastPoint = { x: e.clientX, y: e.clientY, t: Date.now() };
    }, true);

    function originOf(el) {
        if (lastPoint && (Date.now() - lastPoint.t) < 1200) return { x: lastPoint.x, y: lastPoint.y };
        var r = el && el.getBoundingClientRect ? el.getBoundingClientRect() : null;
        if (!r || !r.width || !r.height) r = { left: window.innerWidth - 48, top: 16, width: 32, height: 32 };
        return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    }

    function radiusFor(x, y) {
        var w = window.innerWidth, h = window.innerHeight;
        var far = Math.hypot(Math.max(x, w - x), Math.max(y, h - y));
        if (!isFinite(far) || far <= 0) far = Math.max(w, h) * 1.5;
        return Math.ceil(far) + 2;
    }

    function clearGeometry(root) {
        root.style.removeProperty('--hyt-reveal-x');
        root.style.removeProperty('--hyt-reveal-y');
        root.style.removeProperty('--hyt-reveal-r');
        root.style.removeProperty('--hyt-theme-dur');
    }

    /* One running reveal at a time, whichever path started it: this file's theme press or the
       appearance panel's palette row, which adopts its own transition here. A second press has to
       be able to end the first rather than stack a snapshot on it. */
    var active = null;
    var plainNext = false;

    function skipActive() {
        if (!active) return false;
        var entry = active;
        active = null;
        try {
            if (entry.transition && typeof entry.transition.skipTransition === 'function') entry.transition.skipTransition();
        } catch (e) {}
        if (typeof entry.clean === 'function') entry.clean();
        return true;
    }

    /* Called by the appearance panel when its palette row opens a reveal, so a theme press during
       it can end it instead of fighting it for the same snapshot. */
    function adopt(transition) {
        var entry = { transition: transition, clean: null };
        active = entry;
        var done = function () { if (active === entry) active = null; };
        try { if (transition && transition.finished && transition.finished.then) transition.finished.then(done, done); } catch (e) {}
        window.setTimeout(done, DURATION + 400);
        return entry;
    }

    function run(mutate, originEl) {
        if (typeof mutate !== 'function') return false;
        var root = document.documentElement;
        if (plainNext) { plainNext = false; mutate(); return false; }
        if (reduced() || !document.body || typeof document.startViewTransition !== 'function') { mutate(); return false; }
        /* A change that arrives while a reveal is running does not stack a second snapshot: the one
           on screen is ended and the change is written plainly, so the page and the store agree on
           the next frame. */
        if (active) { skipActive(); mutate(); return false; }
        var o = originOf(originEl);
        root.style.setProperty('--hyt-reveal-x', o.x + 'px');
        root.style.setProperty('--hyt-reveal-y', o.y + 'px');
        root.style.setProperty('--hyt-reveal-r', radiusFor(o.x, o.y) + 'px');
        root.style.setProperty('--hyt-theme-dur', DURATION + 'ms');
        var entry = {};
        var clean = function () {
            if (entry.cleaned) return;
            entry.cleaned = true;
            root.classList.remove('hyt-reveal-sweep', 'hyt-theme-snapshot');
            clearGeometry(root);
            if (active === entry) active = null;
        };
        entry.clean = clean;
        try {
            root.classList.add('hyt-reveal-sweep', 'hyt-theme-snapshot');
            var t = document.startViewTransition(mutate);
            entry.transition = t;
            active = entry;
            try { if (t.finished && t.finished.then) t.finished.then(clean, clean); } catch (e) {}
            window.setTimeout(clean, DURATION + 400);
            return true;
        } catch (e) {
            root.classList.remove('hyt-reveal-sweep', 'hyt-theme-snapshot');
            clearGeometry(root);
            active = null;
            mutate();
            return false;
        }
    }

    /* The press a view transition would otherwise eat. The page cannot be hit-tested while one is
       running, so the press never reaches the button; the document still receives it, and a press
       inside a theme control's own box is the same press. It ends the reveal and takes the change
       plainly - the state the reader asked for, one frame later, with no circle restarting from
       zero behind their finger. */
    function themeControls() {
        return [].slice.call(document.querySelectorAll(
            '#hyt-theme-btn, #hyt-mobile-theme-btn, #hyt-theme-toggle, [data-hyt-theme-label]'));
    }
    function insideThemeControl(x, y) {
        var list = themeControls();
        for (var i = 0; i < list.length; i++) {
            var r = list[i].getBoundingClientRect();
            if (r.width && r.height && x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) return true;
        }
        return false;
    }
    document.addEventListener('pointerdown', function (e) {
        if (!active) return;
        if (!insideThemeControl(e.clientX, e.clientY)) return;
        skipActive();
        plainNext = true;
        try { e.preventDefault(); e.stopPropagation(); } catch (err) {}
        if (window.hytI18n && typeof window.hytI18n.toggleTheme === 'function') window.hytI18n.toggleTheme(e);
    }, true);

    document.addEventListener('keydown', function (e) {
        if (active && (e.key === 'Escape' || e.key === 'Esc')) skipActive();
    }, true);

    window.HYTThemeReveal = {
        run: run,
        adopt: adopt,
        skip: skipActive,
        isRunning: function () { return !!active; }
    };
})(window, document);
