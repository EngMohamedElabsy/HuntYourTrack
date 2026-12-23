'use strict';
/*
 * The Coursera link check, as a file with an age.
 *
 * database/checks/coursera-linkcheck-2026-12-08.csv is what the deploy guard holds the catalogue to:
 * no URL it recorded as 404 may come back through a feed, and a URL it saw redirect to /projects/ is
 * a Guided Project rather than a course. Two readers consulted it - the Coursera writer
 * (scripts/ingestion/reverse-api-ingestion.js) and the guard (scripts/ci/verify-data-counts.js) - and
 * both named the file by its date in a constant, so on 23 December a run was still enforcing what
 * four hundred URLs answered on 8 December. A 15-day-old file is not evidence for today: a check
 * that reads it reports "no dead links" about the wrong day, which looks exactly like a pass.
 *
 * So the file carries its age and the reader refuses it. The date is read from the file's own name,
 * never from its mtime: a fresh checkout stamps every file with the checkout time, and the mtime of
 * this one says 22 December for a file measured on the 8th.
 *
 * The rule: a link check older than MAX_AGE_DAYS days is refused, and the refusal says which file,
 * what date it carries, how old it is and what to run. The nightly regenerates the file before the
 * ingestion reads it (scripts/ci/coursera-linkcheck.js), so a refusal is the exception - and when it
 * happens the guard fails the run instead of passing it on stale evidence.
 */

const fs = require('fs');
const path = require('path');

const MAX_AGE_DAYS = 7;
const DIR = path.join(__dirname, '..', '..', 'database', 'checks');
const NAME = /^coursera-linkcheck-(\d{4})-(\d{2})-(\d{2})\.csv$/;
const REGENERATE = 'node scripts/ci/coursera-linkcheck.js';

function dayNumber(y, m, d) {
  return Math.floor(Date.UTC(Number(y), Number(m) - 1, Number(d)) / 86400000);
}

/** The dated files in the checks folder, newest date first. */
function datedFiles(dir = DIR) {
  let names = [];
  try {
    names = fs.readdirSync(dir);
  } catch (err) {
    return [];
  }
  return names
    .map((name) => {
      const match = NAME.exec(name);
      if (!match) return null;
      return { name, dated: `${match[1]}-${match[2]}-${match[3]}`, day: dayNumber(match[1], match[2], match[3]) };
    })
    .filter(Boolean)
    .sort((a, b) => b.day - a.day);
}

/**
 * The dead and project sets in one link check file.
 *
 * The title column carries commas inside quotes, so the four leading cells are matched as a group
 * and the tail is read for the redirect target.
 */
/* The key a url is filed under, and the key a caller must ask with. It lives here because this is
 * where the sets are built: a caller that normalises differently finds nothing and reports "no dead
 * links" about a file full of them. */
const linkKey = (u) => String(u || '').trim().replace(/\/+$/, '').toLowerCase();

/* Which request produced this row's verdict: the last column when the file has one. */
function confirmedByBrowser(line) {
  const cells = line.split(',');
  return String(cells[cells.length - 1] || '').trim().toLowerCase() === 'browser';
}

function parseLinkCheckCsv(text) {
  const dead = new Set();
  const projects = new Set();
  const lines = String(text || '').split(/\r?\n/).filter(Boolean);
  lines.shift();
  for (const line of lines) {
    const cells = line.match(/^("[^"]*"|[^,]*),("[^"]*"|[^,]*),("[^"]*"|[^,]*),(\d+),/);
    if (!cells) continue;
    const url = linkKey(cells[1]);
    /* Only a browser-confirmed 404 is evidence a page is gone. Coursera's host answers its own 404
     * page to anything that is not a browser, so a HEAD answer of 404 recorded 154 live pages as
     * dead on 23 December and queued 154 real courses for removal. A file written before the
     * confirmed_by column existed carries no evidence either way, so its 404s are not dead links -
     * they are questions nobody asked properly, and the run asks them again. */
    if (cells[4] === '404' && confirmedByBrowser(line)) dead.add(url);
    if (/\/projects\//.test(line.slice(cells[0].length))) projects.add(url);
  }
  return { dead, projects };
}

/**
 * Read the newest link check, and refuse it when it is too old to be evidence.
 *
 * @param {{dir?: string, maxAgeDays?: number, today?: Date}} [options]
 * @returns {{state: 'ok'|'missing'|'stale', file: string, dated: string, ageDays: number|null,
 *            maxAgeDays: number, dead: Set<string>, projects: Set<string>, message: string}}
 */
function readLinkCheck(options = {}) {
  const dir = options.dir || DIR;
  const maxAgeDays = Number.isFinite(options.maxAgeDays) ? options.maxAgeDays : MAX_AGE_DAYS;
  const today = options.today instanceof Date ? options.today : new Date();
  const todayDay = dayNumber(today.getUTCFullYear(), today.getUTCMonth() + 1, today.getUTCDate());
  const newest = datedFiles(dir)[0];
  if (!newest) {
    return {
      state: 'missing',
      file: path.join(dir, 'coursera-linkcheck-<date>.csv'),
      dated: '',
      ageDays: null,
      maxAgeDays,
      dead: new Set(),
      projects: new Set(),
      message: `COURSE-LINKCHECK-MISSING: there is no dated link check in database/checks/. Nothing here is evidence for today. Run ${REGENERATE}.`,
    };
  }
  const rel = path.join('database', 'checks', newest.name);
  const ageDays = todayDay - newest.day;
  if (ageDays > maxAgeDays) {
    return {
      state: 'stale',
      file: rel,
      dated: newest.dated,
      ageDays,
      maxAgeDays,
      dead: new Set(),
      projects: new Set(),
      message: `COURSE-LINKCHECK-STALE: ${rel} is ${ageDays} day(s) old (dated ${newest.dated}, today ${new Date(todayDay * 86400000).toISOString().slice(0, 10)}). The rule is ${maxAgeDays} days, so this file is refused: it is not evidence for today, and a run that reads it reports "no dead links" about ${newest.dated}. Run ${REGENERATE}.`,
    };
  }
  /* An interrupted run leaves rows and no completion record. Those rows are a prefix, and a prefix
     read as evidence says "not dead" about every url it never asked, so it is refused as partial. */
  const completePath = path.join(dir, `${newest.name}.complete.json`);
  let complete = null;
  try {
    complete = JSON.parse(fs.readFileSync(completePath, 'utf-8'));
  } catch (err) {
    complete = null;
  }
  const text = fs.readFileSync(path.join(dir, newest.name), 'utf-8');
  const rowCount = text.split(/\r?\n/).filter(Boolean).length - 1;
  if (!complete || Number(complete.rows) !== rowCount) {
    return {
      state: 'partial',
      file: rel,
      dated: newest.dated,
      ageDays,
      maxAgeDays,
      dead: new Set(),
      projects: new Set(),
      message: `COURSE-LINKCHECK-PARTIAL: ${rel} holds ${rowCount} row(s) and ${complete ? `its completion record says ${complete.rows}` : 'has no completion record'}, so the run that wrote it did not finish. Refused: a prefix of the urls is not evidence about the ones it never asked. Run ${REGENERATE} --resume.`,
    };
  }
  const parsed = parseLinkCheckCsv(text);
  return {
    state: 'ok',
    file: rel,
    dated: newest.dated,
    ageDays,
    maxAgeDays,
    dead: parsed.dead,
    projects: parsed.projects,
    message: `COURSE-LINKCHECK: ${rel} is ${ageDays} day(s) old, within the ${maxAgeDays}-day rule (${parsed.dead.size} dead, ${parsed.projects.size} project).`,
  };
}

module.exports = { readLinkCheck, parseLinkCheckCsv, datedFiles, linkKey, MAX_AGE_DAYS, DIR, REGENERATE };
