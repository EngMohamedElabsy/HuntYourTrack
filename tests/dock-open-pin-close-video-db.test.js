'use strict';
/**
 * The dock's motion, recorded: closed, open, pinned, closed again, settled.
 *
 * WHAT THIS IS FOR. The person who owns the design asked to SEE the dock move - that it opens, pins
 * and closes by animating, and that the closed state comes back cleanly rather than snapping or
 * leaving a panel behind. A still capture cannot answer that, and a recording made anywhere other
 * than the real signed-in page answers it about the wrong thing. So the recording is taken here, on
 * the stack, at a normal pace, in one continuous take with no cuts between the steps: a cut hides
 * exactly the transition being asked about.
 *
 * The video lands in $HYT_SHOT_DIR with the screenshots, and the smoke uploads that directory as an
 * artifact, so the file survives the run.
 */
const test = require('node:test');
const assert = require('node:assert');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const bcrypt = require('bcryptjs');

const { createApp } = require('../backend/app');
const mongo = require('../backend/db/mongo');
const { pool, queryAll } = require('../backend/db/mysql');
const { uniqueUsername } = require('../backend/lib/accounts');

const PASSWORD = 'TestPass123!';
const SHOTS = process.env.HYT_SHOT_DIR || '/tmp/hyt-shots';
const PAGE = '/pages/student.html';

let server;
let base;
let browser;
const created = [];

async function makeStudent(label) {
  const slug = String(label).toLowerCase().replace(/[^a-z0-9]+/g, '-');
  const email = `${slug}-${crypto.randomBytes(4).toString('hex')}@huntyourtrack.test`;
  const hash = await bcrypt.hash(PASSWORD, 4);
  const result = await queryAll(
    `INSERT INTO app_users (uuid, username, email, password_hash, full_name, role, faculty, department, email_verified)
     VALUES (?, ?, ?, ?, ?, 'student', 'testing', 'dock', 1)`,
    [crypto.randomUUID(), await uniqueUsername(email), email, hash, label]
  );
  const id = Number(result.insertId);
  created.push(id);
  return { id, email };
}

test.before(async () => {
  await mongo.connect();
  const app = createApp();
  await new Promise((resolve) => {
    server = app.listen(0, '127.0.0.1', resolve);
  });
  base = `http://127.0.0.1:${server.address().port}`;
  const { chromium } = require('playwright');
  browser = await chromium.launch();
  fs.mkdirSync(SHOTS, { recursive: true });
});

test.after(async () => {
  for (const id of created) {
    await queryAll('DELETE FROM app_sessions WHERE user_id = ?', [id]).catch(() => {});
    await queryAll('DELETE FROM app_users WHERE id = ?', [id]).catch(() => {});
  }
  if (browser) await browser.close().catch(() => {});
  if (server) {
    if (server.closeAllConnections) server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
  await mongo.close().catch(() => {});
  await pool.end().catch(() => {});
});

test('the dock opens, pins and closes, recorded in one take', async () => {
  const student = await makeStudent('Mariam Hassan');

  /* Sign in on the card first, without video: the recording is about the dock, not the sign-in. */
  const signInContext = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const signInPage = await signInContext.newPage();
  await signInPage.goto(`${base}/pages/auth.html`);
  await signInPage.waitForFunction(
    () => !!(window.HYT_API_CONFIG && window.HYT_API_CONFIG.apiProbe && window.HYT_API_CONFIG.apiProbe.ok),
    null,
    { timeout: 20000 }
  );
  await signInPage.fill('#login-email', student.email);
  await signInPage.fill('#login-password', PASSWORD);
  await signInPage.waitForFunction(() => {
    const button = document.getElementById('login-submit-btn');
    return button && button.disabled === false;
  }, null, { timeout: 10000 });
  await signInPage.click('#login-submit-btn');
  await signInPage.waitForURL((url) => !/auth\.html/.test(url.pathname), { timeout: 25000 });
  const cookies = await signInContext.cookies();
  const storage = await signInPage.evaluate(() => ({
    session: localStorage.getItem('hyt_session_user'),
    token: localStorage.getItem('hyt_token')
  }));
  await signInContext.close();

  /* The take itself: one context with recording on, the same session, the page at 1440. */
  const videoDir = path.join(SHOTS, 'video');
  fs.mkdirSync(videoDir, { recursive: true });
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    recordVideo: { dir: videoDir, size: { width: 1440, height: 900 } }
  });
  await context.addCookies(cookies);
  await context.addInitScript((s) => {
    try {
      if (s.session) localStorage.setItem('hyt_session_user', s.session);
      if (s.token) localStorage.setItem('hyt_token', s.token);
    } catch (e) { /* the page will ask for the card, and the case will fail loudly below */ }
  }, storage);

  const page = await context.newPage();
  await page.goto(`${base}${PAGE}`);
  await page.waitForSelector('#hyt-side-dock .hyt-dock-btn', { timeout: 25000 });

  const state = () => page.evaluate(() => ({
    panel: (() => { const p = document.getElementById('hyt-rail-panel'); return p ? p.getAttribute('data-state') : null; })(),
    dock: document.getElementById('hyt-side-dock') ? document.getElementById('hyt-side-dock').getAttribute('data-state') : null,
    mode: document.documentElement.getAttribute('data-dock-mode')
  }));

  const settle = async (ms = 900) => page.waitForTimeout(ms);
  const pressed = async (selector, label) => {
    const control = page.locator(selector).first();
    await control.waitFor({ state: 'visible', timeout: 15000 });
    await control.click();
    await settle();
    console.log(`step ${label}: ${JSON.stringify(await state())}`);
  };

  /* 1. closed, as it is on load. Held for a beat so the recording starts on the resting state. */
  await settle(1200);
  console.log(`step closed at load: ${JSON.stringify(await state())}`);

  /* 2. the arrow at the foot of the rail opens it. */
  await pressed('.hyt-rail-mode', 'open');
  await settle(600);

  /* 3. pin it. */
  await pressed('.hyt-rail-pin', 'pin');
  await settle(600);

  /* 4. unpin it. The pin is one control in both directions - "pinned puts the list out and holds it,
     unpinned puts it back" - and while it is pinned the arrow is behind the panel, which is the state
     doing its job rather than a fault: there is nothing to close while the list is held open. The
     first version of this case pressed the arrow here and timed out, with the panel intercepting the
     press; that is the four-press cycle a person performs and the three-press one I wrote. */
  await pressed('.hyt-rail-pin', 'unpin');
  await settle(600);

  /* 5. and that IS the close: unpinning puts the list back, and the arrow only ever opens. The run
     before this one pressed the arrow here and the log said so in the states - after unpin the dock
     was closed/rail, and the arrow press took it to open/list, so the take ended on an open panel and
     the settled assertion caught it. The cycle a person performs is three presses, ending closed. */

  /* 6. the transition back to closed, all the way to settled. */
  await settle(2000);
  const settled = await state();
  console.log(`step settled: ${JSON.stringify(settled)}`);

  const video = page.video();
  await page.screenshot({ path: path.join(SHOTS, 'dock-open-close-1440.png'), fullPage: true });
  await context.close();

  const recorded = video ? await video.path() : null;
  let kept = null;
  if (recorded && fs.existsSync(recorded)) {
    kept = path.join(SHOTS, 'dock-open-pin-close-1440.webm');
    fs.copyFileSync(recorded, kept);
    assert.ok(fs.statSync(kept).size > 20000, `the recording is a real file, not an empty one (${fs.statSync(kept).size} bytes)`);
  }
  assert.ok(kept, 'the take was recorded');

  /* The closed state has to be closed when it settles, or the recording shows a panel left behind. */
  assert.strictEqual(settled.dock, 'closed', `the dock is closed again when it settles: ${JSON.stringify(settled)}`);
  console.log(`recording: ${kept}`);
});
