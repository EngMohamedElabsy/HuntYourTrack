#!/usr/bin/env node
/*
 * Put back a posting this pass removed while its own page still served it.
 *
 *   node scripts/ci/restore-closed-postings.js --ids opp-a,opp-b [--dry-run]
 *
 * WHY THIS EXISTS. Until 26 December 2026 opportunity-link-health.js closed a row on one read of the
 * board's inventory. A board's inventory can be wrong about its own posting: measured that day on
 * five archived rows, the company's list did not carry the posting while the posting's own page
 * answered 200 with the posting's title and id in it (smartrecruiters, bsinternational and
 * deltaelectronics). Those rows had left the catalogue and their page was still serving them.
 *
 * WHAT IT DOES. For each id in closed-postings.json it asks the board's inventory twice and the
 * posting's own page once, and restores the row only when the page shows the posting. A row whose
 * page does not show it stays archived: this is a repair, not a way to undo the rule. The archive
 * keeps a record of every restoration - the day, the reason, what the board's two answers said and
 * what the page said - because the next reader of that file needs the evidence that a board can be
 * wrong about its own posting.
 *
 * The row goes back into the shipped catalogue and the registry copy as it was archived, at the end
 * of the list: the catalogue's order is the order rows arrived in, and inserting one into the middle
 * would rewrite the file around it.
 */
'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');
const ARCHIVE = path.join(ROOT, 'database', 'registry', 'closed-postings.json');
/* the same archive, shipped: the details page reads this copy to answer a saved card with the reason
   the posting is gone, and the two copies have one direction - the registry writes, the shipped copy
   follows. A repair that wrote only one of them would leave the pair out of step. */
const SHIPPED_ARCHIVE = path.join(ROOT, 'frontend', 'data', 'closed-postings.json');
const CATALOGUES = [
  path.join(ROOT, 'frontend', 'data', 'opportunities.json'),
  path.join(ROOT, 'database', 'registry', 'opportunities.json'),
];
const { boardOf, inventoryFor, confirmClosure, pageShowsPosting, getPage } = require('./opportunity-link-health.js');

const TODAY = new Date().toISOString().slice(0, 10);
const arg = (name) => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : '';
};

const writeLike = (file, value) => {
  const prior = (() => { try { return fs.readFileSync(file, 'utf8'); } catch (err) { return ''; } })();
  const match = /^[\[\{]\n( +)["\[]/.exec(prior);
  const indent = match ? match[1].length : 2;
  fs.writeFileSync(file, JSON.stringify(value, null, indent) + (prior.endsWith('\n') || !prior ? '\n' : ''));
};

(async () => {
  const wanted = String(arg('ids') || '').split(',').map((s) => s.trim()).filter(Boolean);
  const dry = process.argv.includes('--dry-run');
  if (!wanted.length && !process.argv.includes('--recount')) {
    console.error('usage: node scripts/ci/restore-closed-postings.js --ids opp-a,opp-b [--dry-run] [--recount]');
    process.exit(2);
  }
  const archive = JSON.parse(fs.readFileSync(ARCHIVE, 'utf8'));
  const byId = new Map((archive.rows || []).map((row) => [String(row.id), row]));
  const boards = new Map();
  const restored = [];
  const left = [];
  for (const id of wanted) {
    const row = byId.get(String(id));
    if (!row) { left.push({ id, why: 'not in closed-postings.json' }); continue; }
    const board = boardOf(row.applyUrl);
    if (!board) { left.push({ id, why: 'the link is not on a board this pass reads, so its page is the only evidence and it was not asked' }); continue; }
    const key = `${board.kind}|${board.org}`;
    if (!boards.has(key)) {
      const first = await inventoryFor(board);
      await new Promise((r) => setTimeout(r, 1200));
      const second = await inventoryFor(board);
      boards.set(key, [first, second]);
    }
    const [first, second] = await boards.get(key);
    const page = await getPage(String(row.applyUrl || ''));
    const shows = page.status >= 200 && page.status < 400 ? pageShowsPosting(page.body, row, board) : false;
    if (!shows) {
      left.push({ id, why: `the posting's own page answered ${page.status || 'nothing'} and does not show it, so it stays archived` });
      continue;
    }
    const both = confirmClosure({ row, board, first, second, page: { status: page.status, showsPosting: true } });
    restored.push({
      row,
      record: {
        id: String(row.id),
        title: row.title || '',
        org: row.orgName || '',
        board: `${board.kind} ${board.org}`,
        restoredAt: TODAY,
        why: "the board's list did not carry the posting while the posting's own page still served it: the list was wrong about its own posting",
        boardSaid: both.evidence ? both.evidence.inventories : null,
        pageSaid: { status: Number(page.status) || 0, showsPosting: true },
      },
    });
  }

  /* A row goes back into the catalogue as a row, not as a row that was closed: the closure belongs in
     the archive's `restored` record, and a row carrying `closure.state: 'closed'` in the catalogue is
     the one thing the catalogue must never hold (tests/opportunity-link-health.test.js fails on it). */
  for (const r of restored) {
    delete r.row.closure;
  }
  for (const r of restored) {
    console.log(`RESTORE ${r.record.id} | ${r.record.org} | ${r.record.board} | board said ${JSON.stringify(r.record.boardSaid)} | page said ${JSON.stringify(r.record.pageSaid)}`);
  }
  for (const l of left) console.log(`LEFT ${l.id} | ${l.why}`);
  if (dry) {
    console.log(`[restore] dry run: ${restored.length} would be restored, ${left.length} left`);
    return;
  }
  /* A row this repair already put back may still carry the closure it was archived with - the first
     version of this script left it there, and a catalogue row marked closed is exactly what the guard
     test forbids. So every run also strips a closure from any row the archive says was restored. */
  const wasRestored = new Set([...(archive.restored || []).map((r) => String(r.id)), ...restored.map((r) => String(r.row.id))]);
  let stripped = 0;
  for (const file of CATALOGUES) {
    const rows = JSON.parse(fs.readFileSync(file, 'utf8'));
    let touched = false;
    for (const row of rows) {
      if (row && row.closure && wasRestored.has(String(row.id))) { delete row.closure; touched = true; stripped += 1; }
    }
    if (touched) writeLike(file, rows);
  }
  if (stripped) console.log(`[restore] stripped a stale closure from ${stripped} restored row(s), across the copies`);
  if (!restored.length) {
    /* the counts this file carries are derived from the two files beside it, so a run that restored
       nothing can still be asked to bring them back into line */
    if (process.argv.includes('--recount')) {
      archive.counts = {
        ...(archive.counts || {}),
        archived: (archive.rows || []).length,
        restored: (archive.restored || []).length,
        catalogue: JSON.parse(fs.readFileSync(CATALOGUES[0], 'utf8')).length,
      };
      writeLike(ARCHIVE, archive);
      writeLike(SHIPPED_ARCHIVE, archive);
      console.log(`[restore] recounted: ${JSON.stringify(archive.counts)}`);
      return;
    }
    console.log('[restore] nothing to restore');
    return;
  }
  for (const file of CATALOGUES) {
    const rows = JSON.parse(fs.readFileSync(file, 'utf8'));
    const have = new Set(rows.map((r) => String(r.id)));
    for (const r of restored) if (!have.has(String(r.row.id))) rows.push(r.row);
    writeLike(file, rows);
  }
  const restoredIds = new Set(restored.map((r) => String(r.row.id)));
  archive.rows = (archive.rows || []).filter((row) => !restoredIds.has(String(row.id)));
  archive.restored = [...(archive.restored || []), ...restored.map((r) => r.record)]
    .sort((a, b) => String(a.id).localeCompare(String(b.id)));
  archive.counts = {
    ...(archive.counts || {}),
    archived: archive.rows.length,
    restored: archive.restored.length,
    catalogue: JSON.parse(fs.readFileSync(CATALOGUES[0], 'utf8')).length,
  };
  writeLike(ARCHIVE, archive);
  writeLike(SHIPPED_ARCHIVE, archive);
  console.log(`[restore] ${restored.length} row(s) restored, ${left.length} left; archive now holds ${archive.rows.length} closed and ${archive.restored.length} restored`);
})().catch((err) => { console.error('[restore] failed:', (err && err.stack) || err); process.exit(1); });
