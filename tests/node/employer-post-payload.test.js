/* The employer publish form posts its own body to POST /api/v1/opportunities, and the route refuses
 * a key it does not know by name instead of dropping it. Those two facts have to stay in step: a
 * field added to the form with no name in backend/lib/postings.js turns every publish into a 400
 * the employer reads as "I published and it vanished", and nothing catches it until someone
 * publishes by hand.
 *
 * So this reads the body object out of frontend/pages/employer.html itself and asks the route's own
 * normalize() about every key the page sends. A new key in the form fails here, named, before it
 * reaches a walk. The keys are also pinned as a list, so a change to the form shows up as a diff
 * rather than passing quietly because both sides moved together.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const postings = require('../../backend/lib/postings');

const PAGE = path.join(__dirname, '..', '..', 'frontend', 'pages', 'employer.html');
const html = fs.readFileSync(PAGE, 'utf8');

/* The server-mode body the submit handler builds: `const body = { ... };`, one key per line, values
 * are `payload.x` references. Braces are counted rather than matched with a regex so an added key
 * cannot fall outside the read. */
function bodyLiteral() {
  const at = html.indexOf('const body = {');
  assert.ok(at > -1, 'the employer page still builds a server body object for POST /opportunities');
  const open = html.indexOf('{', at);
  let depth = 0;
  for (let i = open; i < html.length; i += 1) {
    if (html[i] === '{') depth += 1;
    else if (html[i] === '}') {
      depth -= 1;
      if (depth === 0) return html.slice(open + 1, i);
    }
  }
  throw new Error('the body object in frontend/pages/employer.html has no closing brace');
}

/* COMMENTS ARE NOT KEYS. The body carries a comment explaining why the picture goes to the server,
 * and the sentence ends "... to the server too:", so a bare match over the literal read `too` as a
 * key and failed on a body that is correct. The literal is stripped of comments before it is read,
 * because what this test is about is the keys the page sends, not the prose beside them. */
const keys = [...bodyLiteral().replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([A-Za-z_$][\w$]*)\s*:/g)].map((m) => m[1]);

test('the employer publish form sends exactly these keys', () => {
  assert.deepStrictEqual(keys, [
    'title', 'kind', 'faculty', 'location', 'deadline', 'url', 'description', 'org', 'seat', 'image',
  ], 'the form body changed; check each new key against backend/lib/postings.js before accepting it here');
});

test('every key the employer publish form sends is accepted by the posting route', () => {
  const refused = [];
  for (const key of keys) {
    try {
      postings.normalize({ title: 'T', org: 'O', [key]: 'x' });
    } catch (err) {
      refused.push(`${key}: ${err.message}`);
    }
  }
  assert.deepStrictEqual(refused, [], 'the route would refuse a field the form sends, so a real publish answers 400');
});

test('a full form body normalizes, with the page\'s url landing in the apply_url column', () => {
  const clean = postings.normalize({
    title: 'Data Analyst Intern',
    kind: 'internship',
    faculty: 'Computers and Information',
    location: 'Cairo',
    deadline: '2027-06-30',
    url: 'https://example.com/apply',
    description: 'Six weeks with the reporting team.',
    org: 'Nile Analytics',
    seat: 'Employer seat',
  });
  assert.strictEqual(clean.apply_url, 'https://example.com/apply');
  assert.strictEqual(clean.org, 'Nile Analytics');
  assert.strictEqual(clean.deadline, '2027-06-30');
  assert.strictEqual(clean.seat, 'Employer seat');
});

test('a key the form does not send is still refused, so the route is not accepting everything', () => {
  assert.throws(
    () => postings.normalize({ title: 'T', salary: '5000 EGP' }),
    (err) => err.status === 400 && /"salary" is not a posting field/.test(err.message)
  );
});

/* The organisation on the board is the organisation, not the person who posted it. The body
 * already carried `org`; it was filled from the signed-in user's name, so a card read
 * "NADIA FAHMY / Nadia Fahmy / INTERNSHIP" - a role attributed to a person. The field is on the
 * form now, required, and the body reads it. */
test('the organisation the board draws comes from its own field, not from the account name', () => {
  const form = fs.readFileSync(path.join(__dirname, '..', '..', 'frontend', 'pages', 'employer.html'), 'utf8');
  assert.match(form, /<input[^>]*id="post-org"[^>]*required/,
    'the publish form has a required Organisation field');
  assert.match(form, /org:\s*\(document\.getElementById\('post-org'\)\.value/,
    'the payload takes org from #post-org');
  assert.match(bodyLiteral(), /org:\s*payload\.org/,
    'and the server body sends that value rather than building its own');
  assert.ok(!/org:\s*\(currentUser && currentUser\.name\)\s*\|\|\s*'Partner Organization'/.test(form),
    'the payload no longer fills org from the account name');
});
