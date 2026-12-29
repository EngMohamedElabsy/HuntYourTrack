'use strict';
/*
 * The bell is told when a message lands, and it re-reads while a page is open.
 *
 * The owner's report: "the bell does not alert when a message actually arrives". The cause was not a
 * broken bell - it was a table nothing wrote. The bell reads notifications; only an admin ping and
 * the trust routes ever inserted one, so a message could land and the bell had nothing to show.
 *
 * What this file holds, in the order the code does it:
 *   1. the notification row is written inside the same transaction as the message, so the two cannot
 *      disagree in either direction;
 *   2. the recipient is the other account on the thread, and never the sender;
 *   3. a thread with no second account notifies the admins - the platform side of a support thread -
 *      and not the sender;
 *   4. every row carries a destination that is a real page, so a notification is not a dead link;
 *   5. the shell re-reads while a page is open, once a minute and on focus, and not in a hidden tab;
 *   6. with no session the bell says it needs one instead of claiming there is nothing to know.
 *
 *   node --test tests/the-bell-is-told-when-a-message-lands.test.js
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..', '..');
const ROUTES = fs.readFileSync(path.join(ROOT, 'backend/routes/messages.api.routes.js'), 'utf8');
const STORE = fs.readFileSync(path.join(ROOT, 'frontend/js/catalog-store.js'), 'utf8');

function bodyOf(source, name) {
  const at = source.indexOf('async function ' + name + '(');
  const plain = at >= 0 ? at : source.indexOf('function ' + name + '(');
  assert.ok(plain > 0, name + '() is still in the file');
  const next = source.indexOf('\nasync function ', plain + 10);
  const nextPlain = source.indexOf('\nfunction ', plain + 10);
  const ends = [next, nextPlain].filter((n) => n > 0);
  return source.slice(plain, ends.length ? Math.min(...ends) : source.length);
}

test('the row is written in the message transaction, not after it', () => {
  const append = bodyOf(ROUTES, 'appendToThread');
  assert.match(append, /transaction\(async \(conn\)/, 'the message is still written in one transaction');
  assert.match(append, /await notifyThreadRecipients\(conn, threadId, user, text\)/, 'the bell is told with the same connection');
  /* And after the message insert, so a thread that does not exist yet has its row first. */
  assert.ok(append.indexOf('INSERT INTO messages') < append.indexOf('notifyThreadRecipients(conn'), 'the message lands first');
});

test('the recipient is the other account, and never the sender', () => {
  const notify = bodyOf(ROUTES, 'notifyThreadRecipients');
  assert.match(notify, /participant_a/, 'the thread is read for its two accounts');
  assert.match(notify, /String\(other\) !== String\(sender\.id\)/, 'a message never notifies the person who sent it');
  assert.match(notify, /'INSERT INTO notifications \(user_id, kind, title, body, link, read_at\) VALUES \(\?, \?, \?, \?, \?, NULL\)'/);
});

test('a support thread notifies the platform, and still not the sender', () => {
  const notify = bodyOf(ROUTES, 'notifyThreadRecipients');
  assert.match(notify, /WHERE role = 'admin' AND id <> \?/, 'every admin except the sender');
  assert.match(notify, /else \{/, 'a thread with no second account takes the platform path');
});

test('every notification opens a page that exists', () => {
  const notify = bodyOf(ROUTES, 'notifyThreadRecipients');
  const links = [...ROUTES.matchAll(/page: '([a-z-]+\.html)'/g)].map((m) => m[1]);
  assert.ok(links.length >= 3, 'the surfaces are named');
  for (const page of links) {
    assert.ok(fs.existsSync(path.join(ROOT, 'frontend/pages', page)), page + ' is a page in this repo');
  }
  assert.match(ROUTES, /SURFACE_FOR_ROLE\[role\] \|\| SURFACE_FOR_ROLE\.student/, 'a role with no surface still gets one');
  assert.match(ROUTES, /admin: \{ page: 'admin\.html', section: 'messages' \}/, 'an admin is sent to a page an admin can use');
});

test('the shell re-reads while a page is open, and not in a hidden tab', () => {
  assert.match(STORE, /watch\(\) \{/);
  assert.match(STORE, /setInterval\(tick, 60000\)/, 'once a minute');
  assert.match(STORE, /addEventListener\('focus', tick\)/, 'and when the window comes back');
  assert.match(STORE, /document\.hidden\) return;/, 'a hidden tab does not read');
  assert.match(STORE, /if \(watchTimer \|\| /, 'one timer per page, not one per draw');
  assert.match(STORE, /HYT_NOTIFICATIONS\.watch\(\)/, 'and it is started where the bell is first read');
});

test('with no session the bell says so instead of claiming there is nothing', () => {
  assert.match(STORE, /Notifications need a signed-in account/);
  assert.match(STORE, /signedIn\(\) \{/);
  /* The honest sentence is on the empty branch, where the old one said "all caught up". */
  const at = STORE.indexOf('Notifications need a signed-in account');
  assert.ok(STORE.indexOf('You are all caught up!') < at, 'the signed-in answer is still there for a session');
});

test('the badge follows the poll, and the static build is never polled', () => {
  /* The poll writes into the same badge the page shows: syncFromServer refreshes the badge whenever
     it takes a row, and refreshBadges is what writes the count into the element. */
  const sync = STORE.slice(STORE.indexOf('syncFromServer() {'), STORE.indexOf('watch() {'));
  assert.match(sync, /self\.refreshBadges\(\);/, 'a synced row reaches the badge');
  const badges = STORE.slice(STORE.indexOf('refreshBadges() {'), STORE.indexOf('refreshBadges() {') + 900);
  assert.match(badges, /querySelectorAll\('\.hyt-notif-badge'\)/, 'and the badge is the element it writes');
  assert.match(badges, /badge\.textContent/, 'the count itself');
  /* No server, no poll: the published site demos from a link that has none. */
  const watch = STORE.slice(STORE.indexOf('watch() {'), STORE.indexOf('watch() {') + 1400);
  assert.match(watch, /HYT_API_CONFIG\.useServer/, 'the static build is not polled');
});

test('the first message of a new conversation rings the bell, in the same transaction', () => {
  /* The create path inserts its own message row rather than going through appendToThread, so it has
     to notify itself. This was the silent case: the one message every conversation starts with. */
  const create = ROUTES.slice(ROUTES.indexOf('const threadId = crypto.randomUUID();'));
  const body = create.slice(0, create.indexOf('await syncThreadDoc(threadId)'));
  assert.match(body, /await notifyThreadRecipients\(conn, threadId, req\.user, text\);/, 'the create path notifies');
  assert.ok(body.indexOf('INSERT INTO messages') < body.indexOf('notifyThreadRecipients(conn'), 'after the row it is about');
  assert.match(body, /transaction\(async \(conn\)/, 'inside the same transaction');
});

test('the link opens the conversation, not the page that lists it', () => {
  assert.match(ROUTES, /function linkToThread\(role, threadId\)/);
  assert.match(ROUTES, /'\?thread=' \+ encodeURIComponent\(String\(threadId\)\) \+ hash/, 'the id, then the section the role names');
  assert.equal(/section: 'support' \}[\s\S]*section: 'support'/.test(ROUTES), false, 'every role names its own section');
});

test('the messages panel opens the thread a link names', () => {
  const messages = fs.readFileSync(path.join(ROOT, 'frontend/js/messages.js'), 'utf8');
  assert.match(messages, /new URLSearchParams\(window\.location\.search\)\.get\('thread'\)/);
  const resolve = messages.slice(messages.indexOf('function resolveOpen('), messages.indexOf('function emptyHtml('));
  assert.match(resolve, /if \(askedThread && has\(askedThread\)/, 'a named thread is opened when it is in the list');
  assert.match(resolve, /typeof host\.__hytOpen !== 'string'/, 'and only until the reader chooses one themselves');
});

test('a staff reply on a platform thread rings the person who wrote in, and no other admin', () => {
  const notify = bodyOf(ROUTES, 'notifyThreadRecipients');
  assert.match(notify, /const fromStaff = String\(sender\.role\) === 'admin'/, 'the sender side is named');
  assert.match(notify, /const customerIsStaff = String\(\(custRows\[0\] \|\| \{\}\)\.role \|\| ''\) === 'admin'/, 'the thread says who raised it');
  assert.match(notify, /const customer = thread\.participant_a;/, 'and the person who wrote in is the recipient');
  const adminBranch = notify.slice(notify.indexOf('} else {'));
  assert.match(adminBranch, /WHERE role = 'admin' AND id <> \?/, 'the desk is told when a person writes in');
});

test('a conversation between two accounts is marked read', () => {
  const messages = fs.readFileSync(path.join(ROOT, 'frontend/js/messages.js'), 'utf8');
  const noteRead = messages.slice(messages.indexOf('function noteRead('), messages.indexOf('function listWidthMax('));
  assert.match(noteRead, /!m\.read && !isMine\(m\)/, "incoming is every message that is not the reader's own");
  assert.match(noteRead, /if \(!isMine\(m\)\) m\.read = true;/, 'and marking read follows the same rule');
  assert.match(noteRead, /m\.mine === true \? true : \(m\.mine === false \? false : m\.from === ownSide\)/, 'the server answers whose it is; a local row falls back to its own side');
  assert.equal(/m\.from === 'admin'/.test(noteRead), false, 'the platform-only rule is gone');
  assert.match(ROUTES, /mine: viewerId !== undefined && viewerId !== null && String\(m\.sender_id\) === String\(viewerId\)/);
  assert.match(messages, /mine: row\.mine === true/);
});

test('staff raising their own platform thread still rings the desk', () => {
  const notify = bodyOf(ROUTES, 'notifyThreadRecipients');
  assert.match(notify, /if \(fromStaff && !customerIsStaff\) \{/, 'a staff answer to a customer goes to that customer');
  /* everything else - a person writing in, or staff writing to staff - goes to the desk */
  const elseBranch = notify.slice(notify.indexOf('} else {', notify.indexOf('customerIsStaff')));
  assert.match(elseBranch, /WHERE role = 'admin' AND id <> \?/, 'the other admins are told, and never the sender');
});
