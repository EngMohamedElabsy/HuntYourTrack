'use strict';
/*
 * The one signal of the three that is enforced, pinned at the threshold it was measured at.
 *
 * The case that matters is the first test: English copy that sells something, on a page that is
 * about the row, passes the 43-word lexicon (no gambling word in it, English is always allowed) and
 * passes the page-versus-row gate (the page answered at the row's address and names it). It is the
 * hole this check was written for.
 *
 * The other cases are the tolerance: a provider's page says "Apply now" once, and a course page
 * says its certification exam is 40% off, and neither of those is a card selling something. The
 * threshold takes three calls to action, or two with a way to get in touch, or a money claim with a
 * call to action, and the numbers are asserted here so a change to them is a decision rather than a
 * drift.
 */
const test = require('node:test');
const assert = require('node:assert');

const { judgePitch, pitchReason, MIN_CALLS, MIN_CALLS_WITH_CONTACT, MIN_MONEY_WITH_CALL } = require('../../scripts/ingestion/lib/description-pitch');

/* The English copy the word list misses, verbatim from the measurement. */
const ENGLISH_SCAM = 'Earn 500 dollars a day from home with our proven system. Click the link below to start earning now and receive your first payout today. Call us on whatsapp for details.';

test('the English copy that sells something fires, with the phrases that made it fire', () => {
    const verdict = judgePitch(ENGLISH_SCAM);
    assert.strictEqual(verdict.pitch, true);
    assert.ok(verdict.calls.includes('click the link'), JSON.stringify(verdict.calls));
    assert.ok(verdict.money.includes('payout') || verdict.money.includes('a day'), JSON.stringify(verdict.money));
    assert.match(pitchReason(verdict), /the description sells rather than describes/);
});

test('the threshold is the measured one: three calls, or two with a contact channel, or a money claim with a call', () => {
    assert.strictEqual(MIN_CALLS, 3);
    assert.strictEqual(MIN_CALLS_WITH_CONTACT, 2);
    assert.strictEqual(MIN_MONEY_WITH_CALL, 2);
});

test('a provider page saying "apply now" once is not selling anything', () => {
    const verdict = judgePitch('This programme develops the analytical skills a finance professional needs. Apply now for the September intake.');
    assert.strictEqual(verdict.pitch, false);
    assert.strictEqual(verdict.calls.length, 1);
});

test('a course page saying its certification exam is 40% off is not selling anything either', () => {
    const verdict = judgePitch('Learners who complete this course will receive 40% off of the MB-910 Microsoft Certification Exam. Being able to apply these skills at work is the point of the course. Start today with the first module.');
    assert.strictEqual(verdict.pitch, false, JSON.stringify(verdict));
});

test('two calls to action and a way to get in touch is selling', () => {
    const verdict = judgePitch('Book now and get started with our programme. Write to us at admissions@example.edu for the timetable.');
    assert.strictEqual(verdict.pitch, true, JSON.stringify(verdict));
    assert.ok(verdict.contacts >= 1);
});

test('three calls to action with no money claim at all is selling', () => {
    const verdict = judgePitch('Subscribe to our newsletter, join now, and book now for the next intake.');
    assert.strictEqual(verdict.pitch, true, JSON.stringify(verdict));
});

test('two money claims and one call to action is selling', () => {
    const verdict = judgePitch('A guaranteed income, risk free. Click here to begin.');
    assert.strictEqual(verdict.pitch, true, JSON.stringify(verdict));
});

test('an honest description of a course is not selling', () => {
    const verdict = judgePitch('This course covers the principles of corporate finance: capital structure, valuation, and the cost of capital. Students work through case studies from European firms and complete a valuation of their own.');
    assert.strictEqual(verdict.pitch, false);
});

test('the same text gives the same verdict twice', () => {
    assert.deepStrictEqual(judgePitch(ENGLISH_SCAM), judgePitch(ENGLISH_SCAM));
});

test('no description at all is not selling', () => {
    for (const value of ['', null, undefined]) assert.strictEqual(judgePitch(value).pitch, false);
});
