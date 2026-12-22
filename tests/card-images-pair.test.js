'use strict';
/**
 * The builder and the packer write the same file, and they only fit one way round.
 *
 *   node --test tests/card-images-pair.test.js
 *
 * scripts/build/card-images.js (nightly step 20) writes the card map as object literals.
 * scripts/build/pack-card-images.js (step 21) rewrites that same file into one row per record.
 * The pair is fine on a fresh clone and broke on the second night: step 20 opened a file step 21
 * had packed, looked for the `var MASKED = ` line it rewrites, and threw, because packing removes
 * that line by design. The night died at step 20 with the whole catalogue behind it.
 *
 * The builder now renders the client module from a template instead of editing whatever is on
 * disk, so it always writes the unpacked shape. These assertions hold the two halves together:
 * the builder must not go back to searching the file it writes, the template must carry every
 * token the builder fills, and the committed module must be one of the two shapes the pair makes.
 */

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const BUILDER = path.join(ROOT, 'scripts', 'build', 'card-images.js');
const TEMPLATE = path.join(ROOT, 'scripts', 'build', 'card-images-client.template.js');
const CLIENT = path.join(ROOT, 'frontend', 'js', 'card-images.js');

const TOKENS = [
    '__CARD_IMAGES_SRC__',
    '__CARD_IMAGES_ART__',
    '__CARD_IMAGES_KIND__',
    '__CARD_IMAGES_MARK__',
    '__CARD_IMAGES_MASKED__',
];

test('the builder renders the client module from the template, not from what is on disk', () => {
    const builder = fs.readFileSync(BUILDER, 'utf8');
    assert.match(builder, /card-images-client\.template\.js/,
        'the builder must render scripts/build/card-images-client.template.js');
    assert.doesNotMatch(builder, /var MASKED line to rewrite/,
        'the builder must not search the file it writes for a line the packer removes');
    assert.doesNotMatch(builder, /var SRC line to rewrite/,
        'the builder must not search the file it writes for a line the packer removes');
});

test('the template carries exactly one token for each of the five maps', () => {
    const template = fs.readFileSync(TEMPLATE, 'utf8');
    for (const token of TOKENS) {
        const seen = template.split(token).length - 1;
        assert.strictEqual(seen, 1, `${token} appears ${seen} time(s) in the template, and must appear once`);
    }
    assert.match(template, /window\.HYT_CARD_IMAGES = \(function \(\) \{/,
        'the template is the client module itself, not a fragment of it');
});

test('the committed client module is a shape one of the two scripts writes', () => {
    const client = fs.readFileSync(CLIENT, 'utf8');
    const built = /^ {2}var SRC = \{$/m.test(client);
    const packed = /^ {2}var ROWS = "/m.test(client);
    assert.ok(built || packed,
        'frontend/js/card-images.js is neither the shape the builder writes nor the shape the packer writes');
    assert.doesNotMatch(client, /__CARD_IMAGES_/,
        'a token from the template reached the shipped module, so it was written without being filled');
});
