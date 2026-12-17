'use strict';
/**
 * A description that sells something is not a description of a course.
 *
 * WHY THIS EXISTS. The defence against text that is not about its subject is the 43-word lexicon in
 * scripts/ci/no-foreign-text.js and the page-versus-row gate in scripts/ingestion/lib/page-identity.js.
 * Between them there is a hole: an English description that sells something, on a page that is
 * about the row, passes both. "Earn 500 dollars a day from home. Click the link below to start
 * earning now" is not foreign and contains no word the lexicon knows.
 *
 * WHAT IT IS NOT. It is not a subject test. scripts/ci/description-subject.js measured three
 * signals for that, and this is the only one of the three that costs nothing:
 *
 *   overlap   a description sharing no word with its row. 1,008 of 7,226 shipped descriptions
 *             (14.0%) and 275 of 1,848 page-read ones (14.9%); read by hand, 20 of 20 were about
 *             their subject. The honest Spanish description of the row that started this
 *             (course-universidad-mayor-a89161) fires it too, because it shares no word with
 *             "Diplomado - Postgrados" either. Not enforced, and never will be on this evidence.
 *   unknown   half a description's words absent from the catalogue's own descriptions. 225 (3.1%)
 *             and 130 (7.0%); read by hand, 18 of 20 were about their subject in a language the
 *             catalogue under-covers. Not enforced.
 *   pitch     this one. 0 refusals in 9,074 descriptions across both corpora, and it catches the
 *             English control above.
 *
 * WHY ONLY THIS ONE RUNS, AND WHERE. A card with a bad description is a bug; a card with no
 * description is a hole. A signal that would blank fourteen per cent of the catalogue to catch a
 * class the page gate already covers is not worth the hole, so only the signal whose cost measured
 * at zero is enforced. It is enforced in scripts/enrichment/build-course-enrichment.js, beside the
 * identity refusal, because that is where a fact is decided: a page that is not about the row and a
 * page that is selling something are both pages whose facts do not reach a card.
 *
 * THE THRESHOLD IS THE MEASURED ONE, and the numbers are in the test so a change is deliberate. One
 * call to action is a legitimate thing for a provider's page to say ("Apply now", "Enroll today"),
 * so it takes three of them, or two with a way to get in touch, or a money claim with a call to
 * action. Anything looser fires on honest pages; anything tighter misses the control.
 */

/* What a page sells with. Every phrase here is one a course description can legitimately use once,
 * which is why the count matters and a single hit never fires. */
const CALLS_TO_ACTION = [
    'click here', 'click the link', 'click below', 'buy now', 'order now', 'shop now', 'sign up',
    'subscribe', 'apply now', 'call now', 'call us', 'contact us', 'whatsapp', 'telegram', 'dm us',
    'join now', 'book now', 'get started', 'limited time', 'act now', "don't miss", 'dont miss',
    'visit our', 'reach us', 'message us', 'start earning', 'start today'
];

/* A claim about money a course does not make about itself. "50% off the certification exam" is a
 * real sentence on a real course page, which is why one is never enough. */
const MONEY_CLAIMS = [
    'guaranteed', 'risk free', 'risk-free', 'no experience needed', 'no experience required',
    '% off', '100% free', 'earn money', 'make money', 'extra income', 'passive income',
    'per day', 'a day', 'investment plan', 'click to earn', 'payout', 'profit'
];

/* A way to transact that is not the provider's course page: an address, a phone number, a link. */
const CONTACT_CHANNELS = [
    /\b[\w.+-]+@[\w-]+\.[\w.]{2,}\b/i,
    /\bhttps?:\/\//i,
    /\bwww\.[\w-]+/i,
    /(?:^|[^\d])\+?\d[\d\s().-]{7,}\d/
];

const MIN_CALLS = 3;
const MIN_CALLS_WITH_CONTACT = 2;
const MIN_MONEY_WITH_CALL = 2;

/**
 * Does this description sell something?
 *
 * @param {string} description
 * @returns {{pitch: boolean, calls: string[], money: string[], contacts: number}}
 */
function judgePitch(description) {
    const text = String(description === null || description === undefined ? '' : description);
    const lower = text.toLowerCase();
    const calls = CALLS_TO_ACTION.filter((phrase) => lower.includes(phrase));
    const money = MONEY_CLAIMS.filter((phrase) => lower.includes(phrase));
    const contacts = CONTACT_CHANNELS.filter((pattern) => pattern.test(text)).length;
    const pitch = calls.length >= MIN_CALLS
        || (calls.length >= MIN_CALLS_WITH_CONTACT && contacts >= 1)
        || (money.length >= MIN_MONEY_WITH_CALL && calls.length >= 1);
    return { pitch, calls, money, contacts };
}

/** The sentence a refusal carries, so a person reading the run can see why. */
function pitchReason(verdict) {
    const parts = [];
    if (verdict.calls.length) parts.push(`${verdict.calls.length} call(s) to action (${verdict.calls.slice(0, 4).join(', ')})`);
    if (verdict.money.length) parts.push(`${verdict.money.length} money claim(s) (${verdict.money.slice(0, 4).join(', ')})`);
    if (verdict.contacts) parts.push(`${verdict.contacts} contact channel(s)`);
    return `the description sells rather than describes: ${parts.join(', ')}`;
}

module.exports = {
    judgePitch,
    pitchReason,
    CALLS_TO_ACTION,
    MONEY_CLAIMS,
    CONTACT_CHANNELS,
    MIN_CALLS,
    MIN_CALLS_WITH_CONTACT,
    MIN_MONEY_WITH_CALL
};
