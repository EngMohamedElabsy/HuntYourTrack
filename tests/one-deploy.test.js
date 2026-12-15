'use strict';
/**
 * One deploy workflow: `frontend/` is published to GitHub Pages by exactly one workflow, and no
 * second one is added beside it.
 *
 * WHY. Pages is configured for workflow builds, so a repository with no deploy workflow does not
 * stop publishing - it keeps publishing whatever it published last, silently, while the address
 * still looks like the product. That is what happened between 11:51Z on 13 December and the
 * restore: the public URL served an eight-hour-old build. Exactly one workflow may upload and
 * deploy a Pages artifact, so the address follows main and a second publisher cannot appear in a
 * quiet moment.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const WORKFLOWS = path.join(ROOT, '.github', 'workflows');

test('exactly one Pages deployment workflow exists', () => {
  assert.ok(fs.existsSync(path.join(WORKFLOWS, 'deploy.yml')), 'the Pages deploy workflow is missing, so Pages would serve a stale build');
  const publishers = fs.readdirSync(WORKFLOWS)
    .filter((f) => /\.ya?ml$/.test(f))
    .filter((f) => /upload-pages-artifact|deploy-pages/.test(fs.readFileSync(path.join(WORKFLOWS, f), 'utf8')));
  assert.deepStrictEqual(publishers, ['deploy.yml'], `exactly one workflow publishes Pages, found ${publishers.join(', ') || 'none'}`);
});

test('the deploy workflow uploads and deploys a Pages artifact', () => {
  const body = fs.readFileSync(path.join(WORKFLOWS, 'deploy.yml'), 'utf8');
  assert.ok(/upload-pages-artifact/.test(body), 'deploy.yml no longer uploads a Pages artifact');
  assert.ok(/deploy-pages/.test(body), 'deploy.yml no longer deploys a Pages artifact');
  assert.ok(/pages:\s*write/.test(body), 'deploy.yml lost the pages: write permission the publish needs');
});

test('the docs point at the one deploy, not at a published static copy', () => {
  for (const file of ['README.md', 'docs/reference/DEPLOYMENT.md']) {
    const body = fs.readFileSync(path.join(ROOT, file), 'utf8');
    assert.ok(!/engmohamedelabsy\.github\.io/.test(body), `${file} still sends a reader to the retired static site`);
  }
});
