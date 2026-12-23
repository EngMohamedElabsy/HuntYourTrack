'use strict';
/**
 * The lite state file the browser suite owns, and the one thing the suite does to it.
 *
 * WHY THE SUITE HAS A FILE OF ITS OWN. The lite server keeps everything a spec writes - an account,
 * a session, a save, a follow, an application, a posting, a notification, a report - in a JSON file
 * next to the server (backend/config/env.js, liteStateFile), and reads it back on the next boot.
 * One server answers every spec in a run, so that file is the suite's only shared state.
 *
 * .data/lite-state.json is not that file, because it belongs to somebody else: it is what a lite
 * demo on this machine writes. README.md's no-database path (`npm run start:lite`) and
 * scripts/local/demo-up.sh both point a server at it, and the demo seats, the seeded posting and every
 * save a person made in the demo live there. A suite that cleared that file at boot would delete a
 * demo somebody is using. So the Playwright config gives its server LITE_STATE_FILE of its own
 * (.data/lite-state.test.json) and nothing outside the suite reads it.
 *
 * WHY IT IS CLEARED AT THE START OF A RUN. That file survives the process, so before this a run on
 * a machine that had already run the suite started with rows no spec in it created - an account
 * already registered, an opportunity the demo student had already applied to. CI never saw it:
 * each of its four shards is a fresh machine, so every shard begins with no state file at all. A
 * local run began with the previous run, so the same commit could answer differently in the two
 * places and the local answer was a fact about the previous run rather than about the code.
 *
 * So a run begins where CI begins: the file is removed before the server reads it. One clear at the
 * start of the run, not a clear between specs - the suite has one server for all of them
 * (playwright.config.ts), and a spec that needs a clean account creates one, which is the isolation
 * this suite can honestly give.
 */
const fs = require('node:fs');
const path = require('node:path');
const env = require('../../backend/config/env');

/**
 * Remove the state file the suite's server will read.
 *
 * `removed` says whether there was one, because "there was nothing to clear" and "the file is gone
 * now" are different facts about a run and the boot line is the only place either is visible.
 */
function clear(file = env.liteStateFile) {
  const existed = fs.existsSync(file);
  if (existed) fs.rmSync(file, { force: true });
  return { file, removed: existed };
}

module.exports = { clear, stateFile: env.liteStateFile, stateDir: path.dirname(env.liteStateFile) };
