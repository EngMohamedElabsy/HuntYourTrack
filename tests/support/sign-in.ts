import { randomUUID } from 'node:crypto';
import type { APIRequestContext, Locator, Page } from '@playwright/test';

/* One sign-in, for every spec that needs a real session.
 *
 * WHY THIS EXISTS. Twelve specs each had their own copy of these lines, and every copy waited for
 * the token in storage. The token is written BEFORE the page starts leaving auth.html: measured on
 * this build, the token was there at 614ms and the workspace document was not requested until
 * 643ms. So a spec that issued its own goto straight afterwards aborted the navigation that was
 * already starting, and CI reported net::ERR_ABORTED at a page.goto on a diff that could not reach
 * it - five times on 17 Dec, in three different specs, at employer.html and admin.html.
 *
 * The fix belongs in one place: this returns only once the page has actually left auth.html, so no
 * caller has to know that the session and the navigation are two different moments.
 */

export const LITE_ORIGIN = 'http://127.0.0.1:4322';
export const DEMO_PASSWORD = 'HuntYourTrack2026!';

type SignInOptions = {
  /* The seeded demo accounts share one password; a spec that registered its own account passes it. */
  password?: string;
  /* Where the page should be once the sign-in is done, when the spec needs a particular workspace.
     The default is "anywhere but the sign-in page", which is what the settle needs. */
  landing?: RegExp;
  /* Where the sign-in page itself is served from, and which API it is pointed at. They are separate
     because a couple of specs load pages from the static server on 4321 with ?api= pointing at the
     lite server on 4322, and the session lives in the storage of the origin that signed in. */
  origin?: string;
  api?: string;
};

export async function signIn(page: Page, email: string, options: SignInOptions = {}): Promise<void> {
  const origin = options.origin || LITE_ORIGIN;
  const api = options.api || origin;
  await page.goto(`${origin}/pages/auth.html?api=${api}`);
  await page.fill('#login-email', email);
  await page.fill('#login-password', options.password || DEMO_PASSWORD);
  await page.click('#login-submit-btn');
  /* A 429 on sign-in is the limiter, not a wrong password: the page says so and the session never
     arrives, so the wait below would spend twenty seconds and report a timeout that names the wrong
     thing. When the page says it, wait the second the server asked for and press once more - the
     same contract the register helper follows. */
  const refused = await page.waitForFunction(
    () => {
      if (sessionStorage.getItem('hyt_token') || localStorage.getItem('hyt_token')) return 'session';
      const text = (document.body && document.body.innerText) || '';
      return /Too many (attempts|requests)/i.test(text) ? 'refused' : false;
    },
    null,
    { timeout: 20000 },
  ).then((handle) => handle.jsonValue());
  if (refused === 'refused') {
    await page.waitForTimeout(1200);
    await page.click('#login-submit-btn');
    await page.waitForFunction(
      () => !!(sessionStorage.getItem('hyt_token') || localStorage.getItem('hyt_token')),
      null,
      { timeout: 20000 },
    );
  }
  /* The session is in storage and the page is still on auth.html: this is the window a caller's own
     goto would abort. Waiting here is the settle; it is not a longer timeout for a slow page. */
  await page.waitForURL(options.landing || ((url) => !/auth\.html/.test(url.pathname)), { timeout: 20000 });
}

/* Registering an account, for every spec that needs one of its own.
 *
 * WHY THIS EXISTS. The same six lines were copied into about eleven specs: post to
 * /api/v1/auth/register, assert 201, then sign in with the address that was just made. Eleven
 * copies is eleven places the shape can drift, and a change to how accounts are made has to be
 * made eleven times. The address is unique per call because the suite shares one lite server
 * across both projects and several specs make more than one account in a run.
 */
type RegisterOptions = { name?: string; email?: string; password?: string; faculty?: string };

/* One implementation, two actors, and each actor is its own export on purpose: a helper that
   registers "a student, or an employer if you pass a flag" is a helper nobody can read at the call
   site, and the role is a property of the actor rather than of the call. The role used to be an
   option here; the one caller that passed it passed the default, and it no longer does. */
async function registerAccount(
  request: APIRequestContext,
  role: 'student' | 'employer',
  options: RegisterOptions,
): Promise<{ email: string; password: string; status: number; token: string }> {
  const email = options.email || `${role}-${randomUUID()}@example.test`;
  const password = options.password || DEMO_PASSWORD;
  /* The API refuses more than 120 requests a minute from one client, and this suite registers an
     account per test: parallel shards reach that ceiling and about fifty tests failed at sign-up
     with 429, which read as product damage in the red count. The refusal is the limiter working,
     and its envelope says what a client does about it - wait retryAfter and retry once - so this
     does exactly that, once, and only for 429. Any other status is returned to the caller unchanged,
     so a spec that asserts on 201 still sees what the server said. */
  const post = () => request.post(`${LITE_ORIGIN}/api/v1/auth/register`, {
    data: { name: options.name || 'Test Account', email, password, role, faculty: options.faculty },
  });
  let response = await post();
  if (response.status() === 429) {
    const body = await response.json().catch(() => ({} as { retryAfter?: number }));
    const wait = Math.min(5, Math.max(1, Number(body && body.retryAfter) || 1));
    await new Promise((resolve) => setTimeout(resolve, wait * 1000));
    response = await post();
  }
  /* The token comes back with the row, and a spec that wants to write a profile before the page
     signs in (an avatar, a bio), or to seed the session without driving the form, needs it. */
  let token = '';
  try { token = String((await response.json()).token || ''); } catch { token = ''; }
  return { email, password, status: response.status(), token };
}

export async function registerStudent(request: APIRequestContext, options: RegisterOptions = {}) {
  return registerAccount(request, 'student', options);
}

export async function registerEmployer(request: APIRequestContext, options: RegisterOptions = {}) {
  return registerAccount(request, 'employer', options);
}

/* An admin cannot be registered - the API refuses a self-registered admin by design ("Admin
   accounts can only be provisioned by an existing admin") - so the admin fixture is a sign-in as
   the seeded head admin, not a registration. It is a separate export for the same reason as the
   two above: it is a different actor, and the file that uses it should say so. A function named
   registerAdmin that does not register would be read as "admins can be registered" by everyone
   who opens this module. */
export const SEEDED_ADMIN_EMAIL = 'youssef.kamal@example.com';

/* Pressing a control that only exists while a pointer is over its card.
 *
 * WHY THIS EXISTS. A card on the roadmap board reveals its controls on hover. Playwright's
 * actionability check asks document.elementFromPoint for the button's centre without moving a
 * pointer there, gets the card article back, and reports "intercepts pointer events" until the
 * thirty-second timeout - on a control that a person presses without thinking. A real mouseMoved
 * to that point makes the card reveal its controls, and a real press at the same coordinates opens
 * the thing. The card is right and the harness is wrong, so the fix belongs here rather than in
 * the card: a change made to satisfy an actionability check is a regression made for a fake
 * reason.
 */
export async function clickWithPointer(page: Page, target: Locator): Promise<void> {
  await target.scrollIntoViewIfNeeded();
  const first = await target.boundingBox();
  if (!first) throw new Error('the control has no box to aim at');
  await page.mouse.move(first.x + first.width / 2, first.y + first.height / 2);
  /* the reveal can move the control a little (the card follows the pointer), so the press aims at
     the box measured after the pointer is already there */
  const box = (await target.boundingBox()) || first;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
}
