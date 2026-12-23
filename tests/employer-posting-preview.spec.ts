import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';

const origin = 'http://127.0.0.1:4322';

test('the employer preview follows create and edit mode', async ({ page }, testInfo) => {
  const email = `preview-${randomUUID()}@example.com`;
  const password = 'LocalBrowserFixture1!';
  const registration = await page.request.post(`${origin}/api/v1/auth/register`, {
    data: { name: 'Posting Preview Fixture', email, password, role: 'employer' },
  });
  expect(registration.status()).toBe(201);
  await page.goto(`${origin}/pages/auth.html?api=${origin}`);
  await page.locator('#login-email').fill(email);
  await page.locator('#login-password').fill(password);
  await page.locator('#login-submit-btn').click();
  await page.waitForURL('**/employer.html*');

  const title = page.locator('#post-title');
  const postingTitle = 'Data Analyst Internship';
  const previewControl = page.locator('#emp-publish-btn');
  const preview = page.locator('#emp-preview-panel');
  const confirm = preview.locator('#emp-preview-publish');
  const subtitle = preview.locator('#emp-preview-sub');
  const postings = page.locator('#emp-manage-postings-list');
  const row = postings.getByRole('row').filter({ hasText: postingTitle });
  const deadline = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);

  async function fillNewPosting(postTitle: string) {
    await title.fill(postTitle);
    await page.locator('#post-org').fill('Nile Analytics');
    /* #post-location is `required` on the form, and the preview is the form's own submit: with it
       empty the browser refuses the submit and the panel never opens. Measured, not assumed - the
       form reports "post-location: Please fill out this field" and no submit event fires. A real
       employer cannot preview without it either, so the fixture fills it. */
    await page.locator('#post-location').fill('Cairo, Egypt');
    await page.locator('#post-deadline').fill(deadline);
    await page.locator('#post-url').fill('https://example.com/careers/data-analyst');
    await page.locator('#post-description').fill('Work with the reporting team on dashboards and data quality.');
  }

  await page.locator('#quick-post-btn').click();
  await fillNewPosting(postingTitle);
  await previewControl.click();
  await expect(preview).toBeVisible();
  await expect(confirm).toHaveText('Publish this posting');
  await expect(subtitle).toHaveText('The post as it will read once you publish');
  await preview.screenshot({ path: testInfo.outputPath('employer-preview-create.png'), animations: 'disabled' });

  const created = page.waitForResponse((r) => r.request().method() === 'POST' && new URL(r.url()).pathname === '/api/v1/opportunities');
  await confirm.click();
  expect((await created).status()).toBe(201);
  await expect(row).toBeVisible();
  await row.locator('button[data-action="edit"]').click();
  await expect(page.locator('#post-form-heading')).toHaveText('Edit Opportunity');
  await expect(title).toHaveValue(postingTitle);
  await title.fill(`${postingTitle}, revised`);
  await previewControl.click();
  await expect(preview).toBeVisible();
  await expect(confirm).toHaveText('Save changes');
  await expect(subtitle).toHaveText('The post as it will read once you save');
  await preview.screenshot({ path: testInfo.outputPath('employer-preview-edit.png'), animations: 'disabled' });

  const saved = page.waitForResponse((r) => r.request().method() === 'PATCH' && new URL(r.url()).pathname.startsWith('/api/v1/opportunities/'));
  await confirm.click();
  expect((await saved).ok()).toBe(true);
  await expect(row).toContainText(`${postingTitle}, revised`);

  await page.locator('#new-posting-from-list-btn').click();
  await expect(previewControl).toHaveText('Preview the posting');
  await fillNewPosting('Research Internship');
  await previewControl.click();
  await expect(preview).toBeVisible();
  await expect(confirm).toHaveText('Publish this posting');
  await expect(subtitle).toHaveText('The post as it will read once you publish');
});
