'use strict';
/**
 * The console's employer delete, clicked in a browser, against a real stack.
 *
 * WHAT IS PROVED HERE, AND WHY IT NEEDS A BROWSER. `backend/lib/account-deletion.js` is held by
 * tests/account-deletion.test.js (the words) and the route by the API suite (the 409, the retry with
 * revokePostings, the rows afterwards). Neither of them touches the page, and the page is where the
 * decision is taken: `frontend/js/admin-accounts.js` recognises the refusal by
 * `refusal.choice === 'revokePostings'` rather than by the error `code` (the error mapper rewrites
 * custom codes by status, so the body carries `code: "CONFLICT"`), asks a second question with the
 * server's own counts, and repeats the DELETE with the consent in the same request. A wrong
 * condition there is a dead end: the console says "The server refused that change" and the
 * administrator can never delete an employer that holds work.
 *
 * WHY IT IS NOT A .spec.ts. playwright.config.ts starts two servers - the static one and the lite
 * one - and the 409 with `impact` exists only on the MySQL path (backend/routes/admin.api.routes.js);
 * lite has no revokePostings at all. A Playwright spec that needs MySQL would fail every CI shard,
 * so this file launches Chromium itself and lives behind tests/run-api-if-databases.js, which skips
 * it when the databases are down.
 *
 * The dialog is the console's own (window.HYT_ADMIN_ASK), not a native confirm: a native one cannot
 * be answered by automation at all, which is why the page stopped using it.
 */
const test = require('node:test');
const assert = require('node:assert');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const bcrypt = require('bcryptjs');

const { createApp } = require('../../backend/app');
const mongo = require('../../backend/db/mongo');
const { pool, one, queryAll } = require('../../backend/db/mysql');
const { ADMIN_SCOPES } = require('../../backend/lib/admin-scopes');
const { uniqueUsername } = require('../../backend/lib/accounts');

const PASSWORD = 'TestPass123!';
const SHOTS = process.env.HYT_SHOT_DIR || '/tmp/hyt-shots';

let server;
let base;
let browser;
const created = [];
const postingId = 'posting-' + crypto.randomBytes(6).toString('hex');

async function makeAccount(role, label, headId = null) {
  const slug = String(label).toLowerCase().replace(/[^a-z0-9]+/g, '-');
  const email = `${slug}-${crypto.randomBytes(4).toString('hex')}@huntyourtrack.test`;
  const hash = await bcrypt.hash(PASSWORD, 4);
  const result = await queryAll(
    `INSERT INTO app_users (uuid, username, email, password_hash, full_name, role, faculty, department, email_verified, admin_head_id)
     VALUES (?, ?, ?, ?, ?, ?, 'testing', 'employer-console', 1, ?)`,
    [crypto.randomUUID(), await uniqueUsername(email), email, hash, label, role, headId]
  );
  const id = Number(result.insertId);
  created.push(id);
  return { id, email };
}

async function makeAdmin() {
  /* accounts.uq_accounts_single_root allows one administrator with no head over it: the console's
     first administrator heads itself. A stack that booted its own administrator already holds that
     root - the container creates ADMIN_EMAIL before it serves a request - so the head has to be
     right in the INSERT. A second head-less administrator is a duplicate on the key, and the
     update that used to follow the insert could never run. */
  const root = await one("SELECT id FROM app_users WHERE role = 'admin' AND admin_head_id IS NULL LIMIT 1");
  const admin = await makeAccount('admin', 'Console Admin', root ? Number(root.id) : null);
  if (!root) await queryAll('UPDATE app_users SET admin_head_id = ? WHERE id = ?', [admin.id, admin.id]);
  for (const scope of ADMIN_SCOPES) {
    await queryAll('INSERT IGNORE INTO admin_scopes (account_id, scope) VALUES (?, ?)', [admin.id, scope]);
  }
  return admin;
}

async function makeEmployerHoldingWork() {
  const employer = await makeAccount('employer', 'Holding Employer');
  const student = await makeAccount('student', 'Waiting Student');
  await queryAll(
    `INSERT INTO employer_members (employer_user_id, member_user_id, role, status)
     VALUES (?, ?, 'owner', 'active')`,
    [employer.id, employer.id]
  );
  await queryAll(
    `INSERT INTO employer_postings (posting_id, employer_user_id, employer_name, title, org, kind, status)
     VALUES (?, ?, 'Holding Employer', 'Data Analyst', 'Holding Employer', 'job', 'approved_permanent')`,
    [postingId, employer.id]
  );
  await queryAll(
    `INSERT INTO applications (user_id, target_type, posting_id, status, cover_note)
     VALUES (?, 'posting', ?, 'submitted', 'I would like to apply.')`,
    [student.id, postingId]
  );
  return { employer, student };
}

async function counts(employerId) {
  const account = await one('SELECT id FROM app_users WHERE id = ?', [employerId]);
  const postings = await one('SELECT COUNT(*) AS n FROM employer_postings WHERE employer_user_id = ?', [employerId]);
  const application = await one(
    "SELECT status FROM applications WHERE posting_id = ? AND target_type = 'posting'",
    [postingId]
  );
  return {
    account: Boolean(account),
    postings: Number(postings.n),
    application: application ? application.status : null,
  };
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
  await queryAll('DELETE FROM applications WHERE posting_id = ?', [postingId]).catch(() => {});
  await queryAll('DELETE FROM employer_postings WHERE posting_id = ?', [postingId]).catch(() => {});
  for (const id of created) {
    await queryAll('DELETE FROM admin_scopes WHERE account_id = ?', [id]).catch(() => {});
    await queryAll('DELETE FROM employer_members WHERE employer_user_id = ? OR member_user_id = ?', [id, id]).catch(() => {});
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

test('the employer delete asks with the server counts, cancel keeps everything, confirm takes it', async () => {
  const admin = await makeAdmin();
  const { employer } = await makeEmployerHoldingWork();
  assert.deepStrictEqual(await counts(employer.id), { account: true, postings: 1, application: 'submitted' });

  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });

  /* Sign in on the page itself, the way an administrator does. The card only submits once its own
     probe of /api/v1/health has answered - before that the API reads as off and a submit is
     refused with "Signing in is not available here" - so the wait is on the probe, not a sleep. */
  await page.goto(`${base}/pages/auth.html`);
  await page.waitForFunction(
    () => !!(window.HYT_API_CONFIG && window.HYT_API_CONFIG.apiProbe && window.HYT_API_CONFIG.apiProbe.ok),
    null,
    { timeout: 20000 }
  );
  await page.fill('#login-email', admin.email);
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

  /* #users never named a section - the dock rejects an unknown hash and opens the console's
     default, which is Overview - so this used to reach the accounts table only because the table
     was somewhere the default view showed. The table is a page of the catalogue section now, and
     the address says which page, so the console opens on it. */
  await page.goto(`${base}/pages/admin.html?view=people#catalog`);
  const row = page.locator('#admin-users-tbody tr', { hasText: employer.email });
  await row.waitFor({ state: 'visible', timeout: 20000 });

  /* SETTLED BEFORE PRESSED. Visible is not settled: the table redraws when its data lands, and a
     press that lands on a table about to redraw opens a menu the redraw then closes. Two reads of
     the row count and of this row's own text, a quarter second apart, say whether the table has
     stopped moving - the row can be visible on the first paint and be replaced by the second. The
     bound is generous because a slow machine is the case this exists for, and a table that never
     settles is a finding of its own rather than something to wait out forever. */
  const rowSignature = () => page.evaluate((email) => {
    const tbody = document.getElementById('admin-users-tbody');
    const rows = tbody ? [...tbody.querySelectorAll('tr')] : [];
    const mine = rows.find((r) => (r.innerText || '').includes(email));
    return rows.length + '|' + (mine ? (mine.innerText || '').replace(/\s+/g, ' ').trim() : 'missing');
  }, employer.email);
  const settled = async (budgetMs = 8000) => {
    const until = Date.now() + budgetMs;
    let previous = await rowSignature();
    while (Date.now() < until) {
      await new Promise((resolve) => setTimeout(resolve, 250));
      const current = await rowSignature();
      if (current === previous && !current.endsWith('|missing')) return current;
      previous = current;
    }
    throw new Error(`the users table did not settle within ${budgetMs}ms: the last two reads were ${JSON.stringify(previous)}`);
  };
  await settled();

  /* THE PRESS IS OBSERVED, NOT ASSUMED. The users table redraws when its data arrives, and a redraw
     closes an open row menu - so a press that lands just before a refresh is undone a moment later
     and the menu never appears. That is what a cold container produced: the same test passes on a
     warm machine and failed here on locator('.hyt-kebab-menu.open') after five seconds. So the
     press is made again when the menu does not open, the wait is on the menu being open in the
     document (the page moves it onto the body while it is open, so a row-scoped locator would miss
     it even when it worked), and what is asserted is the item that gets pressed rather than the
     menu's class. */
  /* WHAT CLOSED THE MENU, RECORDED RATHER THAN GUESSED. The page closes an open row menu on a
     scroll, a resize, Escape, a press outside it, and on a repaint that takes its row away - and
     the case could only say that the menu was gone. Each of those is a listener the page installs,
     so the same events are recorded here before the menu opens, and the failure names the one that
     fired. That is what tells a page fault from a case that scrolled the row out from under its own
     press: a scroll that the case itself caused is the case's, not the page's. */
  const recordMenuClosers = async () => {
    await page.evaluate(() => {
      const w = window;
      w.__menuClosers = [];
      /* Where the page was and what had the focus when each event fired. A window scroll with no
         element target is the page moving under the menu; the focused element says whether the page
         moved the page - toggleKebabMenu focuses the first item in the menu it just lifted onto the
         body, and a focus can scroll the document - or whether the harness did it. */
      /* The geometry beside the event, because two different faults produce the same message: a page
         that scrolled (the wrapper's scrollTop moves) and a page that reflowed (the button's rect or
         its row's height moves while the scroll stays put). Recording both tells them apart without
         another run. */
      const geo = () => {
        const btn = document.querySelector('#admin-users-tbody .hyt-kebab-btn');
        const row = btn && btn.closest('tr');
        const wrap = btn && btn.closest('.hyt-table-wrap, .table-responsive, .hyt-tbl-wrap');
        return {
          btnTop: btn ? Math.round(btn.getBoundingClientRect().top) : null,
          rowH: row ? Math.round(row.getBoundingClientRect().height) : null,
          wrapTop: wrap ? Math.round(wrap.scrollTop) : null,
        };
      };
      w.__geo = geo;
      const note = (kind) => (e) => {
        const a = document.activeElement;
        w.__menuClosers.push({
          kind,
          t: Math.round(performance.now()),
          target: (e.target && e.target.tagName) || '',
          y: Math.round(window.scrollY || 0),
          active: a ? ((a.tagName || '') + (a.className ? '.' + String(a.className).split(' ')[0] : '')) : '',
          ...geo(),
        });
      };
      window.addEventListener('scroll', note('scroll'), true);
      window.addEventListener('resize', note('resize'));
      document.addEventListener('keydown', (e) => { if (e.key === 'Escape') w.__menuClosers.push({ kind: 'escape', t: Math.round(performance.now()), target: '' }); });
      document.addEventListener('click', note('click'), true);
    });
  };
  await recordMenuClosers();

  const openDelete = async () => {
    const menu = page.locator('body > .hyt-kebab-menu.open');
    for (let attempt = 1; attempt <= 3; attempt += 1) {
      await page.locator('#admin-users-tbody tr', { hasText: employer.email }).locator('.hyt-kebab-btn').click();
      try {
        await page.waitForFunction(() => !!document.querySelector('body > .hyt-kebab-menu.open'), null, { timeout: 5000 });
        break;
      } catch (err) {
        if (attempt === 3) throw new Error(`the row menu did not open in three presses: ${err.message}`);
      }
    }
    const deleteItem = menu.locator('button.danger', { hasText: 'Delete account' });
    await deleteItem.waitFor({ state: 'visible', timeout: 10000 });
    /* The item's press is the one the old loop could not save, because it had already broken out:
       a redraw between the wait above and this click either closes the menu (the node goes with it)
       or replaces the node under the pointer. Neither is retried here - a retry would hide which of
       them happened, and that difference is the whole diagnosis. The message names the cause. */
    try {
      await deleteItem.click({ timeout: 10000 });
    } catch (err) {
      const menuOpen = await page.evaluate(() => !!document.querySelector('body > .hyt-kebab-menu.open'));
      const itemPresent = await page.evaluate(() => {
        const menu = document.querySelector('body > .hyt-kebab-menu.open');
        if (!menu) return false;
        return [...menu.querySelectorAll('button.danger')].some((b) => /Delete account/.test(b.textContent || ''));
      });
      const closers = await page.evaluate(() => window.__menuClosers || []);
      const opened = closers.findIndex((c) => c.kind === 'scroll' || c.kind === 'resize' || c.kind === 'escape');
      const seen = closers.slice(-6)
        .map((c) => `${c.kind}@${c.t}${c.target ? '(' + c.target + ')' : ''} y=${c.y}${c.active ? ' focus=' + c.active : ''} btnTop=${c.btnTop} rowH=${c.rowH} wrapTop=${c.wrapTop}`)
        .join(', ') || 'nothing recorded';
      const cause = !menuOpen
        ? `the row menu closed under the press, so the table redrew between opening it and pressing the item; events recorded since the case started listening: ${seen}`
          + (opened >= 0 ? ' - one of these is a closer the page installs, so the page closed it' : '')
        : itemPresent
          ? 'the Delete item was still in the menu but the node was replaced under the press'
          : 'the menu is open and holds no Delete item, so the press never had a target';
      throw new Error(`the Delete item could not be pressed: ${cause}. Original: ${err.message.split('\n')[0]}`);
    }
  };

  const dialog = page.locator('[role="dialog"][aria-labelledby="hyt-account-dialog-title"]');
  const title = page.locator('#hyt-account-dialog-title');

  /* First question: the ordinary "are you sure", answered yes so the server gets its say. */
  await openDelete();
  await dialog.waitFor({ state: 'visible', timeout: 5000 });
  assert.strictEqual(await title.textContent(), 'Delete this account for good?');
  await page.screenshot({ path: path.join(SHOTS, '1-first-question.png'), fullPage: false });
  await dialog.locator('button.btn-danger', { hasText: 'Delete for good' }).click();

  /* Second question: the server's refusal, in the console's words and with the server's counts. */
  await dialog.waitFor({ state: 'visible', timeout: 10000 });
  assert.strictEqual(await title.textContent(), 'This account still holds work');
  const body = await dialog.textContent();
  assert.match(body, /1 live posting/);
  assert.match(body, /1 application waiting/);
  await page.screenshot({ path: path.join(SHOTS, '2-still-holds-work.png'), fullPage: false });

  /* Cancel: nothing changed, on screen or in the database. */
  await dialog.locator('button.btn-secondary', { hasText: 'Keep the account' }).click();
  await dialog.waitFor({ state: 'detached', timeout: 5000 });
  assert.deepStrictEqual(await counts(employer.id), { account: true, postings: 1, application: 'submitted' });
  assert.ok(await row.isVisible(), 'the row is still in the table');
  await page.screenshot({ path: path.join(SHOTS, '3-cancel-kept.png'), fullPage: false });

  /* Confirm: the same two questions, and this time the postings go with the account. */
  await openDelete();
  await dialog.waitFor({ state: 'visible', timeout: 5000 });
  await dialog.locator('button.btn-danger', { hasText: 'Delete for good' }).click();
  await dialog.waitFor({ state: 'visible', timeout: 10000 });
  assert.strictEqual(await title.textContent(), 'This account still holds work');
  await dialog.locator('button.btn-danger', { hasText: 'Delete and take them with it' }).click();
  await dialog.waitFor({ state: 'detached', timeout: 10000 });

  await page.waitForFunction(
    (email) => !Array.from(document.querySelectorAll('#admin-users-tbody tr')).some((tr) => tr.textContent.includes(email)),
    employer.email,
    { timeout: 15000 }
  );
  await page.screenshot({ path: path.join(SHOTS, '4-confirmed-gone.png'), fullPage: false });
  assert.deepStrictEqual(await counts(employer.id), { account: false, postings: 0, application: 'closed' });
  await page.close();
});
