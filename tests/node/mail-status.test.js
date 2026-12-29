'use strict';
/**
 * What the sign-in card is allowed to say about the reset it offers.
 *
 * The card used to say "On the full site, we send a link that lets you set a new password", which
 * told the person standing on this site that this site would not send one - and was wrong on every
 * build that has a transport configured. The sentence is now written from the build's own answer:
 * a build with a transport emails the link, a build without one says that no message will be sent.
 *
 * So this suite holds the answer that sentence is built from, on both sides of the switch, and the
 * words the page ships: a sentence that is true before the answer arrives, and no sentence that
 * names another site.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

process.env.DATABASE_MODE = 'lite';
process.env.TOKEN_SECRET = process.env.TOKEN_SECRET || 'mail-status-test-secret-32bytes!!';
process.env.LITE_STATE_FILE = path.join(os.tmpdir(), `hyt-mail-status-${process.pid}.json`);
delete process.env.MAIL_HTTP_URL;
delete process.env.MAIL_HTTP_TOKEN;

const { createApp } = require('../../backend/app');
const mail = require('../../backend/lib/mail');

async function status(t) {
  const app = createApp({ mode: 'lite' });
  const server = app.listen(0);
  t.after(() => server.close());
  const res = await fetch(`http://127.0.0.1:${server.address().port}/api/v1/auth/mail-status`);
  return { status: res.status, body: await res.json() };
}

test('a build with no transport says it cannot send, and names the development transport', async (t) => {
  delete process.env.MAIL_HTTP_URL;
  delete process.env.MAIL_HTTP_TOKEN;
  assert.equal(mail.mode(), 'log', 'nothing configured is the development transport');

  const answer = await status(t);
  assert.equal(answer.status, 200, 'the card asks this before anyone signs in, so it is public');
  assert.deepEqual(answer.body, { success: true, configured: false, transport: 'development' });
});

test('a build with a transport says it can send', async (t) => {
  process.env.MAIL_HTTP_URL = 'https://mail.example.test/send';
  process.env.MAIL_HTTP_TOKEN = 'test-token';
  t.after(() => {
    delete process.env.MAIL_HTTP_URL;
    delete process.env.MAIL_HTTP_TOKEN;
  });

  const answer = await status(t);
  assert.deepEqual(answer.body, { success: true, configured: true, transport: 'http' });
});

test('the endpoint names no account, address or message', async (t) => {
  delete process.env.MAIL_HTTP_URL;
  const answer = await status(t);
  const keys = Object.keys(answer.body).sort();
  assert.deepEqual(keys, ['configured', 'success', 'transport'],
    'the shape is the whole answer: nothing about the transport endpoint, the sender or an account');
});

test('the page ships a sentence true of any build, and both exact sentences live in the script', () => {
  const rawPage = fs.readFileSync(path.join(__dirname, '..', '..', 'frontend', 'pages', 'auth.html'), 'utf8');
  const script = fs.readFileSync(path.join(__dirname, '..', '..', 'frontend', 'js', 'auth.js'), 'utf8');
  /* What a reader sees is the markup, not the notes in it: the comment above the panel quotes the
     old sentence on purpose, so the assertion is made against the page with its comments gone. */
  const page = rawPage.replace(/<!--[\s\S]*?-->/g, '');

  assert.ok(!/On the full site/.test(page), 'the card no longer points at a site the reader is not on');
  assert.match(page, /id="forgot-lede"[^>]*>[^<]*reset link can be made for it\./,
    'the shipped sentence says a link can be made, which is true with and without a transport');
  assert.match(script, /we email it a link that lets you set a new password/,
    'a build with a transport says the link is emailed');
  assert.match(script, /Email is not configured in this build, so the reset link is shown on this page instead of being sent/,
    'a build without one says the link is shown here, and does not claim a message was sent');
});
