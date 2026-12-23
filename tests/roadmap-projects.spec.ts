import { test, expect, Page } from '@playwright/test';
import { signIn as signInShared } from './support/sign-in';
import { shot } from './support/shots';

/* A plan is a project, and a project has a name.
 *
 * The defect this holds: a plan was one row per account per track, so a student who started a
 * second plan on the same track wrote over the first - there was one key, and the key was the
 * track. The student asked for folders of projects inside My Roadmap (16 Dec voice note), which
 * needs more than one row per track, a name on each row, and a Save that puts the thing he named
 * into the container.
 *
 * The flow these cases drive is the one on the page: + New project, a name and a track, the list
 * of what the project still needs, Save, and the project in Projects. Nothing is stubbed: the
 * account is registered through the product's own route, the sign-in is the sign-in page, and the
 * rows are read back from /roadmaps.
 */

/* The picker is a combobox since 23 December: #hyt-roadmap-pick opens it, the plans are rows in
 * #hyt-roadmap-pick-list (data-pick="doc" with data-id, data-pick="first" for the way out), and a
 * plan opens by pressing its row. This file read the <option> elements of a select that no longer
 * exists, so every case here waited twenty-five seconds for a shelf the page had already drawn.
 * These helpers read and press the rows - the same ones roadmap-project-files.spec.ts uses - so
 * each case keeps the fact it was written for without depending on the control's shape. */
const openPicker = async (page: Page) => {
  const list = page.locator('#hyt-roadmap-pick-list');
  if (await list.isVisible().catch(() => false)) return;
  await page.locator('#hyt-roadmap-pick').click();
  await expect(list).toBeVisible({ timeout: 20000 });
};
const pickerNames = async (page: Page) => {
  await openPicker(page);
  return page.locator('#hyt-roadmap-pick-list .hyt-roadmap-pick-row[data-pick="doc"]')
    .evaluateAll((els: Element[]) => els.map((e) => ((e as HTMLElement).textContent || '').trim()).join('|'));
};
const choosePlan = async (page: Page, id: string) => {
  await openPicker(page);
  await page.locator('#hyt-roadmap-pick-list .hyt-roadmap-pick-row[data-id="' + id + '"]').first().click();
};

const LITE = 'http://127.0.0.1:4322';
const API = LITE + '/api/v1';
const SITE = 'http://127.0.0.1:4321';
const PW = 'HuntYourTrack2026!';
const STAMP = Date.now();

async function call(path: string, opts: { method?: string; token?: string; body?: any } = {}) {
  const res = await fetch(API + path, {
    method: opts.method || 'GET',
    headers: Object.assign(
      { 'Content-Type': 'application/json' },
      opts.token ? { Authorization: 'Bearer ' + opts.token } : {},
    ),
    body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
  });
  const text = await res.text();
  let json: any = null;
  try { json = JSON.parse(text); } catch { /* not json */ }
  return { status: res.status, json, text };
}

function tokenOf(r: { json: any }) {
  const j = r.json || {};
  return j.token || (j.data && j.data.token) || (j.session && j.session.token) || '';
}

/* A student of this run's own, so the projects this spec makes cannot be read as another spec's
   rows and cannot break one that counts them. */
async function freshStudent(tag: string) {
  const email = `projects.spec.${STAMP}.${tag}@huntyourtrack.local`;
  const reg = await call('/auth/register', {
    method: 'POST',
    body: { email, password: PW, name: 'Nour Hassan', role: 'student', faculty: 'Computers and Information' },
  });
  expect(reg.status, `register: ${reg.text}`).toBeLessThan(300);
  return { email, token: tokenOf(reg) };
}

async function signIn(page: Page, email: string) {
  /* This spec loads its pages from the static server and points them at the lite API, and the
     session lives in the storage of whichever origin signed in - so the sign-in has to happen on
     SITE, and the base has to be written before the first page script runs. */
  await page.addInitScript((base: string) => {
    try { window.localStorage.setItem('hytApiBase', base); } catch (e) { /* storage blocked */ }
  }, API);
  await signInShared(page, email, { origin: SITE, api: LITE });
  await page.goto(`${SITE}/pages/roadmap.html?api=${LITE}`);
  await expect(page.locator('#hyt-roadmap-surface')).toBeVisible({ timeout: 20000 });
}

/* The track menu the canvas already offers, and the option the naming box should be able to
   offer: the box is filled from that menu, so a track the menu has is a track the box has. */
async function pickTrack(page: Page) {
  const select = page.locator('#hyt-rm-track');
  await expect(select).toBeVisible({ timeout: 20000 });
  /* the menu is filled once the catalogue and the ladders have answered, which is a moment after
     the surface is on screen: reading it too early reports a page with no tracks at all */
  await page.waitForFunction(
    () => {
      const el = document.getElementById('hyt-rm-track') as HTMLSelectElement | null;
      return !!el && Array.from(el.options).filter((o) => o.value).length > 0;
    },
    null,
    { timeout: 25000 },
  );
  const values = await select.locator('option').evaluateAll((els) =>
    els.map((e) => (e as HTMLOptionElement).value).filter(Boolean));
  expect(values.length, 'the track menu offers no track').toBeGreaterThan(0);
  return values[1] || values[0];
}

async function startProject(page: Page, name: string) {
  /* New project lives on the Projects tab now: its link opens this form on the roadmap, so the
     form is opened the way that link does - on the roadmap page, not wherever the spec happens to
     be standing (the shelf is a page of its own, and it has no form). */
  if (page.url().indexOf('/pages/roadmap.html') < 0) {
    await page.goto(SITE + '/pages/roadmap.html');
    await page.waitForFunction(() => !!(window as any).HYT_ROADMAP_SURFACE, null, { timeout: 30000 });
    /* a project is made on the track the page is showing, and the track menu is the page's own:
       after a navigation it is the remembered one, and this waits for it rather than racing it */
    if (!(await page.locator('#hyt-rm-track').inputValue())) {
      const values = await page.locator('#hyt-rm-track option').evaluateAll((els: Element[]) =>
        els.map((e) => (e as HTMLOptionElement).value).filter(Boolean));
      if (values.length) await page.locator('#hyt-rm-track').selectOption(values[0]);
      await page.waitForTimeout(700);
    }
  }
  await page.evaluate(() => (window as any).HYT_ROADMAP_SURFACE.openProjectForm());
  await expect(page.locator('#hyt-project-form')).toBeVisible({ timeout: 25000 });
  await page.fill('#hyt-project-name', name);
  /* the form asks for a name only: the track is the one chosen on the page, beside the search
     box. There is no track field in this form, and a locator for one waited out the whole test. */
  await page.click('#hyt-project-create');
  await expect(page.locator('#hyt-project-form')).toBeHidden();
}

/* A project starts empty: the ladder is an offer on the band, not a board full of boxes the person
   did not place. The steps still have to get onto the plan, so this is the path a person takes. */
async function takeLadder(page: Page) {
  const offer = page.locator('#hyt-graph').getByRole('button', { name: /Put all \d+ steps on my plan/ });
  await expect(offer).toBeVisible({ timeout: 20000 });
  await offer.click();
  await expect.poll(async () => page.locator('#hyt-graph .hyt-node.step').count(), { timeout: 20000 }).toBeGreaterThan(0);
}

for (const viewport of [{ width: 1280, height: 900, tag: '1280' }, { width: 375, height: 812, tag: '375' }]) {
  test(`a named project is saved into Projects, and two projects can share one track, at ${viewport.tag}`, async ({ browser }) => {
    const student = await freshStudent(viewport.tag);
    const ctx = await browser.newContext({ viewport: { width: viewport.width, height: viewport.height } });
    const page = await ctx.newPage();
    await signIn(page, student.email);
    await pickTrack(page);

    /* Projects is its own tab now: the shelf of every project file is a page of its own, and this
       page carries no projects strip any more */
    await expect(page.locator('#hyt-projects-list')).toHaveCount(0);
    await expect(page.locator('.hyt-projects-label')).toHaveCount(0);
    await page.screenshot({ path: shot(`projects-empty-${viewport.tag}.png`), fullPage: false });

    /* a project starts from a name, and what it still needs is on the page. It is begun with no
       track on purpose: a track seeds that track's ladder, and a plan with steps on it is a project
       the account can hold at once. The draft is the state this test is about. */
    const firstName = `Backend in three months ${viewport.tag}`;
    if (await page.locator('#hyt-rm-track option[value=""]').count()) {
      await page.locator('#hyt-rm-track').selectOption('');
      await page.waitForTimeout(400);
    }
    await startProject(page, firstName);
    /* a draft says what it still needs, and there is nothing to press: saving is automatic */
    const missing = page.locator('#hyt-project-missing');
    await expect(missing).toBeVisible();
    const checks = page.locator('.hyt-project-check');
    await expect(checks).toHaveCount(3);
    /* the name is met; the track and the first step are what it still needs */
    await expect(page.locator('.hyt-project-check:not(.is-done)')).toHaveCount(2);
    await expect(page.locator('#hyt-project-save')).toHaveCount(0);
    await page.screenshot({ path: shot(`projects-draft-${viewport.tag}.png`), fullPage: false });

    /* choosing the track meets the track check and seeds that track's ladder, which meets the last
       one: the panel that listed what it needed goes away with it, and the project is on the
       account without a second press */
    const tracks = await page.locator('#hyt-rm-track option').evaluateAll((els: Element[]) =>
      els.map((e) => (e as HTMLOptionElement).value).filter(Boolean));
    await page.locator('#hyt-rm-track').selectOption(tracks[1] || tracks[0]);
    await expect(missing).toBeHidden({ timeout: 20000 });
    /* the project is on the account, so it is on the Projects tab - the shelf that replaced the
       chips row on this page */
    /* The shelf is the picker in the strip: the box that used to open under the row is gone, so the
       roadmaps the account holds are the select's own options, grouped by folder. */
    const shelfNames = () => pickerNames(page);
    await expect.poll(shelfNames, { timeout: 25000 }).toContain(firstName);

    /* a second project on the SAME track: the reason the row id, not the track, is the identity */
    const secondName = `Backend, the fast route ${viewport.tag}`;
    /* the second project is made on the same track. Where the page has already put that track's
       ladder on the canvas it meets its last check at once; where the ladder is still an offer (the
       phone does not seed it) the offer is the press that meets it. */
    await startProject(page, secondName);
    if (await page.locator('#hyt-graph').getByRole('button', { name: /Put all \d+ steps on my plan/ }).count()) {
      await takeLadder(page);
    }
    await expect.poll(shelfNames, { timeout: 25000 }).toContain(secondName);
    const shown = [await shelfNames()];
    expect(shown.join('|')).toContain(firstName);
    /* making a second roadmap leaves the first one open: both are documents */
    await expect(page.locator('#hyt-open-docs')).toContainText(secondName, { timeout: 20000 });
    await expect(page.locator('#hyt-open-docs')).toContainText(firstName);
    /* what is open is a tab: the roadmap you are in shows as a closable document under the strip */
    await expect(page.locator('#hyt-open-docs')).toContainText(firstName, { timeout: 20000 });
    await page.screenshot({ path: shot(`projects-two-${viewport.tag}.png`), fullPage: false });

    /* both are rows on the account, with different ids and the same track */
    const listed = await call('/roadmaps', { token: student.token });
    expect(listed.status, `read back: ${listed.text}`).toBeLessThan(300);
    const rows = (listed.json.roadmaps || []).filter((r: any) => [firstName, secondName].indexOf(r.name) >= 0);
    expect(rows.length, 'both projects are on the account').toBe(2);
    expect(rows[0].projectId).not.toBe(rows[1].projectId);
    expect(rows[0].track).toBe(rows[1].track);

    /* opening one from the picker opens that roadmap's plan - the first, not the second */
    await choosePlan(page, String(rows.find((r: any) => r.name === firstName).projectId));
    await expect.poll(async () => page.evaluate(() => (window as any).HYT_ROADMAP
      && (window as any).HYT_ROADMAP.projectId()), { timeout: 25000 }).toBe(rows.find((r: any) => r.name === firstName).projectId);

    /* a reload of the shelf still shows both: the list is the account's, not this page's memory */
    await page.reload();
    await expect.poll(shelfNames, { timeout: 25000 }).toContain(secondName);

    await ctx.close();
  });
}
