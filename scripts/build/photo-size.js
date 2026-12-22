'use strict';
/*
 * One rule for the photograph on a card, in one place: the size it is asked for.
 *
 * A catalogue row publishes its picture through Coursera's own image proxy, and with no query on
 * the URL the proxy answers with the source file untouched - measured on 22 December 2026, one
 * card's photograph was 659 KB and another 1.9 MB, drawn at 340x190. The same proxy takes
 * `auto=format,compress&w=<pixels>`, so the same photograph comes back at about 58 KB for that
 * 659 KB example, and the picture is unchanged.
 *
 * The export calls this on every file it writes, so frontend/data is sized whatever the database
 * holds and nobody has to remember to run anything. scripts/build/size-card-photos.js calls the
 * same function to repair a committed tree and to gate the nightly.
 *
 * The match requires the URL to end the JSON string: a URL that already carries a query is left
 * alone, which is what makes the rewrite idempotent and stops a second query being appended.
 */
const PROXY = /https:\/\/d3njjcbhbojbot\.cloudfront\.net\/api\/utilities\/v1\/imageproxy\/[^"\\?\s]+(?=")/g;

/* 900 px: the card draws 340 px, and 900 covers that at better than 2x and stays readable if a page
   draws the same record larger. */
const CARD_WIDTH = 900;

function sizeUrl(url) {
    return url + '?auto=format%2Ccompress&w=' + CARD_WIDTH;
}

function sizeText(text) {
    return String(text).replace(PROXY, sizeUrl);
}

module.exports = { sizeUrl, sizeText, CARD_WIDTH, PROXY };
