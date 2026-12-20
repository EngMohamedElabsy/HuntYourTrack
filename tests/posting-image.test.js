'use strict';
/**
 * A posting's picture is the one its own page publishes, and the record says what kind it is.
 *
 *   node --test tests/posting-image.test.js
 *
 * Measured 2026-12-20 on 163 live posting pages across the seven boards plus 25 internship pages: no
 * page published a poster, almost every page published the employer's own mark as its og:image, and
 * two boards published one image for every employer they list. The rules below are that measurement
 * written down: an image that belongs to another site is not this posting's, a picture the board
 * serves for two employers is the board's, and a mark and a banner are told apart by their pixels
 * rather than by the words in their address.
 */
const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const { choosePostingImage, pickPostingCandidate, boardGenericUrls, isUsableAddress } = require(path.join(ROOT, 'scripts/ingestion/lib/posting-image.js'));

const page = 'https://job-boards.greenhouse.io/tamara/jobs/4951622101';

function record(overrides = {}) {
    return { url: page, finalUrl: page, ogImage: '', images: [], jobPosting: null, ...overrides };
}

test('the employer logo the page publishes is the picture, and it is a mark', () => {
    const og = 'https://s101-recruiting.cdn.greenhouse.io/external_greenhouse_job_boards/logos/400/020/010/original/Tamara_Logos-02.png';
    const chosen = choosePostingImage(record({ ogImage: og }), { sizes: new Map([[og, { width: 300, height: 300, bytes: 40000, type: 'image/png' }]]) });
    assert.equal(chosen.url, og);
    assert.equal(chosen.kind, 'logo');
    assert.match(chosen.rule, /og:image/);
});

test('a wide picture is a banner, and the same file at 300px square is not', () => {
    const url = 'https://s101-recruiting.cdn.greenhouse.io/external_greenhouse_job_boards/logos/400/020/010/original/cover.png';
    const banner = choosePostingImage(record({ ogImage: url }), { sizes: new Map([[url, { width: 1280, height: 720 }]]) });
    assert.equal(banner.kind, 'banner');
    const mark = choosePostingImage(record({ ogImage: url }), { sizes: new Map([[url, { width: 300, height: 300 }]]) });
    assert.equal(mark.kind, 'logo');
});

test('an unmeasured picture is recorded with no kind rather than guessed into a banner', () => {
    const url = 'https://s101-recruiting.cdn.greenhouse.io/external_greenhouse_job_boards/logos/400/020/010/original/x.png';
    const chosen = choosePostingImage(record({ ogImage: url }));
    assert.equal(chosen.url, url);
    assert.equal(chosen.kind, '');
    assert.match(chosen.rule, /could not be measured/);
});

test('an image on another site is not this posting\'s picture', () => {
    const foreign = 'https://ik.imagekit.io/hsv87z7gq/poster.png';
    assert.equal(pickPostingCandidate(record({ ogImage: foreign })), null);
});

test('the page\'s schema.org employer logo is used when it publishes no og:image', () => {
    const logo = 'https://s101-recruiting.cdn.greenhouse.io/external_greenhouse_job_boards/logos/400/020/010/original/logo.png';
    const chosen = choosePostingImage(record({
        jobPosting: { organizationLogo: logo },
        images: []
    }), { sizes: new Map([[logo, { width: 400, height: 400 }]]) });
    assert.equal(chosen.url, logo);
    assert.match(chosen.rule, /hiringOrganization/);
});

test('page furniture is never a picture, whatever its size says', () => {
    assert.equal(isUsableAddress('https://careers.microsoft.com/x/system-icons/fav-icon.png'), false);
    assert.equal(isUsableAddress('https://www.workable.com/assets/facebook-preview.png'), false);
    assert.equal(isUsableAddress('https://example.com/photo.jpg'), true);
});

test('a picture the board publishes for two employers is the board\'s, not either posting\'s', () => {
    const generic = boardGenericUrls([
        { url: 'https://www.workable.com/assets/facebook-preview.png', company: 'Jasara PMC' },
        { url: 'https://www.workable.com/assets/facebook-preview.png', company: 'AHS Properties' },
        { url: 'https://lever-client-logos.s3.amazonaws.com/one.png', company: 'Palantir' },
        { url: 'https://lever-client-logos.s3.amazonaws.com/one.png', company: 'Palantir' }
    ]);
    assert.equal(generic.get('https://www.workable.com/assets/facebook-preview.png'), 2);
    assert.equal(generic.has('https://lever-client-logos.s3.amazonaws.com/one.png'), false);
});
