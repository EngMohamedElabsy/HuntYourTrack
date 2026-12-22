'use strict';
/**
 * How many people follow an employer.
 *
 * There is no employers table: an employer is an account, and a follow of one is a `company`
 * follow. The follow button sends the organisation's name (frontend/js/catalog-store.js
 * sendFollow), and POST /follows stores it either against a provider row that matches the name or,
 * when none does, as a slug of the name. So the count matches a follow against every name this
 * employer is known by: the account's own name, and the organisation names on its postings.
 *
 * People, not rows. One person can follow the same organisation twice - once against a provider row
 * that carries its name, once by its name alone - and a count of rows would report two people where
 * there is one.
 *
 * Company follows only. A provider follow is somebody following a course catalogue, and counting
 * those would let an employer whose name matches a big provider inherit thousands of course
 * followers it does not have.
 */
const { queryAll } = require('../db/mysql');
const { slugify } = require('./shapes');

const RULE = 'counted from company follows that name your organisation, one person once';

/** The names this employer is followed under: its own, and the org on each posting it wrote. */
async function namesFor(user) {
  const names = new Set();
  const add = (value) => { const s = String(value || '').trim(); if (s) names.add(s); };
  add(user && user.full_name);
  add(user && user.name);
  if (user && user.id) {
    const rows = await queryAll(
      'SELECT DISTINCT org, employer_name FROM employer_postings WHERE employer_user_id = ?',
      [user.id]
    );
    rows.forEach((row) => { add(row.org); add(row.employer_name); });
  }
  return [...names];
}

async function followerCount(user) {
  const names = await namesFor(user);
  if (!names.length) return { count: 0, matchedOn: [], rule: RULE };
  const slugs = [...new Set(names.map((name) => slugify(name)))];
  const lowered = names.map((name) => name.toLowerCase());
  /* queryAll, not one: one() runs pool.execute, and a prepared statement does not expand an
     array bound to a single placeholder, so `IN (?)` here would fail at the driver instead of
     counting. queryAll runs pool.query, which is the wrapper that expands the three arrays. */
  const rows = await queryAll(
    `SELECT COUNT(DISTINCT f.user_id) AS c
       FROM follows f
      WHERE f.entity_type = 'company'
        AND (
          (f.provider_id IS NOT NULL AND f.provider_id IN (
             SELECT p.id FROM providers p WHERE LOWER(p.name) IN (?) OR p.slug IN (?)))
          OR (f.provider_id IS NULL AND f.track_slug IN (?))
        )`,
    [lowered, slugs, slugs]
  );
  const row = rows[0];
  return { count: Number((row && row.c) || 0), matchedOn: names, rule: RULE };
}

module.exports = { followerCount, namesFor, RULE };
