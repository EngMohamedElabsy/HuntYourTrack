#!/usr/bin/env node
/* EVERY MERGE NAMES THE ISSUE IT CLOSES.
 *
 * The board is only as true as what a merge tells it. Measured on 28 December 2026: 852 of 983
 * closed issues had a pull request behind them (87%), but only 770 of 1,874 merges were linked to
 * an issue (41%), so 1,104 merges existed that closed nothing and that the board could not trace to
 * a story. Tidying the board cannot fix that: the board reads what the merges said, and they said
 * nothing.
 *
 * So a pull request carries one line in its body - Closes #<issue> - naming the story it finishes.
 * GitHub then closes that issue on merge, the issue's card moves to Done by itself, and nobody has
 * to sweep the board afterwards.
 *
 * ONE DOOR. Some changes genuinely close nothing: a data rebuild, a dependency bump, a revert. Those
 * carry "Closes: none - <reason>" and this guard lets them through, PRINTING THE REASON in the check
 * log so the review sees which door was taken and why. An exemption with no reason is a refusal.
 *
 * WHAT THIS GUARD DOES NOT DO: it does not match a pull request to an issue by the US number in its
 * title. 528 pull requests carry such a number and 443 of them point at a different issue than the
 * one the pull request actually closed; a mechanical pass would write wrong links into 443 places,
 * and a wrong link is worse than a missing one, because a missing link is visibly untraced while a
 * wrong link is a lie the board repeats. The history stays unlinked unless a person reads it.
 *
 * Read-only, no API call: the body arrives from the event payload. */

const body = process.env.PR_BODY || '';
const prNumber = process.env.PR_NUMBER || 'the pull request';

const closing = /\b(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?)\b[^\n#]{0,24}#(\d+)/gi;
const found = [];
for (const match of body.matchAll(closing)) {
  const n = Number(match[1]);
  if (n > 0 && !found.includes(n)) found.push(n);
}

if (found.length) {
  console.log(`PR #${prNumber} closes ${found.map((n) => '#' + n).join(', ')}.`);
  process.exit(0);
}

const exempt = /^[ \t]*closes:[ \t]*none\b(.*)$/im.exec(body);
if (exempt) {
  const reason = (exempt[1] || '').replace(/^[\s:–—-]+/, '').trim();
  if (reason.length < 12) {
    console.error('EXEMPTION_WITHOUT_A_REASON: "Closes: none" needs a reason after it, long enough to read.');
    console.error('Write it as: Closes: none - <why this change closes no issue>');
    process.exit(1);
  }
  console.log(`EXEMPT - PR #${prNumber} closes no issue, and says why:`);
  console.log(`  ${reason}`);
  console.log('This is the one door through the guard. It is printed here so the review sees it.');
  process.exit(0);
}

console.error(`NO_ISSUE_NAMED: PR #${prNumber} does not say which issue it closes.`);
console.error('');
console.error('Add one line to the pull request body:');
console.error('  Closes #<issue>');
console.error('');
console.error('That line is what closes the issue on merge and moves its card to Done, so the board');
console.error('stays true without anyone sweeping it afterwards.');
console.error('');
console.error('If this change genuinely closes no issue - a data rebuild, a dependency bump, a revert -');
console.error('say so and give the reason, and this guard prints it in the log:');
console.error('  Closes: none - <why this change closes no issue>');
process.exit(1);
