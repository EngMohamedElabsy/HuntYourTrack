import { test, expect, type Page } from '@playwright/test';
import { LITE_ORIGIN, registerEmployer } from './support/sign-in';

/* Enter sends, Shift+Enter starts a line, in both composers.
 *
 * The Messages panel mounts one composer for a seat with no conversations and one per
 * conversation. Both are a textarea in a form with a submit button, so a key that works in one and
 * not the other works where the person happens to be and not where they are going. This asserts
 * both keys on both, and it counts the writes rather than trusting the page's own idea of what it
 * did: a new conversation is one POST /threads, a reply is one POST /messages, and Shift+Enter is
 * nothing at all.
 *
 * Each test registers its own seat, because the suite's lite server keeps every seat's
 * conversations in one file for the whole run: a seat reused across two tests, or across the two
 * viewport projects, would begin the second one with a conversation already open and no composer
 * for a new one. A seat of its own is the only way the first send is a first send.
 *
 * The lite server is the one playwright.config.ts boots; ?api= points the page at it
 * (frontend/js/api-config.js). */

const LITE = LITE_ORIGIN;
const PASSWORD = 'HuntYourTrack2026!';

/* The seat is registered through the shared helper; seeding its token into the page stays here,
   because that - not a form - is how this file starts every test. */
async function signedInAsAFreshEmployer(page: Page, tag: string) {
  const made = await registerEmployer(page.request, {
    name: 'Composer Keys',
    email: `composer-${tag}-${Date.now()}-${Math.round(Math.random() * 1e6)}@example.com`,
    password: PASSWORD,
  });
  expect(made.status, 'the lite server registered the employer seat').toBe(201);
  const token = made.token;
  expect(token, 'the new seat has a session token').toBeTruthy();
  await page.context().addInitScript((t) => {
    try { localStorage.setItem('hyt_token', t); } catch (err) {}
  }, token);
}

function countWrites(page: Page) {
  const writes: string[] = [];
  page.on('request', (r) => {
    if (r.method() === 'GET' || r.method() === 'HEAD' || r.method() === 'OPTIONS') return;
    if (/\/api\/v1\/(threads|messages)/.test(r.url())) writes.push(r.method() + ' ' + new URL(r.url()).pathname);
  });
  return writes;
}

test('a new conversation: Shift+Enter starts a line, Enter sends it', async ({ page }) => {
  const writes = countWrites(page);
  await signedInAsAFreshEmployer(page, 'new');
  await page.goto(`${LITE}/pages/employer.html?api=${LITE}#messages`);

  const composer = page.locator('[data-composer="new"]');
  await expect(composer, 'a seat with no conversations gets one composer').toBeVisible({ timeout: 45000 });
  const input = composer.locator('[data-composer-input]');

  await input.click();
  await input.type('first line');
  await input.press('Shift+Enter');
  await input.type('second line');
  await expect(input, 'Shift+Enter starts a line instead of sending').toHaveValue('first line\nsecond line');
  expect(writes, 'Shift+Enter writes nothing').toEqual([]);

  await input.press('Enter');

  await expect
    .poll(() => writes, { message: 'Enter sends the conversation it opened', timeout: 20000 })
    .toContain('POST /api/v1/threads');
  expect(writes.filter((w) => w === 'POST /api/v1/messages'), 'the first message is the conversation, not a reply').toEqual([]);
  await expect(page.locator('.hyt-msg-bubble, [data-goto-msg]').filter({ hasText: 'second line' }).first(),
    'the words the person sent are on the page').toBeVisible({ timeout: 20000 });
});

test('a reply: Shift+Enter starts a line, Enter sends it', async ({ page }) => {
  const writes = countWrites(page);
  await signedInAsAFreshEmployer(page, 'reply');
  await page.goto(`${LITE}/pages/employer.html?api=${LITE}#messages`);

  /* the opening message, so this seat has a conversation to reply in */
  const opening = page.locator('[data-composer="new"]');
  await expect(opening, 'the new seat starts on one composer').toBeVisible({ timeout: 45000 });
  const first = opening.locator('[data-composer-input]');
  await first.click();
  await first.type('opening line');
  await first.press('Enter');
  await expect.poll(() => writes, { timeout: 20000 }).toContain('POST /api/v1/threads');

  /* The send opens the conversation it created, so the reply composer is already on the page. A
     panel that came back on the list instead would have nothing to reply in, and that is the
     failure this asserts against rather than works around. */
  const composer = page.locator('[data-composer]:not([data-composer="new"])').first();
  await expect(composer, 'the open conversation has its own composer').toBeVisible({ timeout: 20000 });
  const input = composer.locator('[data-composer-input]');
  writes.length = 0;

  await input.click();
  await input.type('reply one');
  await input.press('Shift+Enter');
  await input.type('reply two');
  await expect(input, 'Shift+Enter starts a line instead of sending').toHaveValue('reply one\nreply two');
  expect(writes, 'Shift+Enter writes nothing').toEqual([]);

  await input.press('Enter');
  await expect.poll(() => writes, { message: 'Enter sends the reply', timeout: 20000 }).toContain('POST /api/v1/messages');
  await expect(input, 'the box is emptied by the send').toHaveValue('');
  await expect(page.locator('.hyt-msg-bubble, [data-goto-msg]').filter({ hasText: 'reply two' }).first(),
    'the words the person sent are in the thread').toBeVisible({ timeout: 20000 });
});
