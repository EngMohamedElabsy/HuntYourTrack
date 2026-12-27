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
  /* The menu is painted more than once - the API's tracks first, the catalogue's when they land -
     and a repaint takes the focus with it, so a single pass of keystrokes can land on nothing and
     leave the control on its previous option. Measured 27 December on the lite origin: typing the
     label left the value on "Other". Each pass re-reads the label and refocuses, and only the last
     one is allowed to fail, so a menu that really refuses the track still says so by name. */
  for (let pass = 0; pass < 3; pass++) {
    for (const size of tries) {
      const live = String(await select.locator(`option[value="${track}"]`).textContent() || '').trim();
      if (!live) throw new Error(`the track menu offers no "${track}"`);
      await select.focus();
      await page.waitForTimeout(150);
      await select.focus();
      await select.pressSequentially(live.slice(0, size), { delay: 40 });
      if (await select.inputValue() === track) return track;
    }
    await page.waitForTimeout(400);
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

/** Pick a track that actually carries a ladder, by keystroke, and say which one it was.
 *
 * These specs are about the ladder's boxes, and naming the track that happens to carry one today
 * is a dependency on the catalogue rather than a measurement: "agriculture" was the track they
 * named, and it stopped carrying the ladder for a day when a duplicate fold moved its courses.
 * The product has no surface that says which tracks have a ladder; the closest thing is the
 * "Put all N steps on my plan" offer on the band, which is drawn from the ladder the chosen track
 * carries. So this walks the menu in the order the page shows it, takes each track the way a person
 * does, and stops on the first one that draws the offer. It fails only when no track in the menu
 * offers a ladder at all.
 *
 * The page fetches the ladders once on boot, so the offer is drawn with the track rather than after
 * a request; the wait per track is short on purpose and bounded, and the total is capped so a menu
 * of thirty-one ladderless tracks still fails in the test's own words instead of its clock.
 */
export async function chooseTrackWithLadder(page: Page): Promise<string> {
  const tracks = await trackOptions(page);
  if (!tracks.length) throw new Error('the track menu offers no track, so there is no ladder to find');
  /* WHICH TRACK HAS A LADDER IS READ, NOT TYPED. Naming "agriculture" failed at the name the day the
     duplicate fold emptied that ladder, and the page offers no list of laddered tracks, so the list
     is the authored data itself: frontend/data/track-ladders.json, the same file the page fetches.
     A menu track carries a ladder when a ladder names it, either as its id or in its courseTracks.
     The track is then taken by keystroke and the "Put all N steps on my plan" offer has to appear -
     that offer is the measurement, and it is what fails if the ladder is not really there. */
  const res = await page.request.get(new URL('/data/track-ladders.json', page.url()).toString());
  if (!res.ok()) throw new Error(`the ladders could not be read to find a track: ${res.status()}`);
  const ladders = await res.json();
  const named = new Set<string>();
  for (const ladder of ladders.tracks || []) {
    if (ladder.id) named.add(String(ladder.id));
    for (const t of ladder.courseTracks || []) named.add(String(t));
  }
  const withLadder = tracks.filter((t) => named.has(t));
  if (!withLadder.length) {
    throw new Error(`no track in the menu carries a ladder: ${tracks.join(', ')}`);
  }
  const track = withLadder[0];
  await chooseTrack(page, track);
  /* THE LADDER ARRIVING IS THE MEASUREMENT, and it arrives in one of two shapes: the offer ("Put all
     N steps on my plan") on a plan that is still empty, or the boxes themselves on a plan the page
     seeds from the ladder. Requiring the offer alone was wrong for the flow that creates a project
     first - measured 27 December on roadmap-projects, where the track choice seeds the boxes and no
     offer is ever drawn - and this is the same either-or tests/roadmap-canvas-controls.spec.ts
     already makes. Neither shape means the track carries no ladder, which is what fails here. */
  await expect.poll(async () => {
    if (await page.locator('.hyt-node').first().isVisible().catch(() => false)) return 'boxes';
    if (await page.locator('#hyt-graph').getByRole('button', { name: /Put all \d+ steps on my plan/ }).count()) return 'offer';
    return '';
  }, { timeout: 25000, message: `choosing "${track}" drew neither the ladder offer nor a box, so that track's ladder never arrived` }).not.toBe('');
  return track;
}

/** A track from the menu that is not `track`, for the cases that need a second, different one. */
export async function anotherTrack(page: Page, track: string): Promise<string> {
  const tracks = await trackOptions(page);
  const other = tracks.find((t) => t !== track);
  if (!other) throw new Error(`the track menu offers only "${track}", so there is no second track`);
  return other;
}
