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
  // "This course features Coursera Coach! A smarter way to learn ... through the course.", with or
  // without "now", behind an "Updated in May 2025." prefix, and with a comma or a dash in place of the
  // exclamation mark. One pattern, because four shapes of the same sentence are one announcement.
  /(?:Updated in [A-Z][a-z]+ \d{4}\.\s*)?This course (?:now )?features Coursera Coach[!,]?\s*(?:[\u2014\u2013-]\s*)?[^.]*\.\s*/i,
  // THE SAME BLOCK WITHOUT "This course", WHICH IS WHAT THE CHECK ACTUALLY REFUSES. The check looks for
  // "features Coursera Coach!" anywhere and does not care about case; every pattern here began with
  // "This course", so on 24 December a Packt row that carried the block after its course text was left
  // alone by the writer and refused by the check - the fifth run lost to two rules about one thing
  // disagreeing. The exclamation mark is what makes this shape safe to match in any case: a course
  // description that exclaims the platform's feature name is the announcement, not the course.
  /(?<=\s|^)(?:the platform )?features Coursera Coach![^.]*\.\s*/i,
  // The comma and dash forms are matched only with the feed's own capital F: "Features Coursera Coach,
  // Dialogues and Role Plays - a smarter way to learn ... ." A lowercase "the app features Coursera
  // Coach integration" is the provider talking about its course and is left alone.
  /(?<=\s|^)Features Coursera Coach[,-]\s*(?:[\u2014\u2013-]\s*)?[^.]*\.\s*/,
  // The same block with its first sentence already gone: the feed returns 38 courses whose description
  // opens on the announcement's second sentence, which fills the card exactly as the first one did.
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
