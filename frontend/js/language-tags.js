/* HuntYourTrack - the language of a record, as a tag a browser and a stylesheet can read.
 *
 * Every page declares one language at the root, and the root is English: the chrome is English. The
 * records are not. Of 35,000 courses, about 3,500 are not English and about 840 are Chinese, Korean
 * or Japanese, so a card's title is very often in a language the document never mentions. A browser
 * with no lang on that title has no reason to choose the right face, and for CJK it cannot: Chinese,
 * Japanese and Korean share codepoints, so the same character differs between them and the font stack
 * decides by order alone - which is why a Chinese title drew in Korean shapes.
 *
 * So a record's own label becomes a tag here, in one table, and two things read it: the renderer that
 * writes the card (it sets lang on the text) and the stylesheets (they key their font stacks off
 * :lang()). Neither keeps its own copy: a second table is how the two halves start disagreeing about
 * what "Chinese" means.
 *
 * The labels are the ones the catalogue actually holds - 24 distinct values across the shards, listed
 * here in the order they appear by count - and an unknown label returns '' rather than a guess: a
 * wrong tag is worse than none, because it makes the browser pick a face for the wrong language and
 * it makes a stylesheet confident about it.
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.HYT_LANGUAGE_TAGS = api;
}(typeof window !== 'undefined' ? window : null, function () {
  'use strict';

  /* label (as the catalogue spells it) -> BCP-47 tag.
   * Chinese is zh-Hans rather than zh: the catalogue's rows are simplified, and a bare zh leaves the
   * script to the browser, which is the decision this table exists to make. */
  var TAGS = {
    'english': 'en',
    'spanish': 'es',
    'arabic': 'ar',
    'french': 'fr',
    'portuguese': 'pt',
    'chinese': 'zh-Hans',
    'korean': 'ko',
    'japanese': 'ja',
    'german': 'de',
    'indonesian': 'id',
    'russian': 'ru',
    'italian': 'it',
    'turkish': 'tr',
    'hindi': 'hi',
    'ukrainian': 'uk',
    'hebrew': 'he',
    'catalan': 'ca',
    'swedish': 'sv',
    'polish': 'pl',
    'dutch': 'nl',
    'hungarian': 'hu',
    'thai': 'th',
    'swahili': 'sw'
  };

  /* The tags a stylesheet has to say something about, because a font stack cannot decide between
   * them on its own: the CJK three share codepoints, and Arabic needs its own face first. Kept here
   * so the guard can hold the stylesheets to this list rather than to a list of its own. */
  var NEEDS_A_RULE = ['ja', 'ko', 'zh-Hans', 'ar'];

  function normalise(label) {
    return String(label == null ? '' : label).trim().toLowerCase().replace(/\s+/g, ' ');
  }

  /** The tag for a record's language label, or '' when the label is not one this table knows. */
  function tagFor(label) {
    var key = normalise(label);
    if (!key) return '';
    if (TAGS[key]) return TAGS[key];
    /* A label may carry a qualifier - "Chinese (Simplified)", "Portuguese (Brazil)". Take the part
     * before the bracket, which is the language itself, and only when that resolves. */
    var bare = key.replace(/\s*\(.*$/, '');
    return TAGS[bare] || '';
  }

  /** The label for a tag, for the reverse direction (a stylesheet test, a rendered attribute). */
  function labelFor(tag) {
    var found = '';
    Object.keys(TAGS).forEach(function (label) {
      if (!found && TAGS[label] === tag) found = label;
    });
    return found;
  }

  return {
    TAGS: TAGS,
    NEEDS_A_RULE: NEEDS_A_RULE,
    tagFor: tagFor,
    labelFor: labelFor,
    labels: Object.keys(TAGS),
    tags: Object.keys(TAGS).map(function (k) { return TAGS[k]; })
  };
}));
