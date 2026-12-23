'use strict';
/**
 * Render docs/reference/failures.md from the catalogue.
 *
 * WHY GENERATED. The document has to name every failure the API can produce, say what causes it,
 * which module raises it and how to fix it - and it has to stay true after the next patch. A file
 * written by hand goes stale silently, and a stale failure document is worse than none: somebody
 * reads a fix that no longer exists and concludes the product is lying to them. So the document is
 * a rendering of backend/lib/failures.js, the same table the responses are built from, and
 * tests/failure-catalogue.test.js fails when the file on disk differs from this output by one byte.
 *
 * The bodies printed here come from failures.envelope(), which is the function that writes the real
 * answer, so an example cannot drift from the API either.
 *
 *   node scripts/ci/render-failures-doc.js           # write the file
 *   node scripts/ci/render-failures-doc.js --check   # fail if the file is not what this renders
 */
const fs = require('node:fs');
const path = require('node:path');
const failures = require('../../backend/lib/failures');
const PROBES = require('../../tests/support/failure-probes');

const OUT = path.join(__dirname, '..', '..', 'docs', 'reference', 'failures.md');

/** The request path an example names, so a rendered body carries a real one. */
function pathOf(example) {
  const match = /^(?:GET|POST|PUT|PATCH|DELETE)\s+(\/\S+)/.exec(String(example || ''));
  return match ? match[1].replace(/[.,;]$/, '') : '/api/v1/…';
}

function json(value) {
  return JSON.stringify(value, null, 2);
}

function render() {
  const codes = failures.codes();
  const statuses = [...new Set(codes.map((code) => failures.entryOf(code).status))].sort((a, b) => a - b);
  const out = [];

  out.push('# Failures');
  out.push('');
  out.push('Every failure this API can produce: what it means, what causes it, which module raises it, and how to fix it.');
  out.push('');
  out.push('This file is generated from `backend/lib/failures.js` by `scripts/ci/render-failures-doc.js`, and `tests/failure-catalogue.test.js` fails when the two disagree. Do not edit it by hand: change the catalogue, run `node scripts/ci/render-failures-doc.js`, and the document follows.');
  out.push('');
  out.push('## The envelope');
  out.push('');
  out.push('Every refusal, from every layer of the server, answers with the same keys. What differs is the content: the code says which failure it is, the sentence says what happened in words a person can act on, and `fix` says what to do about it.');
  out.push('');
  out.push('| key | what it is |');
  out.push('| --- | --- |');
  out.push('| `success` | always `false`. Present so a client can test one thing before reading anything else. |');
  out.push('| `status` | the HTTP status, repeated in the body so a log line or a cached body still carries it. |');
  out.push('| `code` | the stable machine code. This is what a client branches on, and it never changes meaning. |');
  out.push('| `error`, `message` | the same sentence under both names. `message` is the older name, kept because the frontend reads it. |');
  out.push('| `fix` | how to repair it: the caller\'s action for a 4xx, the operator\'s or developer\'s action for a 5xx. |');
  out.push('| `source` | the module that raised it, repo-relative and without a line number, so the fix can be found. |');
  out.push('| `path` | the request path that failed. |');
  out.push('');
  out.push('A failure may carry more keys when it has more to say: `retryAfter` on a 429, `schema` and `hint` on a schema that is behind, `driver` with the database driver\'s own code and errno, `field` where a single field is at fault. Those are additions, never replacements.');
  out.push('');
  out.push('An answer never carries a stack, a line number, an absolute path, a SQL statement, another account\'s row, or a driver\'s own sentence. The stack goes to the server log; the answer says which failure it is and where in the code it lives.');
  out.push('');
  out.push('```json');
  out.push(json(failures.envelope({ code: 'AUTH_SESSION_EXPIRED', path: '/api/v1/saves' })));
  out.push('```');
  out.push('');
  out.push('## One code per meaning');
  out.push('');
  out.push('The envelope is consistent; the failures are not collapsed into it. `AUTH_REQUIRED` (nothing was sent) and `AUTH_SESSION_EXPIRED` (a token was sent and it is past its expiry) are both 401 and are different failures with different repairs. A role refusal names the role that would work; a console-scope refusal names the scope. No two codes in this catalogue share a sentence, and the test asserts it.');
  out.push('');
  out.push('## The codes');
  out.push('');
  out.push('| status | code | when |');
  out.push('| --- | --- | --- |');
  for (const code of codes) {
    const entry = failures.entryOf(code);
    out.push(`| ${entry.status} | \`${code}\` | ${entry.title} |`);
  }
  out.push('');
  for (const code of codes) {
    const entry = failures.entryOf(code);
    out.push(`### \`${code}\` — ${entry.status}`);
    out.push('');
    out.push(`**${entry.title}.** ${entry.means}`);
    out.push('');
    out.push(`- **Caused by.** ${entry.cause}`);
    out.push(`- **Raised by.** ${entry.raisedBy}`);
    out.push(`- **Fix.** ${entry.fix}`);
    out.push(`- **The sentence a caller sees.** "${entry.message}"`);
    out.push('');
    out.push('```json');
    out.push(json(failures.envelope({ code, path: pathOf(entry.example) })));
    out.push('```');
    out.push('');
  }
  out.push('## Proven requests');
  out.push('');
  out.push('One request per status, and the code it must answer with. `tests/failure-shapes.test.js` sends every one of them to a real server and checks the status, the code and the envelope, so a status this document claims is reachable is a status a test reached.');
  out.push('');
  out.push('| status | code | request | how it is produced |');
  out.push('| --- | --- | --- | --- |');
  for (const probe of PROBES) {
    out.push(`| ${probe.status} | \`${probe.code}\` | ${probe.request} | ${probe.how} |`);
  }
  out.push('');
  out.push('## What is deliberately not in this envelope');
  out.push('');
  out.push('- **A page, not the API.** `backend/middleware/page-gate.js` answers a document request with a redirect to the sign-in page or an HTML page saying the workspace belongs to another role. A person reads those in a browser, so they are HTML; every `/api` answer uses the envelope above.');
  out.push('- **A verdict, not a refusal.** A completion check that does not verify answers 422 with the verdict it reached - the score, the reason, the evidence it read - plus this envelope\'s `code`, `fix` and `source`. The verdict is the useful part; the envelope is how it is labelled.');
  out.push('- **A report, not a refusal.** `GET /api/v1/health` answers 503 with the whole health report when a dependency is down, because that report is the answer to the question it was asked. It carries `code: DEPENDENCY_DOWN`, `fix` and `source` alongside the report, and its own `status` field keeps meaning ok or degraded.');
  out.push('');
  return out.join('\n');
}

function main(argv) {
  const rendered = render();
  const check = argv.includes('--check');
  if (check) {
    const current = fs.existsSync(OUT) ? fs.readFileSync(OUT, 'utf8') : '';
    if (current !== rendered) {
      console.error(`[failures] ${path.relative(process.cwd(), OUT)} is not what backend/lib/failures.js renders.`);
      console.error('[failures] run: node scripts/ci/render-failures-doc.js');
      process.exit(1);
    }
    console.log(`[failures] ${path.relative(process.cwd(), OUT)} matches the catalogue (${failures.codes().length} codes).`);
    return;
  }
  fs.writeFileSync(OUT, rendered);
  console.log(`[failures] wrote ${path.relative(process.cwd(), OUT)} (${failures.codes().length} codes, ${PROBES.length} proven requests).`);
}

if (require.main === module) main(process.argv.slice(2));

module.exports = { render, OUT, pathOf };
