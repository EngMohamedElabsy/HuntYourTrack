'use strict';
/* Record which script writes which shipped file, by following the write rather than the name.
 *
 * backend/lib/data-pipeline.js declares, for each file under frontend/data, the script that writes
 * it. A declaration is a claim about a write, and the only way to test a claim about a write is to
 * watch the write happen: matching the file's name against script text gets it wrong in both
 * directions. Measured on 23 Dec 2026, a name scan called 17 of the 52 shipped files unwritten,
 * including files whose writer builds the path from a table of names, and called 9 of them
 * multi-writer because a script read one file and wrote another.
 *
 * So this is a recorder, not a scan. Preload it and every write under frontend/data is appended to
 * $WRITE_LOG as {file, writer}, with the writer taken from the stack at the moment of the write.
 *
 *   WRITE_LOG=/tmp/writes.jsonl NODE_OPTIONS="--require $PWD/scripts/ci/record-data-writes.js" \
 *     node scripts/build/build-job-titles.js
 *
 * The tests use it to hold the provenance table to the writes it claims.
 */
const fs = require('fs');
const path = require('path');
const LOG = process.env.WRITE_LOG || '/tmp/wt/writes.jsonl';
const DATA = path.join(process.cwd(), 'frontend', 'data');
const note = (file) => {
  const abs = path.resolve(String(file));
  if (!abs.startsWith(DATA)) return;
  const caller = (new Error().stack || '').split('\n').slice(2, 6)
    .map((l) => (l.match(/\(?((?:\/|[A-Za-z]:)[^):]+):\d+/) || [])[1])
    .find((p) => p && p.includes('/HuntYourTrack/') && !p.includes(__filename));
  fs.appendFileSync(LOG, JSON.stringify({ file: path.relative(DATA, abs), writer: caller ? path.relative(process.cwd(), caller) : '(unknown)' }) + '\n');
};
for (const name of ['writeFileSync', 'appendFileSync']) {
  const original = fs[name];
  fs[name] = function (file, ...rest) { try { note(file); } catch {} return original.call(this, file, ...rest); };
}
for (const name of ['writeFile', 'appendFile']) {
  const original = fs[name];
  fs[name] = function (file, ...rest) { try { note(file); } catch {} return original.call(this, file, ...rest); };
}
