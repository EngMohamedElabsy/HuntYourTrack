/* A board exists because the ingest says so, not because it answered last night.
 *
 * The seed placed a board on a provider row only when the jobs table carried postings for that
 * employer on the last run. The shipped provider-connectors.json is built from the ingest's own
 * BOARDS list, which says a board exists whether or not it answered this time, so for one employer
 * the two writers disagreed: the table typed Mirabaud 'unknown' with no feed kind and the file typed
 * it ats/board (2026-12-22, e3df9a160). The seed now attaches a board from the board list after the
 * postings loop, and this holds that shape: the postings loop may not be the only way a provider gets
 * a board, and the row it attaches may not claim a posting count it does not have.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const src = fs.readFileSync(path.join(__dirname, '..', '..', 'backend', 'seed', 'connectors.js'), 'utf-8');

test('the seed attaches a board from the board list, not only from last night postings', () => {
  const postingsLoop = src.indexOf('for (const board of boardRows)');
  const listLoop = src.indexOf('for (const board of boardsList)');
  assert.notStrictEqual(postingsLoop, -1, 'the postings loop is where this test looks first');
  assert.notStrictEqual(listLoop, -1, 'and the board list is what the seed also has to read');
  assert.ok(listLoop > postingsLoop, 'the board list is attached after the postings, so a posting row wins when there is one');
  const block = src.slice(listLoop, listLoop + 700);
  assert.match(block, /boardByProvider\.set\(provider\.id, \{/, 'a provider with a board and no postings still gets the board on its row');
  assert.match(block, /postings: 0/, 'and the row claims no posting count it does not have');
  assert.match(block, /fromBoardList: true/, 'the row says where it came from, so a reader can tell it from a posting-backed one');
});

test('a board with no postings still carries its slug and its feed kind', () => {
  const at = src.indexOf('fromBoardList: true');
  assert.ok(at !== -1, 'the board-list row is where this test looks');
  const block = src.slice(Math.max(0, at - 400), at + 200);
  assert.match(block, /slug: slugOf\(board\)/, 'the row carries the board slug a check can call');
  assert.match(block, /source: board\.source/, 'and the source that makes it an ats board with feed kind board');
});
