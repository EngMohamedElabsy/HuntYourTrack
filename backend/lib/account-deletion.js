'use strict';
/**
 * What deleting an account would take with it, and the sentence that says so.
 *
 * The console's delete used to purge an employer's postings inside the transaction without ever
 * telling the administrator what the account held. Two things were wrong with that and only one of
 * them is about the row:
 *
 *   - the postings went with the account, and the applications students had filed to them stayed
 *     'submitted' for ever, waiting on a company that no longer exists;
 *   - nothing on screen said how much was about to go, so "delete this employer" and "delete this
 *     student" were the same one press.
 *
 * This module is the rule, on its own, so a test can hold the words without a database: what is
 * counted, what the refusal says, and what the caller's explicit choice has to look like.
 *
 * The counts are what the account OWNS or HOLDS, measured before anything is written:
 *
 *   postings      postings this account published (they are deleted with it)
 *   waiting       applications to those postings that are still waiting on a reply
 *   seats         other people who hold a seat on this account's team
 *   decisions     decisions this account recorded on postings it does not own (they stay, unnamed)
 *
 * A delete that would take nothing but the account itself needs no confirmation beyond the one the
 * console already asks for; anything else is refused until the caller says, in the same request,
 * that it means to take the postings down and close the applications.
 */

/* The words the counts are printed with. One place, so the refusal, the answer and the screen all
   name the same thing the same way. */
function phrase(count, one, many) {
  const n = Number(count) || 0;
  if (!n) return null;
  return `${n} ${n === 1 ? one : many}`;
}

/**
 * The counts in one sentence: "2 live postings, 5 applications waiting, 1 other seat".
 *
 * @param {object} impact
 * @returns {string} '' when there is nothing to take
 */
function impactSentence(impact) {
  const parts = [
    phrase(impact && impact.postings, 'live posting', 'live postings'),
    phrase(impact && impact.waiting, 'application waiting', 'applications waiting'),
    phrase(impact && impact.seats, 'other seat', 'other seats'),
  ].filter(Boolean);
  return parts.join(', ');
}

/**
 * Whether this delete has to stop and ask, and what to say if it does.
 *
 * @param {{impact: object, revokePostings: boolean}} facts
 * @returns {{status: number, code: string, message: string, impact: object, choice: string}|null}
 *          null when the delete may go ahead
 */
function deleteRefusal({ impact, revokePostings }) {
  const counts = {
    postings: Number((impact && impact.postings) || 0),
    waiting: Number((impact && impact.waiting) || 0),
    seats: Number((impact && impact.seats) || 0),
    decisions: Number((impact && impact.decisions) || 0),
  };
  const sentence = impactSentence(counts);
  if (!sentence) return null;
  if (revokePostings) return null;
  /* The sentence names the account's own work first and the other people second, because the
     administrator pressing this is looking at one row and deciding about it. What happens to the
     students is the part they cannot see from that row. */
  const consequence = counts.waiting
    ? ' Those applications would be closed with the postings: nobody would be left able to answer them.'
    : '';
  return {
    status: 409,
    code: 'DELETE_WOULD_ORPHAN',
    message: `This account has ${sentence}. Deleting it deletes its postings and ends its team.${consequence} `
      + 'Send the delete again with revokePostings: true to take the postings down and close the waiting applications in the same step.',
    impact: counts,
    choice: 'revokePostings',
  };
}

/** What the answer says once the delete has run with the caller's consent. */
function revokedNote(impact) {
  const postings = phrase(impact && impact.postings, 'posting', 'postings');
  const waiting = phrase(impact && impact.waiting, 'waiting application', 'waiting applications');
  const closed = Number(impact && impact.waiting) === 1 ? 'was closed' : 'were closed';
  if (postings && waiting) return `${postings} went with the account, and ${waiting} ${closed}.`;
  if (postings) return `${postings} went with the account.`;
  if (waiting) return `${waiting} ${closed}.`;
  return 'Nothing was left behind: the account held no postings and no waiting applications.';
}

module.exports = { impactSentence, deleteRefusal, revokedNote };
