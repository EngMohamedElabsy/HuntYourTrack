#!/usr/bin/env node
/* Write the browser suite's result as a step summary a reader can act on.
 *
 * On 12 December 2026 three pull requests went red on the Playwright job with a full pass count and
 * no failing test named. Run 48999434399 is the one that explains it: the run did have one failure
 * (`tests/student-recommendations.spec.ts:142`), and its numbered block sat 21,000 lines above the
 * end of the log. The old step printed from the first numbered block to the end of the file, which
 * came to 1,094 KB; GitHub accepts 1,024 KB per step summary, so the upload was aborted and the step
 * that was supposed to name the failure failed instead of it. The run page showed the abort, the
 * failure block never arrived, and the red was unreadable without downloading the artifact.
 *
 * So this prints, in this order:
 *   - the counts the run reported (always, even on a green run);
 *   - each failure block, capped by block count and by characters, with a line saying what was cut;
 *   - a plain statement when the step exited non-zero while the run reported 0 failed, because that
 *     is not a test failure and saying so is the whole point of the summary.
 *
 * Usage: node scripts/ci/playwright-summary.js [--log FILE] [--outcome success|failure|cancelled|skipped]
 *                                              [--max-blocks N] [--max-chars N]
 */

'use strict';

const fs = require('node:fs');

/* 'skipped' is here because the workflow passes it: when a step before the suite fails, the suite
 * step is skipped and its summary step still runs, and on 2026-12-24 this script exited 2 on
 * --outcome skipped and buried the real failure (a shard-map check) under a second one. */
const OUTCOMES = new Set(['success', 'failure', 'cancelled', 'skipped']);

function parseArgs(argv) {
  const opts = { log: 'playwright-output.txt', outcome: 'failure', maxBlocks: 5, maxChars: 20000 };
  for (let i = 0; i < argv.length; i += 1) {
    const flag = argv[i];
    const value = argv[i + 1];
    if (flag === '--log') { opts.log = value; i += 1; }
    else if (flag === '--outcome') { opts.outcome = value; i += 1; }
    else if (flag === '--max-blocks') { opts.maxBlocks = Number(value); i += 1; }
    else if (flag === '--max-chars') { opts.maxChars = Number(value); i += 1; }
    else if (flag === '--help' || flag === '-h') {
      process.stdout.write('usage: playwright-summary.js [--log FILE] [--outcome OUTCOME] [--max-blocks N] [--max-chars N]\n');
      process.exit(0);
    } else {
      process.stderr.write('unknown argument: ' + flag + '\n');
      process.exit(2);
    }
  }
  if (!OUTCOMES.has(opts.outcome)) {
    process.stderr.write('--outcome must be one of: success, failure, cancelled, skipped\n');
    process.exit(2);
  }
  return opts;
}

/* GitHub's own log download prefixes every line with an ISO timestamp. The artifact holds the same
 * text without them. Both are read here, so the same file can be checked locally and in the job. */
const TIMESTAMP = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d+Z /;

const COUNT_LINE = /^\s*(\d+)\s+(failed|passed|skipped|flaky|did not run|interrupted)\b/;
const BLOCK_START = /^\s*(\d+)\)\s+(\S.*)$/;
const STEP_MARKER = /^##\[/;
/* The line reporter goes back to its progress line as soon as the failure detail is printed, and
 * the web servers keep logging beside it. A block ends at the first of those: without this the
 * block ran to the end of the file, which is how 1,094 KB of log became a "failure block". */
const BLOCK_END = /^\s*(\[\d+\/\d+\]\s|\[WebServer\]|Running \d+ tests)/;

function strip(line) {
  return TIMESTAMP.test(line) ? line.replace(TIMESTAMP, '') : line;
}

function parse(text) {
  const lines = text.split('\n').map(strip);
  const counts = { failed: 0, passed: 0, skipped: 0, flaky: 0, interrupted: 0 };
  const blocks = [];
  let current = null;
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const count = COUNT_LINE.exec(line);
    if (count) {
      const key = count[2];
      if (key in counts) counts[key] = Number(count[1]);
      /* The trailing block is the run's own tally: it ends any failure block that was open. */
      if (current) { blocks.push(current); current = null; }
      continue;
    }
    if (STEP_MARKER.test(line) || BLOCK_END.test(line)) {
      if (current) { blocks.push(current); current = null; }
      continue;
    }
    const start = BLOCK_START.exec(line);
    if (start && current === null) {
      current = { index: Number(start[1]), head: start[2].trim(), body: [] };
      continue;
    }
    if (start && current) {
      blocks.push(current);
      current = { index: Number(start[1]), head: start[2].trim(), body: [] };
      continue;
    }
    if (current) current.body.push(line);
  }
  if (current) blocks.push(current);
  return { counts, blocks };
}

function fenced(lines) {
  /* A failure block can itself contain a fenced block from the assertion diff. One fence more than
   * the body carries keeps the summary's own fence from closing early. */
  return ['````text'].concat(lines).concat(['````']).join('\n');
}

function render(parsed, opts) {
  const { counts, blocks } = parsed;
  const out = [];
  const tally = counts.passed + ' passed, ' + counts.failed + ' failed, ' + counts.skipped + ' skipped'
    + (counts.flaky ? ', ' + counts.flaky + ' flaky' : '');
  const nothingCounted = counts.passed === 0 && counts.failed === 0 && counts.skipped === 0;

  out.push('## Playwright: ' + tally);
  out.push('');

  if (nothingCounted) {
    out.push('No counts line in the log, so this run did not get as far as reporting tests: the suite');
    out.push('failed to start, or the log was not written. The step log above the summary carries the reason.');
    out.push('');
  }

  if (counts.failed > 0 && blocks.length === 0) {
    out.push('The run reports ' + counts.failed + ' failed and the log carries no numbered failure block,');
    out.push('so the name is not recoverable from the log. The artifact holds `test-results/`, one');
    out.push('directory per failed test.');
    out.push('');
  }

  const shown = blocks.slice(0, opts.maxBlocks);
  let budget = opts.maxChars;
  let written = 0;
  shown.forEach((block) => {
    const body = block.body.join('\n').trimEnd().split('\n');
    const room = Math.max(0, budget - block.head.length - 40);
    let kept = body;
    let cut = 0;
    const size = body.join('\n').length;
    if (size > room) {
      let used = 0;
      let take = 0;
      while (take < body.length && used + body[take].length + 1 <= room) {
        used += body[take].length + 1;
        take += 1;
      }
      kept = body.slice(0, take);
      cut = body.length - take;
    }
    if (written > 0) out.push('');
    out.push('### ' + block.index + ') ' + block.head);
    out.push('');
    out.push(fenced(kept));
    if (cut > 0) {
      out.push('');
      out.push('[' + cut + ' more line(s) of this block are in the artifact, not here.]');
    }
    budget -= block.head.length + kept.join('\n').length + 40;
    written += 1;
  });

  const dropped = blocks.length - written;
  if (dropped > 0) {
    out.push('');
    out.push('[' + dropped + ' more failure block(s) are in the artifact, not here: this summary is capped at '
      + opts.maxBlocks + ' blocks and ' + Math.round(opts.maxChars / 1000) + 'k characters so it stays '
      + 'inside GitHub\'s 1,024 KB limit.]');
  }

  if (opts.outcome === 'skipped') {
    out.push('**The suite step was skipped, so this job ran no tests.** The step before it failed;');
    out.push('its log is where the reason is.');
    out.push('');
  } else if (counts.failed === 0 && opts.outcome !== 'success') {
    out.push('');
    out.push('**This run reported 0 failed tests and the suite step still exited ' + opts.outcome + '.**');
    out.push('That is not a test failure: nothing in the log named a test, because none failed. The exit');
    out.push('came from Playwright or from a web server it starts, not from an assertion. Read the suite');
    out.push('step log above this summary for the line that ended it.');
  }

  out.push('');
  out.push('Full run log is in the `playwright-results` artifact.');
  return out.join('\n') + '\n';
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  let text = '';
  try {
    text = fs.readFileSync(opts.log, 'utf8');
  } catch (err) {
    process.stdout.write('## Playwright: no log to read\n\n'
      + '`' + opts.log + '` was not written (' + err.code + '), so the suite did not reach its own output.\n');
    return;
  }
  process.stdout.write(render(parse(text), opts));
}

if (require.main === module) main();

module.exports = { parse, render, strip };
