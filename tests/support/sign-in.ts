import type { Page } from '@playwright/test';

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
  await page.waitForFunction(
    () => !!(sessionStorage.getItem('hyt_token') || localStorage.getItem('hyt_token')),
    null,
    { timeout: 20000 },
  );
  /* The session is in storage and the page is still on auth.html: this is the window a caller's own
     goto would abort. Waiting here is the settle; it is not a longer timeout for a slow page. */
  await page.waitForURL(options.landing || ((url) => !/auth\.html/.test(url.pathname)), { timeout: 20000 });
}
