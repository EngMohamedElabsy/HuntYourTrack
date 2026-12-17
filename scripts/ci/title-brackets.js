'use strict';
/*
 * A course title that ends with a bracket it never closes is the signature of a tail that was
 * removed. Four such titles predate this repository and are corrected in
 * database/registry/course-corrections.json, and verify-data-counts.js refuses to ship a new one.
 *
 * The alphabet is the whole point. Counting only ASCII brackets reported a complete Coursera title
 * as cut on 17 December: the title opens with an ASCII "(" and closes with a full-width ")", so an
 * ASCII-only count saw one opening bracket and no closing one and called a provider's own title
 * truncated. A guard has to read the characters the data actually uses, or it reports the data as
 * wrong - the same shape as a count that does not cover the rows it is counting.
 *
 * The characters are named by code point rather than written into a regex, because a regex built
 * from look-alike glyphs is how this went wrong in the first place: ASCII "(" and full-width "("
 * are different characters that a reader cannot tell apart.
 */
const OPEN_BRACKETS = new Set([
  0x28,   /* ( */
  0x5b,   /* [ */
  0x7b,   /* { */
  0xff08, /* full-width round open */
  0xff3b, /* full-width square open */
  0xff5b, /* full-width curly open */
  0x3010, /* lenticular open */
]);

const CLOSE_BRACKETS = new Set([
  0x29,   /* ) */
  0x5d,   /* ] */
  0x7d,   /* } */
  0xff09, /* full-width round close */
  0xff3d, /* full-width square close */
  0xff5d, /* full-width curly close */
  0x3011, /* lenticular close */
]);

/** true when a title carries more opening brackets than closing ones, in any of their widths. */
function isUnclosedTitle(title) {
  let opens = 0;
  let closes = 0;
  for (const character of String(title == null ? '' : title)) {
    const code = character.codePointAt(0);
    if (OPEN_BRACKETS.has(code)) opens += 1;
    else if (CLOSE_BRACKETS.has(code)) closes += 1;
  }
  return opens > closes;
}

module.exports = { isUnclosedTitle };
