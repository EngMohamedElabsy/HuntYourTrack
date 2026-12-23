'use strict';
/**
 * What the employer's overview says and counts about its own postings, in every state one can be in.
 *
 * A posting is in one of five states, and the overview used to have words for two of them: live and
 * "not live". Two faults were measured on the running build, both in the same card:
 *
 *   the ring said "4 postings" and its segments read "1 live, 1 waiting on admin review, 1 revoked"
 *   - the stopped posting was inside the total and in no segment, so the parts did not add up to
 *   the centre;
 *
 *   "What closes in the next 14 days" counted a posting the employer had stopped. Moved a stopped
 *   posting's deadline onto the day the card named, and the figure went from "1 deadline" to
 *   "2 deadlines" on a day with one live deadline in it.
 *
 * A third fault was only wrong words: a seat holding one posting in review read "0 of your 1 posting
 * are live", and the empty applicant queue read "No posting of yours is published yet" - the sentence
 * a person reads right after they press Publish.
 *
 * The states are the page's own (postingState() in frontend/pages/employer.html) and are repeated
 * here as data, once, so a sentence, a segment and a bar cannot disagree about the same row:
 *
 *   live      approved, running
 *   awaiting  submitted, waiting on an admin
 *   stopped   taken down by the company, restorable
 *   expired   its deadline has passed
 *   revoked   taken down by an admin, and only an admin can put it back
 *
 * Loaded as a plain script on the employer page (window.HYT_BOARD_WORDS) and required by
 * tests/employer-board-words.test.js, so the sentences and the counts are tested as themselves.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.HYT_BOARD_WORDS = api;
})(typeof window !== 'undefined' ? window : null, function () {
  const ORDER = ['live', 'awaiting', 'stopped', 'expired', 'revoked'];

  /* The states that are still the employer's work: a posting an admin revoked and one the company
     stopped are not going to close on anybody, so neither belongs in an "upcoming" figure or in a
     bar about the next fortnight. */
  const OPEN = ['live', 'awaiting', 'expired'];

  /* The same rule the page draws its badges from, kept in one place so a sentence cannot disagree
     with the badge on the row it is counting. */
  function stateOf(posting) {
    const p = posting || {};
    if (p.status === 'Revoked') return 'revoked';
    if (p.status === 'Stopped') return 'stopped';
    if (p.expired) return 'expired';
    if (p.status === 'Active') return 'live';
    return 'awaiting';
  }

  function counts(postings) {
    const rows = Array.isArray(postings) ? postings : [];
    const out = { total: rows.length, live: 0, awaiting: 0, stopped: 0, expired: 0, revoked: 0 };
    rows.forEach((p) => { out[stateOf(p)] += 1; });
    return out;
  }

  /**
   * The postings that can still close on somebody: everything except the stopped and the revoked.
   *
   * @param {Array} postings
   * @returns {Array}
   */
  function openPostings(postings) {
    return (Array.isArray(postings) ? postings : []).filter((p) => OPEN.includes(stateOf(p)));
  }

  /* How a state is said when it is the subject of a sentence. */
  const IS = {
    live: 'live',
    awaiting: 'awaiting review',
    stopped: 'stopped',
    expired: 'past its deadline',
    revoked: 'revoked by the platform',
  };

  /* How a state is said inside a list, where it is a count: "1 live", "2 awaiting review". */
  const COUNTED = {
    live: 'live',
    awaiting: 'awaiting review',
    stopped: 'stopped',
    expired: 'expired',
    revoked: 'revoked',
  };

  /* The label a ring segment carries. */
  const SEGMENT = {
    live: 'Live on the board',
    awaiting: 'Waiting on admin review',
    stopped: 'Stopped by you',
    expired: 'Past its deadline',
    revoked: 'Revoked by an admin',
  };

  function postingWord(n) {
    return n === 1 ? 'posting' : 'postings';
  }

  /**
   * The headline over the fortnight: how many deadlines are in it, and the first one.
   *
   * The card used to print the busiest single day - "1 deadline on 2 Jan 2027" - over a body that
   * listed two postings, with "inside a fortnight 2" underneath. Every number was right and the
   * headline still read as a contradiction: one above a list of two. The figure is the window now,
   * and the day it names is the first one, so the headline and the list are the same set.
   *
   * @param {number} count deadlines inside the window
   * @param {string} firstDay the earliest of them, already formatted by the page
   * @returns {string}
   */
  function closingLabel(count, firstDay) {
    const n = Number(count) || 0;
    if (!n) return 'deadlines in the next fourteen days';
    if (n === 1) return firstDay ? `deadline, on ${firstDay}` : 'deadline';
    return firstDay ? `deadlines, the first on ${firstDay}` : 'deadlines';
  }

  /**
   * The ring's segments: one per state that holds at least one posting, so the parts add up to the
   * centre. A state with nothing in it is left out rather than drawn as a hairline.
   *
   * @param {Array} postings
   * @returns {{label: string, value: number}[]}
   */
  function segments(postings) {
    const c = counts(postings);
    return ORDER.filter((state) => c[state] > 0).map((state) => ({ label: SEGMENT[state], value: c[state] }));
  }

  /**
   * The Recent Activity line about this seat's own postings.
   *
   * @param {Array} rows the postings this seat's company published
   * @returns {string}
   */
  function postingsLine(rows) {
    const c = counts(rows);
    if (!c.total) return 'No posting yet';
    if (c.total === 1) {
      const only = ORDER.find((state) => c[state] === 1);
      return `Your posting is ${IS[only]}`;
    }
    const parts = ORDER.filter((state) => c[state] > 0).map((state) => `${c[state]} ${COUNTED[state]}`);
    const listed = parts.length === 1
      ? parts[0]
      : parts.slice(0, -1).join(', ') + ' and ' + parts[parts.length - 1];
    return `Your ${c.total} ${postingWord(c.total)}: ${listed}`;
  }

  /**
   * Why the applicant queue is empty, when it is empty.
   *
   * @param {Array} rows the postings this seat's company published
   * @returns {string}
   */
  function emptyQueueLine(rows) {
    const c = counts(rows);
    if (c.live > 0) return 'No applications yet.';
    if (!c.total) return 'No applications yet. Nothing is published, so there is nothing to apply to.';
    if (c.total === 1) {
      const only = ORDER.find((state) => c[state] === 1);
      const why = {
        awaiting: 'No applications yet: your posting is awaiting review, so students cannot see it yet.',
        stopped: 'No applications yet: your posting is stopped, so nobody can apply.',
        expired: 'No applications yet: your posting is past its deadline, so nobody can apply.',
        revoked: 'No applications yet: the platform revoked your posting, so nobody can apply.',
        live: 'No applications yet.',
      }[only];
      return why || 'No applications yet.';
    }
    return `No applications yet: none of your ${c.total} postings is live, so there is nothing for a student to apply to.`;
  }

  return {
    STATES: ORDER,
    OPEN_STATES: OPEN,
    stateOf,
    counts,
    openPostings,
    segments,
    postingsLine,
    emptyQueueLine,
    closingLabel,
    postingWord,
  };
});
