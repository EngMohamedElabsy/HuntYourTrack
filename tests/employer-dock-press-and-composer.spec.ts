import { test, expect, Page } from '@playwright/test';

/* The employer's phone dock, pressed once, and the composer under it.
 *
 * Two faults were measured on the employer seat at 500px on b96cf69a:
 *   1. with the dock's All sheet open, the first press on a destination only closed the sheet, so
 *      reaching a destination took two presses;
 *   2. the per-applicant message composer ("Message <name>", Send message, Cancel) was drawn partly
 *      behind the fixed dock, so its buttons sat under the bar.
 *
 * This spec holds both: one press closes the sheet AND lands on the destination, and every button
 * in the composer is above the dock at 500 and at 375. The applicant the composer opens on is made
 * through the product's own routes, so the case does not depend on seeded demo rows.
 */

const LITE = 'http://127.0.0.1:4322';
const API = LITE + '/api/v1';
const SITE = 'http://127.0.0.1:4321';
const PW = 'HuntYourTrack2026!';
import { shot } from './support/shots';
import { registerStudent } from './support/sign-in';
const STAMP = Date.now();

async function call(path: string, opts: { method?: string; token?: string; body?: any } = {}) {
  const res = await fetch(API + path, {
    method: opts.method || 'GET',
    headers: Object.assign(
      { 'Content-Type': 'application/json' },
      opts.token ? { Authorization: 'Bearer ' + opts.token } : {},
    ),
    body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
  });
  const text = await res.text();
  let json: any = null;
  try { json = JSON.parse(text); } catch { /* not json */ }
  return { status: res.status, json, text };
}

function tokenOf(r: { json: any }) {
  const j = r.json || {};
  return j.token || (j.data && j.data.token) || (j.session && j.session.token) || '';
}

async function login(email: string) {
  const r = await call('/auth/login', { method: 'POST', body: { email, password: PW } });
  expect(r.status, `sign-in for ${email}: ${r.text}`).toBeLessThan(300);
  return tokenOf(r);
}

async function signInPage(page: Page, email: string, landing: string) {
  await page.addInitScript((base: string) => {
    try { window.localStorage.setItem('hytApiBase', base); } catch (e) { /* storage blocked */ }
  }, API);
  await page.goto(`${SITE}/pages/auth.html?api=${LITE}`);
  await page.fill('#login-email', email);
  await page.fill('#login-password', PW);
  await page.click('#login-submit-btn');
  await page.waitForFunction(
    () => !!(sessionStorage.getItem('hyt_token') || localStorage.getItem('hyt_token')),
    null,
    { timeout: 20000 },
  );
  await page.goto(`${SITE}${landing}?api=${LITE}`);
}

/* One applicant on one approved posting, through the routes the product itself uses. */
async function makeApplicant(request: import('@playwright/test').APIRequestContext, tag: string) {
  const admin = await login('youssef.kamal@example.com');
  const employer = await login('employer@huntyourtrack.local');
  const studentEmail = `dock.spec.${STAMP}.${tag}@huntyourtrack.local`;
  /* The applicant's seat comes from the shared registration helper (tests/support/sign-in.ts).
     The rest of this file's API client - postings, approvals, applications - stays its own, because
     those are this spec's subject rather than the account shape every spec repeats. */
  const reg = await registerStudent(request, {
    name: 'Salma Ibrahim', email: studentEmail, password: PW, faculty: 'Engineering',
  });
  expect(reg.status, `register: ${reg.status}`).toBeLessThan(300);
  const studentToken = reg.token;
  const posted = await call('/opportunities', {
    method: 'POST',
    token: employer,
    body: { title: `Dock Spec Posting ${STAMP} ${tag}`, org: 'Nile Analytics', kind: 'internship', location: 'Cairo' },
  });
  expect(posted.status, `publish: ${posted.text}`).toBeLessThan(300);
  const id = posted.json.posting.id;
  const approved = await call(`/approvals/${id}`, { method: 'PATCH', token: admin, body: { decision: 'approved_permanent' } });
  expect(approved.status, `approve: ${approved.text}`).toBeLessThan(300);
  const applied = await call('/applications', { method: 'POST', token: studentToken, body: { targetType: 'job', id } });
  expect(applied.status, `apply: ${applied.text}`).toBeLessThan(300);
  return { id, studentEmail };
}

const WIDTHS = [
  { width: 500, height: 900, tag: '500' },
  { width: 375, height: 812, tag: '375' },
];

for (const w of WIDTHS) {
  test(`one press on a destination lands on it, and the composer clears the dock, at ${w.tag}`, async ({ browser, request }) => {
    const own = await makeApplicant(request, w.tag);
    const ctx = await browser.newContext({ viewport: { width: w.width, height: w.height } });
    const page = await ctx.newPage();
    await signInPage(page, 'employer@huntyourtrack.local', '/pages/employer.html');

    /* ---------------------------------------------------------------- the press */
    const all = page.locator('.hyt-dock-all');
    await expect(all, `no All control at ${w.tag}`).toBeVisible({ timeout: 20000 });
    await all.click();
    const sheet = page.locator('#hyt-dock-sheet');
    await expect(sheet).toBeVisible();
    await page.screenshot({ path: shot(`dock-sheet-${w.tag}.png`), fullPage: false });

    const row = sheet.locator('.hyt-dock-sheet-row[data-key="employer:applicants"] .hyt-dock-sheet-go');
    await expect(row, 'no Applicants destination in the sheet').toBeVisible();
    /* One press. Not a press to close and a second to navigate. */
    await row.click();
    /* The one press does two things, and each settles on its own clock: the sheet closes (dock.js
       adds is-closing, then hides it) and the section the row named becomes active. Both are
       waited for by the state they end in, because a sleep of 600ms is only longer than those
       timers on a quiet machine - and the read below is of both at once, so a half-settled press
       reads as a sheet that never closed. */
    await expect(sheet, `the sheet was still open after one press at ${w.tag}`).toBeHidden({ timeout: 15000 });
    await expect(page.locator('[data-ws-section="applicants"]'),
      `one press did not land on the destination at ${w.tag}`).toHaveClass(/active/, { timeout: 15000 });

    const press = await page.evaluate(() => {
      const sh = document.getElementById('hyt-dock-sheet');
      const sec = document.querySelector('[data-ws-section="applicants"]');
      return {
        sheetHidden: !sh || sh.hidden || getComputedStyle(sh).display === 'none',
        sectionActive: !!sec && sec.classList.contains('active'),
        where: (document.querySelector('.hyt-ws-section.active') as HTMLElement | null)?.getAttribute('data-ws-section') || '',
      };
    });
    console.log(`PRESS-${w.tag}`, JSON.stringify(press));
    expect(press.sheetHidden, `the sheet was still open after one press at ${w.tag}`).toBe(true);
    expect(press.sectionActive, `one press did not land on the destination at ${w.tag}: ${JSON.stringify(press)}`).toBe(true);
    expect(press.where).toBe('applicants');
    await page.screenshot({ path: shot(`dock-press-${w.tag}.png`), fullPage: false });

    /* ---------------------------------------------------------------- the composer */
    const messageBtn = page.locator('button[data-message-app-id]').first();
    await expect(messageBtn, `no applicant row to message at ${w.tag}`).toBeVisible({ timeout: 20000 });
    await messageBtn.click();
    const form = page.locator('.emp-msg-compose-row form.emp-msg-compose-form');
    await expect(form).toBeVisible();

    const send = form.locator('button[type="submit"]');
    const cancel = form.locator('[data-cancel-message]');
    await send.scrollIntoViewIfNeeded();
    const measure = await page.evaluate(() => {
      const dock = document.getElementById('hyt-dock');
      const dockTop = dock ? Math.round(dock.getBoundingClientRect().top) : null;
      const form = document.querySelector('.emp-msg-compose-row form.emp-msg-compose-form') as HTMLElement;
      const btn = (el: Element | null) => {
        if (!el) return null;
        const r = el.getBoundingClientRect();
        return { top: Math.round(r.top), bottom: Math.round(r.bottom) };
      };
      const sendEl = form ? form.querySelector('button[type="submit"]') : null;
      const cancelEl = form ? form.querySelector('[data-cancel-message]') : null;
      const hit = sendEl ? document.elementFromPoint(
        sendEl.getBoundingClientRect().left + sendEl.getBoundingClientRect().width / 2,
        sendEl.getBoundingClientRect().top + sendEl.getBoundingClientRect().height / 2,
      ) : null;
      /* The sentence beside the buttons: it has to read as a sentence, not as a column one word
         wide, and below the width where the row cannot hold both it sits under them at full width. */
      const note = form ? (form.querySelector('.emp-msg-compose-note') as HTMLElement | null) : null;
      const noteInfo = note ? (() => {
        const r = note.getBoundingClientRect();
        const cs = getComputedStyle(note);
        const line = parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.4 || 16;
        return {
          width: Math.round(r.width),
          height: Math.round(r.height),
          lines: Math.max(1, Math.round(r.height / line)),
          top: Math.round(r.top),
          text: (note.textContent || '').trim(),
        };
      })() : null;
      const w = (el: Element | null) => el ? Math.round((el as HTMLElement).getBoundingClientRect().width) : null;
      /* The applicant's own card: below 640px the table turns its rows into cards, and a card that
         collapses to the width of its longest line is what made "Dock Spec Posting" wrap, the date
         fall onto its own line and "Track:" stand alone above its value. */
      const appRow = document.querySelector('#emp-applicants-tbody tr[data-applicant-id]') as HTMLElement | null;
      const appTable = document.getElementById('emp-applicants-table') as HTMLElement | null;
      const cells = appRow ? Array.from(appRow.querySelectorAll('td')) as HTMLElement[] : [];
      const lines = (el: HTMLElement | null) => {
        if (!el) return null;
        const cs = getComputedStyle(el);
        const lh = parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.4 || 16;
        return Math.max(1, Math.round(el.getBoundingClientRect().height / lh));
      };
      const trackCell = cells.find((c) => c.getAttribute('data-label') === 'Track') || null;
      const statusCell = cells.find((c) => c.getAttribute('data-label') === 'Status') || null;
      const card = appRow ? {
        rowWidth: Math.round(appRow.getBoundingClientRect().width),
        tableWidth: appTable ? Math.round(appTable.getBoundingClientRect().width) : null,
        cellWidths: cells.map((c) => Math.round(c.getBoundingClientRect().width)),
        postingLines: lines(cells[0] ? (cells[0].querySelector('div') as HTMLElement | null) : null),
        trackLines: lines(trackCell),
        trackText: (trackCell ? trackCell.textContent || '' : '').trim(),
        /* Whether the value survives the cell rather than being cut off by it. A cell that wraps is
           readable; a cell that clips or ellipsises is not, and that is the thing this file is
           about - an employer compares tracks on this card. */
        /* The label is a CSS ::before (content: attr(data-label)), so it is not in textContent: it is
           read from the computed style, which is where the page actually draws it. */
        trackLabel: trackCell ? String(getComputedStyle(trackCell, '::before').content || '') : '',
        trackClipped: trackCell ? trackCell.scrollWidth > trackCell.clientWidth + 1 : null,
        trackEllipsis: trackCell ? (() => {
          const cs = getComputedStyle(trackCell);
          return cs.textOverflow === 'ellipsis' || (cs as any).webkitLineClamp && (cs as any).webkitLineClamp !== 'none';
        })() : null,
        statusLines: lines(statusCell),
        nameText: (cells[0] ? (cells[0].querySelector('strong')?.textContent || '') : '').trim(),
      } : null;
      const td = form ? form.closest('td') : null;
      const tr = form ? form.closest('tr') : null;
      const table = form ? form.closest('table') : null;
      return {
        card,
        widths: { form: w(form), td: w(td), tr: w(tr), table: w(table), cell: w(td ? (td.parentElement as Element) : null) },
        dockTop,
        viewportH: window.innerHeight,
        send: btn(sendEl),
        cancel: btn(cancelEl),
        sendOnTop: !!(hit && (hit === sendEl || (sendEl as HTMLElement).contains(hit))),
        dockVisible: !!dock && getComputedStyle(dock).display !== 'none' && dock.getBoundingClientRect().height > 0,
        note: noteInfo,
      };
    });
    console.log(`COMPOSER-${w.tag}`, JSON.stringify(measure));
    await page.screenshot({ path: shot(`emp-composer-${w.tag}.png`), fullPage: false });

    expect(measure.send, 'the composer drew no Send button').not.toBeNull();
    expect(measure.send!.bottom, `Send message is under the dock at ${w.tag}: ${JSON.stringify(measure)}`)
      .toBeLessThanOrEqual(measure.dockTop === null ? measure.viewportH : measure.dockTop);
    expect(measure.cancel!.bottom, `Cancel is under the dock at ${w.tag}: ${JSON.stringify(measure)}`)
      .toBeLessThanOrEqual(measure.dockTop === null ? measure.viewportH : measure.dockTop);
    expect(measure.sendOnTop, `the dock covers Send message at ${w.tag}: ${JSON.stringify(measure)}`).toBe(true);

    /* The note reads as a sentence, on its own line under the buttons. */
    expect(measure.note, 'the composer drew no note').not.toBeNull();
    expect(measure.note!.text).toBe('It opens in Messages.');
    expect(measure.note!.width, `the note is a column, not a sentence, at ${w.tag}: ${JSON.stringify(measure.note)}`)
      .toBeGreaterThan(200);
    expect(measure.note!.lines, `the note wraps to ${measure.note!.lines} lines at ${w.tag}: ${JSON.stringify(measure.note)}`)
      .toBeLessThanOrEqual(2);
    expect(measure.note!.top, `the note is still beside the buttons at ${w.tag}: ${JSON.stringify(measure.note)}`)
      .toBeGreaterThanOrEqual(measure.send!.bottom - 1);

    /* The applicant's own card fills the panel and every cell fills the card: the name, the posting
       line, the date, the track and the status pill each read on their own line, not in a column. */
    expect(measure.card, 'no applicant card to measure').not.toBeNull();
    const card = measure.card!;
    expect(card.rowWidth, `the applicant card collapsed at ${w.tag}: ${JSON.stringify(card)}`)
      .toBeGreaterThanOrEqual(Math.round(card.tableWidth! * 0.95));
    for (const cw of card.cellWidths) {
      expect(cw, `a cell collapsed inside the applicant card at ${w.tag}: ${JSON.stringify(card)}`)
        .toBeGreaterThanOrEqual(Math.round(card.rowWidth * 0.9));
    }
    expect(card.postingLines, `the posting line wraps at ${w.tag}: ${JSON.stringify(card)}`).toBeLessThanOrEqual(2);
    /* This used to require the Track cell to render in exactly one line, under a message that said
       the label and the value were "on separate lines". The page does neither: below 640px the cell
       draws "Track: " inline before the value (frontend/pages/employer.html, the td[data-label]
       ::before rule) and a long value wraps, which is what a phone does with forty characters in
       301px. So the assertion was holding a coincidence that only holds for short values, and the
       message described a design the page does not implement. What matters is the thing the card
       exists for: the value is there, whole, and the cell does not cut it off. */
    expect(card.trackLabel, `the applicant card lost its Track label at ${w.tag}: ${JSON.stringify(card)}`)
      .toContain('Track');
    expect((card.trackText || '').length, `the applicant card lost its track value at ${w.tag}: ${JSON.stringify(card)}`)
      .toBeGreaterThan(3);
    expect(card.trackClipped, `the track value is cut off by its cell at ${w.tag}: ${JSON.stringify(card)}`).toBe(false);
    expect(card.trackEllipsis, `the track value is ellipsised at ${w.tag}: ${JSON.stringify(card)}`).toBe(false);
    expect(card.trackLines, `the track value is a column, not a value, at ${w.tag}: ${JSON.stringify(card)}`)
      .toBeLessThanOrEqual(3);
    expect(card.statusLines, `the status pill wraps at ${w.tag}: ${JSON.stringify(card)}`).toBe(1);

    /* The postings table on the same page: same card mode, same breakpoint, same rule, so it gets
       the same assertions rather than a note that it was looked at. */
    /* the workspace's own section switch, the same one the rail and the dock call */
    await page.evaluate(() => (window as any).HYT_WORKSPACE.select('postings'));
    await expect(page.locator('[data-ws-section="postings"]')).toHaveClass(/active/, { timeout: 15000 });
    /* The row this run created, not whichever row is first. The store is shared across specs and
       projects, so "the first posting" is another run's posting with another run's title - which is
       how this assertion came to fail on a title it had never measured. */
    const postRow = page.locator(`#emp-postings-table tbody tr[data-posting-id="${own.id}"]`).first();
    await expect(postRow, `no posting row for ${own.id} at ${w.tag}`).toBeVisible({ timeout: 20000 });
    const post = await page.evaluate((postingId: string) => {
      const table = document.getElementById('emp-postings-table') as HTMLElement;
      const row = table.querySelector(`tbody tr[data-posting-id="${postingId}"]`) as HTMLElement;
      const cells = Array.from(row.querySelectorAll('td')) as HTMLElement[];
      /* The row opens with the posting's picture, a column the page sizes at 52px by name - it is a
         plate, not a fact, and in card mode it stays a plate while every other cell fills the card.
         The title is the first cell that is not that one, and the "no cell collapsed" rule below is
         about the fact cells: a 52px picture column is a decision, not a collapse. */
      const facts = cells.filter((c) => !c.classList.contains('hyt-posting-pic'));
      const title = facts[0] || null;
      /* The first rendered line's width, which is the claim the line count was standing in for: a
         collapsed column wraps into a narrow ribbon and its first line is short, whatever the
         title says. A count of lines measures the title's length, not the layout. */
      let firstLine = 0;
      if (title) {
        const range = document.createRange();
        range.selectNodeContents(title);
        const rects = Array.from(range.getClientRects());
        firstLine = rects.length ? Math.round(rects[0].width) : 0;
      }
      return {
        rowWidth: Math.round(row.getBoundingClientRect().width),
        tableWidth: Math.round(table.getBoundingClientRect().width),
        cellWidths: cells.map((c) => Math.round(c.getBoundingClientRect().width)),
        factWidths: facts.map((c) => Math.round(c.getBoundingClientRect().width)),
        titleCellWidth: title ? Math.round(title.getBoundingClientRect().width) : 0,
        titleFirstLine: firstLine,
        titleText: (title ? title.textContent || '' : '').trim().slice(0, 60),
      };
    }, own.id);
    console.log(`POSTINGS-${w.tag}`, JSON.stringify(post));
    await page.screenshot({ path: shot(`emp-postings-${w.tag}.png`), fullPage: false });
    expect(post.rowWidth, `the posting card collapsed at ${w.tag}: ${JSON.stringify(post)}`)
      .toBeGreaterThanOrEqual(Math.round(post.tableWidth * 0.95));
    for (const cw of post.factWidths) {
      expect(cw, `a cell collapsed inside the posting card at ${w.tag}: ${JSON.stringify(post)}`)
        .toBeGreaterThanOrEqual(Math.round(post.rowWidth * 0.9));
    }
    expect(post.titleFirstLine, `the posting title reads as a narrow ribbon at ${w.tag}: ${JSON.stringify(post)}`)
      .toBeGreaterThanOrEqual(Math.round(post.titleCellWidth * 0.5));

    await ctx.close();
  });
}
