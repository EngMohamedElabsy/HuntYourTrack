'use strict';
/*
 * The chat is a chat on the host with no server, and it says so in words that are true.
 *
 * What happened: messages.js chose its store with HYT_SERVER.on(), and on the static build that
 * answers true because the demo session answers calls there. So the panel took the server path,
 * asked for GET /threads, the demo session refused with "Support messages needs the full version
 * of the site", and the whole surface - list, conversation, composer, reply arrow - was that one
 * sentence on the build a visitor actually opens. The local store under hyt_threads_v1 was
 * already complete; nothing was reading it.
 *
 * What this file holds:
 *   1. the store switch asks "is a server there" (live()), not "will a call be answered" (on());
 *   2. with no server the panel draws the local store and never asks for /threads;
 *   3. the sentence under the composer on the demo build says the conversation is kept in this
 *      browser, and does not tell the reader nothing was saved;
 *   4. the one welcome thread is written once per browser per account, never for the admin seat,
 *      never for an account that has already written, and claims nobody will read it;
 *   5. a thread written by a visitor with no session comes back after a reload;
 *   6. the admin notification card writes into the browser's bell on this build and says so,
 *      instead of promising a server that is not there;
 *   7. the demo administrator can actually be created on this build, which is the only way into
 *      the admin console there.
 *
 * It is a source-shape test: the panel is plain DOM built by one module, and the browser walk
 * that proves the rendered result - static server, no API, 1440/375/360, send, arrow reply,
 * double-tap react, second double-tap remove, reload - is reported with the patch, not run here.
 *
 *   node --test tests/messages-demo-store.test.js
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

const MESSAGES = read('frontend/js/messages.js');
const ADMIN = read('frontend/pages/admin.html');
const AUTH = read('frontend/pages/auth.html');
const SERVER_MODE = read('frontend/js/server-mode.js');
const STYLE = read('frontend/css/style.css');

/* One function body, so an assertion about the switch cannot be satisfied by a string that
   happens to sit somewhere else in the file. */
function bodyOf(name) {
  const at = MESSAGES.indexOf('function ' + name + '(');
  assert.ok(at > 0, 'messages.js still has a ' + name + '()');
  const next = MESSAGES.indexOf('\n  function ', at + 10);
  return MESSAGES.slice(at, next > 0 ? next : MESSAGES.length);
}

test('the store switch asks whether a server is there, not whether a call is answered', () => {
  const fn = bodyOf('serverOn');
  assert.match(fn, /HYT_SERVER\.live\(\)/, 'the switch asks live(), which is false on a host with no API');
  assert.match(fn, /typeof window\.HYT_SERVER\.live === 'function'/, 'a page that predates live() still works');
  /* on() may stay as the fallback for an older server-mode.js, but it must not be the answer. */
  const liveAt = fn.indexOf('HYT_SERVER.live()');
  const onAt = fn.indexOf('HYT_SERVER.on()');
  assert.ok(liveAt > 0 && (onAt < 0 || onAt > liveAt), 'live() is asked first and on() is only the fallback');
  assert.match(SERVER_MODE, /function live\(\)/, 'server-mode.js still documents the difference this relies on');
});

test('with no server the panel draws the local store and never asks for a thread over the wire', () => {
  const mount = bodyOf('mount');
  assert.match(mount, /if \(!serverOn\(\)\) \{[\s\S]*?mine\(viewer, me\)/, 'the local branch renders mine() from the local store');
  const local = mount.slice(mount.indexOf('if (!serverOn())'), mount.indexOf('var entry = draftsOf'));
  assert.doesNotMatch(local, /loadThreads\(/, 'the local branch does not read threads from the API');
  assert.match(local, /watchSize\(host\)/, 'the local branch measures the panel like the server branch does');
  assert.match(local, /seedWelcome\(/, 'and offers the demo its one welcome thread');
});

test('the demo build says the conversation is kept in this browser', () => {
  const note = bodyOf('previewNote');
  assert.match(note, /demoStore\(\)/, 'the note depends on whether this browser keeps a demo session');
  assert.match(note, /Kept in this browser/, 'and says what that store does');
  const demoBranch = note.slice(note.indexOf('if (demoStore())'), note.indexOf('if (window.HYT_API_REQUIRED'));
  assert.doesNotMatch(demoBranch, /full version of the site/, 'the demo build no longer tells the reader the site cannot do it');
  assert.doesNotMatch(demoBranch, /Nothing was sent or saved/, 'and no longer says nothing was saved, because it is');
});

test('the welcome thread is honest, once per account, and never for the admin seat', () => {
  const fn = bodyOf('seedWelcome');
  assert.match(fn, /if \(viewer !== 'student'\) return;/, 'the student seat only: no greeting that the admin list would show as a conversation with that account');
  assert.match(fn, /if \(seen\.indexOf\(email\) >= 0\) return;/, 'once per browser per account');
  assert.match(fn, /list\.some\(function \(t\) \{ return String\(t\.email \|\| ''\)\.toLowerCase\(\) === email; \}\)/, 'never for an account that has already written');
  assert.match(fn, /readByUser: true/, 'a greeting is not work waiting on the reader');
  /* The seeded welcome used to have to carry the sentence "nothing here reaches a real person" in
     the thread itself. That is the demonstration talking about itself in the first line a new
     account reads, and where the session is local the page's own banner already says so, above
     the thread. What this holds now: the seeded words are a normal welcome that promises nobody
     behind it, and they do not call this build a demonstration. */
  const welcomeText = MESSAGES.slice(MESSAGES.indexOf('WELCOME_TEXT'), MESSAGES.indexOf('function seedWelcome'));
  assert.doesNotMatch(MESSAGES, /welcome to the demo/i, 'the seeded welcome is not written as a demonstration');
  assert.doesNotMatch(welcomeText, /real person|we will reply|someone will reply|our team will answer/i,
    'and promises no reader behind it');
  assert.match(bodyOf('seedWelcome'), /if \(!email\) return;/, 'a visitor with no account is not addressed by name');
});

test('a thread written with no session on it comes back after a reload', () => {
  const fn = bodyOf('mine');
  assert.match(fn, /if \(!email && !String\(t\.email \|\| ''\)\) return true;/, 'a thread with no address belongs to the viewer with no address');
});

test('the admin notification card writes into this browser on a build with no server', () => {
  assert.match(ADMIN, /id="admin-notify-copy"/, 'the sentence above the form can be replaced');
  assert.match(ADMIN, /function demoStore\(\)/, 'the page asks the same question the chat asks');
  assert.match(ADMIN, /on this build it goes into the recipient\\'s bell in this browser/, 'and says where the row goes here');
  assert.match(ADMIN, /HYT_NOTIFICATIONS\.push\(\{/, 'the row goes into the bell this browser keeps');
  assert.match(ADMIN, /Added to the bell in this browser for /, 'the status line says what happened, not what a server did');
  assert.match(ADMIN, /if \(demoStore\(\)\) demoCopy\(\);/, 'the copy is replaced on this build');
});

test('the demo administrator can be created on the host with no server', () => {
  assert.match(AUTH, /api\.send\('POST', '\/demo\/admin', '\{\}'\)/, 'the button asks the demo session, which is where the account lives');
  assert.match(AUTH, /if \(!r\.ok\) throw new Error/, 'a refusal is a reason the reader can see, not a silent failure');
  /* the sign-in page is where the guard sends people, so it must not read as a guarded page */
  assert.doesNotMatch(AUTH, /HYT_SERVER\s*[.&|]/, 'auth.html stays off the account calls the guard test watches');
});

/* The panel fills the screen instead of being capped to 70vh.
 *
 * The old rule measured the room under the panel and published it as --hyt-chat-room, and the
 * stylesheet read it as a max-height. That left the panel at min(70vh, 660px) with a strip of page
 * under it, and on the employer page the composer did not sit on the bottom edge. The rule now
 * measures the SECTION the panel lives in and gives the panel what the header row above it leaves,
 * so the document ends on the viewport and the page does not scroll under the conversation.
 *
 * What this holds: the section path exists and takes the page's leftover height back; a page
 * without the section still fills from where the panel starts; the old cap is gone from both the
 * script and the stylesheet; and a phone still sizes against the dock and the keyboard. */
test('the panel fills the screen: the section is measured, and a page without one fills from where it starts', () => {
  const fn = bodyOf('sizeChat');
  assert.match(fn, /closest\('\.hyt-msg-section'\)/, 'the section that owns the screen is found from the panel');
  assert.match(fn, /--hyt-msg-h/, 'the section publishes its own height');
  assert.match(fn, /scrollHeight - viewH/, "the page's leftover height is measured, not assumed");
  assert.match(fn, /marginBottom = '-' \+ over/, 'and the section takes it back, so the document ends on the viewport');
  assert.match(fn, /--hyt-chat-h/, 'the panel takes what the header row above it leaves');
  /* A page that has not adopted the markup keeps the fill-from-here measurement, so the student and
     admin panels still end at the bottom edge instead of at 70vh. */
  assert.match(fn, /Math\.max\(240, room - over\)/, 'a page without the section still gives back its own overflow');
  assert.doesNotMatch(fn, /Math\.max\(420, cap\)/, 'the old 70vh cap is gone from the script');
  assert.doesNotMatch(STYLE, /max-height: var\(--hyt-chat-room, none\)/, 'and the stylesheet no longer reads it');
  assert.match(STYLE, /height: var\(--hyt-chat-h, min\(70vh, 660px\)\)/, 'the panel reads the measured height, with the stylesheet value only as the first frame');
  const phone = fn.slice(fn.indexOf('a phone sizes the panel against the dock'));
  assert.match(phone, /--hyt-chat-h/, 'a phone still sizes against the dock and the keyboard');
});
