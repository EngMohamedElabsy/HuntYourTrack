'use strict';
/*
 * The guard has to fail on the row that shipped and pass on the rows that only look foreign.
 * The first test is the real one: course-universidad-mayor-a89161, whose description is
 * Indonesian slot-betting copy taken from the university's own page. The rest are the rows a
 * naive language check would have destroyed: the Arabic catalogue, a Chinese course, a Spanish
 * course whose language field is wrong, and a Russian job for a Ukrainian employer.
 */
const test = require('node:test');
const assert = require('node:assert');
const { judge } = require('../../scripts/ci/no-foreign-text');

test('the row that shipped fails, on the spam gate', () => {
    const verdict = judge({
        title: 'Diplomado - Postgrados',
        text: 'Temukan SLOT QRIS sebagai link slot viral & RTP live gacor hari ini rekomendasi Aliansi QQPALACE. Main lebih nyaman dengan peluang maxwin tinggi dan transaksi QRIS yang praktis.',
        declared: 'English',
        country: 'Chile',
    });
    assert.strictEqual(verdict.verdict, 'fail');
    assert.strictEqual(verdict.rule, 'spam');
});

test('an Arabic row is not foreign, it is a row about itself', () => {
    const verdict = judge({
        title: 'تدريب Embedded system للأطفال',
        text: 'يهدف هذا التدريب إلى تعريف الأطفال بمفاهيم الأنظمة المدمجة من خلال مشاريع عملية بسيطة وممتعة، ويغطي أساسيات البرمجة والالكترونيات.',
        declared: 'Arabic',
        country: 'Egypt',
    });
    assert.strictEqual(verdict.verdict, 'pass');
});

test('a Chinese course with a Chinese description passes', () => {
    const verdict = judge({
        title: '人工智能导论',
        text: '本课程介绍人工智能的基本概念与应用方法，适合初学者学习，内容包括搜索、推理、机器学习与神经网络。',
        declared: 'Chinese',
        country: 'China',
    });
    assert.strictEqual(verdict.verdict, 'pass');
});

test('a Spanish course mislabelled English passes: the row agrees with itself', () => {
    const verdict = judge({
        title: 'Máster en Dirección y Gestión de Proyectos',
        text: 'Este máster forma a los estudiantes en la dirección y gestión de proyectos con un enfoque práctico, con casos reales y profesores del sector.',
        declared: 'English',
        country: 'Spain',
    });
    assert.strictEqual(verdict.verdict, 'pass');
});

test('a Russian job for a Ukrainian employer passes', () => {
    const verdict = judge({
        title: 'Business Analyst WMS',
        text: 'Ajax Systems — международная технологическая компания и крупнейший производитель систем безопасности в Европе. Мы ищем аналитика для работы над складской системой.',
        declared: '',
        country: 'Ukraine',
    });
    assert.strictEqual(verdict.verdict, 'pass');
});

test('English text on an Arabic-titled row fails on the language gate', () => {
    const verdict = judge({
        title: 'تعلم البرمجة من الصفر مع هذا الكورس المجاني باللغة العربية للمبتدئين',
        text: 'Learn programming from scratch with this free course, covering variables, loops and functions with exercises for beginners.',
        declared: 'Arabic',
        country: 'Egypt',
    });
    assert.strictEqual(verdict.verdict, 'fail');
    assert.strictEqual(verdict.rule, 'language');
});

test('a short title falls back to the row\'s own languages and holds, never ships silently', () => {
    const verdict = judge({
        title: 'Program',
        text: 'Program studi ini membahas teknik penerbangan, mulai dari aerodinamika sampai perawatan pesawat, dengan praktik di hanggar kampus.',
        declared: 'Indonesian',
        country: 'Indonesia',
    });
    assert.notStrictEqual(verdict.verdict, 'fail');
});
