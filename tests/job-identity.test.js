'use strict';
/**
 * One posting, one id.
 *
 *   node --test tests/job-identity.test.js
 *
 * A saved posting is stored by the server against `jobs.external_id`, and the browser keeps the
 * same posting in `hyt_job_saved_v1`. Those were two different strings: the server keyed the row by
 * the apply url, the browser built `job-<slug of the url>` for itself, so every `POST /saves` for a
 * job was answered 404 "Job not found" and the save never reached the account. The roadmap's
 * posting column was therefore empty on every device except the one that saved it.
 *
 * The rule now lives in `frontend/js/job-identity.js` and `backend/lib/job-identity.js` re-exports
 * it, so there is one function. What is left to check is that nothing re-splits them: the backend
 * still reaches the same rule, the id is still one per posting across the shipped file, and every
 * page that names a posting loads the file that defines it before the store that uses it.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const FRONTEND = path.join(ROOT, 'frontend');

const shared = require(path.join(FRONTEND, 'js', 'job-identity.js'));
const server = require(path.join(ROOT, 'backend', 'lib', 'job-identity.js'));

function readJSON(...parts) {
  return JSON.parse(fs.readFileSync(path.join(...parts), 'utf8'));
}

const POSTINGS = (() => {
  const file = readJSON(FRONTEND, 'data', 'jobs-live.json');
  return Array.isArray(file) ? file : (file.jobs || []);
})();

test('the server and the browser resolve a posting through the same function', () => {
  assert.strictEqual(server.jobExternalId, shared.jobExternalId,
    'backend/lib/job-identity.js must re-export frontend/js/job-identity.js, not keep a second copy');
  assert.strictEqual(server.normaliseUrl, shared.normaliseUrl);
});

test('the id is the apply url, which is what the jobs table stores', () => {
  const withUrl = POSTINGS.filter((j) => String(j.apply_url || '').trim());
  assert.ok(withUrl.length > 0, 'the shipped postings file has no apply urls to key on');
  withUrl.slice(0, 50).forEach((j) => {
    assert.strictEqual(shared.jobExternalId(j), shared.normaliseUrl(j.apply_url).slice(0, 140),
      'a posting with an apply url must key on that url');
  });
  // the fragment never reaches the server and never named a posting
  assert.strictEqual(shared.jobExternalId({ apply_url: 'https://a.example/role#apply' }), 'https://a.example/role');
  // no url: title@company, lower-cased, still cut at the column's width
  assert.strictEqual(shared.jobExternalId({ title: 'Data Scientist', company: 'AlgoDriven' }), 'data scientist@algodriven');
  assert.ok(shared.jobExternalId({ apply_url: 'https://a.example/' + 'x'.repeat(300) }).length === 140);
});

test('one posting, one id across the whole shipped file', () => {
  const ids = POSTINGS.map(shared.jobExternalId);
  assert.strictEqual(ids.length, POSTINGS.length);
  const unique = new Set(ids);
  assert.strictEqual(unique.size, POSTINGS.length,
    'two postings resolved to one id: a save would point at whichever row won');
  ids.forEach((id) => {
    assert.ok(id && id.length <= 140, `id is empty or longer than the column: ${JSON.stringify(id)}`);
  });
});

test('every page that names a posting loads the identity rule first', () => {
  const pages = [];
  const walk = (dir) => {
    fs.readdirSync(dir, { withFileTypes: true }).forEach((entry) => {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.name.endsWith('.html')) pages.push(full);
    });
  };
  walk(FRONTEND);

  const users = pages.filter((file) => {
    const html = fs.readFileSync(file, 'utf8');
    return /js\/catalog-store\.js/.test(html);
  });
  assert.ok(users.length >= 10, `expected the store on most pages, found ${users.length}`);

  users.forEach((file) => {
    const html = fs.readFileSync(file, 'utf8');
    const rule = html.indexOf('job-identity.js');
    const store = html.indexOf('catalog-store.js');
    assert.ok(rule >= 0, `${path.relative(ROOT, file)} loads catalog-store.js without js/job-identity.js`);
    assert.ok(rule < store, `${path.relative(ROOT, file)} loads js/job-identity.js after catalog-store.js`);
  });
});
