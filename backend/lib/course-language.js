'use strict';
/**
 * The language a course is taught in, as far as the row proves it.
 *
 * The catalogue carried 77 rows whose language disagreed with the script of their own title: an
 * Arabic-titled Hsoub Academy course labelled English, a Peking University course labelled English
 * under a Chinese title, a Google Cloud course labelled Japanese whose title ends in 日本語版. The
 * chip is printed on the card and on the detail page, so a wrong one is visible on every visit.
 *
 * The rule, and why it is this shape:
 *   - a title written in another script is proof of the language it is written in. Arabic script,
 *     Han characters, kana, Hangul, Greek and Thai each name exactly one language in this
 *     catalogue, so the title settles it and the label follows the title.
 *   - kana and the 日本語/日语 marker are checked before Han, because a Japanese title is mostly Han
 *     characters with the language named in the title itself ("- 日本語版"), which is how eight
 *     Google Cloud rows were being read as Chinese.
 *   - Cyrillic and Devanagari are scripts, not languages: Russian, Ukrainian and Bulgarian share
 *     one, Hindi and Marathi share the other. The title cannot settle those, so it returns null and
 *     the row keeps whatever the source stated rather than a guess.
 *   - a Latin title settles nothing. "Data Structures and Algorithms (II)" at Tsinghua is taught in
 *     Chinese and its English title is the translation; the source states the language, so the
 *     source's value stands.
 */

/** the language a script names, or null when the script does not name one */
const SCRIPTS = [
  // kana before Han: a Japanese title carries both, and the kana is the proof
  { language: 'Japanese', pattern: /[\u3040-\u30FF\u31F0-\u31FF]/ },
  // the title names its own language in Han characters: "- 日本語版", "日本語"
  { language: 'Japanese', pattern: /日本語|日语|日語/ },
  { language: 'Arabic', pattern: /[\u0600-\u06FF\u0750-\u077F]/ },
  { language: 'Hebrew', pattern: /[\u0590-\u05FF]/ },
  { language: 'Greek', pattern: /[\u0370-\u03FF]/ },
  { language: 'Thai', pattern: /[\u0E00-\u0E7F]/ },
  { language: 'Korean', pattern: /[\uAC00-\uD7AF\u1100-\u11FF]/ },
  { language: 'Chinese', pattern: /[\u4E00-\u9FFF]/ },
  // a script with more than one language behind it: no claim is made
  { language: null, name: 'Cyrillic', pattern: /[\u0400-\u04FF]/ },
  { language: null, name: 'Devanagari', pattern: /[\u0900-\u097F]/ },
];

/** the language the title is written in, or null when the title does not prove one */
function languageFromTitle(title) {
  const value = String(title === null || title === undefined ? '' : title);
  if (!value) return null;
  for (const script of SCRIPTS) {
    if (script.pattern.test(value)) return script.language;
  }
  return null;
}

/** the script the title is written in, which is what settles a label the script contradicts */
function scriptOf(title) {
  const value = String(title === null || title === undefined ? '' : title);
  for (const script of SCRIPTS) {
    if (script.pattern.test(value)) return script.language === null ? script.name : script.language;
  }
  return 'Latin';
}

/** the languages that are written in a script other than Latin, as this catalogue spells them */
const NON_LATIN_LABELS = new Set(['arabic', 'chinese', 'japanese', 'korean', 'russian', 'ukrainian', 'bulgarian', 'hindi', 'marathi', 'hebrew', 'greek', 'thai', 'persian', 'urdu']);

/**
 * The label a course row carries.
 *
 *   - the title's own language when the title proves one;
 *   - nothing at all when the title is written in Cyrillic or Devanagari and the source claimed a
 *     Latin language: the script proves the label wrong, and it cannot say which of Russian,
 *     Ukrainian or Bulgarian (or Hindi, Marathi) it is, so the row carries no claim;
 *   - otherwise exactly what the source published, including "" and null, which the schema keeps
 *     distinct, because a Latin title settles nothing and the source's statement is the only
 *     evidence there is.
 */
function courseLanguage(title, published) {
  const proven = languageFromTitle(title);
  if (proven) return proven;
  if (published === undefined || published === null) return published === undefined ? null : published;
  const script = scriptOf(title);
  const unnamedScript = script === 'Cyrillic' || script === 'Devanagari';
  if (unnamedScript && !NON_LATIN_LABELS.has(String(published).trim().toLowerCase())) return null;
  return published;
}

module.exports = { languageFromTitle, scriptOf, courseLanguage };
