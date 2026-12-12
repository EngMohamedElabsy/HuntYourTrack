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
    // rows a pull brought in: the shipped catalogue file is written by the export and by nothing else
    pulledCourses: [],
    // an admin's provider decision (paused / active) per slug. The shipped providers.json is
    // read-only, so a pause that is not recorded here would answer success and be forgotten.
    providerStatus: {},
    // an admin's decision to take a course out of the catalogue, keyed by the course's public id.
    // Same reason as providerStatus: the shipped catalogue is read-only, so the decision needs a
    // place to live, and the full-mode equivalent is courses.visibility.
    courseVisibility: {},
    approvalLog: [],
    // one row of catalogue counts per calendar day, written when an admin reads /admin/stats
    countSnapshots: [],
    seq: 1,
  };
}

let state = null;

function loadState() {
  if (state) return state;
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
  } catch (err) {
    console.warn(`[lite] could not write ${STATE_FILE}: ${err.message}`);
  }
}

module.exports = { STATE_FILE, STATE_DIR, emptyState, loadState, saveState };
