'use strict';
/**
 * The lite state file. One JSON document next to the server so a restart does
 * not lose a demo account, a save, or a posting waiting for an admin decision.
 *
 * Moved out of lite/routes.js so the posting and approval handlers can reach the
 * same state without a second copy of it.
 */
const fs = require('fs');
const path = require('path');
const env = require('../config/env');

const STATE_FILE = env.liteStateFile;
const STATE_DIR = path.dirname(STATE_FILE);

function emptyState() {
  return {
    users: [],
    sessions: [],
    follows: [],
    saves: [],
    notifications: [],
    reports: [],
    threads: [],
    messages: [],
    // one row per person per message: the lite twin of message_reactions and its unique key
    reactions: [],
    roadmaps: {},
    // one published profile per account, keyed by the 22-character link id. The row carries the
    // payload the page built with the same codec the fragment link uses
    // (frontend/js/profile-share.js), so a published profile cannot contain more than the student
    // approved, and a revoked row stays here with revokedAt set so its id is never reissued.
    profiles: {},
    applications: [],
    postings: [],
    // employer seats and the invitations that put somebody on one (migration 056). One row per
    // seat, member_user_id unique: one company per account. A removed seat keeps its row with
    // status 'removed' so the postings and decisions it left behind can still be attributed.
    members: [],
    invitations: [],
    // rows a pull brought in: the shipped catalogue file is written by the export and by nothing else
    pulledCourses: [],
    // an admin's provider decision (paused / active) per slug. The shipped providers.json is
    // read-only, so a pause that is not recorded here would answer success and be forgotten.
    providerStatus: {},
    // an admin's decision to take a course out of the catalogue, keyed by the course's public id.
    // Same reason as providerStatus: the shipped catalogue is read-only, so the decision needs a
    // place to live, and the full-mode equivalent is courses.visibility.
    courseVisibility: {},
    // the same decision for the other two catalogue tables, keyed the way the site names a row of
    // each kind: an internship by its public id, a job by the address it applies to
    internshipVisibility: {},
    jobVisibility: {},
    approvalLog: [],
    // one row of catalogue counts per calendar day, written when an admin reads /admin/stats
    countSnapshots: [],
    // the bytes behind an image an account uploaded, keyed by a 22-character id: the lite twin of
    // account_media (058). A certificate's picture is stored here once and the achievement row
    // keeps the id, so a read of the rows is not a read of the pictures.
    media: [],
    seq: 1,
  };
}

let state = null;
/* The stamp of the file this process last read or wrote. A lite server is long-lived and its store
 * is the file, so another writer - a test support module clearing the state before a run, a second
 * server on another port, a person editing it - can replace the document while this process is
 * running. It used to cache the first read for the life of the process, so a server that had been up
 * since before a rewrite answered from a copy the file no longer held: measured by the control-audit
 * lane on 25 December, where the same .data/lite-state.json was accepted by a fresh server on port
 * 4400 and refused by the long-lived one on 4332, same file, same code. */
let loadedStamp = null;

function stampOf() {
  try {
    const st = fs.statSync(STATE_FILE);
    return st.size + ':' + st.mtimeMs;
  } catch (err) {
    return 'missing';
  }
}

function loadState() {
  /* Reloaded rather than refused: the store IS the file, so the file wins, and a route that answers
     from a copy the file no longer holds is the fault. saveState records the stamp of its own write,
     so this process does not re-read what it just wrote. */
  const current = stampOf();
  if (state && loadedStamp === current) return state;
  /* A missing file is not an empty store. ensureDemoAccounts seeds the demo seats in memory at boot
     and the file may not exist yet, and a test that removes the file between cases would otherwise
     lose rows that were never written; so the memory is kept when the file is gone and only a file
     that exists and differs from what this process last read or wrote replaces it. */
  if (state && current === 'missing') {
    loadedStamp = current;
    return state;
  }
  state = emptyState();
  try {
    if (fs.existsSync(STATE_FILE)) {
      const raw = JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'));
      state = { ...emptyState(), ...raw };
    }
  } catch (err) {
    console.warn(`[lite] could not read ${STATE_FILE}: ${err.message} — starting empty`);
    state = emptyState();
  }
  /* The same backfill migration 056 makes to the MySQL rows, made here once per load: a posting
     written before seats existed has no author, and the account that owns it is the only answer the
     row carries. Without it the team screen would print "1 posting" in the strip and "0" beside the
     owner, which reads as a page that cannot count. */
  loadedStamp = current;
  for (const posting of state.postings || []) {
    if (!posting.created_by_user_id && posting.employer_user_id) {
      posting.created_by_user_id = posting.employer_user_id;
    }
  }
  return state;
}

/**
 * Write the state before the caller hears back.
 *
 * This used to schedule the write on a 50ms timer, which meant a route could
 * answer 200 for a row that was still only in memory: kill the process inside
 * that window and the row is gone while the client believes it was stored. Lite
 * mode is one small JSON file on a local disk, so the honest trade is to write
 * before answering.
 */
function saveState() {
  try {
    fs.mkdirSync(STATE_DIR, { recursive: true });
    fs.writeFileSync(STATE_FILE, JSON.stringify(state, null, 2));
    loadedStamp = stampOf();
  } catch (err) {
    console.warn(`[lite] could not write ${STATE_FILE}: ${err.message}`);
  }
}

module.exports = { STATE_FILE, STATE_DIR, emptyState, loadState, saveState };
