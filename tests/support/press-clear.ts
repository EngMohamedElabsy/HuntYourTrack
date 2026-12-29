import { Locator } from '@playwright/test';

/* A CONTROL THE DOCK IS SITTING ON IS A CONTROL A POINTER CANNOT REACH.
 *
 * Every page carries a fixed dock across the bottom at phone width (nav.hyt-dock, its tiles are
 * .hyt-dock-tile). A control near the foot of the viewport is therefore "in view" as far as a
 * browser's scroll-into-view is concerned, so a press can land on the dock's own tile instead of the
 * control underneath it - measured on student-follow-count.spec.ts at the mobile project's own
 * viewport, 375x812, on 29 Dec 2026: the dock covered y746 to y800 (54px), and the row's "Try again"
 * button sat at y789 with its centre at y805 - five pixels under the dock's edge, which is luck and
 * not clearance. The same button measured at 390x844 sat at y777 with a dock tile under its centre.
 * Scrolled so the control sits mid-screen, it is pressable at both.
 *
 * A reader scrolls the control clear before pressing it, and that is all this does: it is not a
 * workaround for a product fault, because the page leaves room for the dock (main padding-bottom
 * 108px, body 82px) and the control is reachable. The press just has to be made where a person
 * would make it. No assertion changes and nothing is retried.
 *
 * Shared rather than copied: a scroll line repeated in every spec that presses a row at phone
 * width is the duplication the project forbids, and the next spec should get the behaviour by
 * asking for it. */
export async function pressClear(target: Locator) {
  await target.scrollIntoViewIfNeeded();
  await target.evaluate((el) => el.scrollIntoView({ block: 'center', inline: 'nearest' }));
  await target.click();
}
