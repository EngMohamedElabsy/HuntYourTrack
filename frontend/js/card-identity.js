/* HuntYourTrack · one card, one identity.
 *
 * On 22 December the same employer was drawn twice on every picture-less posting card: the cover
 * strip drew its initials, `catalog-store.js` injected a second set into any cover with no picture,
 * and the tile beside the title drew a third. Fixing one of the three looked like fixing the card,
 * which is how a fault survives two rounds of "fixed". The shape is the top bar's and the floor's:
 * one fact, decided in three files that do not know about each other.
 *
 * So the decision lives here, once, and all three ask it:
 *
 *   1. A card draws exactly one identity mark.
 *   2. The mark is the cover's when the cover is the designed ground (a record with no picture),
 *      and the title's when the cover is a picture. A picture cannot carry a mark as well, and a
 *      designed band with nothing on it is the empty strip he objected to on 20 December.
 *   3. A record with no mark file draws its initials, from the one rule that skips the words that
 *      name nobody - "University of Colorado" is UC, not UO.
 *   4. The employer's name is written in the card's text at most once: the pill prints it where no
 *      mark file carries the word, and a screen-reader span carries it where one does. A card is
 *      never nameless, and it never says the same name twice.
 *
 * `scripts/ci/card-identity.js --check` fails when a fourth place starts drawing an identity, and
 * asserts the rules above. Pages load this before `catalog-store.js` and `jobs.js`.
 *
 * Do not add a second initials function, a second hue, or a second "where does the mark go" test
 * anywhere in the tree: that is the fault this file exists to stop, and it is a guard failure.
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.HYT_CARD_IDENTITY = api;
}(typeof window !== 'undefined' ? window : null, function () {
  'use strict';

  /* The words that name nobody. "University of Colorado" drew UO because "of" was read as a word
     the name is made of; "Universidade de Sao Paulo" drew UD. A name made only of these keeps
     them, because the slot still has to draw letters and they are the only ones it has. */
  var SKIP_WORDS = [
    'of', 'the', 'for', 'and', 'in', 'at', 'a', 'an',
    'de', 'da', 'do', 'del', 'du', 'des', 'la', 'le', 'el', 'van', 'von'
  ];

  /* The two letters a record with no mark file draws. Accents are folded first: "Fundação" is one
     word, not "Funda" and "o". `max` is 2 everywhere a mark sits in a square slot; the roadmap's
     step chip has room for three and asks for it, so it reads the same rule at its own size instead
     of keeping a second one (it drew MIT where the card drew MI for the same provider). */
  function initials(name, opts) {
    var max = Math.max(1, Math.min(3, Number(opts && opts.max) || 2));
    var folded = String(name || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    var words = folded.replace(/[^a-zA-Z0-9\s]/g, ' ').trim().split(/\s+/).filter(Boolean);
    if (!words.length) return 'HYT';
    var named = words.filter(function (word) { return SKIP_WORDS.indexOf(word.toLowerCase()) === -1; });
    var from = named.length ? named : words;
    /* Two letters where the slot is square: a 26px slot clips a third letter, and a clipped mark
       reads as a bug. */
    if (from.length >= 2) return (from[0][0] + from[1][0]).toUpperCase();
    return (from[0] || 'HYT').slice(0, max).toUpperCase();
  }

  /* One hue per name, so two initials tiles side by side are not the same block of colour and the
     same employer is the same colour on every card and every page. */
  function hue(name) {
    var text = String(name || 'HYT');
    var h = 0;
    for (var i = 0; i < text.length; i += 1) h = (h * 31 + text.charCodeAt(i)) % 360;
    return h;
  }

  /* What this record's one identity is, and where it draws.
   *
   * record.name       the employer's (or provider's) name, as the card prints it
   * record.markSrc    the mark file, or '' when there is none
   * record.hasPicture whether the cover is the record's own picture
   * record.kind       'job' (default) or 'course'
   *
   * Returns:
   *   place            'cover' or 'title' - the one place the mark draws
   *   coverPass        whether the shared after-render pass draws the cover's mark, or the card's own
   *                    markup does. A course card's band is dressed by catalog-store.js after render;
   *                    a posting card draws its own band, and a second pass over it is the second mark.
   *   mark             {kind:'file', src} or {kind:'initials', text}
   *   showName         whether the name prints in the card's text
   *   screenReaderName the name a card carries for a screen reader, always
   */
  function identity(record) {
    var src = record || {};
    var name = String(src.name || '').trim();
    var markSrc = String(src.markSrc || '').trim();
    var hasPicture = !!src.hasPicture;
    var kind = String(src.kind || 'job');
    var text = initials(name);
    /* A course card's cover is the plate the provider's mark sits on, and its body prints the
       provider's name under the title on every card. A posting card has the two places this file
       was written for: the band when there is no picture, the title when there is. */
    var place = (kind === 'course' || !hasPicture) ? 'cover' : 'title';
    return {
      name: name,
      kind: kind,
      hasPicture: hasPicture,
      place: place,
      /* The course band is dressed by the after-render pass; the posting band is drawn by the card. */
      coverPass: kind === 'course',
      initials: text,
      hue: hue(name),
      markSrc: markSrc,
      mark: markSrc ? { kind: 'file', src: markSrc } : { kind: 'initials', text: text },
      /* 23 December: every card names the employer in its text. The rule used to be that a mark
         file carried the name, so a posting with a logo printed none - but a logo is a picture,
         and the picture on these cards reads "SU", not "Sutherland". The card offered "+ Follow"
         for an employer it never named to the eye. The mark stays the picture; the name is beside
         it, once, on every card type. */
      showName: true,
      screenReaderName: name
    };
  }

  /* The one question a cover pass may ask before drawing a mark of its own. */
  function drawsOnCover(record) {
    return identity(record).place === 'cover';
  }

  return {
    SKIP_WORDS: SKIP_WORDS,
    initials: initials,
    hue: hue,
    identity: identity,
    drawsOnCover: drawsOnCover
  };
}));
