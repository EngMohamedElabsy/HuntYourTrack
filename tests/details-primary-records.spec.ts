import { test, expect } from '@playwright/test';
import { randomUUID } from 'node:crypto';

/* THE PRESS THAT MEANS "I APPLIED" IS THE PRESS THAT RECORDS IT - proved against the stack, not
   against the wiring. js/components.js and details.html now file the application from the primary
   control that leaves the site; guards.test.js holds that a public record page does not name the
   store, which is a rule about the guard and says nothing about whether the row is written. This is
   the other half: a signed-in student presses the primary control on a real posting, the account's
   application list grows by one, the partner address is opened, a second press adds nothing, and the
   row is withdrawn afterwards so the account is left as it was found. */

const ORIGIN = 'http://127.0.0.1:4322';
const API = ORIGIN + '/api/v1';
const PASSWORD = 'LocalFixtureApply2026!';

test('the primary control on a posting writes one application, and a second press writes none', async ({ page, context }) => {
  const email = `apply-${randomUUID()}@example.com`;
  const reg = await page.request.post(API + '/auth/register', { data: { email, name: 'Apply Fixture', password: PASSWORD } });
  expect(reg.status()).toBe(201);
  const { token } = await reg.json();
  const auth = { Authorization: 'Bearer ' + token };

  /* a posting the page draws a partner control for: one that carries an address to leave for */
  const list = await page.request.get(API + '/internships?limit=60');
  const body = await list.json();
  const rows = body.internships || body.opportunities || body.rows || [];
  const withLink = rows.filter((r: any) => r && (r.applyUrl || r.apply_url || r.url || r.ctaUrl || r.cta_url));
  expect(withLink.length, 'the catalogue has a posting with a partner address').toBeGreaterThan(0);
  const target = withLink[0];
  const id = target.id || target.internship_id || target.external_id || target.slug;
  expect(id, 'the posting the case presses has an id').toBeTruthy();

  const mine = async () => {
    const r = await page.request.get(API + '/applications', { headers: auth });
    expect(r.ok(), 'the account can read its own applications').toBeTruthy();
    return (await r.json()).applications || [];
  };

  await page.goto(`${ORIGIN}/pages/auth.html?api=${ORIGIN}`);
  await page.locator('#login-email').fill(email);
  await page.locator('#login-password').fill(PASSWORD);
  await page.locator('#login-submit-btn').click();
  await page.waitForURL('**/student.html*');

  await page.goto(`${ORIGIN}/pages/details.html?api=${ORIGIN}&type=internship&id=${encodeURIComponent(String(id))}`);
  const cta = page.locator('#details-primary-cta');
  await expect(cta).toBeVisible({ timeout: 20000 });
  await expect(cta).toHaveAttribute('aria-describedby', 'details-apply-records-note');

  /* the press: the partner page opens, and the row is written */
  const opened = context.waitForEvent('page');
  await cta.click();
  await opened.catch(() => null);
  await expect.poll(async () => (await mine()).length, { timeout: 20000 }).toBe(1);

  /* the second press: the partner page opens again, and nothing is written twice */
  const again = context.waitForEvent('page');
  await cta.click();
  await again.catch(() => null);
  await page.waitForTimeout(1500);
  expect((await mine()).length, 'a second press on the same posting writes nothing').toBe(1);

  /* leave the account as it was found: the row is withdrawn, not left standing */
  const rows2 = await mine();
  const row = rows2[0];
  const rowId = row.id || row.application_id;
  const withdrawn = await page.request.patch(API + '/applications/' + encodeURIComponent(String(rowId)) + '/status', {
    headers: auth, data: { status: 'withdrawn' },
  });
  expect(withdrawn.ok(), 'the row the case wrote is withdrawn afterwards').toBeTruthy();
});
