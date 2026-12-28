import { test, expect } from '@playwright/test';
import { signIn, LITE_ORIGIN, DEMO_PASSWORD } from './support/sign-in';
import { shot } from './support/shots';

/* Full screen has to fill the screen: the board takes the viewport under the one toolbar that
 * carries the way out, in every state - an empty plan, one box, many boxes. Measured, not looked at. */

const SITE = process.env.ROADMAP_CREATE_TEST_ORIGIN || LITE_ORIGIN;
const API = SITE + '/api/v1';

const board = (page: any) => page.evaluate(() => {
  const cv = document.querySelector('#hyt-graph .hyt-cv') as HTMLElement | null;
  const graph = document.getElementById('hyt-graph') as HTMLElement | null;
  const panel = document.getElementById('hyt-plan-panel') as HTMLElement | null;
  const bar = document.querySelector('#hyt-plan-panel .hyt-tools-bar') as HTMLElement | null;
  const status = document.getElementById('hyt-rm-status') as HTMLElement | null;
  const r = (e: HTMLElement | null) => { if (!e) return null; const b = e.getBoundingClientRect(); return [Math.round(b.top), Math.round(b.bottom), Math.round(b.height)]; };
  return {
    vh: innerHeight, vw: innerWidth,
    panel: r(panel), graph: r(graph), cv: r(cv), bar: r(bar),
    statusShown: !!status && getComputedStyle(status).display !== 'none' && status.getBoundingClientRect().height > 0,
    barRows: bar ? Math.round(bar.getBoundingClientRect().height) : 0,
  };
});

async function open(page: any, email: string) {
  await signIn(page, email, { origin: SITE });
  await page.goto(SITE + '/pages/roadmap.html');
  await expect(page.getByRole('button', { name: 'Add your first box' })).toBeVisible({ timeout: 25000 });
}

async function addCourses(page: any, terms: string[]) {
  for (const term of terms) {
    await page.locator('#hyt-rm-q').fill(term);
    /* THE LIST HAS TO BE OPEN, NOT MERELY POPULATED. On the shard, "many boxes" failed with the
       hit resolving forty-three times and reporting hidden every time: the page hides the results
       box when a hit is taken and leaves the buttons it held inside it, so a locator that asks only
       for the first .hyt-rm-hit can match a row from the term before, inside a box nobody opened.
       The box's own visibility is the state the press needs, so that is what is waited for, and the
       row is waited for inside it. No longer timeout, no retry. */
    const results = page.locator('#hyt-rm-results');
    await expect(results).toBeVisible({ timeout: 20000 });
    const hit = results.locator('.hyt-rm-hit').first();
    /* `if (await hit.count())` is true as soon as the results container has a matching node, before
       the row carries a course, and the click then lands on a row that is replaced under it.
       Measured, the whole helper added nothing and the case ran against an empty page: ids 0 at
       every step, two and a half seconds after the click, so "one box" and "many boxes" were both
       testing an empty board and reporting it as a missing canvas. The row is waited for, and so is
       the plan actually growing; a helper that silently adds nothing is worse than one that fails. */
    await expect(hit).toBeVisible({ timeout: 20000 });
    const before = await page.evaluate(() => (window as any).HYT_ROADMAP.state.ids.length);
    await hit.click();
    await expect.poll(async () => page.evaluate(() => (window as any).HYT_ROADMAP.state.ids.length), { timeout: 15000 })
      .toBeGreaterThan(before);
  }
}

test.setTimeout(150_000);

for (const [label, terms] of [['empty', []], ['one box', ['python']], ['many boxes', ['python', 'design', 'marketing', 'data']]] as [string, string[]][]) {
  test('full screen fills the screen: ' + label, async ({ page }) => {
    const email = 'fs-' + label.replace(/\s/g, '') + '.' + Date.now() + '@example.com';
    const reg = await fetch(API + '/auth/register', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, name: 'FS', role: 'student', password: DEMO_PASSWORD }) });
    expect(reg.ok).toBe(true);
    await open(page, email);
    if (terms.length) await addCourses(page, terms);
    await page.evaluate(() => window.scrollTo(0, 0));

    await page.locator('#hyt-full').click();
    /* WAIT FOR THE BOARD TO BE THE SCREEN, NOT FOR A CLOCK. This was a fixed 900 ms sleep and then
       one measurement. On a slow runner the measurement landed before the resize and read the canvas
       at 714 on an 812 viewport - the pre-full-screen height - so a correct page failed as if the
       board never reached the bottom. The poll asks for exactly what the assertions below ask for,
       and the assertions are unchanged. */
    await expect.poll(async () => {
      const seen = await board(page);
      const panelIsTheScreen = !!seen.panel && seen.panel[2] >= seen.vh - 2;
      const boardIsTheRest = terms.length
        ? (!!seen.cv && seen.cv[1] >= seen.vh - 14)
        : seen.cv === null;
      return panelIsTheScreen && boardIsTheRest;
    }, { timeout: 15000, intervals: [100, 200, 400] }).toBe(true);
    const m = await board(page);
    console.log('FULL ' + label + ' ' + JSON.stringify(m));

    expect(m.panel![2], 'the panel is the screen height').toBeGreaterThanOrEqual(m.vh - 2);
    /* the board takes everything the toolbar does not */
    if (!terms.length) {
      /* An empty board draws the empty state INSTEAD of a canvas, so `.hyt-cv` is correctly absent
         here - measured before and after the press: cv false both times, while the panel goes
         1151x629@355 to 1280x900@0, the board 1151x360@624 to 1254x832@57, the button reads "Exit",
         and the sentence and its Add control are still drawn (133x44) and still pressable. What
         this case holds is that full screen works on an empty board, not that a canvas exists. */
      expect(m.cv, 'an empty board draws the empty state, not a canvas').toBeNull();
      const empty = await page.evaluate(() => {
        const g = document.getElementById('hyt-graph') as HTMLElement;
        const cta = g.querySelector('.hyt-empty-cta button') as HTMLElement | null;
        const r = cta ? cta.getBoundingClientRect() : null;
        const full = document.getElementById('hyt-full') as HTMLElement | null;
        return { text: (g.innerText || '').replace(/\s+/g, ' '), cta: r ? Math.round(r.width) + 'x' + Math.round(r.height) : 'none', fullLabel: full ? (full.textContent || '').trim() : 'absent' };
      });
      expect(empty.text, 'the sentence is still on the board').toContain('No boxes yet');
      expect(empty.cta, 'and the control that adds one is still drawn').not.toBe('none');
      expect(empty.fullLabel, 'the button offers the way out').toContain('Exit');
    } else {
      expect(m.cv, 'the board exists').not.toBeNull();
      expect(m.cv![0], 'the board starts under the toolbar').toBeGreaterThanOrEqual(m.bar![1] - 2);
      expect(m.cv![1], 'the board reaches the bottom of the screen').toBeGreaterThanOrEqual(m.vh - 14);
    }
    expect(m.statusShown, 'no sentence explaining full screen on the board').toBe(false);
    if (m.vw <= 420) expect(m.barRows, 'the toolbar is one row on a phone').toBeLessThanOrEqual(56);
    await page.screenshot({ path: shot('fullscreen-' + label.replace(/\s/g, '-') + '.png') });

    await page.locator('#hyt-full').click();
    await page.waitForTimeout(500);
    const after = await page.evaluate(() => {
      const panel = document.getElementById('hyt-plan-panel') as HTMLElement;
      const host = document.getElementById('hyt-graph') as HTMLElement;
      const addRow = document.querySelector('.hyt-add-types') as HTMLElement | null;
      return { full: panel.classList.contains('is-full'), hostHeight: host.style.height,
        addRow: addRow ? getComputedStyle(addRow).display : 'absent' };
    });
    expect(after.full, 'the page comes back').toBe(false);
    expect(after.hostHeight, 'the board keeps its own height again').toBe('');
    expect(after.addRow).not.toBe('none');
  });
}

/* The way out of full screen has to be whole on a phone. It was not: the label wrapped inside a
 * button too short to hold it and read "Exit full" with the rest cut off, so the one control that
 * gets you out was the one control that was broken at that width. This was proved once in a probe
 * that asserted nothing else and was deleted with the other probes; it belongs in the suite. */
test('the way out of full screen is whole at every width', async ({ page }) => {
  const email = 'exit.' + Date.now() + '@example.com';
  const reg = await fetch(API + '/auth/register', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, name: 'Exit', role: 'student', password: DEMO_PASSWORD }),
  });
  expect(reg.ok).toBe(true);
  await signIn(page, email, { origin: SITE });
  await page.goto(SITE + '/pages/roadmap.html');
  await expect(page.getByRole('button', { name: 'Add your first box' })).toBeVisible({ timeout: 25000 });

  await page.locator('#hyt-full').click();
  await page.waitForTimeout(800);

  const m = await page.evaluate(() => {
    const b = document.getElementById('hyt-full') as HTMLElement;
    const bar = document.querySelector('#hyt-plan-panel .hyt-tools-bar') as HTMLElement;
    const label = b.querySelector('.hyt-full-label') as HTMLElement | null;
    const br = b.getBoundingClientRect();
    const barr = bar.getBoundingClientRect();
    const lr = label && getComputedStyle(label).display !== 'none' ? label.getBoundingClientRect() : null;
    return {
      vw: innerWidth,
      barHeight: Math.round(barr.height),
      left: Math.round(br.left), right: Math.round(br.right), height: Math.round(br.height),
      clipped: br.right > innerWidth + 1 || br.left < -1,
      overflows: b.scrollWidth > b.clientWidth + 1,
      labelShown: !!lr,
      labelFits: lr ? (lr.right <= br.right + 1 && lr.bottom <= br.bottom + 1 && lr.height <= br.height) : true,
      aria: b.getAttribute('aria-label'),
    };
  });
  console.log('EXIT ' + JSON.stringify(m));

  expect(m.clipped, 'the way out is on the screen').toBe(false);
  expect(m.overflows, 'nothing inside the button is cut').toBe(false);
  expect(m.labelFits, 'a shown label sits inside the button').toBe(true);
  expect(m.aria).toContain('Leave full screen');
  expect(m.barHeight, 'the toolbar is one row').toBeLessThanOrEqual(56);
  if (m.vw <= 420) expect(m.labelShown, 'on a phone it is the mark alone').toBe(false);
  await page.locator('#hyt-plan-panel .hyt-tools-bar').screenshot({ path: shot('fullscreen-exit-button.png') });
});
