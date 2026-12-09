/*
 * A company name that came from a board slug.
 *
 * scripts/ingestion/ats-jobs-ingestion.js holds the one table that says what an applicant-tracking
 * board's slug is called: { company: 'Anduril Industries', slug: 'andurilindustries' }. The harvest
 * that built the opportunities document did not have that table, so it capitalised the slug and
 * called it a name: "Andurilindustries", "Jensenhughes", "Veeamsoftware". Sixty-three rows in the
 * document carry a name made that way, and the row reads as fine until someone looks at it.
 *
 * That harvest is not in this repository. The document it left behind is the input the seed reads,
 * so the names have to be corrected in the document and then held there. This module is the hold:
 * given a row, it says what the board table calls that slug, so the check fails the moment a name
 * arrives that is a capitalised slug while the table holds a real name for it. The table is read
 * from the ingestion script rather than copied, so there is one list of companies and not two.
 */
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const { BOARDS } = require(path.join(ROOT, 'scripts', 'ingestion', 'ats-jobs-ingestion.js'));

const BY_SLUG = new Map();
for (const board of BOARDS || []) {
  if (board && board.slug && board.company) BY_SLUG.set(String(board.slug), String(board.company));
}

/** The company the board table names for a slug, or null when the table does not carry that slug. */
function companyForSlug(slug) {
  return BY_SLUG.get(String(slug == null ? '' : slug)) || null;
}

/**
 * The slug an opportunities row was built from: the id shape is opp-<slug>-<job id>, and that slug
 * is the board the posting came from. Anything else is null and is not this check's business.
 */
function slugOfOpportunity(row) {
  const match = /^opp-([a-z0-9]+)-\d+$/.exec(String((row && row.id) || ''));
  return match ? match[1] : null;
}

/**
 * Rows whose name is a capitalised board slug while the board table holds a different name.
 * `slugOf` decides where a row's slug is; `nameKey` is the field a visitor reads as the company.
 */
function boardNameMismatches(rows, options) {
  const opts = options || {};
  const nameKey = opts.nameKey || 'name';
  const slugOf = opts.slugOf || ((row) => (row && row.slug) || null);
  const out = [];
  for (const row of rows || []) {
    if (!row || typeof row !== 'object') continue;
    const slug = slugOf(row);
    if (!slug) continue;
    const expected = companyForSlug(slug);
    if (!expected) continue;
    const actual = row[nameKey];
    if (actual == null || actual === '') continue;
    if (String(actual) === expected) continue;
    out.push({ id: row.id || slug, slug, name: String(actual), expected });
  }
  return out;
}

module.exports = { companyForSlug, slugOfOpportunity, boardNameMismatches, BY_SLUG };
