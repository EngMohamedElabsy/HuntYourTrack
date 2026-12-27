import { test, expect, Page } from '@playwright/test';
import { signIn as signInShared } from './support/sign-in';
import fs from 'fs';
import path from 'path';
import { shot } from './support/shots';

/* A finished step becomes the skills its course teaches, and nothing else does.
 *
 * The rule this holds (docs/project/roadmap-projects-brief.md, slice 4): a skill is written only
 * when a step is marked done AND the course he names for that step is one the ladder lists under
 * that step, and the skills come from the catalogue's own row for that course. Nothing is awarded
 * from a payload that only says "give me these skills", and a course the step does not list earns
 * nothing.
 *
 * The steps this file drives are found by the property it needs, not by name: the shipped ladder
 * and catalogue are read, and the first step whose node lists two courses that BOTH publish skills
 * is the one the picker is tested on. Picking a course by hand is how this spec first asserted an
 * award that could not happen - the course it named had lost its skill when the matcher was fixed.
 */

const LITE = 'http://127.0.0.1:4322';
const API = LITE + '/api/v1';
const SITE = 'http://127.0.0.1:4321';
const PW = 'HuntYourTrack2026!';
const STAMP = Date.now();

test.setTimeout(120_000);

const ROOT = path.join(__dirname, '..');
const LADDERS = JSON.parse(fs.readFileSync(path.join(ROOT, 'frontend/data/track-ladders.json'), 'utf8'));
const CATALOGUE = JSON.parse(fs.readFileSync(path.join(ROOT, 'frontend/data/courses-catalog.json'), 'utf8'));
const byId = new Map((Array.isArray(CATALOGUE) ? CATALOGUE : CATALOGUE.courses).map((c: any) => [String(c.id), c]));
const skillsOf = (id: string): string[] => {
  const row = byId.get(String(id));
  return row && Array.isArray(row.skills) ? row.skills.filter(Boolean) : [];
};

type Step = { track: string; stepId: string; courses: string[]; skills: string[][] };

/* Every step whose node lists exactly two courses, with the skills each course publishes. */
const twoCourseSteps: Step[] = [];
for (const track of LADDERS.tracks || []) {
  for (const layer of track.layers || []) {
    (layer.nodes || []).forEach((node: any, i: number) => {
      const courses = (node.courses || []).map(String);
      if (courses.length !== 2) return;
      twoCourseSteps.push({
        track: String(track.id),
        stepId: `step:${track.id}:${layer.n}:${i + 1}`,
        courses,
        skills: courses.map(skillsOf),
      });
    });
  }
}

/* The case the picker exists for: both courses publish, so naming one awards and naming the other
   awards a different set. */
const BOTH = twoCourseSteps.find((s) => s.skills[0].length > 0 && s.skills[1].length > 0);
/* The common case across the ladders: a step whose courses publish nothing at all. */
const NONE = twoCourseSteps.find((s) => s.skills[0].length === 0 && s.skills[1].length === 0);

async function call(p: string, opts: { method?: string; token?: string; body?: any } = {}) {
  const res = await fetch(API + p, {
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
  return j.token || (j.data && j.data.token) || '';
}

async function freshStudent(tag: string) {
  const email = `skills.spec.${STAMP}.${tag}@huntyourtrack.local`;
  const reg = await call('/auth/register', {
    method: 'POST',
    body: { email, password: PW, name: 'Salma Fathy', role: 'student' },
  });
  expect(reg.status, `register: ${reg.text}`).toBeLessThan(300);
  return { email, token: tokenOf(reg) };
}

async function signIn(page: Page, email: string) {
  /* Same as roadmap-projects: pages from SITE, API from LITE, and the base written first. */
  await page.addInitScript((base: string) => {
    try { window.localStorage.setItem('hytApiBase', base); } catch (e) { /* storage blocked */ }
  }, API);
  await signInShared(page, email, { origin: SITE, api: LITE });
}

/* The plan the ladder lays out for a track, on My plan. */
async function openPlan(page: Page, track: string, stepId: string) {
  await page.goto(`${SITE}/pages/roadmap.html?api=${LITE}`);
  await page.waitForFunction(
    () => {
      const el = document.getElementById('hyt-rm-track') as HTMLSelectElement | null;
      return !!el && Array.from(el.options).filter((o) => o.value).length > 1;
    },
    null,
    { timeout: 25000 },
  );
  /* The value is read from the menu rather than assumed: the option list is the page's. */
  const chosen = await page.evaluate((wanted: string) => {
    const el = document.getElementById('hyt-rm-track') as HTMLSelectElement | null;
    if (!el) return '';
    const values = Array.from(el.options).map((o) => o.value).filter(Boolean);
    return values.indexOf(wanted) >= 0 ? wanted : values[0];
  }, track);
  expect(chosen, 'the track menu offers no track to open').toBeTruthy();
  await page.selectOption('#hyt-rm-track', chosen);
  /* The ladder is an offer now: a board that holds nothing shows the offer, and pressing it is what
     puts the steps on. An account that already holds this track's plan gets the steps without one,
     so wait for whichever the page gives and press the offer only when it is there. */
  /* The wait is unchanged - either shape, twenty-five seconds - and what changed is what a failure
     says. It used to end as a bare waitForFunction timeout, which could not tell an empty board
     with no offer from a board whose steps never drew from a band drawn with its button dropped;
     three attempts in one day ended that way and each one cost a separate investigation. On a
     timeout the board is read and the failure names the shape it expected and the shape it saw. */
  try {
    await page.waitForFunction(
      () => !!document.querySelector('#hyt-graph .hyt-node.step')
        || Array.from(document.querySelectorAll('#hyt-graph button'))
          .some((b) => /Put all \d+ steps on my plan/.test(b.textContent || '')),
      null,
      { timeout: 25000 },
    );
  } catch (err) {
    const seen = await page.evaluate(() => {
      const state = (window as any).HYT_ROADMAP && (window as any).HYT_ROADMAP.state;
      return {
        nodes: document.querySelectorAll('#hyt-graph .hyt-node.step').length,
        offer: Array.from(document.querySelectorAll('#hyt-graph button'))
          .some((b) => /Put all \d+ steps on my plan/.test(b.textContent || '')),
        bands: document.querySelectorAll('#hyt-graph .hyt-band').length,
        layout: state ? String(state.layout || '') : '(no state)',
        ids: state && Array.isArray(state.ids) ? state.ids.length : -1,
        buttons: Array.from(document.querySelectorAll('#hyt-graph button'))
          .map((b) => (b.textContent || '').replace(/\s+/g, ' ').trim())
          .filter(Boolean)
          .slice(0, 6),
      };
    });
    throw new Error(
      'the board showed neither shape after the track was chosen - expected a step node on the plan'
      + ' or the offer "Put all N steps on my plan"; saw none of either. Board at that moment:'
      + ` nodes ${seen.nodes}, offer ${seen.offer}, bands ${seen.bands}, layout "${seen.layout}",`
      + ` ids ${seen.ids}, buttons [${seen.buttons.join(' | ') || 'none'}]`
      + ` (the wait itself ended: ${String((err as Error) && (err as Error).message || err).split('\n')[0]})`,
    );
  }
  const offer = page.locator('#hyt-graph').getByRole('button', { name: /Put all \d+ steps on my plan/ });
  if (await offer.count()) await offer.click();
  await page.waitForFunction(
    (wanted: string) => !!document.querySelector(`[data-done="${wanted}"]`),
    stepId,
    { timeout: 25000 },
  );
}

const cardLine = (page: Page) => page.evaluate(() => {
  const line = document.querySelector('.hyt-node-course');
  return line ? (line.textContent || '').replace(/\s+/g, ' ').trim() : '';
});

test('a named course earns its skills, a different one changes them, and un-marking takes them back', async ({ browser }) => {
  expect(BOTH, 'no step in the ladder has two courses that both publish a skill').toBeTruthy();
  const step = BOTH as Step;
  const [courseA, courseB] = step.courses;

  const student = await freshStudent('award');
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage();
  await signIn(page, student.email);
  await openPlan(page, step.track, step.stepId);

  /* nothing is awarded for a step nobody has finished */
  let read = await call('/roadmap/skills', { token: student.token });
  expect(read.json.count, 'a fresh account already holds skills').toBe(0);

  /* marking it done asks which course, because the step lists two */
  await page.locator(`[data-done="${step.stepId}"]`).first().click({ force: true });
  await expect.poll(() => cardLine(page), { timeout: 10000 })
    .toContain('Which course did you do');
  read = await call('/roadmap/skills', { token: student.token });
  expect(read.json.count, 'a step with no course named earned something').toBe(0);
  await page.screenshot({ path: shot('skills-unnamed-1280.png'), fullPage: false });

  /* naming one writes its skills, with the course they came from */
  await page.locator(`[data-pick="${step.stepId}"][data-course="${courseA}"]`).first().click({ force: true });
  await expect.poll(async () => (await call('/roadmap/skills', { token: student.token })).json.count, {
    message: 'naming the course awarded nothing', timeout: 15000,
  }).toBeGreaterThan(0);
  read = await call('/roadmap/skills', { token: student.token });
  const firstSet = read.json.skills.map((r: any) => r.skill).sort();
  expect(firstSet).toEqual(step.skills[0].slice().sort());
  for (const row of read.json.skills) {
    expect(row.step).toBe(step.stepId);
    expect(row.courseId).toBe(courseA);
  }
  await page.screenshot({ path: shot('skills-named-1280.png'), fullPage: false });

  /* naming the other course replaces the first course's skills with its own */
  await page.locator(`[data-pick="${step.stepId}"][data-course="${courseB}"]`).first().click({ force: true });
  await expect.poll(async () => {
    const now = await call('/roadmap/skills', { token: student.token });
    return now.json.skills.map((r: any) => r.courseId).filter((id: string) => id !== courseB).length;
  }, { message: 'the first course still stands behind the step', timeout: 15000 }).toBe(0);
  read = await call('/roadmap/skills', { token: student.token });
  expect(read.json.skills.map((r: any) => r.skill).sort()).toEqual(step.skills[1].slice().sort());

  /* un-marking the step removes exactly what it wrote */
  await openPlan(page, step.track, step.stepId);
  await page.locator(`[data-done="${step.stepId}"]`).first().click({ force: true });
  await expect.poll(async () => (await call('/roadmap/skills', { token: student.token })).json.count, {
    message: 'reopening the step left its skills behind', timeout: 15000,
  }).toBe(0);
  await ctx.close();
});

test('a step whose course publishes nothing earns nothing, and says which course it was', async ({ browser }) => {
  expect(NONE, 'no step in the ladder has two courses that publish nothing').toBeTruthy();
  const step = NONE as Step;

  const student = await freshStudent('nothing');
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage();
  await signIn(page, student.email);
  await openPlan(page, step.track, step.stepId);

  await page.locator(`[data-done="${step.stepId}"]`).first().click({ force: true });
  await expect.poll(() => cardLine(page), { timeout: 10000 }).toContain('Which course did you do');
  await page.locator(`[data-pick="${step.stepId}"][data-course="${step.courses[0]}"]`).first().click({ force: true });

  /* the step names the course it was, and earns nothing: the state most steps are in */
  await expect.poll(() => cardLine(page), { timeout: 10000 }).toContain('Course you did');
  const read = await call('/roadmap/skills', { token: student.token });
  expect(read.json.count, 'a course that publishes nothing awarded something').toBe(0);
  await page.screenshot({ path: shot('skills-earns-nothing-1280.png'), fullPage: false });
  await ctx.close();
});

test('a course the step does not list earns nothing, and a listed one does', async () => {
  expect(BOTH, 'no step in the ladder has two courses that both publish a skill').toBeTruthy();
  const step = BOTH as Step;
  const student = await freshStudent('membership');
  const FOREIGN = 'coursera-2E2BMkv2Ee6pFg5BQAqraQ';
  const plan = (courseId: string) => ({
    ids: [step.stepId],
    done: { [step.stepId]: { at: '2026-12-17' } },
    stepCourses: { [step.stepId]: courseId },
    folderName: 'Membership check',
  });

  /* a real course, from another step's node: the pair is not real, so nothing is awarded */
  let saved = await call('/roadmap', { method: 'PUT', token: student.token, body: { track: step.track, roadmap: plan(FOREIGN) } });
  expect(saved.status, saved.text).toBe(200);
  let read = await call('/roadmap/skills', { token: student.token });
  expect(read.json.count, 'a course the step does not list was honoured').toBe(0);

  /* one the step does list: awarded, and the row names that course */
  saved = await call('/roadmap', {
    method: 'PUT', token: student.token,
    body: { track: step.track, roadmap: plan(step.courses[0]), projectId: saved.json.projectId },
  });
  expect(saved.status, saved.text).toBe(200);
  read = await call('/roadmap/skills', { token: student.token });
  expect(read.json.count).toBeGreaterThan(0);
  expect(new Set(read.json.skills.map((r: any) => r.courseId))).toEqual(new Set([step.courses[0]]));
});

test('the profile draws the skills only while the course page switch is open', async ({ browser }) => {
  const student = await freshStudent('gate');
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage();
  await signIn(page, student.email);

  await page.goto(`${SITE}/pages/profile.html?api=${LITE}`);
  await page.waitForTimeout(2500);
  const gate = await page.evaluate(() => ({
    closed: !!(window.HYT_COURSE_SKILLS && window.HYT_COURSE_SKILLS.skillsGroupOpen() === false),
    blocks: document.querySelectorAll('.pf-skills').length,
  }));
  expect(gate.closed, 'the course page switch is open, so this test is not checking the gated state').toBe(true);
  expect(gate.blocks, 'the skills block drew while the skills are not publishable').toBe(0);
  await page.screenshot({ path: shot('skills-profile-gated-1280.png'), fullPage: false });
  await ctx.close();
});
