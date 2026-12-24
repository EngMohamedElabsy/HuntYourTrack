'use strict';

/*
 * Coursera puts an announcement block at the front of some course descriptions:
 *
 *   "This course features Coursera Coach! A smarter way to learn with interactive, real-time
 *    conversations that help you test your knowledge, challenge assumptions, and deepen your
 *    understanding as you progress through the course."
 *
 * sometimes behind an "Updated in May 2025." prefix, and sometimes with "now" before "features".
 * It is platform marketing, not course content, and it is long enough to fill the 130 characters
 * the course card prints, so a card that carries it shows the announcement and nothing about the
 * course. The block ends at its first full stop, which is what makes it safe to remove.
 *
 * Removing it here, where the description is written, is what stops it coming back: cleaning the
 * shipped rows alone would be undone by the next run.
 */
/* THE BLOCK IS STRIPPED WHEREVER IT SITS, NOT ONLY AT THE FRONT. The first version of these patterns
 * was anchored to the start of the description, which was right for the rows it was written for and
 * wrong for the rows that arrived later: the feed appends the same announcement after the course text
 * on some providers, and on 24 December six Packt rows carried it past the opening, so the writer left
 * them alone while the check (which looks anywhere) failed the run at the last gate before the commit.
 * A stripper that removes the block from one position and the check that refuses it in every position
 * are two rules about one thing, and they disagreed for four runs. */
const ANNOUNCEMENT_PATTERNS = [
  // "This course features Coursera Coach! A smarter way to learn ... through the course."
  /(?:Updated in [A-Z][a-z]+ \d{4}\.\s*)?This course (?:now )?features Coursera Coach![^.]*\.\s*/i,
  // "This course now features Coursera Coach \u2014 your interactive learning companion that ... you progress."
  /(?:Updated in [A-Z][a-z]+ \d{4}\.\s*)?This course (?:now )?features Coursera Coach\s*[\u2014\u2013-][^.]*\.\s*/i,
  // The same block with its "This course features Coursera Coach!" sentence already gone: the feed
  // returns 38 courses whose description opens on the announcement's second sentence, which fills
  // the card exactly as the first one did.
  /A smarter way to learn with interactive, real-time conversations[^.]*\.\s*/i,
];

function stripPlatformAnnouncements(value) {
  let text = String(value || '');
  for (let pass = 0; pass < 3; pass += 1) {
    let next = text;
    for (const pattern of ANNOUNCEMENT_PATTERNS) next = next.replace(pattern, '');
    if (next === text) break;
    text = next;
  }
  return text.replace(/\s+/g, ' ').trim();
}

function hasPlatformAnnouncement(value) {
  const text = String(value || '').trim();
  return ANNOUNCEMENT_PATTERNS.some((pattern) => pattern.test(text));
}
module.exports = { ANNOUNCEMENT_PATTERNS, stripPlatformAnnouncements, hasPlatformAnnouncement };
