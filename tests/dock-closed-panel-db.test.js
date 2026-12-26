'use strict';
/**
 * The workspace dock, on a signed-in session, against a real stack: eight buttons, and a closed
 * rail panel that paints nothing.
 *
 * WHY THIS EXISTS. On 26 December main shipped a dock whose closed rail panel kept painting: the
 * panel stayed in the document at the top of the stacking order, clipped to the 64px column, and its
 * own background covered the eight buttons. The site's primary navigation was an empty pill with two
 * stray blue arcs. Every measurement anyone had taken of that dock was of a page where the dock was
 * not mounted - workspace-dock.js removes it for a visitor - or of a harness that mounted it in a
 * state the product never renders. So the proof has to come from a signed-in session on the real
 * stack, which is the only place the dock exists as a person meets it.
 *
 * THE ASSERTION THAT MATTERS is the third one: at the centre of each button, what the browser would
 * paint is that button or a child of it, not the panel above it. Asserting the panel's computed
 * opacity alone would pass on a panel that some other rule made visible again; asserting the DOM
 * would pass on a panel that is still there and still covering. elementFromPoint asks the browser
 * what a press would hit, which is the question the reader asked when the navigation disappeared.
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
const DOCK_PAGE = '/pages/student.html';
const DOCK_BUTTONS = 8;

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

test('a signed-in dock shows its eight buttons, and the closed panel paints nothing over them', async () => {
  const student = await makeStudent('Dock Reader');
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });

  /* Sign in on the card itself, the way a person does. The card only submits once its own probe of
     /api/v1/health has answered, so the wait is on the probe rather than a sleep. */
  await page.goto(`${base}/pages/auth.html`);
  await page.waitForFunction(
    () => !!(window.HYT_API_CONFIG && window.HYT_API_CONFIG.apiProbe && window.HYT_API_CONFIG.apiProbe.ok),
    null,
    { timeout: 20000 }
  );
  await page.fill('#login-email', student.email);
  await page.fill('#login-password', PASSWORD);
  await page.waitForFunction(() => {
    const button = document.getElementById('login-submit-btn');
    return button && button.disabled === false;
  }, null, { timeout: 10000 });
  const consoleLines = [];
  page.on('console', (m) => { if (m.type() === 'error') consoleLines.push(m.text().slice(0, 200)); });
  await page.click('#login-submit-btn');
  try {
    await page.waitForURL((url) => !/auth\.html/.test(url.pathname), { timeout: 25000 });
  } catch (err) {
    const status = await page.locator('#auth-status').innerText().catch(() => '(no status element)');
    throw new Error(`sign-in did not leave auth.html. url=${page.url()} status=${JSON.stringify(status)} console=${JSON.stringify(consoleLines)}`);
  }

  await page.goto(`${base}${DOCK_PAGE}`);
  await page.waitForSelector('#hyt-side-dock', { state: 'attached', timeout: 25000 });

  /* The dock is built after the session is read, so the buttons arrive a beat after the element. */
  try {
    await page.waitForFunction(
      (expected) => document.querySelectorAll('#hyt-side-dock .hyt-dock-btn').length >= expected,
      DOCK_BUTTONS,
      { timeout: 25000 }
    );
  } catch (err) {
    const seen = await page.evaluate(() => ({
      url: location.pathname,
      dock: Boolean(document.getElementById('hyt-side-dock')),
      tiles: document.querySelectorAll('#hyt-side-dock .hyt-dock-btn').length,
      railRows: document.querySelectorAll('#hyt-rail-panel .hyt-rail-row').length,
      model: Boolean(window.HYT_DOCK_MODEL),
      dockItems: (window.HYT_DOCK_MODEL && typeof window.HYT_DOCK_MODEL.items === 'function')
        ? window.HYT_DOCK_MODEL.items('student').length
        : null,
      role: (() => { try { return JSON.parse(localStorage.getItem('hyt_session_user') || '{}').role || null; } catch (e) { return null; } })()
    }));
    const shot = path.join(SHOTS, 'dock-signed-in-missing.png');
    await page.screenshot({ path: shot }).catch(() => {});
    throw new Error(`the dock did not reach ${DOCK_BUTTONS} buttons on ${DOCK_PAGE}: ${JSON.stringify(seen)} console=${JSON.stringify(consoleLines)} screenshot=${shot}`);
  }

  const reading = await page.evaluate(() => {
    const dock = document.getElementById('hyt-side-dock');
    const panel = document.getElementById('hyt-rail-panel');
    /* THE COLUMN'S OWN BUTTONS. The panel's rows are the same eight destinations, but the panel is
       closed - opacity 0, pointer-events none - so a hit test against them correctly falls through
       to the page and proves nothing. The icons a reader sees at rest are the column's buttons. */
    const tiles = [...document.querySelectorAll('#hyt-side-dock .hyt-dock-btn')];
    const style = panel ? getComputedStyle(panel) : null;
    return {
      mode: document.documentElement.getAttribute('data-dock-mode'),
      tiles: tiles.length,
      panelPresent: Boolean(panel),
      panelState: panel ? panel.getAttribute('data-state') : null,
      panelOpacity: style ? style.opacity : null,
      panelPointerEvents: style ? style.pointerEvents : null,
      dockVisible: Boolean(dock && dock.getBoundingClientRect().width > 0),
      /* what a press at each button's centre would actually hit */
      hitAtCentre: tiles.map((tile) => {
        const r = tile.getBoundingClientRect();
        const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
        return {
          ok: Boolean(hit && (hit === tile || tile.contains(hit))),
          hit: hit ? `${hit.tagName.toLowerCase()}${hit.id ? '#' + hit.id : ''}${hit.className && typeof hit.className === 'string' ? '.' + hit.className.trim().split(/\s+/).join('.') : ''}` : null,
          rect: { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) }
        };
      })
    };
  });

  const shot = path.join(SHOTS, 'dock-signed-in-1440.png');
  await page.screenshot({ path: shot });
  await page.close();

  assert.ok(reading.dockVisible, `the dock is on the page and has a box: ${JSON.stringify(reading)}`);
  assert.strictEqual(reading.tiles, DOCK_BUTTONS, `the dock shows its ${DOCK_BUTTONS} buttons, not ${reading.tiles}`);
  assert.strictEqual(reading.panelPresent, true, 'the rail panel is in the document - it is the thing that was painting');

  /* Closed, the panel paints nothing. This is the rule main shipped broken: it was scoped to
     data-dock-mode="list", so in rail mode the panel kept its opacity and covered the pill. */
  assert.strictEqual(reading.panelOpacity, '0', `a closed panel paints nothing (opacity ${reading.panelOpacity})`);
  assert.strictEqual(reading.panelPointerEvents, 'none', `a closed panel takes no press (pointer-events ${reading.panelPointerEvents})`);

  /* And the paint agrees: at every button's centre, the browser hits that button, not the panel. */
  const covered = reading.hitAtCentre.filter((hit) => !hit.ok);
  assert.deepStrictEqual(covered, [], `no button is covered: ${JSON.stringify(covered)}`);
  assert.strictEqual(reading.hitAtCentre.length, DOCK_BUTTONS, 'every button was asked what it hits');

  console.log(`dock: ${reading.tiles} buttons visible, closed panel opacity ${reading.panelOpacity} / pointer-events ${reading.panelPointerEvents}, every button hit at its centre. Screenshot ${shot}`);
});
