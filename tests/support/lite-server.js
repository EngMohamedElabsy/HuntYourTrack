'use strict';
/**
 * The lite server the browser suite runs against, started from a state file the suite owns.
 *
 * This is playwright.config.ts's second webServer command instead of `node backend/server.js`, and
 * the difference is the first two statements: the suite's own state file (.data/lite-state.test.json,
 * set through LITE_STATE_FILE in the config) is removed before the server is loaded, so every run
 * begins with the four demo seats the lite layer seeds and nothing else - the same state a fresh CI
 * runner begins with. The demo's file, .data/lite-state.json, is not touched: a person's demo lives
 * there. See tests/support/lite-state.js for both reasons.
 *
 * ORDER MATTERS AND IS THE WHOLE POINT. backend/lite/routes.js seeds the demo accounts while it is
 * being required (ensureDemoAccounts, called at module load), and it loads the state file at that
 * moment. A clear that ran after the require would delete a file the process is already holding in
 * memory and would change nothing about the run; the delete therefore happens before the require,
 * and tests/lite-state-reset.test.js asserts that order rather than trusting this comment.
 */
const { clear } = require('./lite-state');

const { file, removed } = clear();
console.log(`[test] lite state file ${removed ? 'removed before boot' : 'was already absent'}: ${file}`);

require('../../backend/server').start().catch((err) => {
  console.error('[fatal]', err);
  process.exit(1);
});
