import { test, expect, Page } from '@playwright/test';
import { shot } from './support/shots';

/* A finished step becomes the skills its course teaches, and nothing else does.
 *
 * The rule this holds (docs/project/roadmap-projects-brief.md, slice 4): a skill is written only
 * when a step is marked done AND the course he names for that step is one the ladder lists under
 * that step, and the skills come from the catalogue's own row for that course. Nothing is awarded
 * from a payload that only says "give me these skills", and a course the step does not list earns
 * nothing.
 *
 * The step used here is step:general:1:2 - "Critical thinking" - because its ladder node lists two
 * courses, which is the case the choice exists for: 179 of the 403 step nodes list two, so a page
 * that picked one by position would name a course the student may never have opened.
 */

const LITE = 'http://127.0.0.1:4322';
const API = LITE + '/api/v1';
const SITE = 'http://127.0.0.1:4321';
const PW = 'HuntYourTrack2026!';
const STAMP = Date.now();

/* Opening the page, choosing a track and reading the API takes longer than the default budget on a
   cold server: this spec drives the real page rather than a fixture. */
test.setTimeout(120_000);

/* A step whose node lists two courses, one of which publishes a skill and one of which does not:
   that is the case the choice exists for, and the case where naming the wrong one earns nothing. */
const TRACK = 'business';
const STEP = 'step:business:1:1';
const COURSE = 'course-corporate-finance-instit-42cd85';
const OTHER_COURSE = 'futurelearn-university-of-strathclyde-understanding-modern-business-and-organisations';
/* a course the ladder lists under a different step, so naming it here must earn nothing */
const FOREIGN = 'course-university-of-florida-ba68b7';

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
  await page.addInitScript((base: string) => {
    try { window.localStorage.setItem('hytApiBase', base); } catch (e) { /* storage blocked */ }
  }, API);
  await page.goto(`${SITE}/pages/auth.html?api=${LITE}`);
  await page.fill('#login-email', email);
  await page.fill('#login-password', PW);
  await page.click('#login-submit-btn');
  await page.waitForFunction(
    () => !!(sessionStorage.getItem('hyt_token') || localStorage.getItem('hyt_token')),
    null,
    { timeout: 20000 },
  );
}

/* The plan the ladder lays out for a track, on My plan. */
async function openPlan(page: Page) {
  await page.goto(`${SITE}/pages/roadmap.html?api=${LITE}`);
  await page.waitForFunction(
    () => {
      const el = document.getElementById('hyt-rm-track') as HTMLSelectElement | null;
      return !!el && Array.from(el.options).filter((o) => o.value).length > 1;
    },
    null,
    { timeout: 25000 },
  );
  /* The menu is filled once the catalogue and the ladders answer, and choosing a track lays that
     ladder out on My plan. The value is read from the menu rather than assumed: the option list is
     the page's, and 'general' is only its key here because the ladder file says so. */
  const track = await page.evaluate((wanted: string) => {
    const el = document.getElementById('hyt-rm-track') as HTMLSelectElement | null;
    if (!el) return '';
    const values = Array.from(el.options).map((o) => o.value).filter(Boolean);
    return values.indexOf(wanted) >= 0 ? wanted : values[0];
  }, TRACK);
  expect(track, 'the track menu offers no track to open').toBeTruthy();
  await page.selectOption('#hyt-rm-track', track);
  await page.waitForFunction(
    () => !!document.querySelector('[data-done="step:business:1:1"]'),
    null,
    { timeout: 25000 },
  );
}

test('a named course earns its skills, and un-marking the step takes them back', async ({ browser }) => {
  const student = await freshStudent('award');
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage();
  await signIn(page, student.email);
  await openPlan(page);

  /* nothing is awarded for a step nobody has finished */
  let read = await call('/roadmap/skills', { token: student.token });
  expect(read.json.count, 'a fresh account already holds skills').toBe(0);

  /* marking it done asks which course, because the step lists two */
  /* The done chip sits on the card and is pressed where it is; force because the card's own
     overlay covers part of it at some widths, which is the same press a person makes. */
  await page.locator(`[data-done="${STEP}"]`).first().click({ force: true });
  /* The card carries the question once it is marked: the line is on the card, not in the panel. */
  await expect.poll(async () => page.evaluate(() => {
    const line = document.querySelector('.hyt-node-course.is-open');
    return line ? (line.textContent || '').trim() : '';
  }), { message: 'the marked step does not ask which course it was', timeout: 10000 })
    .toContain('Which course did you do');
  read = await call('/roadmap/skills', { token: student.token });
  expect(read.json.count, 'a step with no course named earned something').toBe(0);
  await page.screenshot({ path: shot('skills-unnamed-1280.png'), fullPage: false });

  /* naming one writes its skills, with the course they came from */
  await page.locator(`[data-pick="${STEP}"][data-course="${COURSE}"]`).first().click({ force: true });
  await expect(page.locator('.hyt-node-course:not(.is-open)').first()).toContainText(/course you did/i);
  /* The award rides on the page's own save, so the read is polled rather than taken the instant the
     card changes: the plan is written first and the rows follow it. */
  await expect.poll(async () => (await call('/roadmap/skills', { token: student.token })).json.count, {
    message: 'naming the course awarded nothing',
    timeout: 15000,
  }).toBeGreaterThan(0);
  read = await call('/roadmap/skills', { token: student.token });
  for (const row of read.json.skills) {
    expect(row.step).toBe(STEP);
    expect(row.courseId).toBe(COURSE);
    expect(String(row.skill || '').trim()).not.toBe('');
  }
  const awarded = read.json.skills.map((r: any) => r.skill);
  expect(awarded.length, 'the awarded set is what the profile would draw').toBeGreaterThan(0);
  await page.screenshot({ path: shot('skills-named-1280.png'), fullPage: false });

  /* The profile obeys the same switch as the course page: a matched skill is not publishable
     anywhere while course-skills.js says it is not, so the block draws nothing - and the machinery
     behind it is still live, which is what the read above proves. */
  await page.goto(`${SITE}/pages/profile.html?api=${LITE}`);
  await page.waitForTimeout(2500);
  const gate = await page.evaluate(() => ({
    closed: !!(window.HYT_COURSE_SKILLS && window.HYT_COURSE_SKILLS.skillsGroupOpen() === false),
    blocks: document.querySelectorAll('.pf-skills').length,
  }));
  expect(gate.closed, 'the course page switch is closed, so this test is checking the gated state').toBe(true);
  expect(gate.blocks, 'the skills block drew while the skills are not publishable').toBe(0);
  await page.screenshot({ path: shot('skills-profile-gated-1280.png'), fullPage: false });

  /* un-marking the step removes exactly what it wrote */
  await openPlan(page);
  await page.locator(`[data-done="${STEP}"]`).first().click({ force: true });
  await expect.poll(async () => (await call('/roadmap/skills', { token: student.token })).json.count, {
    message: 'reopening the step left its skills behind',
    timeout: 15000,
  }).toBe(0);
  await ctx.close();
});

test('a course the step does not list earns nothing, and a listed one does', async ({ browser }) => {
  const student = await freshStudent('membership');
  const plan = (courseId: string) => ({
    ids: [STEP],
    done: { [STEP]: { at: '2026-12-17' } },
    stepCourses: { [STEP]: courseId },
    folderName: 'Membership check',
  });

  /* a real course, from another step's node: the pair is not real, so nothing is awarded */
  let saved = await call('/roadmap', { method: 'PUT', token: student.token, body: { track: TRACK, roadmap: plan(FOREIGN) } });
  expect(saved.status, saved.text).toBe(200);
  let read = await call('/roadmap/skills', { token: student.token });
  expect(read.json.count, 'a course the step does not list was honoured').toBe(0);

  /* one the step does list: awarded, and the row names that course */
  saved = await call('/roadmap', {
    method: 'PUT',
    token: student.token,
    body: { track: TRACK, roadmap: plan(COURSE), projectId: saved.json.projectId },
  });
  expect(saved.status, saved.text).toBe(200);
  read = await call('/roadmap/skills', { token: student.token });
  expect(read.json.count).toBeGreaterThan(0);
  expect(new Set(read.json.skills.map((r: any) => r.courseId))).toEqual(new Set([COURSE]));

  /* changing which course he did drops the first course's rows */
  await call('/roadmap', {
    method: 'PUT',
    token: student.token,
    body: { track: TRACK, roadmap: plan(OTHER_COURSE), projectId: saved.json.projectId },
  });
  read = await call('/roadmap/skills', { token: student.token });
  for (const row of read.json.skills) expect(row.courseId).toBe(OTHER_COURSE);
});
