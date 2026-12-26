/* A posting body is read by one function for both data layers, and it used to drop a key it did not
 * know without saying so: a caller who sent apply_url - the column's own name - got a NULL apply
 * link, no error, and an employer edit form that then refused to save because its required URL
 * field was empty. These cases pin the two halves of that: the aliases a caller may use, and the
 * refusal that names a key the route does not recognise. */
const test = require('node:test');
const assert = require('node:assert');
const postings = require('../../backend/lib/postings');

test('a posting accepts the column name apply_url, and url, and applyUrl', () => {
  for (const body of [
    { title: 'T', org: 'O', apply_url: 'https://example.com/a' },
    { title: 'T', org: 'O', url: 'https://example.com/a' },
    { title: 'T', org: 'O', applyUrl: 'https://example.com/a' },
  ]) {
    assert.strictEqual(postings.normalize(body).apply_url, 'https://example.com/a');
  }
});

test('the employer page row shape is accepted, and its status is not taken from the caller', () => {
  const clean = postings.normalize({
    id: 'emp-post-1', title: 'T', org: 'O', status: 'Pending review', submittedAt: '2026-01-01T00:00:00Z',
    approval: { status: 'approved_permanent' }, kind: 'internship', seat: 'Employer seat',
  });
  assert.strictEqual(clean.title, 'T');
  assert.strictEqual(clean.status, undefined);
});

test('a key the route does not know is refused by name, not dropped', () => {
  assert.throws(
    () => postings.normalize({ title: 'T', org: 'O', applyURL: 'https://example.com/a' }),
    (err) => err.status === 400 && /"applyURL" is not a posting field/.test(err.message)
  );
  assert.throws(
    () => postings.normalize({ title: 'T', org: 'O', deadline_at: '2027-01-01' }),
    (err) => err.status === 400 && /"deadline_at" is not a posting field/.test(err.message)
  );
});

test('several unknown keys are all named, and the message says what a posting takes', () => {
  assert.throws(
    () => postings.normalize({ title: 'T', org: 'O', foo: 1, bar: 2 }),
    (err) => err.status === 400 && /fields "foo", "bar" are not a posting field/.test(err.message) && /apply_url/.test(err.message)
  );
});

test('a body that is not an object is refused rather than treated as empty', () => {
  for (const body of [null, [], 'title=T', 7]) {
    assert.throws(() => postings.normalize(body), (err) => err.status === 400);
  }
});

/* Who the role is with is required, and the poster's name is not an answer to it. The route used to
 * store the poster's name here, so a posting published from a form that opened with that name
 * reached the board as a role attributed to a person. */
test('a posting without an organisation is refused, and the refusal says what is missing', () => {
  assert.throws(() => postings.normalize({ title: 'T' }),
    (err) => err.status === 400 && /needs the organisation it is for/.test(err.message),
    'a posting with no organisation is refused by name');
  assert.throws(() => postings.normalize({ title: 'T', org: '   ' }),
    (err) => err.status === 400,
    'whitespace is not an organisation either');
});
