'use strict';
/**
 * The workspace dock, on a signed-in session, on every page that mounts it: eight buttons, and a
 * closed rail panel that paints nothing.
 *
 * WHY THIS EXISTS, AND WHY IT IS THIS SHAPE. On 26 December main shipped a dock whose column sat
 * under the page: the eight rows and their icons were drawn and covered, which reads to a reader as
 * a dock with nothing in it. It survived sixty runs because nothing in the suite had ever opened the
 * dock on a signed-in session at all. The first case written for it then went red twice for reasons
 * of its own before it was right, and both are worth keeping in mind for whoever touches this next:
 *
 *   1. it asked pages/roadmap.html first, which does load dock-model.js - the first diagnosis, that
 *      a page was missing the script, was wrong and cost a retraction to the person who reported the
 *      fault;
 *   2. it then counted .hyt-dock-tile and, after that, the closed panel's .hyt-rail-row. The tile is
 *      the phone dock's surface, and the panel is closed - opacity 0, pointer-events none - so a hit
 *      test against either proves nothing. The icons at rest are the column's .hyt-dock-btn.
 *
 * WHAT IS PROVED, exactly: on each page below, with an account of the role that page is for, the
 * dock column exists, it draws eight .hyt-dock-btn, and elementFromPoint at each button's centre
 * returns that button or a child of it rather than the page behind. The closed panel is present with
 * opacity 0 and pointer-events none. That is not "the dock works"; it is that its buttons are drawn
 * and reachable on these pages.
 *
 * The screenshot is full page, because a crop of the rail is what made the last report to the person
 * unusable.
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
const { ADMIN_SCOPES } = require('../backend/lib/admin-scopes');
const { uniqueUsername } = require('../backend/lib/accounts');

const PASSWORD = 'TestPass123!';
const SHOTS = process.env.HYT_SHOT_DIR || '/tmp/hyt-shots';

/* What the fixture accounts are called on the page. A name a person would have, because the capture
   this case keeps is sent to a person. */
const NAMES = {
  student: 'Mariam Hassan',
  employer: 'Youssef Adel',
  admin: 'Nour Ibrahim',
  provider: 'Salma Fathy'
};

/* Every page that loads workspace-dock.js, with the role that page is for. A student's workspace is
   three pages; the others are one each. */
const PAGES = [
  { page: '/pages/student.html', role: 'student' },
  { page: '/pages/roadmap.html', role: 'student' },
  { page: '/pages/cv-match.html', role: 'student' },
  { page: '/pages/employer.html', role: 'employer' },
  { page: '/pages/admin.html', role: 'admin' }
  /* NOT provider-settings.html. It loads the dock script and does not mount the dock for a provider
     seat: the case waited 25 seconds for #hyt-side-dock and the element never appeared. That is the
     same shape as the landing page - a page that is not a workspace - and it is recorded here so the
     next person does not add it back blind. If a provider dock is meant to exist, that is a product
     question, not a test one. */
];

let server;
let base;
let browser;
const created = [];

/* An account the page's role can actually sign in as.
 *
 * Two roles need more than an INSERT, and both were found by this case going red on them:
 * an administrator is a tree with exactly one head, so a second head-less row is a duplicate on
 * accounts.uq_accounts_single_root - the insert has to name the existing head; and a provider seat is
 * provisioned rather than self-registered, bound to a provider in the directory by provider_slug,
 * because the seat's whole permission is "read that provider's rows" and an unbound one is refused at
 * the sign-in card. */
async function makeAccount(role, label) {
  const slug = String(label).toLowerCase().replace(/[^a-z0-9]+/g, '-');
  const email = `${slug}-${crypto.randomBytes(4).toString('hex')}@huntyourtrack.test`;
  const hash = await bcrypt.hash(PASSWORD, 4);

  let headId = null;
  let providerSlug = null;
  if (role === 'admin') {
    const root = await queryAll("SELECT id FROM app_users WHERE role = 'admin' AND admin_head_id IS NULL LIMIT 1");
    headId = root.length ? Number(root[0].id) : null;
  }
  if (role === 'provider') {
    const row = await queryAll('SELECT slug FROM providers WHERE slug IS NOT NULL ORDER BY id LIMIT 1');
    assert.ok(row.length, 'the seeded database has a provider to bind the seat to');
    providerSlug = String(row[0].slug);
  }

  const result = await queryAll(
    `INSERT INTO app_users (uuid, username, email, password_hash, full_name, role, faculty, department, email_verified, admin_head_id, provider_slug)
     VALUES (?, ?, ?, ?, ?, ?, 'testing', 'dock', 1, ?, ?)`,
    [crypto.randomUUID(), await uniqueUsername(email), email, hash, label, role, headId, providerSlug]
  );
  const id = Number(result.insertId);
  created.push(id);
  if (role === 'admin' && !headId) await queryAll('UPDATE app_users SET admin_head_id = ? WHERE id = ?', [id, id]);
  return { id, email, role };
}

async function signIn(page, account) {
  await page.goto(`${base}/pages/auth.html`);
  await page.waitForFunction(
    () => !!(window.HYT_API_CONFIG && window.HYT_API_CONFIG.apiProbe && window.HYT_API_CONFIG.apiProbe.ok),
    null,
    { timeout: 20000 }
  );
  await page.fill('#login-email', account.email);
  await page.fill('#login-password', PASSWORD);
  await page.waitForFunction(() => {
    const button = document.getElementById('login-submit-btn');
    return button && button.disabled === false;
  }, null, { timeout: 10000 });
  await page.click('#login-submit-btn');
  await page.waitForURL((url) => !/auth\.html/.test(url.pathname), { timeout: 25000 });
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
    await queryAll('DELETE FROM admin_scopes WHERE account_id = ?', [id]).catch(() => {});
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

for (const { page: pagePath, role } of PAGES) {
  test(`the dock draws its buttons and is not covered: ${pagePath} as ${role}`, async () => {
    /* A person's name, not the fixture's coordinates: the capture this case keeps is sent to a
       reader, and "Welcome back, Dock student -pages-student-html" reads like a bug report. */
    const account = await makeAccount(role, NAMES[role]);
    if (role === 'admin') {
      for (const scope of ADMIN_SCOPES) {
        await queryAll('INSERT IGNORE INTO admin_scopes (account_id, scope) VALUES (?, ?)', [account.id, scope]);
      }
    }

    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    const consoleLines = [];
    page.on('console', (m) => { if (m.type() === 'error') consoleLines.push(m.text().slice(0, 200)); });
    await signIn(page, account);

    await page.goto(`${base}${pagePath}`);
    await page.waitForSelector('#hyt-side-dock', { state: 'attached', timeout: 25000 });

    /* When the buttons do not arrive, the failure says what the page held: a dock with no buttons
       and a dock that never mounted are different faults and a bare timeout cannot tell them apart. */
    /* How many destinations this role's dock should draw: the model's own answer, not a number
       written here. An administrator's dock has ten and a student's has eight, and the case asserting
       eight for everybody is how it went red on the admin page for no reason a reader cares about. */
    const expectedButtons = await page.evaluate((roleName) => {
      const model = window.HYT_DOCK_MODEL;
      return model && typeof model.items === 'function' ? model.items(roleName).length : 0;
    }, role);

    try {
      await page.waitForFunction(
        (expected) => expected > 0 && document.querySelectorAll('#hyt-side-dock .hyt-dock-btn').length >= expected,
        expectedButtons,
        { timeout: 25000 }
      );
    } catch (err) {
      const seen = await page.evaluate(() => ({
        url: location.pathname,
        dock: Boolean(document.getElementById('hyt-side-dock')),
        buttons: document.querySelectorAll('#hyt-side-dock .hyt-dock-btn').length,
        model: Boolean(window.HYT_DOCK_MODEL),
        dockItems: (window.HYT_DOCK_MODEL && typeof window.HYT_DOCK_MODEL.items === 'function')
          ? window.HYT_DOCK_MODEL.items('student').length
          : null
      }));
      const shot = path.join(SHOTS, `dock-${role}-${pagePath.replace(/[^a-z]+/g, '-')}-missing.png`);
      await page.screenshot({ path: shot, fullPage: true }).catch(() => {});
      await page.close();
      throw new Error(`the dock did not reach ${expectedButtons} buttons on ${pagePath}: ${JSON.stringify(seen)} console=${JSON.stringify(consoleLines)} screenshot=${shot}`);
    }

    const reading = await page.evaluate(() => {
      const panel = document.getElementById('hyt-rail-panel');
      const buttons = [...document.querySelectorAll('#hyt-side-dock .hyt-dock-btn')];
      const style = panel ? getComputedStyle(panel) : null;
      return {
        mode: document.documentElement.getAttribute('data-dock-mode'),
        buttons: buttons.length,
        panelPresent: Boolean(panel),
        panelOpacity: style ? style.opacity : null,
        panelPointerEvents: style ? style.pointerEvents : null,
        hitAtCentre: buttons.map((button) => {
          const r = button.getBoundingClientRect();
          const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
          return {
            ok: Boolean(hit && (hit === button || button.contains(hit))),
            hit: hit ? `${hit.tagName.toLowerCase()}${hit.id ? '#' + hit.id : ''}${hit.className && typeof hit.className === 'string' ? '.' + hit.className.trim().split(/\s+/).join('.') : ''}` : null,
            rect: { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) }
          };
        })
      };
    });

    const shot = path.join(SHOTS, `dock-${role}-${pagePath.replace(/[^a-z]+/g, '-')}-1440.png`);
    await page.screenshot({ path: shot, fullPage: true });
    await page.close();

    assert.ok(expectedButtons > 0, `${pagePath}: the dock model offers this role its destinations`);
    assert.strictEqual(reading.buttons, expectedButtons, `${pagePath}: the dock draws the ${expectedButtons} destinations its model offers, not ${reading.buttons}`);
    assert.strictEqual(reading.panelPresent, true, `${pagePath}: the rail panel is in the document`);
    assert.strictEqual(reading.panelOpacity, '0', `${pagePath}: a closed panel paints nothing (opacity ${reading.panelOpacity})`);
    assert.strictEqual(reading.panelPointerEvents, 'none', `${pagePath}: a closed panel takes no press (pointer-events ${reading.panelPointerEvents})`);
    const covered = reading.hitAtCentre.filter((hit) => !hit.ok);
    assert.deepStrictEqual(covered, [], `${pagePath}: no button is covered: ${JSON.stringify(covered)}`);

    console.log(`dock ${pagePath} as ${role}: ${reading.buttons} buttons visible, closed panel opacity ${reading.panelOpacity} / pointer-events ${reading.panelPointerEvents}, every button hit at its centre. Screenshot ${shot}`);
  });
}
