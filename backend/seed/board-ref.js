'use strict';
/**
 * A connector's board_ref is what a check puts in a URL, so it is the slug the feed answers on,
 * never the employer's display name.
 *
 * The registry stored the label instead, and the difference is not cosmetic: measured live, every
 * Lever board answers 200 at its slug and 404 at its label - palantir 305 postings, tsmg 4514,
 * weloglobal 459, certik 28 - while "Palantir", "TSMG" and "Welo Global" are 404 at
 * api.lever.co/v0/postings/. All 57 employer boards in the ingest list spell the two differently,
 * so every board row was wrong, not the twelve Lever rows a check happened to reach first.
 *
 * Both spellings are still needed, for different jobs: the slug addresses the feed, the label is
 * what a person reads on the page. So the row keeps the slug in board_ref and the label in
 * employer_name, and this module is the one place that turns one into the other.
 *
 * A name that matches no board resolves to null rather than to itself. A display name in board_ref
 * is a URL that cannot work, and a null says "no board known" instead of pretending.
 */
const normalise = (name) => String(name || '').toLowerCase().replace(/[^a-z0-9]/g, '');

/** indexes the ingest's board list by both spellings, keyed per ATS system */
function buildBoardIndex(boards) {
  const index = { byLabel: new Map(), bySlug: new Map() };
  for (const board of boards || []) {
    if (!board || !board.source || !board.slug) continue;
    index.bySlug.set(`${board.source}|${normalise(board.slug)}`, board.slug);
    if (board.company) index.byLabel.set(`${board.source}|${normalise(board.company)}`, board.slug);
  }
  return index;
}

/** the slug for a board, from either the display name or the slug itself; null when unknown */
function slugForBoard(index, source, ref) {
  if (!index || !source || !ref) return null;
  const key = `${source}|${normalise(ref)}`;
  return index.byLabel.get(key) || index.bySlug.get(key) || null;
}

/** a slug has no whitespace: "Welo Global" is a label, "weloglobal" is a ref */
function isSlugShaped(ref) {
  return typeof ref === 'string' && ref.length > 0 && !/\s/.test(ref);
}

module.exports = { buildBoardIndex, slugForBoard, isSlugShaped, normalise };
