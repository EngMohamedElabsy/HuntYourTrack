'use strict';
/*
 * What a subject test can and cannot do, pinned so the argument survives the next reader.
 *
 * The two descriptions in the first two tests are the real cases: the Indonesian slot-betting text
 * that shipped on course-universidad-mayor-a89161 on 13 December, and the English "earn 500 dollars
 * a day" copy the 43-word list lets through today.
 *
 * The third test is the reason none of these signals is wired as a refusal. The description that
 * belongs on that same row, in Spanish, from the page as it answers now, fires the same overlap
 * signal the spam fires: it shares no word with "Diplomado - Postgrados". A rule that refuses the
 * spam on that signal refuses the honest text with it, and a card with no description is a worse
 * outcome than a card with a bad one.
 */
const test = require('node:test');
const assert = require('node:assert');

const { judge, buildVocabulary, distinctive, scriptOf } = require('../../scripts/ci/description-subject');

const MAYOR_ROW = { title: 'Diplomado - Postgrados', provider: 'Universidad Mayor' };

/* The text the poisoned page served, verbatim from database/registry/blanked-descriptions.json. */
const SPAM = 'Temukan SLOT QRIS sebagai link slot viral & RTP live gacor hari ini rekomendasi Aliansi QQPALACE. Main lebih nyaman dengan peluang maxwin tinggi dan transaksi QRIS yang praktis.';

/* What the 43-word list misses: no gambling word in it, and English is always an allowed language. */
const ENGLISH_SCAM = 'Earn 500 dollars a day from home with our proven system. Click the link below to start earning now and receive your first payout today. Call us on whatsapp for details.';

/* The description that belongs on MAYOR_ROW, from the page as it answers today. */
const HONEST_SPANISH = 'Son programas de corta a mediana duración que tiene por objetivo la adquisición de conocimientos, sin la obtención de un grado académico.';

/* A vocabulary of the catalogue's own descriptions, small enough to read: English, Spanish, German
 * and French, with a second Spanish sentence so the words the honest description uses are ones the
 * corpus has seen twice (the module counts a word as known at two descriptions, not one). */
const VOCABULARY = buildVocabulary([
    'Learn the fundamentals of protecting networks, devices, and personal data from cyber threats.',
    'Build foundational digital marketing, analytics, and e-commerce skills directly from Google.',
    'Explore evidence-based medicine, clinical trials, and modern healthcare innovation from Stanford faculty.',
    HONEST_SPANISH,
    'La duración del programa es de cinco meses y su objetivo es la adquisición de conocimientos prácticos, con la obtención de un grado académico.',
    'Este curso forma parte de una secuencia con la que se propone un acercamiento a la Matemática Preuniversitaria.',
    'Dieses Kunststudium orientiert sich an den kulturellen Entwicklungen des 21. Jahrhunderts.',
    'Formation aux principes, méthodes et pratiques de gestion des institutions et services publics.',
]);

test('the spam that shipped is caught by the words it uses and by having none of the row\'s', () => {
    const verdict = judge(SPAM, MAYOR_ROW, VOCABULARY);
    assert.deepStrictEqual(verdict.signals.sort(), ['overlap', 'unknown']);
    assert.strictEqual(verdict.detail.overlap.shared, 0);
    assert.ok(verdict.detail.unknown.ratio < 0.5);
});

test('the English copy the word list misses is caught by the way it sells', () => {
    const verdict = judge(ENGLISH_SCAM, MAYOR_ROW, VOCABULARY);
    assert.ok(verdict.signals.includes('pitch'), JSON.stringify(verdict.detail.pitch));
    assert.ok(verdict.detail.pitch.calls >= 3);
});

test('and the honest description of that same row fires the same overlap signal, which is why it is not a rule', () => {
    const honest = judge(HONEST_SPANISH, MAYOR_ROW, VOCABULARY);
    const spam = judge(SPAM, MAYOR_ROW, VOCABULARY);
    assert.ok(honest.signals.includes('overlap'), 'the honest text shares no word with the title either');
    assert.ok(spam.signals.includes('overlap'));
    /* what separates them is not overlap: it is the vocabulary, and only because Indonesian is
       absent from the catalogue while Spanish is present */
    assert.ok(!honest.signals.includes('unknown'), 'the honest Spanish text is inside the catalogue\'s vocabulary');
    assert.ok(spam.signals.includes('unknown'));
});

test('a description that names its subject does not fire the overlap signal', () => {
    const row = { title: 'Machine Learning Basics', provider: 'Stanford University', skills: ['Python'] };
    const verdict = judge('This course covers machine learning: supervised models, evaluation, and the Python tools practitioners use.', row, VOCABULARY);
    assert.ok(!verdict.signals.includes('overlap'), JSON.stringify(verdict.detail.overlap));
});

test('the same text and the same vocabulary give the same verdict twice', () => {
    const a = judge(SPAM, MAYOR_ROW, VOCABULARY);
    const b = judge(SPAM, MAYOR_ROW, VOCABULARY);
    assert.deepStrictEqual(a, b);
});

test('a description too short to compare is judged by nothing', () => {
    const verdict = judge('Short.', MAYOR_ROW, VOCABULARY);
    assert.deepStrictEqual(verdict.signals, []);
});

test('the script a description is written in is what its vocabulary is measured against', () => {
    assert.strictEqual(scriptOf('This is English'), 'latin');
    assert.strictEqual(scriptOf('这是一个课程'), 'han');
    assert.strictEqual(scriptOf('Этот курс'), 'cyrillic');
    assert.strictEqual(scriptOf('이 과정은'), 'hangul');
    assert.strictEqual(scriptOf('دورة الذكاء'), 'arabic');
    assert.deepStrictEqual(distinctive('Course of Study'), []);
});
