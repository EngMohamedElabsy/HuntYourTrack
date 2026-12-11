'use strict';
/**
 * What a field may be, said once.
 *
 * The audit that produced this file found the API accepting a number where an email belongs, a
 * JSON object where a password belongs, and a 200,000-character string where a subject belongs.
 * `String(value)` was doing the validation, and `String({a:1})` is the 15-character string
 * "[object Object]", which is long enough to pass a length check and stable enough to sign in
 * with. A field is now the type it says it is, or the request is refused with a 400 that names
 * the field and the limit.
 */
const { ApiError } = require('./http');

/* One place for the maxima, so a page and the API cannot drift apart. */
const MAX = {
  name: 120,
  email: 254,
  password: 200,
  bio: 2000,
  subject: 200,
  description: 4000,
  targetId: 200,
  message: 8000,
  reason: 200,
  details: 2000,
  title: 255,
  org: 160,
  location: 160,
  url: 1024,
  country: 120,
  /* accounts.faculty and accounts.department are VARCHAR(80). The maxima here are the columns,
     not a wish: a value this accepts but the column cannot hold is a 500 at the insert, which is
     how a long "Major / Department" lost a whole profile save. */
  faculty: 80,
  department: 80,
  track: 120,
  seat: 120,
};

function article(word) {
  return `${/^[aeiou]/.test(word) ? 'an' : 'a'} ${word}`;
}

function kindOf(value) {
  if (Array.isArray(value)) return 'list';
  if (value === null) return 'null';
  return typeof value;
}

/* A required or optional piece of text, with the field's own maximum. */
function text(value, field, options = {}) {
  const { required = true, max = MAX[field], trim = true } = options;
  if (value === undefined || value === null) {
    if (!required) return null;
    throw new ApiError(400, `${field} is required.`);
  }
  if (typeof value !== 'string') {
    throw new ApiError(400, `${field} must be text, not ${article(kindOf(value))}.`);
  }
  const out = trim ? value.trim() : value;
  if (required && !out) throw new ApiError(400, `${field} is required.`);
  if (max && out.length > max) throw new ApiError(400, `${field} must be ${max} characters or fewer.`);
  return out;
}

/* The name on a profile save, decided once for every layer that answers the same endpoint: the API
 * router, the lite router and the browser demo. Blank, spaces-only, null or not text is refused with
 * a sentence a person can act on, because the name is what every page greets the account by, and a
 * client must not be able to tell which layer answered. */
function profileName(value) {
  if (value === undefined || value === null) throw new ApiError(400, 'A name is required: it cannot be blank or only spaces.');
  if (typeof value !== 'string') throw new ApiError(400, `name must be text, not ${article(kindOf(value))}.`);
  const out = value.trim();
  if (!out) throw new ApiError(400, 'A name is required: it cannot be blank or only spaces.');
  if (MAX.name && out.length > MAX.name) throw new ApiError(400, `name must be ${MAX.name} characters or fewer.`);
  return out;
}

function email(value, field = 'email') {
  const out = text(value, field, { max: MAX.email });
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(out)) {
    throw new ApiError(400, `${field} must be a valid email address.`);
  }
  return out.toLowerCase();
}

function password(value, field = 'password') {
  if (typeof value !== 'string') throw new ApiError(400, `${field} must be text, not ${article(kindOf(value))}.`);
  if (value.length < 8) throw new ApiError(400, `${field} must be at least 8 characters.`);
  if (value.length > MAX.password) throw new ApiError(400, `${field} must be ${MAX.password} characters or fewer.`);
  return value;
}

function plainObject(value, field) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new ApiError(400, `${field} must be a JSON object, not ${article(kindOf(value))}.`);
  }
  return value;
}

module.exports = { MAX, text, email, password, plainObject, profileName };
