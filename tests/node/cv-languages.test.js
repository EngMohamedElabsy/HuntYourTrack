'use strict';
/* The CV check reads the languages a reader declares.
 *
 * This is the one piece of the language constraint that guesses about a human's CV, and the rule it
 * has to keep is narrow: only names inside a languages section count, so the word "English" in a
 * sentence about a project declares nothing. These cases are the ways that rule goes wrong in
 * practice - a heading called "Language skills", a two-column layout, a language with no level, the
 * sentence form, a section that runs into the next one, and the Arabic heading.
 */
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');

const CVEngine = require(path.join(__dirname, '..', '../frontend/js/cv-engine.js')).CVEngine;
const extract = CVEngine.match.extractLanguages;

const cases = [
  ['a heading and a comma-separated list with levels', 'Languages\nEnglish (native), Arabic (fluent), Spanish (basic)', ['English', 'Arabic', 'Spanish']],
  ['the inline form on one line', 'Languages: English, Arabic', ['English', 'Arabic']],
  ['a heading called Language skills, two columns', 'Language skills\nEnglish\tArabic\n', ['English', 'Arabic']],
  ['a language with no level at all', 'Languages\nEnglish\nArabic\nFrench', ['English', 'Arabic', 'French']],
  ['a section that runs into the next one', 'Languages\nEnglish\n\nExperience\nArabic teacher', ['English']],
  ['the sentence form, which declares nothing', 'Fluent in English and Arabic, and I teach Arabic at home', []],
  ['no languages section at all', 'Experience\nSoftware engineer\nEducation\nBSc Computer Science', []],
  ['an empty CV', '', []],
  ['the Arabic heading', 'اللغات\nالعربية، الإنجليزية', []],
];

for (const [name, text, want] of cases) {
  test('extractLanguages: ' + name, () => {
    assert.deepStrictEqual(extract(text), want);
  });
}

test('extractLanguages never invents a language it was not shown', () => {
  const out = extract('Languages\nEnglish');
  assert.deepStrictEqual(out, ['English'], 'one declared language stays one');
  assert.ok(out.indexOf('Arabic') < 0, 'the fallback is not the extractor\'s business');
});
