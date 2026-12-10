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
 * Accepted values, after aliasing: provider, company, track.
 */
const FOLLOW_TYPES = ['provider', 'company', 'track'];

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

/* The thing being followed, by whichever name the caller used. */
function followTargetId(body = {}) {
  const raw = body.targetId || body.id || body.target || body.providerId || body.providerSlug
    || body.providerName || body.trackSlug || body.track || '';
  return String(raw).trim();
}

function isFollowType(value) {
  return FOLLOW_TYPES.includes(String(value || ''));
}

module.exports = { FOLLOW_TYPES, normalizeFollowType, followTargetId, isFollowType };
