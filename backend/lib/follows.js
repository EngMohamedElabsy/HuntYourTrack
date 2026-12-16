'use strict';
/**
 * One follow vocabulary for both data layers.
 *
 * The follow button sends one body to whichever layer answers it:
 *   { targetId, targetType, type, target, entityType, providerName, userEmail, userName, trackSlug? }
 * so a route may read any of those names. What it may not do is accept one set of type values in
 * lite mode and a different set in full mode: `employer` and `company` are the same target, and a
 * follow that answers 201 on one layer must not answer 400 on the other.
 *
 * Accepted values, after aliasing: provider, company, track, person.
 */
const FOLLOW_TYPES = ['provider', 'company', 'track', 'person'];

const ALIASES = {
  employer: 'company',
  employers: 'company',
  companies: 'company',
  organisation: 'company',
  organization: 'company',
  providers: 'provider',
  tracks: 'track',
};

/* The type a body names, or 'provider' when it names none (the original default). */
function normalizeFollowType(body = {}) {
  const raw = String(body.targetType || body.entityType || body.type || '').trim().toLowerCase();
  if (!raw) return 'provider';
  return ALIASES[raw] || raw;
}

/* The thing being followed, by whichever name the caller used.
 *
 * `name` is last and it is new. A company follow is a name: the Hiring Hub's button follows an
 * employer by the name on the card, and a client that sends { entityType: 'company', name: 'Vodafone
 * Egypt' } was naming the company perfectly well. Without this the route read no identity at all
 * and still answered 201 - see companyFollowIdentity below for what it stored. */
function followTargetId(body = {}) {
  const raw = body.targetId || body.id || body.target || body.providerId || body.providerSlug
    || body.providerName || body.trackSlug || body.track || body.name || '';
  return String(raw).trim();
}

/* The name and slug a company follow is stored under, or null when the body names no company.
 *
 * A company has no provider row to join, so the follow keeps the name it was given: `name` is what
 * the page prints back and `slug` is what target_key and track_slug carry. Two things this has to
 * get right, because both were wrong:
 *
 *   A body with no identity at all must be refused, not stored. slugify() answers the word
 *   'provider' for an empty string (backend/lib/shapes.js, a fallback for provider rows with no
 *   name), so `if (!slug) refuse` never fired and every nameless company follow was stored as a
 *   provider called "provider" - a 201 over a row nobody could explain.
 *
 *   The name is the label. It is what the reader gave, and it is what the Hiring Hub's follower
 *   count matches on.
 */
function companyFollowIdentity(body = {}) {
  const name = String(followTargetId(body) || '').trim();
  if (!name) return null;
  const { slugify } = require('./shapes');
  const slug = slugify(name).slice(0, 80);
  /* A name with nothing usable in it ("---", "***") slugifies to the same fallback word. That is
     the absence of a name, not a company called Provider, so it is refused like an empty one. */
  const usable = slug === 'provider' && !/provider/i.test(name) ? '' : slug;
  if (!usable) return null;
  return { name: name.slice(0, 160), slug: usable };
}

function isFollowType(value) {
  return FOLLOW_TYPES.includes(String(value || ''));
}

module.exports = { FOLLOW_TYPES, normalizeFollowType, followTargetId, isFollowType, companyFollowIdentity };
