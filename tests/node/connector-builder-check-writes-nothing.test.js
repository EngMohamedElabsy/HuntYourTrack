'use strict';
/*
 * `--check` on the connector builder, and the two properties it has to have.
 *
 * WHY. On 26 December a run made only to see this script's output rewrote both shipped files:
 * `generated` moved to today and one provider's course count changed. A builder that can only be
 * read by running it is a builder that changes the tree when someone looks at it, and worse, a file
 * a script rewrites on every run cannot be the context of a patch - every hunk that anchors on it
 * fails the moment anyone regenerates it. So `--check` writes nothing, and it exits non-zero when
 * the shipped files are not what the run would produce.
 *
 * The two cases below are the two halves of that: nothing written (proved by hashing both files
 * around the run, not by trusting the message), and teeth (a doctored document must be reported as
 * a difference, or the check is decoration).
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');

const ROOT = path.join(__dirname, '..', '..');
const SCRIPT = path.join(ROOT, 'scripts', 'admin', 'build-provider-connectors.js');
const JSON_OUT = path.join(ROOT, 'frontend', 'data', 'provider-connectors.json');
const CSV_OUT = path.join(ROOT, 'frontend', 'data', 'provider-connectors.csv');

const hash = (file) => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');

test('--check writes nothing and passes on the shipped files', () => {
  const before = { json: hash(JSON_OUT), csv: hash(CSV_OUT) };
  const run = spawnSync(process.execPath, [SCRIPT, '--check'], { cwd: ROOT, encoding: 'utf-8' });
  const after = { json: hash(JSON_OUT), csv: hash(CSV_OUT) };

  assert.strictEqual(after.json, before.json, '--check wrote to provider-connectors.json');
  assert.strictEqual(after.csv, before.csv, '--check wrote to provider-connectors.csv');
  assert.match(run.stdout, /provider-connectors\.json sha256 before \w+ after \w+ - unchanged, nothing was written/);
  assert.match(run.stdout, /provider-connectors\.csv sha256 before \w+ after \w+ - unchanged, nothing was written/);
  assert.strictEqual(run.status, 0, `--check failed on the shipped files:\n${run.stdout}\n${run.stderr}`);
});

test('a document that differs from the shipped file is reported, not written', () => {
  /* In-process, with a document one row short: no file is touched, and the answer must be "differs".
     This is the teeth half - a check that cannot fail on a wrong tree is a check that says nothing. */
  const module_ = require(SCRIPT);
  const doc = module_.build();
  const shortened = { ...doc, rows: doc.rows.slice(0, Math.max(0, doc.rows.length - 1)) };
  const before = { json: hash(JSON_OUT), csv: hash(CSV_OUT) };
  const status = module_.check(shortened);
  const after = { json: hash(JSON_OUT), csv: hash(CSV_OUT) };
  assert.strictEqual(status, 1, 'a document that differs from the shipped file was reported as fine');
  assert.deepStrictEqual(after, before, 'check() wrote to a shipped file while reporting a difference');
});
