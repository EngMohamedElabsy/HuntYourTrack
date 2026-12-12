/* The decision record names the employer, not a placeholder.
 *
 * An employer publishes a posting, an admin approves it, and the console then showed two lines
 * about the same posting that disagreed about who posted it: the queue row said "Posted by QA
 * Employer Loop", and the decision record underneath said "Partner Organization". The record is
 * the line whose whole purpose is saying who decided what about whose posting, so a made-up
 * organisation there is worse than no line at all.
 *
 * The cause was two names for one field. The demo store keeps a posting's organisation as
 * orgName (frontend/js/local-api.js, createPosting: orgNameOf(user)); the queue reads org, and
 * approvalRow() translated it - but the decision endpoint answered with the raw posting, so the
 * decision reached the page with no organisation and the record fell back to the placeholder.
 * The MySQL and lite routes were never wrong: backend/lib/postings.toApi() answers with org.
 *
 * This drives the demo's own transport and the page's own approvals module, so it tests the
 * shipped code rather than a copy of the rule. Both cases the owner asked for are here: a real
 * organisation is named, and a posting that genuinely has none still says "Partner Organization".
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');
const PLACEHOLDER = 'Partner Organization';

function makeStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(String(k)) ? map.get(String(k)) : null),
    setItem: (k, v) => { map.set(String(k), String(v)); },
    removeItem: (k) => { map.delete(String(k)); },
    clear: () => map.clear(),
    key: (i) => Array.from(map.keys())[i] ?? null,
    get length() { return map.size; }
  };
}

class FakeCustomEvent {
  constructor(type, options) { this.type = type; this.detail = options && options.detail; }
}

function loadInto(file, win, globals) {
  const context = vm.createContext(Object.assign({
    window: win, JSON, Promise, Date, Math, String, Number, Boolean, Object, Array, RegExp, Error,
    setTimeout, clearTimeout, console, encodeURIComponent, decodeURIComponent,
  }, globals));
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'frontend/js', file), 'utf8'), context, { filename: file });
  return context;
}

/* The demo, its transport, and then the page's approvals module over the same store. */
function loadDemo() {
  const localStorage = makeStorage();
  const win = {
    localStorage,
    sessionStorage: makeStorage(),
    location: { protocol: 'file:', hostname: '', href: 'file:///frontend/pages/auth.html' },
    navigator: { userAgent: 'node' },
    HYT_API_CONFIG: { useServer: false, baseUrl: '' },
    btoa: (v) => Buffer.from(String(v), 'binary').toString('base64'),
    atob: (v) => Buffer.from(String(v), 'base64').toString('binary'),
    crypto: {
      randomUUID: () => require('node:crypto').randomUUID(),
      getRandomValues: (arr) => { for (let i = 0; i < arr.length; i += 1) arr[i] = Math.floor(Math.random() * 256); return arr; }
    },
    setTimeout,
    clearTimeout
  };
  win.window = win;
  const dispatched = [];
  win.document = { dispatchEvent: (e) => { dispatched.push(e.type); return true; }, addEventListener: () => {}, getElementById: () => null, querySelectorAll: () => [] };
  loadInto('local-api.js', win);

  const api = win.HYT_LOCAL_API;
  const send = async (method, target, body, token) => {
    if (token) localStorage.setItem('hyt_token', token);
    const res = await api.send(method, target, body === undefined ? undefined : JSON.stringify(body));
    const text = await res.text();
    return { status: res.status, body: text ? JSON.parse(text) : null };
  };

  return { win, api, localStorage, send, dispatched };
}

async function signedInEmployer(send, name) {
  const registered = await send('POST', '/auth/register', { name, email: `${name.replace(/\W+/g, '.').toLowerCase()}@example.test`, password: 'QaProbe!2345', role: 'employer' });
  assert.strictEqual(registered.status, 201, `the employer registers: ${JSON.stringify(registered.body)}`);
  return registered.body.token;
}

async function signedInAdmin(send) {
  const made = await send('POST', '/demo/admin', {});
  assert.strictEqual(made.status, 201, 'the demo administrator is created by the control on the sign-in page');
  const login = await send('POST', '/auth/login', { email: made.body.email, password: made.body.password });
  assert.strictEqual(login.status, 200, 'the created administrator signs in');
  return login.body.token;
}

const PUBLISH = {
  title: 'QA Loop Internship',
  kind: 'internship',
  location: 'Cairo',
  deadline: '2026-12-31',
  url: 'https://example.test/apply',
  description: 'A posting published to prove who posted it.'
};

test('the decision record names the employer, not the placeholder', async () => {
  const { win, localStorage, send } = loadDemo();
  const employerToken = await signedInEmployer(send, 'QA Employer Loop');
  const published = await send('POST', '/opportunities', PUBLISH, employerToken);
  assert.strictEqual(published.status, 201, 'the employer publishes a posting');
  const postingId = published.body.posting.id;
  assert.strictEqual(published.body.posting.orgName, 'QA Employer Loop', 'the store keeps the organisation as orgName');

  const adminToken = await signedInAdmin(send);
  const queued = await send('GET', '/approvals', undefined, adminToken);
  assert.strictEqual(queued.status, 200, 'the administrator reads the queue');
  assert.strictEqual(queued.body.pending[0].org, 'QA Employer Loop', 'the queue row names the employer');

  const decided = await send('PATCH', `/approvals/${postingId}`, { decision: 'approved_permanent' }, adminToken);
  assert.strictEqual(decided.status, 200, 'the administrator decides the posting');
  assert.strictEqual(decided.body.posting.org, 'QA Employer Loop',
    'the decision answers in the queue\'s shape, so the row it returns still knows whose posting it is');

  const after = await send('GET', '/approvals', undefined, adminToken);
  assert.strictEqual(after.body.decided[0].org, 'QA Employer Loop', 'a re-read of the decided row names the employer');

  /* The page's own module, over the same store: this is the line the console renders. */
  win.HYT_SERVER = {
    on: () => true,
    approvals: {
      list: async () => ({ pending: after.body.pending || [], decided: after.body.decided || [], counts: {} }),
      decide: async (id, action) => (await send('PATCH', `/approvals/${id}`, { decision: action }, adminToken)).body.posting,
    },
  };
  loadInto('approvals.js', win, { document: win.document, localStorage, CustomEvent: FakeCustomEvent });
  const A = win.HYT_APPROVALS;
  await A.sync();
  await A.decide(postingId, 'approved_permanent', 'admin@demo.huntyourtrack.local');

  const record = A.decided()[0];
  assert.strictEqual(record.org, 'QA Employer Loop', 'the decision record carries the employer, not the placeholder');
  assert.strictEqual(A.orgLabel(record), 'QA Employer Loop', 'the line the console prints names the employer');
  assert.strictEqual(A.readLog()[0].org, 'QA Employer Loop', 'the decision log names the employer too');
  assert.notStrictEqual(A.orgLabel(record), PLACEHOLDER, 'the record never falls back while an organisation exists');
});

test('a posting with no organisation still says Partner Organization', async () => {
  const { win, localStorage, send } = loadDemo();
  const employerToken = await signedInEmployer(send, 'Nameless Seat');
  const published = await send('POST', '/opportunities', PUBLISH, employerToken);
  const postingId = published.body.posting.id;

  /* A row with no organisation at all: the store is edited directly, which is how a posting
     written before the organisation was recorded looks. Nothing must be invented for it, and the
     record must not print an empty space where an organisation belongs. */
  const doc = JSON.parse(localStorage.getItem('hyt_demo_v1'));
  doc.postings.forEach((p) => { delete p.orgName; delete p.org; });
  localStorage.setItem('hyt_demo_v1', JSON.stringify(doc));

  const adminToken = await signedInAdmin(send);
  const decided = await send('PATCH', `/approvals/${postingId}`, { decision: 'approved_once' }, adminToken);
  assert.strictEqual(decided.status, 200);
  assert.strictEqual(decided.body.posting.org, PLACEHOLDER, 'a posting with no organisation answers with the placeholder');

  win.HYT_SERVER = {
    on: () => true,
    approvals: {
      list: async () => ({ pending: [], decided: [decided.body.posting], counts: {} }),
      decide: async (id, action) => (await send('PATCH', `/approvals/${id}`, { decision: action }, adminToken)).body.posting,
    },
  };
  loadInto('approvals.js', win, { document: win.document, localStorage, CustomEvent: FakeCustomEvent });
  const A = win.HYT_APPROVALS;
  await A.sync();
  assert.strictEqual(A.orgLabel(A.decided()[0]), PLACEHOLDER, 'the record says Partner Organization when there is no organisation');
  assert.strictEqual(A.orgLabel(null), PLACEHOLDER, 'no row at all still reads as a partner organisation, not an empty space');
  /* The queue row is the other line: it prints the organisation when there is one, and a sentence
     when there is not, because a blank cell there reads as "we do not know" without saying it. */
  assert.strictEqual(A.orgLine({ title: 'A posting', org: 'Fahmy Consulting' }), 'Fahmy Consulting', 'the queue row names the organisation it carries');
  assert.strictEqual(A.orgLine({ title: 'A posting', orgName: 'Northwind' }), 'Northwind', 'and reads the name the lite store writes');
  assert.strictEqual(A.orgLine({ title: 'A posting' }), 'No organisation named on this posting', 'a posting with none says so in a sentence');
  assert.strictEqual(A.orgLine(null), 'No organisation named on this posting', 'and a missing row says the same, not an empty space');
});

test('both console lines ask the module for the name instead of repeating a fallback', () => {
  const html = fs.readFileSync(path.join(ROOT, 'frontend/pages/admin.html'), 'utf8');
  /* WHAT CHANGED, and why this assertion names a different accessor than it used to.
   *
   * The queue row read "Posted by ${A.orgLabel(p)}" and this test pinned that string. #1837
   * separated the person who published a posting from the organisation hiring, because the board
   * was drawing "NADIA FAHMY / Nadia Fahmy / INTERNSHIP" - a role attributed to a person. The row
   * now says "Posted by ${A.posterLabel(p)}", and posterLabel is still the module answering: it
   * reads post.employerName, then postedBy, then employer, and falls back to orgLabel(post). So the
   * page still asks the module rather than repeating a fallback, which is what this test is for;
   * only the name of the accessor moved with the split. The organisation is drawn on the decision
   * record below, still through orgLabel, and that half of the test is unchanged. */
  assert.match(html, /Posted by <strong>\$\{A\.posterLabel\(p\)\}<\/strong>/, 'the queue row asks the module');
  /* Who is hiring, on the row an approver decides from. The poster line names the person since
     #1837, so without this the queue never said the organisation at all - the one reader who has
     to know it was the only one who could not see it. It comes from the module, like the rest. */
  assert.match(html, /<div class="hyt-appr-meta">\$\{A\.orgLine\(p\)\} · Posted by <strong>/, 'the queue row names who is hiring, through the module');
  assert.match(html, /<div class="hyt-appr-meta">\$\{A\.orgLabel\(p\)\} · \$\{p\.seat \|\| 'Employer seat'\} · decided/, 'the decision record asks the module');
  assert.doesNotMatch(html, /p\.org \|\| \(p\.org \|\| 'Partner Organization'\)/, 'the doubled fallback that printed the placeholder is gone');
});
