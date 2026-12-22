import { test, expect } from '@playwright/test';
import { signIn, LITE_ORIGIN, DEMO_PASSWORD } from './support/sign-in';
import { shot } from './support/shots';

/* The roadmap surface carries three lines of prose. Two of them explained a control that is
 * standing right there; those are gone. The empty board's line stays - it is what a first-time
 * reader lands on - and so does the line that says the plan below is this browser's copy when the
 * account read failed. */

const SITE = process.env.ROADMAP_CREATE_TEST_ORIGIN || LITE_ORIGIN;
const API = SITE + '/api/v1';

test.setTimeout(90_000);

test('the join bar explains itself with its controls, and the file bar says what the file holds', async ({ page }) => {
  const email = 'copy.' + Date.now() + '@example.com';
  const reg = await fetch(API + '/auth/register', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, name: 'Copy', role: 'student', password: DEMO_PASSWORD }),
  });
  expect(reg.ok).toBe(true);
  await signIn(page, email, { origin: SITE });
  await page.goto(SITE + '/pages/roadmap.html');
  await expect(page.getByRole('button', { name: 'Add your first box' })).toBeVisible({ timeout: 25000 });

  const text = await page.evaluate(() => ({
    joinNote: document.querySelectorAll('.hyt-join-note').length,
    joinBar: (document.getElementById('hyt-join-bar')?.textContent || '').replace(/\s+/g, ' ').trim(),
    fileNote: (document.getElementById('hyt-rm-file-note')?.textContent || '').replace(/\s+/g, ' ').trim(),
    emptyLine: (document.querySelector('.hyt-graph-empty')?.textContent || '').trim(),
  }));
  console.log('COPY ' + JSON.stringify(text));

  expect(text.joinNote, 'the sentence explaining the join bar is gone').toBe(0);
  expect(text.joinBar, 'the join bar still names its fields').toContain('From');
  expect(text.joinBar, 'and its button').toContain('Add arrow');
  expect(text.joinBar).not.toContain('it is drawn between them');
  expect(text.fileNote).toContain('A .json file holding the plan itself');
  expect(text.fileNote).toContain('boxes, order, text and links');
  expect(text.fileNote, 'the drop instruction is gone: the drop target says it').not.toContain('Drop one here');
  expect(text.emptyLine, 'the empty board still says what the rail is for').toContain('No boxes yet');
  await page.screenshot({ path: shot('surface-copy.png') });
});
