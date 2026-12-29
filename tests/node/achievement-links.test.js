'use strict';
/* One rule for the two achievement addresses, and one sentence for each refusal.
 *
 * The claim this test exists for is "the MySQL route and the lite route refuse with the same
 * sentence". Two functions that look alike are not that claim: they drift, and the student is told
 * one thing on the page and another when the backend changes. So the rule lives in one module, both
 * routes require it, and this file pins the sentences and checks that neither route has quietly
 * grown its own copy again. */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const {
  cleanRepoUrl, cleanLinkedInUrl,
  REPO_NOT_A_URL, REPO_NOT_A_REPO, POST_NOT_A_URL, POST_NOT_A_POST,
} = require('../../backend/lib/achievement-links');

function refusal(fn, value) {
  try {
    fn(value);
  } catch (err) {
    return { status: err.status, message: err.message };
  }
  return null;
}

test('a repository is stored one way, whatever spelling of the same address was typed', () => {
  assert.strictEqual(cleanRepoUrl('https://github.com/owner/repo'), 'https://github.com/owner/repo');
  assert.strictEqual(cleanRepoUrl('https://github.com/owner/repo.git'), 'https://github.com/owner/repo');
  assert.strictEqual(cleanRepoUrl('https://github.com/owner/repo/'), 'https://github.com/owner/repo');
  assert.strictEqual(cleanRepoUrl('https://github.com/owner/repo.git/'), 'https://github.com/owner/repo');
  assert.strictEqual(cleanRepoUrl('https://www.github.com/owner/repo/tree/main'), 'https://github.com/owner/repo');
  assert.strictEqual(cleanRepoUrl('  https://github.com/owner/repo  '), 'https://github.com/owner/repo');
});

test('a post keeps its path and loses a trailing slash', () => {
  assert.strictEqual(cleanLinkedInUrl('https://www.linkedin.com/posts/x_y-activity-1'), 'https://www.linkedin.com/posts/x_y-activity-1');
  assert.strictEqual(cleanLinkedInUrl('https://www.linkedin.com/posts/x_y-activity-1/'), 'https://www.linkedin.com/posts/x_y-activity-1');
  assert.strictEqual(cleanLinkedInUrl('https://linkedin.com/pulse/some-title'), 'https://www.linkedin.com/pulse/some-title');
  assert.strictEqual(cleanLinkedInUrl('https://www.linkedin.com/feed/update/urn:li:activity:1'), 'https://www.linkedin.com/feed/update/urn:li:activity:1');
});

test('saying nothing, and clearing a field, are two different answers', () => {
  /* A PATCH that does not mention the field must not be read as "clear it". */
  assert.strictEqual(cleanRepoUrl(undefined), undefined);
  assert.strictEqual(cleanLinkedInUrl(undefined), undefined);
  assert.strictEqual(cleanRepoUrl(''), null);
  assert.strictEqual(cleanLinkedInUrl(''), null);
  assert.strictEqual(cleanRepoUrl(null), null);
  assert.strictEqual(cleanLinkedInUrl(null), null);
});

test('what is not a repository, or not a post, is refused with its own sentence', () => {
  const repoRefusals = [
    ['https://github.com/owner', REPO_NOT_A_REPO],
    ['https://github.com/owner/', REPO_NOT_A_REPO],
    ['https://gitlab.com/owner/repo', REPO_NOT_A_REPO],
    ['https://gist.github.com/owner/abc', REPO_NOT_A_REPO],
    ['http://github.com/owner/repo', REPO_NOT_A_REPO],
    ['not an address', REPO_NOT_A_URL],
    ['github.com/owner/repo', REPO_NOT_A_URL],
    /* Parses as a URL, so it reaches the host check and is refused there. */
    ['javascript:alert(1)', REPO_NOT_A_REPO],
  ];
  for (const [value, sentence] of repoRefusals) {
    const got = refusal(cleanRepoUrl, value);
    assert.ok(got, value + ' was accepted');
    assert.strictEqual(got.status, 400, value);
    assert.strictEqual(got.message, sentence, value);
  }

  const postRefusals = [
    ['https://www.linkedin.com/in/someone', POST_NOT_A_POST],
    ['https://www.linkedin.com/company/acme', POST_NOT_A_POST],
    ['https://www.linkedin.com/', POST_NOT_A_POST],
    ['https://example.com/posts/1', POST_NOT_A_POST],
    ['not an address', POST_NOT_A_URL],
  ];
  for (const [value, sentence] of postRefusals) {
    const got = refusal(cleanLinkedInUrl, value);
    assert.ok(got, value + ' was accepted');
    assert.strictEqual(got.status, 400, value);
    assert.strictEqual(got.message, sentence, value);
  }
});

test('both routes read the rule from this one module, and neither keeps a copy of it', () => {
  const routes = ['backend/routes/achievements.api.routes.js', 'backend/lite/routes.js'];
  for (const file of routes) {
    const source = fs.readFileSync(path.join(__dirname, '..', '..', file), 'utf8');
    assert.match(source, /require\('\.\.\/lib\/achievement-links'\)/, file + ' does not require the shared module');
    assert.doesNotMatch(source, /function\s+\w*cleanRepoUrl\s*\(/, file + ' defines its own repository rule');
    assert.doesNotMatch(source, /function\s+\w*cleanLinkedInUrl\s*\(/, file + ' defines its own post rule');
  }
});
