'use strict';
/**
 * Whose provider rows a session may read.
 *
 * A provider account is bound to one provider by the account row (provider_slug), not by the
 * address it is reading. Every provider-scoped read goes through this module, so a signed-in
 * provider that asks for another provider's page gets the same refusal whether it asks from the
 * page, from the API, or from a hand-written request with a different ?provider=.
 *
 * There are four answers and no fifth:
 *   no session             401 - there is nobody to scope to
 *   not a provider         403 - a student or an employer holds no provider rows
 *   a provider, own slug   the slug, which is the only one it may read
 *   a provider, other slug 403 naming the provider the account is actually signed in as
 */
const { ApiError } = require('./http');

function providerSlugOf(user) {
  const slug = user && user.provider_slug ? String(user.provider_slug).trim().toLowerCase() : '';
  return slug || '';
}

function requireProvider(user) {
  if (!user) throw new ApiError(401, 'Authentication required.', { code: 'AUTH_REQUIRED' });
  if (String(user.role || '') !== 'provider') {
    throw new ApiError(403, 'Only a provider account can read a provider page\'s own rows.', { code: 'FORBIDDEN_ROLE' });
  }
  const own = providerSlugOf(user);
  if (!own) {
    throw new ApiError(403, 'This account is not bound to a provider yet. An administrator sets that when the account is provisioned.', { code: 'FORBIDDEN_ROLE' });
  }
  return own;
}

/* The slug this request may read. No slug means "my own page"; any other slug has to be the
   account's own. An account that could read a provider it is not bound to would make the
   binding decoration. */
function scopeFor(user, askedSlug) {
  const own = requireProvider(user);
  const asked = askedSlug === undefined || askedSlug === null ? '' : String(askedSlug).trim().toLowerCase();
  if (!asked || asked === own) return own;
  throw new ApiError(403, 'That page belongs to another provider. This account is signed in as '
    + own + ', and a provider account reads only its own page and its own courses.', { code: 'FORBIDDEN_OTHER_ACCOUNT' });
}

module.exports = { providerSlugOf, requireProvider, scopeFor };
