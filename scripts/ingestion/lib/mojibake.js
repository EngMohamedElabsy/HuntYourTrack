'use strict';
/*
 * Text a board has already mis-decoded before it reached us.
 *
 * The AECOM posting 744000167088059 on SmartRecruiters serves, today, a company description that reads
 * "the worldâ€™s most complex challenges": the UTF-8 bytes of the right-hand quote were decoded as
 * Windows-1252 by whoever produced the text, then re-encoded as UTF-8. The response's own header is
 * correct (application/json; charset=utf-8) and the body decodes as valid UTF-8, so nothing on our side
 * is wrong - the damage is upstream, and it will be there every night until it is repaired here.
 *
 * The repair is the one that made it: take the characters back to the bytes Latin-1 would have given
 * them, and decode those bytes as UTF-8. It is only attempted when the text carries a C1 control
 * (U+0080 to U+009F), which no page prints and no author types. That keeps it away from text that
 * merely happens to be Latin-1, such as Portuguese, where a capital A with a tilde is an ordinary letter.
 */
const C1 = /[\u0080-\u009f]/;

/** the same text with the double encoding undone, or the text unchanged when it cannot be proved */
function repairDoubleEncoded(text) {
    const value = String(text === null || text === undefined ? '' : text);
    if (!C1.test(value)) return value;
    let decoded;
    try {
        decoded = Buffer.from(value, 'latin1').toString('utf8');
    } catch (err) {
        return value;
    }
    // a repair that leaves a control, a replacement character, or the same text is not a repair
    if (C1.test(decoded) || decoded.includes('\uFFFD') || decoded === value) return value;
    return decoded;
}

module.exports = { repairDoubleEncoded };
