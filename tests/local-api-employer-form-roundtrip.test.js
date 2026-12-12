/* What the employer typed at publish time survives the round trip.
 *
 * The publish form builds its body in frontend/pages/employer.html and hands it to
 * POST /api/v1/opportunities. On the deployed build that call is answered by the demo store in
 * frontend/js/local-api.js, and the store read two field names the page does not send: it kept
 * the apply link as `applyUrl` while the form sends `url`, and the organisation as `orgName`
 * while the form sends `org`. Both were dropped without a word - the employer saw their posting
 * on the board, naming the account holder instead of the company they typed, with no apply link
 * at all - and Edit then refused to save because the required link it opened with was blank.
 *
 * So this test does not check that a field exists. It takes the body literal out of the page,
 * publishes it through the store's own transport, and reads the stored record back the way the
 * page reads it: /opportunities/mine for the employer's list (org, url), and the catalogue row
 * the student's page merges in (orgName, applyUrl). It then edits the title and the link and
 * asserts the same two values survive a second round trip.
 *
 * The keys are read from employer.html rather than typed here, so renaming a field in the form
 * fails this test at the place the loss happened, not three screens later in a demo.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');
const PAGE = path.join(ROOT, 'frontend', 'pages', 'employer.html');
const html = fs.readFileSync(PAGE, 'utf8');

/* The server-mode body the submit handler builds: `const body = { ... };`, one key per line,
 * values are `payload.x` references. Braces are counted rather than matched, so an added key
 * cannot fall outside the read. */
function formBody(payload) {
  const at = html.indexOf('const body = {');
  assert.ok(at > -1, 'the employer page still builds a body object for POST /opportunities');
  const open = html.indexOf('{', at);
  let depth = 0;
  let close = -1;
  for (let i = open; i < html.length; i += 1) {
    if (html[i] === '{') depth += 1;
    else if (html[i] === '}') {
      depth -= 1;
      if (depth === 0) { close = i; break; }
    }
  }
  assert.ok(close > open, 'the body object in employer.html has a closing brace');
  const literal = html.slice(open + 1, close);
  const pairs = [...literal.matchAll(/([A-Za-z_$][\w$]*)\s*:\s*([A-Za-z_$][\w$.]*)/g)];
  const body = {};
  for (const [, key, ref] of pairs) {
    const prop = ref.split('.').pop();
    body[key] = payload[prop] === undefined ? '' : payload[prop];
  }
  return body;
}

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

function loadInto(file, win, globals) {
  const context = vm.createContext(Object.assign({
    window: win, JSON, Promise, Date, Math, String, Number, Boolean, Object, Array, RegExp, Error,
    setTimeout, clearTimeout, console, encodeURIComponent, decodeURIComponent,
  }, globals));
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'frontend/js', file), 'utf8'), context, { filename: file });
  return context;
}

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
  win.document = { dispatchEvent: () => true, addEventListener: () => {}, getElementById: () => null, querySelectorAll: () => [] };
  loadInto('local-api.js', win);

  const api = win.HYT_LOCAL_API;
  const send = async (method, target, body, token) => {
    if (token) localStorage.setItem('hyt_token', token);
    const res = await api.send(method, target, body === undefined ? undefined : JSON.stringify(body));
    const text = await res.text();
    return { status: res.status, body: text ? JSON.parse(text) : null };
  };

  return { win, api, localStorage, send };
}

async function signedInEmployer(send, name, email) {
  const registered = await send('POST', '/auth/register', {
    name, email, password: 'QaProbe!2345', role: 'employer'
  });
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

/* The values a person types into the form: a company that is NOT the account's name, and a link
 * that is NOT the placeholder. Both are what the two bugs ate. */
const TYPED = {
  title: 'Backend Engineering Intern',
  kind: 'internship',
  faculty: 'Computing & AI',
  location: 'Cairo / Hybrid',
  deadline: '2027-01-21',
  url: 'https://nile-analytics.example.com/careers/backend-intern',
  description: 'Twelve weeks with the platform team.',
  org: 'Nile Analytics',
  seat: 'Employer seat'
};

test('the form sends the organisation and the link under the names the store now reads', () => {
  const body = formBody(TYPED);
  assert.strictEqual(body.org, 'Nile Analytics', 'the form sends the organisation as org');
  assert.strictEqual(body.url, 'https://nile-analytics.example.com/careers/backend-intern', 'the form sends the apply link as url');
  assert.ok(!('orgName' in body) && !('applyUrl' in body), 'the form does not send the store\'s older names');
});

test('a posting published through the form keeps the company and the link it was given', async () => {
  const { api, send } = loadDemo();
  const token = await signedInEmployer(send, 'Nadia Fahmy', 'nadia.fahmy@example.test');

  const published = await send('POST', '/opportunities', formBody(TYPED), token);
  assert.strictEqual(published.status, 201, `the employer publishes: ${JSON.stringify(published.body)}`);
  const id = published.body.posting.id;

  /* The employer's own list, read the way the page reads it. */
  const mine = await send('GET', '/opportunities/mine', undefined, token);
  assert.strictEqual(mine.status, 200, 'the employer reads their own postings');
  const row = mine.body.postings.find((p) => p.id === id);
  assert.ok(row, 'the posting is in the employer\'s own list');
  assert.strictEqual(row.org, 'Nile Analytics', 'the list row names the company the employer typed, not the account holder');
  assert.strictEqual(row.url, TYPED.url, 'the list row carries the apply link the employer typed');

  /* Nothing reaches the catalogue until an admin decides. */
  assert.deepStrictEqual(api.postings().map((p) => p.id), [], 'a pending posting is not on the board');

  const adminToken = await signedInAdmin(send);
  const decided = await send('PATCH', `/approvals/${id}`, { decision: 'approved_permanent' }, adminToken);
  assert.strictEqual(decided.status, 200, 'the administrator approves the posting');

  /* The catalogue row the student's page merges in, and the details page's reader. */
  const live = api.postings().find((p) => p.id === id);
  assert.ok(live, 'the approved posting is in the catalogue rows');
  assert.strictEqual(live.orgName, 'Nile Analytics', 'the board credits the company, not the account holder');
  assert.strictEqual(live.applyUrl, TYPED.url, 'the board carries the apply link');
  const one = api.postingById(id);
  assert.strictEqual(one.orgName, 'Nile Analytics', 'the details page reads the same company');
  assert.strictEqual(one.applyUrl, TYPED.url, 'the details page reads the same link');

  /* Edit: the title and the link change, everything else stays, and the posting goes back to
   * review because what was approved was the old text. */
  const EDITED = { ...TYPED, title: 'Backend Engineering Intern (2027 intake)', url: 'https://nile-analytics.example.com/careers/backend-intern-2027' };
  const saved = await send('PATCH', `/opportunities/${id}`, formBody(EDITED), token);
  assert.strictEqual(saved.status, 200, `the employer saves the edit: ${JSON.stringify(saved.body)}`);
  assert.strictEqual(saved.body.backToReview, true, 'an edit of an approved posting says it went back to review');

  const afterEdit = await send('GET', '/opportunities/mine', undefined, token);
  const editedRow = afterEdit.body.postings.find((p) => p.id === id);
  assert.strictEqual(editedRow.title, EDITED.title, 'the new title is what the list reads back');
  assert.strictEqual(editedRow.org, 'Nile Analytics', 'the company survives an edit that did not touch it');
  assert.strictEqual(editedRow.url, EDITED.url, 'the new apply link is what the list reads back');
  assert.deepStrictEqual(api.postings().map((p) => p.id), [], 'an edited posting leaves the board until it is approved again');

  await send('PATCH', `/approvals/${id}`, { decision: 'approved_permanent' }, adminToken);
  const relive = api.postings().find((p) => p.id === id);
  assert.strictEqual(relive.title, EDITED.title, 'the board carries the edited title after approval');
  assert.strictEqual(relive.applyUrl, EDITED.url, 'the board carries the edited link after approval');
  assert.strictEqual(relive.orgName, 'Nile Analytics', 'the board still credits the company after the edit');
});
