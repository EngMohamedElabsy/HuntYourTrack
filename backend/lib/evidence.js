'use strict';
/**
 * Whether the record behind an achievement or a completion carries evidence, and of what kind.
 *
 * There were two answers to one word. The achievements page decided "checked at the issuer" in the
 * browser by matching the evidence URL against five issuers' URL shapes
 * (frontend/js/achievements.js, ISSUERS), while GET /badges decided it in SQL with
 * `evidence_type <> 'none' AND (evidence_url <> '' OR file_name IS NOT NULL)`. Two rules for one
 * word is how the same account reads two numbers on two pages, so the rule moves here, where both
 * the row payload and the badge read it.
 *
 * Nothing about the meaning changes tonight. The two questions the pages ask are different, and
 * both are answered, each named for what it is:
 *
 *   present        the record holds evidence at all - a link or a kept file. This is the rule
 *                  GET /badges counts, and it stays the rule it was.
 *   issuer_checked the URL is one of the issuers' own certificate pages, so a reader can open it
 *                  and check the claim without trusting the student. This is the browser's rule,
 *                  moved to the server unchanged: the same five issuers, the same patterns.
 *
 * A caller that wants to stop inferring reads `issuer_checked`; a caller that wants the badge's
 * number reads `present`. Neither is invented here: the URL patterns are copied from the page's
 * list as they stood, and the evidence rule is the one the badge already applied.
 */

/* The issuers whose certificate pages can be recognised from the URL alone. `page` is what the card
   calls the address in its sentence, so the sentence stays true if the list grows. */
const ISSUERS = [
  {
    name: 'Coursera',
    test: /^https:\/\/(www\.)?coursera\.org\/(verify|account\/accomplishments)\/[A-Za-z0-9_-]+/i,
    page: 'a Coursera verification page',
  },
  {
    name: 'edX',
    test: /^https:\/\/courses\.edx\.org\/certificates\/[A-Za-z0-9_-]+/i,
    page: 'an edX certificate page',
  },
  {
    name: 'CS50',
    test: /^https:\/\/cs50\.harvard\.edu\/certificates\/[A-Za-z0-9_-]+/i,
    page: 'a CS50 certificate page',
  },
  {
    name: 'Credly',
    test: /^https:\/\/(www\.)?credly\.com\/badges\/[A-Za-z0-9-]+/i,
    page: 'a Credly badge page',
  },
  {
    name: 'freeCodeCamp',
    test: /^https:\/\/(www\.)?freecodecamp\.org\/certification\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_-]+/i,
    page: 'a freeCodeCamp certification page',
  },
];

/** The issuer whose certificate page this URL is, or null. */
function issuerOf(url) {
  const text = String(url || '').trim();
  if (!text) return null;
  for (const issuer of ISSUERS) {
    if (issuer.test.test(text)) return { name: issuer.name, page: issuer.page };
  }
  return null;
}

/**
 * The evidence block a row carries, computed once here so a page reads it instead of guessing.
 *
 *   kind           'link' (a URL is stored), 'file' (a certificate file is kept), 'both', or 'none'
 *   present        the record holds evidence - the rule GET /badges counts
 *   issuer_checked the link is an issuer's own certificate page
 *   issuer         that issuer's name, or null
 *   issuer_page    what the card calls that address, or null
 */
function evidenceOf({ evidenceType, evidenceUrl, fileName } = {}) {
  const type = String(evidenceType || 'none').trim().toLowerCase();
  const url = String(evidenceUrl || '').trim();
  const file = String(fileName || '').trim();
  const hasLink = type !== 'none' && url.length > 0;
  const hasFile = file.length > 0;
  const issuer = hasLink ? issuerOf(url) : null;
  const kind = hasLink && hasFile ? 'both' : hasLink ? 'link' : hasFile ? 'file' : 'none';
  return {
    kind,
    present: hasLink || hasFile,
    issuer_checked: Boolean(issuer),
    issuer: issuer ? issuer.name : null,
    issuer_page: issuer ? issuer.page : null,
  };
}

module.exports = { ISSUERS, issuerOf, evidenceOf };
