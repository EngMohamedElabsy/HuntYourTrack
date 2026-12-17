'use strict';
/*
 * Text a board has already mis-decoded before it reached us.
 *
 * AECOM's SmartRecruiters postings serve, today, a description that reads "the worldâ€™s most complex
 * challenges": the UTF-8 bytes of the right-hand quote were decoded as Windows-1252 by whoever
 * produced the text, then re-encoded as UTF-8. The response's own header is correct and the body
 * decodes as valid UTF-8, so nothing on our side is wrong - the damage is upstream and it will be
 * there every night until it is repaired here.
 *
 * The repair is per run, not per string. A description that mixes damage with text the board decoded
 * correctly cannot be repaired by decoding the whole thing: the correctly decoded part becomes
 * invalid bytes, the decoder writes U+FFFD, and a repair that gives up on the whole string leaves
 * every control character in place. That is what happened on 17 December - the guard kept finding
 * U+0080 and U+0099 in one posting's text after the repair had "run".
 *
 * So the string is split into runs of characters that can only have come from single-byte decoding
 * (Latin-1 plus the Windows-1252 punctuation), each run is decoded back to bytes and read as UTF-8,
 * and a run is replaced only when that reading is clean. Text outside those runs is untouched.
 */
const RUN = /[\u0080-\u00ff\u0152\u0153\u0160\u0161\u0178\u017d\u017e\u0192\u02c6\u02dc\u2013\u2014\u2018\u2019\u201a\u201b\u201c\u201d\u201e\u2020\u2021\u2022\u2026\u2030\u2039\u203a\u20ac\u2122]+/g;

/* the bytes Windows-1252 puts where Latin-1 has controls, so a run in either reading can be undone */
const CP1252_BYTES = new Map([
  [0x20ac, 0x80], [0x201a, 0x82], [0x0192, 0x83], [0x201e, 0x84], [0x2026, 0x85], [0x2020, 0x86],
  [0x2021, 0x87], [0x02c6, 0x88], [0x2030, 0x89], [0x0160, 0x8a], [0x2039, 0x8b], [0x0152, 0x8c],
  [0x017d, 0x8e], [0x2018, 0x91], [0x2019, 0x92], [0x201c, 0x93], [0x201d, 0x94], [0x2022, 0x95],
  [0x2013, 0x96], [0x2014, 0x97], [0x02dc, 0x98], [0x2122, 0x99], [0x0161, 0x9a], [0x203a, 0x9b],
  [0x0153, 0x9c], [0x017e, 0x9e], [0x0178, 0x9f],
]);

function bytesOf(run) {
  const bytes = [];
  for (const character of run) {
    const code = character.codePointAt(0);
    if (CP1252_BYTES.has(code)) { bytes.push(CP1252_BYTES.get(code)); continue; }
    if (code <= 0xff) { bytes.push(code); continue; }
    return null;
  }
  return Buffer.from(bytes);
}

/** one run decoded back to the text it meant, or the run unchanged when that reading is not clean */
function repairRun(run) {
  const bytes = bytesOf(run);
  if (!bytes) return run;
  const decoded = bytes.toString('utf8');
  if (decoded === run) return run;
  if (decoded.includes('\uFFFD')) return run;
  if (/[\u0080-\u009f]/.test(decoded)) return run;
  return decoded;
}

/** the same text with every double-encoded run undone, or the text unchanged where it cannot be */
function repairDoubleEncoded(text) {
  const value = String(text === null || text === undefined ? '' : text);
  if (!RUN.test(value)) return value;
  RUN.lastIndex = 0;
  return value.replace(RUN, repairRun);
}

module.exports = { repairDoubleEncoded };
