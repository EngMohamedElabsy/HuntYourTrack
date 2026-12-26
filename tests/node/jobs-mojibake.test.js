'use strict';
/*
 * The AECOM posting 744000167088059 on SmartRecruiters, fetched on 15 December, carries in its own
 * company description: "the worldâ€™s most complex challenges". The response header is
 * application/json; charset=utf-8 and the body decodes as valid UTF-8, so the damage happened before
 * it reached us - the right-hand quote's UTF-8 bytes were decoded as Windows-1252 and re-encoded.
 * Nothing downstream can undo it, and the guard refuses any field a visitor reads that carries a C1
 * control, so it is repaired where the row is written.
 */
const test = require('node:test');
const assert = require('node:assert');
const { repairDoubleEncoded } = require('../../scripts/ingestion/lib/mojibake');
const { makeRow } = require('../../scripts/ingestion/ats-jobs-ingestion');

const C1 = /[\u0080-\u009f]/;
const MOJIBAKE = 'A global infrastructure firm, the world\u00e2\u0080\u0099s most complex challenges';

test('the double-encoded text a board serves is repaired to what it meant', () => {
  assert.ok(C1.test(MOJIBAKE), 'the fixture carries the control characters the guard refuses');
  const fixed = repairDoubleEncoded(MOJIBAKE);
  assert.ok(!C1.test(fixed), 'no control character survives');
  assert.match(fixed, /world\u2019s most complex/);
});

test('text that is merely Latin-1 is left exactly as it is', () => {
  const portuguese = 'INFORMAÇÃO E COMUNICAÇÃO';
  assert.strictEqual(repairDoubleEncoded(portuguese), portuguese);
  const plain = 'no accents here at all';
  assert.strictEqual(repairDoubleEncoded(plain), plain);
});

test('a control character that cannot be repaired is left for the guard to refuse', () => {
  const broken = 'text with a lone \u0080 control that decodes to nothing sensible';
  assert.strictEqual(repairDoubleEncoded(broken), broken);
});

test('the row the collector writes carries the repaired description, not the board bytes', () => {
  const row = makeRow({
    title: 'Senior Engineer',
    company: 'AECOM',
    location: 'Dubai, United Arab Emirates',
    descriptionParts: [MOJIBAKE],
    apply_url: 'https://jobs.smartrecruiters.com/aecom2/744000167088059',
    source: 'smartrecruiters',
  });
  assert.ok(!C1.test(row.description), 'the shipped description carries no control character');
  assert.match(row.description, /world\u2019s most complex challenges/);
});

test('the row the collector writes carries a repaired apply_url, not the board bytes', () => {
  /* 17 December: a SmartRecruiters URL shipped U+0080 and U+0099, which are the middle two bytes of a
   * right single quote (E2 80 99) that the board had already read as Windows-1252. The repair ran on
   * the description and not on the URL, so the counts guard refused the tree as MISDECODED. */
  const broken = `https://jobs.smartrecruiters.com/aecom2/744000167672209?t=${Buffer.from([0xe2, 0x80, 0x99]).toString('latin1')}`;
  assert.ok(C1.test(broken), 'the fixture really carries a control character');
  const row = makeRow({
    title: 'Senior Engineer',
    company: 'AECOM',
    location: 'Dubai, United Arab Emirates',
    descriptionParts: [MOJIBAKE],
    apply_url: broken,
    source: 'smartrecruiters',
  });
  assert.ok(!C1.test(row.apply_url), 'the shipped URL carries no control character');
  assert.match(row.apply_url, /\u2019/);
});

test('a description that mixes damaged runs with text the board decoded correctly is still repaired', () => {
  /* 17 December, the AECOM posting: the description carried "the worldâ€™s" beside text the board had
   * decoded correctly. Decoding the whole string as Latin-1 turned the correct part into invalid bytes,
   * the decoder wrote U+FFFD, the repair gave up, and the two control characters shipped - so the guard
   * kept reporting a posting whose repair had "run". Only the damaged runs are decoded now. */
  const damaged = 'the worldâ' + String.fromCharCode(0x80, 0x99) + 's most complex challenges, and it\u2019s a fine place';
  const out = repairDoubleEncoded(damaged);
  assert.ok(!C1.test(out), 'no control character survives');
  assert.match(out, /world\u2019s most complex challenges/);
  assert.match(out, /it\u2019s a fine place/, 'text that was already correct is untouched');
});

test('text that is genuinely Latin-1 is left alone', () => {
  const portuguese = 'Ação e coração, sem controlo nenhum';
  assert.strictEqual(repairDoubleEncoded(portuguese), portuguese);
});
