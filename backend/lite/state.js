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
    roadmaps: {},
    applications: [],
    postings: [],
    approvalLog: [],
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

let saveTimer = null;
function saveState() {
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    try {
      fs.mkdirSync(STATE_DIR, { recursive: true });
      fs.writeFileSync(STATE_FILE, JSON.stringify(state, null, 2));
    } catch (err) {
      console.warn(`[lite] could not write ${STATE_FILE}: ${err.message}`);
    }
  }, 50);
  saveTimer.unref?.();
}

module.exports = { STATE_FILE, STATE_DIR, emptyState, loadState, saveState };
