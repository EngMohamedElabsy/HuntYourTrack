'use strict';
/*
 * A reaction can be taken back with the same gesture that placed it.
 *
 * The panel's own rule: double-tap a message, tap an emoji to set it; double-tap again and tap
 * the same emoji to clear it. That rule is decided by comparing the emoji chosen with the one the
 * reader already has - so the answer is only right while "the one the reader already has" is
 * current.
 *
 * It was read from the bubble (`data-mine`), and a bubble is a picture of the last server read.
 * A reaction writes a row, then the panel re-reads the thread and draws again; a second
 * double-tap inside that round trip read the picture from before the first tap, so the picker
 * marked nothing and the tap sent the same emoji again instead of clearing it. On the MySQL stack
 * that window is the POST's own work (syncThreadDoc, logEvent) plus two reads, which is long
 * enough to double-tap inside. The row stayed on the server.
 *
 * What this file holds, in the order the panel does it:
 *   1. the reaction a message carries is read from the conversation, not from the bubble;
 *   2. the picker marks that same answer, so a reader who has already chosen sees it;
 *   3. the change is written to the conversation before it is sent, so a second tap acts on it;
 *   4. writes for one message are serialised, so two quick taps cannot land out of order;
 *   5. a redraw puts an open picker back instead of shutting it under the reader's finger.
 *
 * The server half is already covered by tests/messages-reply-reaction.test.js (a POST with an
 * empty emoji deletes only the reader's row). The browser walk that proves the rendered result,
 * with the thread read back from the server after each tap, is reported with the patch.
 *
 *   node --test tests/messages-unreact.test.js
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const MESSAGES = fs.readFileSync(path.join(ROOT, 'frontend/js/messages.js'), 'utf8');

/* One function body, so an assertion about a decision cannot be satisfied by a string that
   happens to sit somewhere else in the file. */
function bodyOf(name) {
  const at = MESSAGES.indexOf('function ' + name + '(');
  assert.ok(at > 0, 'messages.js still has a ' + name + '()');
  const next = MESSAGES.indexOf('\n  function ', at + 10);
  return MESSAGES.slice(at, next > 0 ? next : MESSAGES.length);
}

test('the emoji a reader already has is read from the conversation, not from the bubble', () => {
  const react = bodyOf('reactTo');
  assert.match(react, /myReactionNow\(msgId, who\)/,
    'reactTo asks the conversation what this reader has on the message');
  assert.doesNotMatch(react, /getAttribute\('data-mine'\)/,
    'a bubble is a picture of the last read and is one render behind a write still in flight');
  assert.match(react, /var next = emoji === current \? '' : emoji;/,
    'the same emoji clears, a different one sets');
});

test('the picker marks the reaction the reader already chose', () => {
  const picker = bodyOf('openPicker');
  assert.match(picker, /myReactionNow\(msgId, who\)/,
    'the picker is marked from the same answer reactTo acts on');
  assert.match(picker, /classList\.toggle\('is-current', on\)/,
    'the current emoji is marked, not only remembered');
});

test('the change is written to the conversation before it is sent', () => {
  const react = bodyOf('reactTo');
  const set = react.indexOf('setReactionNow(');
  const send = react.indexOf('writeReaction(');
  assert.ok(set > 0, 'reactTo applies the change to the conversation');
  assert.ok(send > 0, 'reactTo sends it');
  assert.ok(set < send, 'the conversation carries the new state before the request leaves, so the next tap acts on it');
  assert.match(bodyOf('setReactionNow'), /pendingReaction\[String\(messageId\)\]/,
    'the intent survives a read that lands before the write is answered');
});

test('writes for one message are serialised', () => {
  const write = bodyOf('writeReaction');
  assert.match(write, /reactionWrites\[key\]/, 'the writes for a message are chained');
  assert.match(write, /previous\.catch/, 'a failed write does not block the next one');
});

test('a redraw puts an open picker back', () => {
  const render = bodyOf('render');
  assert.match(render, /openPickerFor/, 'the draw remembers which message the picker was open for');
  assert.match(render, /if \(still\) openPicker\(host, still, who\)/,
    'and opens it again on the same message after the panel is replaced');
});
