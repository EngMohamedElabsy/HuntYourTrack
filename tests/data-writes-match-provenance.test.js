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
  for (const { script, writes } of BUILDERS) {
    const recorded = record(script);
    const written = [...new Set(recorded.map((r) => r.file))];
    assert.deepStrictEqual(written.sort(), [...writes].sort(), `${script} wrote ${written.join(', ') || 'nothing'}`);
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
