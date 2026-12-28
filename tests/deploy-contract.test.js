'use strict';
/**
 * One image, one stack, and a container that cannot come up as a demo.
 *
 * WHY. `Dockerfile` at the repository root used to be an nginx image serving frontend/ alone on port
 * 80, while the real application image was `Dockerfile.app`. Every build system that looks for
 * ./Dockerfile by convention - Railway, Render, Fly, Cloud Run, App Engine - therefore built the
 * one with no API in it: the catalogue rendered from the shipped JSON, every account flow 404ed,
 * and the pages made that look like a deliberate preview. The file a person finds first is now the
 * application, there is no second one to pick, and the entrypoint refuses the mode that would turn
 * the container back into the demo.
 *
 * This guard exists because the failure was silent: nothing broke, nothing errored, the deploy just
 * served a different product. It checks the shape of the files and it runs the entrypoint's refusal.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');

test('the root Dockerfile is the application image, not a static web server', () => {
  const dockerfile = read('Dockerfile');
  /* The entrypoint moved with the tree rename of 28 December: the seven loose files at the root of
     scripts/ went into folders named for the job, and docker-entrypoint.sh is scripts/docker/
     docker-entrypoint.sh now. The claim is unchanged - the image runs the entrypoint that migrates
     and checks the schema - and only the path it lives at moved. */
  assert.match(dockerfile, /ENTRYPOINT \["\/app\/scripts\/docker\/docker-entrypoint\.sh"\]/, 'the image runs the entrypoint that migrates and checks the schema');
  assert.match(dockerfile, /CMD \["node", "backend\/server\.js"\]/, 'the image runs the process that serves the site and the API');
  assert.match(dockerfile, /COPY backend \.\/backend/, 'the API is in the image');
  assert.match(dockerfile, /COPY frontend \.\/frontend/, 'the site is in the image');
  assert.doesNotMatch(dockerfile, /^FROM nginx/m, 'an nginx image cannot serve /api/v1');
});

test('there is no second Dockerfile to pick wrongly', () => {
  const candidates = fs.readdirSync(ROOT).filter((name) => /^Dockerfile/i.test(name) && fs.statSync(path.join(ROOT, name)).isFile());
  assert.deepEqual(candidates, ['Dockerfile'], `the root holds exactly one Dockerfile, found: ${candidates.join(', ')}`);
});

test('compose builds that image and asks for the full stack', () => {
  const compose = read('docker-compose.yml');
  assert.match(compose, /dockerfile: Dockerfile\b/);
  assert.match(compose, /DATABASE_MODE: full/, 'the compose stack names the database mode instead of relying on the code default');
  assert.match(compose, /HYT_SEED_ON_BOOT/, 'seeding is part of the stack, not a step a person has to remember');
  assert.ok(!fs.existsSync(path.join(ROOT, 'docker-compose.legacy.yml')), 'the five-service file is gone rather than kept beside a working one');
});

/* WHAT THIS PROVES, AND WHAT IT DOES NOT.
 *
 * It proves one thing about the Kubernetes manifests: they do not still name a file that was
 * deleted. Nothing in this repository applies them - there is no kubectl in any workflow, no k8s
 * script in package.json, no Makefile, and the only `kubectl apply` lines in the tree are the hand
 * sequence in deploy/k8s/README.md - so no test here can say a manifest would work, and this one
 * does not. Three of the nine are read as text, for retired names. A test whose name promised the
 * deploy path was checked would be a green light over files nobody runs, which is the shape of a
 * guard that passes because the thing it checks is absent. */
test('the deploy path names no retired file, and the k8s manifests are checked as text because nothing runs them', () => {
  const files = ['docker-compose.yml', '.github/workflows/stack-smoke.yml', 'deploy/k8s/05-backend.yaml', 'deploy/k8s/08-migrate-job.yaml', 'deploy/k8s/07-ingestion-cronjob.yaml', 'README.md', 'docs/reference/DEPLOYMENT.md'];
  for (const file of files) {
    const body = read(file);
    assert.ok(!/Dockerfile\.app/.test(body), `${file} still names Dockerfile.app`);
    assert.ok(!/docker-compose\.legacy/.test(body), `${file} still names docker-compose.legacy.yml`);
  }
});

/* The refusal, run rather than read: the entrypoint exits before it waits for anything, so this
 * needs no database. */
test('the entrypoint refuses a mode that would serve the shipped dataset', () => {
  const run = (env) => spawnSync('sh', [path.join(ROOT, 'scripts', 'docker', 'docker-entrypoint.sh'), 'true'], {
    cwd: ROOT,
    encoding: 'utf-8',
    env: { PATH: process.env.PATH, ...env },
    timeout: 20000,
  });

  const unset = run({});
  assert.equal(unset.status, 1, 'an unset DATABASE_MODE must not fall through to the code default');
  assert.match(unset.stdout + unset.stderr, /DATABASE_MODE is 'unset'/);
  assert.match(unset.stdout + unset.stderr, /DATABASE_MODE=full/);

  const lite = run({ DATABASE_MODE: 'lite' });
  assert.equal(lite.status, 1, 'this image serves the database, not the demo');
  assert.match(lite.stdout + lite.stderr, /npm run start:lite/, 'the message names where the demo actually lives');
});
