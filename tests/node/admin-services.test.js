/* The service cards' words, asserted without a browser.
 *
 * The panel script exports its card text so these can run in CI: the confirm Stop asks
 * with, and the rule that a card says each fact once. The duplicate sentence that made
 * it into a screenshot by eye is exactly what the second test catches.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const file = path.join(__dirname, '..', '..', 'frontend', 'js', 'admin-services.js');
const win = {};
const noStore = { getItem: () => null };
const noop = () => {};
const doc = { getElementById: () => null, addEventListener: noop, hidden: false, querySelectorAll: () => [] };
new Function('window', 'document', 'localStorage', 'sessionStorage', 'setInterval', 'fetch',
  fs.readFileSync(file, 'utf8'))(
  win, doc, noStore, noStore, () => 0, () => Promise.reject(new Error('no network in this test'))
);
const cards = win.HYTServiceCards;

const iso = new Date().toISOString();
const fixtures = [
  { service: 'api', connected: true, latencyMs: null, error: null, managed: true, running: true, pid: null,
    managedReason: 'this process is the API', lastAction: null, probedAt: iso },
  { service: 'mysql', connected: true, latencyMs: 2, error: null, managed: false, running: false, pid: null,
    managedReason: 'no command is configured for this service',
    lastAction: { action: 'restart', outcome: 'refused', requested_at: iso, requested_by_email: 'admin@huntyourtrack.local' },
    probedAt: iso },
  { service: 'mongodb', connected: false, latencyMs: null, error: 'connect ECONNREFUSED 127.0.0.1:27017',
    managed: true, running: false, pid: 2096,
    lastAction: { action: 'stop', outcome: 'stopped', requested_at: iso, requested_by_email: 'admin@huntyourtrack.local' },
    probedAt: iso }
];

function visibleText(html) {
  return String(html).replace(/<[^>]*>/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
}
function sentences(text) {
  return text.split(/(?<=[.!?])\s+/).map((s) => s.trim()).filter((s) => s.length > 12);
}

test('no card prints the same sentence twice', () => {
  for (const f of fixtures) {
    const text = visibleText(cards.card(f));
    const seen = sentences(text);
    const dup = seen.filter((s, i) => seen.indexOf(s) !== i);
    assert.deepEqual(dup, [], f.service + ' repeats ' + JSON.stringify(dup) + ' in: ' + text);
  }
});

test('the API card says the API cannot restart itself, and says it once', () => {
  const text = visibleText(cards.card(fixtures[0]));
  assert.match(text, /This process is the API, so it cannot restart itself\./);
  assert.equal((text.match(/this process is the api/gi) || []).length, 1, text);
});

test('a card the server cannot act on says out of reach once, and offers no buttons', () => {
  const html = cards.card(fixtures[1]);
  const text = visibleText(html);
  assert.equal((text.match(/did not start it/gi) || []).length, 1, text);
  assert.equal(/data-act=/.test(html), false, 'an out of reach card must not offer a control: ' + html);
});

test('a managed card offers ping, restart and stop, and stop is marked destructive', () => {
  const html = cards.card(fixtures[2]);
  assert.match(html, /data-act="ping"/);
  assert.match(html, /data-act="restart"/);
  assert.match(html, /data-act="stop"/);
  assert.match(html, /hyt-svc-stop/);
});

test('a card that is down carries the error and the down class', () => {
  const html = cards.card(fixtures[2]);
  assert.match(html, /is-down/);
  assert.match(visibleText(html), /Not answering: connect ECONNREFUSED 127\.0\.0\.1:27017/);
});

test('the stop confirm names the service, the measured state and the time it was measured', () => {
  const down = cards.confirmText('mongodb', fixtures[2]);
  assert.match(down, /^Stop mongodb\?/);
  assert.match(down, /was not answering when probed just now/);
  assert.match(down, /checked \d+ seconds? ago/);
  const up = cards.confirmText('mysql', fixtures[1]);
  assert.match(up, /^Stop mysql\?/);
  assert.match(up, /answered in 2 ms/);
  assert.match(up, /checked \d+ seconds? ago/);
});
