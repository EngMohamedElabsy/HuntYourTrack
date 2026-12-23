import { expect } from '@playwright/test';

/* A plan with no name is not written to the account: the page holds the work in the browser and
 * opens its naming form, and the write the work needs is the one Create makes under a name the
 * person typed. Several specs press a control that adds a box and then wait for a write - on a
 * plan that has no name yet that write never comes, and the spec reports a timeout that looks
 * like a broken page.
 *
 * This names the plan the way a person does, and says whether it had to. Call it after the press
 * that opened the form, with the response waiter already armed: the waiter has to be listening
 * before Create is pressed.
 */
export async function namePlanIfAsked(page: any, name = 'First Roadmap'): Promise<boolean> {
  const form = page.locator('#hyt-project-form');
  if (!(await form.count())) return false;
  /* The form opens a tick after the press that needed a name - the save, the event, then the box -
     so it is given that tick before the answer is "no form". Reading it instantly said "no form"
     and left the caller waiting for a write that could never come. */
  if (!(await form.isVisible().catch(() => false))) {
    const opened = await form.waitFor({ state: 'visible', timeout: 5000 }).then(() => true).catch(() => false);
    if (!opened) return false;
  }
  await page.locator('#hyt-project-name').fill(name);
  await page.getByRole('button', { name: /^Create$/ }).first().click();
  await expect(form).toBeHidden({ timeout: 20000 });
  return true;
}
