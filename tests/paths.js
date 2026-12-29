'use strict';
/* Where the repository root is, for a suite that does not sit in tests/ itself.
 *
 * The suites are grouped by what they need to run: tests/node for the ones that run under node --test
 * with no database, tests/db for the ones that need MySQL or MongoDB. Both are one level below
 * tests/, so `path.join(__dirname, '..')` inside them is tests/, not the repository - the one thing
 * that broke when they moved. A suite asks this file instead of counting directories, so moving a
 * suite again is a move and nothing else.
 */
const path = require('path');

const ROOT = path.join(__dirname, '..');
const FIXTURES = path.join(__dirname, 'fixtures');
const SUPPORT = path.join(__dirname, 'support');

module.exports = { ROOT, FIXTURES, SUPPORT };
