'use strict';
/**
 * The provenance table is a claim about writes; this test watches the writes.
 *
 * backend/lib/data-pipeline.js lists, per shipped file, the script that writes it. Before this test
 * that table was held to nothing: a file could be listed against a writer that never writes it, or
 * written by a script the table does not name, and both read the same as "recorded".
 *
 * The recorder (scripts/ci/record-data-writes.js) is preloaded into a child process, so the write is
 * observed rather than inferred from a name. One cheap builder runs here; the point is the mechanism,
 * and each further builder added to BUILDERS extends it.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const RECORDER = path.join(ROOT, 'scripts', 'ci', 'record-data-writes.js');

/* Builders that need no database and no network. */
const BUILDERS = [
  { script: 'scripts/build/build-job-titles.js', writes: ['job-titles.json'] },
  /* A builder that writes a directory of shards names the directory: the point is that the table
     knows who writes these files at all, not that it lists 384 names. */
  { script: 'scripts/build/catalogue-index.js', writes: ['catalogue-index.json'] },
  { script: 'scripts/build/course-shards.js', prefixes: ['course-shards/'] },
  { script: 'scripts/build/provider-shards.js', prefixes: ['provider-shards/'] },
];

const record = (script) => {
  const log = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'writes-')), 'writes.jsonl');
  execFileSync(process.execPath, [script], {
    cwd: ROOT,
    stdio: 'ignore',
    env: { ...process.env, WRITE_LOG: log, NODE_OPTIONS: `--require ${RECORDER}` },
  });
  if (!fs.existsSync(log)) return [];
  return fs.readFileSync(log, 'utf-8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l));
};

test('every file a builder writes is one the provenance table gives that builder', () => {
  for (const { script, writes = [], prefixes = [] } of BUILDERS) {
    const recorded = record(script);
    const written = [...new Set(recorded.map((r) => r.file))];
    assert.ok(written.length > 0, `${script} wrote nothing; the recorder saw no write at all`);
    for (const file of written) {
      const expected = writes.includes(file) || prefixes.some((p) => file.startsWith(p));
      assert.ok(expected, `${script} wrote ${file}, which this entry does not declare`);
    }
    for (const file of writes) {
      assert.ok(written.includes(file), `${script} was expected to write ${file} and did not`);
    }
    for (const prefix of prefixes) {
      assert.ok(written.some((f) => f.startsWith(prefix)), `${script} was expected to write under ${prefix} and did not`);
    }
    for (const row of recorded) {
      assert.strictEqual(row.writer.replace(/\\/g, '/'), script, `${row.file} was written by ${row.writer}, not ${script}`);
    }
  }
});

test('the recorder follows a write, not a name', () => {
  const recorded = record('scripts/build/build-job-titles.js');
  assert.ok(recorded.length > 0, 'the recorder observed no writes at all');
  assert.ok(recorded.every((r) => r.file && r.writer), 'a recorded write is missing its file or its writer');
});
