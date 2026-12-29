'use strict';
/*
 * Two labels the catalogue prints on the card, and the guards that keep them honest.
 *
 * The language chip and the provider name are the two places where a value the harvest got slightly
 * wrong is visible on every page. Both were wrong in the shipped catalogue: 40 rows carried a
 * language the script of their own title contradicts, and 43 rows named their provider with a
 * trailing space, which no visitor can see and no exact match can survive.
 *
 * The rule lives in backend/lib/course-language.js so the seed and this guard cannot disagree about
 * it. The guard reads the files the site serves, not the database, because those are what a visitor
 * gets when the API is not in front of them.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const { languageFromTitle, scriptOf, courseLanguage } = require('../../backend/lib/course-language');

const ROOT = require('../paths').ROOT;
const read = (file) => JSON.parse(fs.readFileSync(path.join(ROOT, file), 'utf8'));

/** the language a label names, as the catalogue spells it */
const family = (label) => {
    const v = String(label || '').toLowerCase();
    if (!v) return null;
    if (/arab/.test(v)) return 'Arabic';
    if (/hebrew/.test(v)) return 'Hebrew';
    if (/japan/.test(v)) return 'Japanese';
    if (/korea/.test(v)) return 'Korean';
    if (/chin|mandarin/.test(v)) return 'Chinese';
    if (/russ|ukrain|bulgar/.test(v)) return 'Cyrillic';
    if (/hindi|marathi/.test(v)) return 'Devanagari';
    if (/thai/.test(v)) return 'Thai';
    if (/greek/.test(v)) return 'Greek';
    return 'Latin';
};

/* Greek doubles as notation: eight Kennesaw State University "6 σ Black Belt" courses were read as
 * Greek because one sigma is a Greek character, while their titles are English. Greek is the title's
 * script only when it is a share of the title's letters; every other script in the list is a writing
 * system and one character is enough. */
test('a single Greek letter in a Latin title is notation, not a Greek title', () => {
    assert.equal(languageFromTitle('The Analyze Phase for the 6 σ Black Belt'), null);
    assert.equal(scriptOf('The Analyze Phase for the 6 σ Black Belt'), 'Latin');
    assert.equal(courseLanguage('DFSS for the 6 σ Black Belt', 'English'), 'English');
    // a title actually written in Greek still settles it
    assert.equal(languageFromTitle('Εισαγωγή στην Πληροφορική'), 'Greek');
    assert.equal(scriptOf('Εισαγωγή στην Πληροφορική'), 'Greek');
});

test('the language a title proves is the language of its script', () => {
    assert.equal(languageFromTitle('المحاسبة عن حقوق المساهمين'), 'Arabic');
    assert.equal(languageFromTitle('دورة إدارة تطوير المنتجات'), 'Arabic');
    assert.equal(languageFromTitle('面向对象技术高级课程'), 'Chinese');
    assert.equal(languageFromTitle('충남RISE 수소전환 아카데미'), 'Korean');
    assert.equal(languageFromTitle('教育・研究'), 'Japanese');
    // the eight Google Cloud rows: a Japanese title is mostly Han with the language named in it
    assert.equal(languageFromTitle('Work with Gemini Models in BigQuery - 日本語版'), 'Japanese');
    assert.equal(languageFromTitle('Google Drive 日本語版'), 'Japanese');
    // a script with more than one language behind it names none
    assert.equal(languageFromTitle('Искусственный Интеллект (ИИ) для всех'), null);
    assert.equal(languageFromTitle('Data Structures and Algorithms (II)'), null);
    assert.equal(languageFromTitle(''), null);
    assert.equal(languageFromTitle(null), null);
});

test('a label follows the title when the title proves it, and the source otherwise', () => {
    // the title wins over a source label the script contradicts
    assert.equal(courseLanguage('محاسبة المخزون', 'English'), 'Arabic');
    assert.equal(courseLanguage('Ignorance! | 无知！', 'English'), 'Chinese');
    // Cyrillic proves the label wrong and cannot name the language, so the row claims nothing
    assert.equal(courseLanguage('Алгоритмы, часть I', 'English'), null);
    assert.equal(courseLanguage('Алгоритмы, часть I', 'Russian'), 'Russian');
    // a Latin title settles nothing: the source's own statement stands, including "nothing"
    assert.equal(courseLanguage('Data Structures and Algorithms (II)', 'Chinese'), 'Chinese');
    assert.equal(courseLanguage('Free Discussion', 'Arabic'), 'Arabic');
    assert.equal(courseLanguage('Café Society', 'English'), 'English');
    assert.equal(courseLanguage('Café Society', ''), '');
    assert.equal(courseLanguage('Café Society', null), null);
});

test('no catalogue row names its provider with a stray space', () => {
    const catalogue = read('frontend/data/courses-catalog.json');
    const padded = catalogue.filter((c) => String(c.provider || '') !== String(c.provider || '').trim());
    assert.deepStrictEqual(
        padded.slice(0, 5).map((c) => `${c.id}:[${c.provider}]`),
        [],
        `${padded.length} of ${catalogue.length} rows name a provider with leading or trailing whitespace`
    );
});

test('no catalogue row carries a language its own title contradicts', () => {
    const catalogue = read('frontend/data/courses-catalog.json');
    const broken = catalogue.filter((c) => {
        const script = scriptOf(c.title);
        const label = family(c.language);
        if (script === 'Latin' || !label) return false;
        if (script === 'Cyrillic' || script === 'Devanagari') return label === 'Latin';
        return script !== label;
    });
    assert.deepStrictEqual(
        broken.slice(0, 5).map((c) => `${c.id}:${c.language}:${String(c.title).slice(0, 40)}`),
        [],
        `${broken.length} of ${catalogue.length} rows print a language their title contradicts`
    );
});
