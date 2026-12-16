'use strict';
/*
 * The support surface is a chat, not a form.
 *
 * What the owner rejected, in his own words: "do not put a write-a-message box under every
 * message; there is one conversation and one place to write". What the panel drew before this
 * change was exactly that - every conversation as a card with its own composer under it, so a
 * reader with four conversations had four places to type, and the admin page carried a fifth in
 * the notification form above them.
 *
 * What this file holds, in the order a reader meets it:
 *   1. the panel draws a LIST of conversations and ONE open conversation beside it;
 *   2. exactly one composer exists on the panel, at the foot of the open conversation;
 *   3. a phone shows one pane at a time and gets back to the list through a back control;
 *   4. the phone height is measured against the dock's own published variables and the visual
 *      viewport, never against a literal, so the composer clears the dock and the keyboard;
 *   5. the reply arrow the owner asked for is drawn on a touch screen too (it used to be hidden
 *      there), and it arms the one composer with the line being answered;
 *   6. the admin notification form is not a second composer: it sits below the chat, folded, and
 *      says it is not a message in a conversation;
 *   7. the student strip counts the rows the panel actually draws.
 *
 * It is a source-shape test on purpose: the panel is plain DOM built by one module, and the
 * browser walk that proves the rendered result is reported with the patch, not run here.
 *
 *   node --test tests/messages-chat-surface.test.js
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

const MESSAGES = read('frontend/js/messages.js');
const STYLE = read('frontend/css/style.css');
const ADMIN = read('frontend/pages/admin.html');
const STUDENT = read('frontend/pages/student.html');

/* One function body, so an assertion about "the pane" cannot be satisfied by a string that
   happens to sit somewhere else in the file. */
function bodyOf(name) {
  const at = MESSAGES.indexOf('function ' + name + '(');
  assert.ok(at > 0, 'messages.js still has a ' + name + '()');
  const next = MESSAGES.indexOf('\n  function ', at + 10);
  return MESSAGES.slice(at, next > 0 ? next : MESSAGES.length);
}

test('the panel is a list of conversations beside one open conversation', () => {
  const list = bodyOf('listHtml');
  const pane = bodyOf('paneHtml');
  assert.match(list, /class="hyt-chat-list"/, 'there is a conversation list');
  assert.match(list, /data-open="/, 'a row opens its conversation');
  assert.match(list, /hyt-chat-row/, 'a row is a row, not a card with a form in it');
  assert.match(list, /hyt-chat-badge/, 'a row carries how many messages are waiting');
  assert.match(pane, /class="hyt-chat-pane"/, 'there is one conversation pane');
  assert.match(pane, /class="hyt-chat-scroll"/, 'the messages live in one scrolling column');
  assert.doesNotMatch(list, /composerHtml\(/, 'the LIST does not draw a composer: one place to write, not one per row');
});

test('exactly one composer exists, at the foot of the open conversation', () => {
  const pane = bodyOf('paneHtml');
  const calls = (pane.match(/composerHtml\(/g) || []).length;
  assert.strictEqual(calls, 1, `the pane draws the composer once, found ${calls}`);

  /* the whole render path: the pane is the only thing that emits a composer for an existing
     conversation, and the empty panel emits the one that opens the first conversation */
  const render = bodyOf('render');
  assert.doesNotMatch(render, /threads\.map\([\s\S]*?composerHtml/, 'render does not draw a composer per conversation');
  assert.match(render, /paneHtml\(open, viewer, who\)/, 'render draws the open conversation through the pane');
});

test('a phone shows one pane at a time and can get back to the list', () => {
  assert.match(bodyOf('paneHtml'), /data-chat-back/, 'the conversation carries a back control');
  assert.match(MESSAGES, /host\.__hytOpen = '';/, 'back clears the open conversation');
  assert.match(STYLE, /\.hyt-chat\[data-view="list"\] \.hyt-chat-pane \{ display: none; \}/, 'the list hides the conversation on a phone');
  assert.match(STYLE, /\.hyt-chat\[data-view="open"\] \.hyt-chat-list \{ display: none; \}/, 'the conversation hides the list on a phone');
  assert.match(STYLE, /\.hyt-chat-back \{ display: inline-flex; \}/, 'and the back control is visible exactly where it is needed');
});

test('the phone height is measured from the dock and the keyboard, never guessed', () => {
  const size = bodyOf('sizeChat');
  assert.match(size, /--hyt-dock-h/, 'the dock publishes its own height');
  assert.match(size, /--hyt-dock-inset/, 'and its own inset');
  assert.match(size, /visualViewport/, 'the keyboard shrinks the visual viewport, so the panel follows it');
  assert.match(size, /getBoundingClientRect\(\)\.top/, 'the room left is measured from where the panel actually starts');
  assert.doesNotMatch(size, /68px|56px\)|height: \d+px/, 'no literal dock height is baked into the measurement');
  assert.match(STYLE, /height: var\(--hyt-chat-h, 58vh\)/, 'the stylesheet reads the measured height, with a frame-one fallback');
});

test('the reply arrow is drawn on a touch screen, and it arms the one composer', () => {
  assert.doesNotMatch(STYLE, /@media \(hover: none\) \{ \.hyt-msg-arrow \{ display: none; \} \}/,
    'the arrow is no longer hidden on the device the owner described');
  assert.match(STYLE, /@media \(hover: none\) \{ \.hyt-msg-arrow \{ opacity: \.55;/,
    'on a touch screen it is drawn at rest, quieter than under a pointer');
  const arm = bodyOf('armReply');
  assert.match(arm, /data-reply-to/, 'arming a reply marks the composer with the message it answers');
  assert.match(arm, /data-quote/, 'and shows the quoted line inside that composer');
});

test('the admin notification form is not a second composer', () => {
  const shellEnd = ADMIN.indexOf('id="admin-support-chats-list"');
  const dialogAt = ADMIN.indexOf('id="admin-notify-dialog"');
  const formAt = ADMIN.indexOf('id="admin-notify-form"');
  assert.ok(shellEnd > 0 && dialogAt > 0 && formAt > 0, 'the chat, the dialog and the form are all on the page');
  assert.ok(dialogAt > shellEnd, 'the notification form is not in the conversation panel');
  assert.ok(formAt > dialogAt, 'and it lives inside the dialog');
  const shell = ADMIN.slice(ADMIN.indexOf('class="hyt-panel-card hyt-msg-shell"'), shellEnd);
  assert.match(shell, /id="admin-notify-open"[^>]*aria-haspopup="dialog"/,
    'the panel carries one button for it in its own header, and the button opens the dialog');
  assert.doesNotMatch(shell, /<form[^>]*admin-notify-form/, 'no notification field is laid out in the panel');
  assert.match(ADMIN, /Not a message in a conversation/, 'it says what it is in its own words');
});

test('the student strip counts the rows the panel draws', () => {
  assert.match(STUDENT, /querySelectorAll\('\.hyt-chat-row'\)/, 'conversations are the rows of the list');
  assert.match(STUDENT, /querySelectorAll\('\.hyt-chat-row\.is-unread'\)/, 'and the ones with something waiting are the unread rows');
  assert.doesNotMatch(STUDENT, /querySelectorAll\('\.hyt-msg-thread'\)/, 'the card layout the panel no longer draws is not counted any more');
});
