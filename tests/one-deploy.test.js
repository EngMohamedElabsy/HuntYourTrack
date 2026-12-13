'use strict';
/**
 * One deploy: the app serves the site and the API on one origin, and nothing republishes a
 * static-only copy beside it.
 *
 * WHY. `frontend/` used to be published to GitHub Pages as well - a second address with no API
 * behind it. Signing in there created a session in that browser and an application was recorded but
 * never sent to the employer, so the "live site" could not do the thing the site is for, while
 * looking exactly like the product. It is gone; this guard is what stops it coming back as a
 * workflow someone adds in a quiet moment.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const WORKFLOWS = path.join(ROOT, '.github', 'workflows');

test('there is no Pages deployment workflow', () => {
  assert.ok(!fs.existsSync(path.join(WORKFLOWS, 'deploy.yml')), 'the static-only deploy is gone');
});

test('no workflow uploads or deploys a Pages artifact', () => {
  for (const file of fs.readdirSync(WORKFLOWS).filter((f) => /\.ya?ml$/.test(f))) {
    const body = fs.readFileSync(path.join(WORKFLOWS, file), 'utf8');
    assert.ok(!/upload-pages-artifact|deploy-pages|pages:\s*write/.test(body), `${file} still publishes a static site`);
  }
});

test('the docs point at the one deploy, not at a published static copy', () => {
  for (const file of ['README.md', 'docs/DEPLOYMENT.md']) {
    const body = fs.readFileSync(path.join(ROOT, file), 'utf8');
    assert.ok(!/engmohamedelabsy\.github\.io/.test(body), `${file} still sends a reader to the retired static site`);
  }
});
