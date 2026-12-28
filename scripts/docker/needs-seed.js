'use strict';
/**
 * Exit 0 when the database still needs the catalogue seeded, 1 when it is already seeded.
 * Used by the container entrypoint so a second `docker compose up` does not re-run the seed
 * (the seed itself is idempotent either way).
 *
 * WHY IT LOOKS AT BOTH STORES. The seed fills MySQL and then the MongoDB mirror behind it, and
 * this check used to read one table in MySQL alone. A seed that died between the two - the mirror
 * unreachable, the process killed, a restored volume carrying one store and not the other - left a
 * database that looked seeded to this check and was half empty to the site: every course detail and
 * every Arabic edition 404s while the counts on the home page look right. So the question is not
 * "has anything been written" but "did the seed finish", and a store that cannot be read is not
 * evidence that it was.
 *
 * The decision is a pure function of the facts, so it is tested without a database.
 */

/** The mirror collections the seed fills. course_details is the one the site reads on every course page. */
const MIRROR_COLLECTIONS = ['course_details'];

/**
 * @param {{courses: number|null, mirrors?: Record<string, number|null>, unreadable?: string[]}} facts
 * @returns {{needsSeed: boolean, reasons: string[]}}
 */
function decide({ courses, mirrors = {}, unreadable = [] }) {
  const reasons = [];

  // Nothing written at all, or the store could not be asked: either way the seed has not been shown
  // to have finished, and running it again is safe because it is idempotent.
  if (unreadable.length) reasons.push(...unreadable);
  if (courses === null || courses === undefined) reasons.push('mysql: courses not readable');
  else if (Number(courses) === 0) reasons.push('mysql: no courses');

  // MySQL full and the mirror empty is the half-finished case this exists for.
  if (Number(courses) > 0) {
    for (const name of MIRROR_COLLECTIONS) {
      const count = mirrors[name];
      if (count === null || count === undefined) reasons.push(`mongo: ${name} not readable`);
      else if (Number(count) === 0) reasons.push(`mongo: ${name} empty`);
    }
  }

  return { needsSeed: reasons.length > 0, reasons };
}

async function facts() {
  const { one } = require('../../backend/db/mysql');
  const mongo = require('../../backend/db/mongo');
  let courses = null;
  const mirrors = {};
  const unreadable = [];

  try {
    const row = await one('SELECT COUNT(*) AS c FROM courses');
    courses = Number(row.c);
  } catch (err) {
    // no table yet, or no connection: the entrypoint runs migrate first, so treat anything
    // unreadable as "needs seeding" rather than skipping it
    unreadable.push(`mysql: ${err.code || err.message}`);
  }

  if (courses && courses > 0) {
    try {
      await mongo.connect();
      const collections = mongo.collections();
      mirrors.course_details = await collections.courseDetails.estimatedDocumentCount();
    } catch (err) {
      unreadable.push(`mongo: ${err.code || err.message}`);
    } finally {
      await mongo.close().catch(() => {});
    }
  }

  return { courses, mirrors, unreadable };
}

async function main() {
  const verdict = decide(await facts());
  if (verdict.needsSeed) {
    console.log(`[needs-seed] ${verdict.reasons.join('; ')}`);
    process.exit(0);
  }
  console.log('[needs-seed] the catalogue is already seeded in both stores');
  process.exit(1);
}

if (require.main === module) {
  main().catch((err) => {
    console.error(`[needs-seed] ${err.message}`);
    process.exit(0);
  });
}

module.exports = { decide, facts, MIRROR_COLLECTIONS };
