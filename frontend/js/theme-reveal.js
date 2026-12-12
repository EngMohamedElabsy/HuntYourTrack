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
 * TO BRING THE REVEAL BACK, the constraint to solve is that one: the change has to be shown without
 * holding the document inside a view transition. Options that do not have the fault are a clip-path
 * on a real overlay element painted in the incoming theme, or a cross-fade of two stacked copies of
 * the page; both are more machinery than the circle was, which is why they are not here now. What
 * must not come back is `document.startViewTransition` on the theme-change path: measured, it is
 * the line that makes the page deaf, and the four-press table in the patch notes is the evidence.
 */
(function (window, document) {
    'use strict';

    /* The one thing this file still guarantees: a theme change runs the caller's own function,
       synchronously, once, with no wrapper in between. Kept as a named seam rather than deleted so
       a future reveal has an obvious place to be introduced, and so a page that asks for it cannot
       be surprised by a missing global. */
    function run(mutate) {
        return mutate();
    }

    window.HYTThemeReveal = { run: run };
})(window, document);
