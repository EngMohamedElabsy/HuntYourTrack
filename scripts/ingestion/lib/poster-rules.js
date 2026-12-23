'use strict';
/**
 * What a posting's picture is allowed to be.
 *
 * His ruling of 23 December, after the Stripe card opened on a screenshot of its own careers page:
 * a poster is the employer's own asset - its logo or wordmark, its brand artwork, its photographs.
 * Three things are not a poster, and the card draws its designed plate instead:
 *
 *   pageRender    a rendering of the posting page: text, layout and all. The card would be showing
 *                 a picture of a page that repeats what the card already says, and the words in it
 *                 are not the posting's title in the card's own type.
 *   titleCard     a board-generated card that sets the posting's own title and company again. The
 *                 card prints those words already; a picture that repeats them is the same fact
 *                 twice, in a second typeface.
 *   clientRoster  a picture that is a list of other companies (a client or partner strip). It is a
 *                 roster, not the employer's face.
 *
 * Everything else stays, including a shared company logo (Cloudflare's wordmark on every one of its
 * postings), a brand banner and a small logo tile: those are the employer saying "this is us".
 *
 * Each verdict carries the evidence that decided it, so a wrong call can be traced to a rule rather
 * than to a guess. A verdict of `unsure` is never a delete: the caller lists it for a person.
 *
 * The pixel rules need pixels, which this module does not decode. A caller that has them passes
 * `looksLikePageRender` / `looksLikeRoster` in; without them the answer is `unsure`, not a refusal.
 */

/* Boards that generate a card per posting out of the posting's own fields. The card's job is to
 * repeat the title and the company, which is exactly what this refuses. */
const GENERATED_CARD_HOSTS = [
    /og-images\.arbeitnow\.com/i,
    /\/og\/?generated/i,
    /\/social-cards?\//i
];

/* Words that say the picture is a set of companies rather than one. */
const ROSTER_WORDS = /\b(clients?|customers?|partners?|portfolio|trusted by|logos? strip|our clients)\b/i;

function words(text) {
    return String(text || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().split(/\s+/).filter(Boolean);
}

function shareOfWords(text, target) {
    const want = words(target).filter((w) => w.length > 2);
    if (!want.length) return 0;
    const have = new Set(words(text));
    return want.filter((w) => have.has(w)).length / want.length;
}

/**
 * The verdict for one posting's picture.
 *
 * row      { thumbnail, imageUrl, image:{kind,page,rule}, title, orgName|company }
 * context  { looksLikePageRender, looksLikeRoster, alt, filename }
 *
 * Returns { role, rule } where role is poster | pageRender | titleCard | clientRoster | unsure.
 */
function posterVerdict(row, context) {
    const src = String((row && (row.thumbnail || row.imageUrl)) || '').trim();
    const ctx = context || {};
    const company = String((row && (row.orgName || row.company)) || '').trim();
    const title = String((row && row.title) || '').trim();
    if (!src) return { role: 'none', rule: 'the row carries no picture; the card draws its plate' };

    if (ctx.looksLikePageRender === true) {
        return { role: 'pageRender', rule: 'the pixels are a rendering of a page: a text column and its layout, not artwork' };
    }
    if (GENERATED_CARD_HOSTS.some((re) => re.test(src))) {
        return { role: 'titleCard', rule: 'the board generates this card from the posting\'s own title and company, which the card already prints' };
    }
    const fileStem = String(ctx.filename || src).split(/[?#]/)[0].split('/').pop() || '';
    const nameText = `${ctx.alt || ''} ${fileStem}`;
    if (title && company && shareOfWords(nameText, title) >= 0.6 && shareOfWords(nameText, company) > 0) {
        return { role: 'titleCard', rule: 'the file\'s own name or alt text carries the posting\'s title and company: a generated card' };
    }
    /* The words are read from the alt text and the file's own name, never from the host: a board
       serves its logos from a path that says "client-logos", which says nothing about what the
       picture shows. */
    if (ctx.looksLikeRoster === true || ROSTER_WORDS.test(`${ctx.alt || ''} ${fileStem}`)) {
        return { role: 'clientRoster', rule: 'the picture names other companies: a client roster, not the employer\'s face' };
    }
    if (ctx.looksLikePageRender === false && ctx.looksLikeRoster === false) {
        return { role: 'poster', rule: 'the employer\'s own asset: a mark, a banner or a photograph' };
    }
    /* No pixels were examined. That is not a refusal: a person looks at it. */
    return { role: 'unsure', rule: 'no pixel evidence: needs a look before it is refused' };
}

/** Whether this verdict means the card should draw its plate instead. */
function isRefused(verdict) {
    return !!verdict && ['pageRender', 'titleCard', 'clientRoster'].indexOf(verdict.role) !== -1;
}

module.exports = { posterVerdict, isRefused, GENERATED_CARD_HOSTS, ROSTER_WORDS };
