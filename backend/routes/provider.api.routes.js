'use strict';
/**
 * A provider's own page: the account's own provider row, its numbers, and its own courses.
 *
 * A provider account is provisioned - an administrator sets accounts.provider_slug when the seat
 * is made - and it reads what lib/provider-scope.js allows and nothing else: the provider bound to
 * the account, and the courses that belong to that provider. The binding comes from the session
 * row, never from the address or from a ?provider= the request carries, so a hand-written request
 * naming another provider gets the same 403 the page would get.
 *
 * Read-only on purpose. This is the seat that lets a provider see what the catalogue holds of
 * theirs; there is no management verb here.
 */
const express = require('express');
const { queryAll, one } = require('../db/mysql');
const { asyncHandler, pagination, paged, ApiError } = require('../lib/http');
const { courseOut, providerOut } = require('../lib/shapes');
const { requireAuth } = require('../middleware/auth');
const providerScope = require('../lib/provider-scope');

const router = express.Router();

/* The provider row the account is bound to. A binding that points at a slug no page answers is
   reported as that, rather than drawn as an empty page as if the provider had no courses. */
async function boundProvider(slug) {
  const row = await one('SELECT * FROM providers WHERE slug = ?', [slug]);
  if (!row) {
    throw new ApiError(404, `This account is bound to "${slug}", and no provider in the directory has that slug.`);
  }
  return row;
}

router.get('/provider/me', requireAuth, asyncHandler(async (req, res) => {
  const own = providerScope.scopeFor(req.user, null);
  const provider = await boundProvider(own);
  const counts = await one(
    `SELECT COUNT(*) AS courses,
            SUM(CASE WHEN is_free = 1 THEN 1 ELSE 0 END) AS freeCourses
       FROM courses
      WHERE provider_id = ? AND visibility = 'visible'`,
    [provider.id]
  );
  const internships = await one('SELECT COUNT(*) AS total FROM internships WHERE provider_id = ?', [provider.id]);
  res.json({
    success: true,
    account: { name: req.user.full_name, email: req.user.email, providerSlug: own },
    provider: providerOut(provider),
    // what the catalogue holds of theirs, not what it holds in total
    stats: {
      courses: Number((counts.catalogueCourses != null ? counts.catalogueCourses : counts.courses) || 0),
      freeCourses: Number(counts.freeCourses || 0),
      internships: Number(internships.total || 0),
    },
  });
}));

router.get('/provider/courses', requireAuth, asyncHandler(async (req, res) => {
  const own = providerScope.scopeFor(req.user, req.query.provider);
  const provider = await boundProvider(own);
  const { page, limit, offset } = pagination(req.query);
  /* Every row this answers comes from the account's own provider_id. The filter is the isolation:
     there is no code path here that can return a course belonging to another provider. */
  const countRow = await one(
    "SELECT COUNT(*) AS total FROM courses WHERE provider_id = ? AND visibility = 'visible'",
    [provider.id]
  );
  const rows = await queryAll(
    `SELECT c.*, p.slug AS provider_slug
       FROM courses c LEFT JOIN providers p ON p.id = c.provider_id
      WHERE c.provider_id = ? AND c.visibility = 'visible'
      ORDER BY c.rating DESC, c.reviews_count DESC
      LIMIT ${limit} OFFSET ${offset}`,
    [provider.id]
  );
  res.json(Object.assign(
    paged(rows.map((r) => courseOut(r, [], { slug: r.provider_slug })), Number(countRow.total), page, limit, 'courses'),
    {
      provider: providerOut(provider),
      // which provider these rows belong to, read back from the session and not from the request
      scope: { providerSlug: own, readOnly: true },
    }
  ));
}));

module.exports = router;
