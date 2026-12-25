import { expect, Page } from '@playwright/test';

/* Choosing a track the way a person does.
 *
 * The track menu writes only for a change a person made: its listener calls
 * changeTrack(sel.value, { person: !e || e.isTrusted !== false }) (frontend/js/roadmap-graph.js),
 * and a change the page made to its own menu - the catalogue filling it, a sync after a read - is
 * deliberately not written. Playwright's selectOption sets the value and dispatches a synthetic
 * change event, so isTrusted is false and the page treats the choice as its own: measured on main,
 * selectOption('agriculture') left state.track at "agriculture", printed "Track: Agriculture." and
 * sent no request at all, while the same choice made with the keyboard sent PUT /roadmap and the
 * account row took the track. A spec that selects this control programmatically is asking the page
 * to ignore it, so these helpers drive it with keystrokes and report what the control really holds.
 *
 * The track is named by the caller, not read off the menu: a spec that takes tracks[1] is taking
 * whatever the catalogue happens to hold that day, and it goes red when the data changes under it.
 */

async function menu(page: Page) {
  const select = page.locator('#hyt-rm-track');
  await expect(select).toBeEnabled({ timeout: 30000 });
  /* the menu fills from the API first and the catalogue's tracks later, so wait for a track rather
     than for the control to be merely enabled */
  await expect.poll(async () => select.locator('option').evaluateAll((els: Element[]) =>
    (els as HTMLOptionElement[]).map((o) => o.value).filter(Boolean).length), { timeout: 30000 }).toBeGreaterThan(0);
  return select;
}

/** The tracks the menu offers right now, in the order the page shows them. */
export async function trackOptions(page: Page): Promise<string[]> {
  const select = await menu(page);
  return select.locator('option').evaluateAll((els: Element[]) =>
    (els as HTMLOptionElement[]).map((o) => o.value).filter(Boolean));
}

/** Pick `track` by keystroke and return the value the control holds afterwards. */
export async function chooseTrack(page: Page, track: string): Promise<string> {
  const select = await menu(page);
  const label = String(await select.locator(`option[value="${track}"]`).textContent() || '').trim();
  if (!label) throw new Error(`the track menu offers no "${track}"`);
  /* The browser's own type-ahead on a focused <select>. A prefix shared with another option takes
     the first match, so the prefixes get longer until the control holds the track that was named. */
  const tries = [3, 5, label.length].filter((n, i, all) => n > 0 && all.indexOf(n) === i);
  for (const size of tries) {
    await select.focus();
    await select.pressSequentially(label.slice(0, size), { delay: 40 });
    if (await select.inputValue() === track) return track;
  }
  await expect(select, `the menu did not take "${track}" by keystroke`).toHaveValue(track, { timeout: 5000 });
  return select.inputValue();
}

/** Type `track` into the menu without requiring the control to keep it.
 *
 * For the choices the page is expected to refuse - a different track while a project that already
 * has one is open, where the page says so and puts the menu back on the project's own track - the
 * keystrokes still have to be a person's, and the value afterwards is the page's answer. */
export async function typeTrack(page: Page, track: string): Promise<string> {
  const select = await menu(page);
  const label = String(await select.locator(`option[value="${track}"]`).textContent() || '').trim();
  if (!label) throw new Error(`the track menu offers no "${track}"`);
  await select.focus();
  await select.pressSequentially(label.slice(0, 5), { delay: 40 });
  await page.waitForTimeout(300);
  return select.inputValue();
}

/** Pick the track and wait for the page to say it took it, the way the status line reports it. */
export async function chooseTrackAndSettle(page: Page, track: string): Promise<string> {
  await chooseTrack(page, track);
  await expect.poll(async () => page.evaluate(() => String((window as any).HYT_ROADMAP
    && (window as any).HYT_ROADMAP.state && (window as any).HYT_ROADMAP.state.track || '')),
  { timeout: 15000, message: `the page never took the track "${track}"` }).toBe(track);
  return track;
}
