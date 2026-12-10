'use strict';
/*
 * The one line an ingestion run prints about where it wrote the catalogue.
 *
 * It used to be a fixed sentence naming huntyourtrack_catalog, whatever database the driver had
 * actually opened. A run pointed at another database wrote there and said it had written to the
 * main one, which is the kind of line a person quotes as proof. The name comes from the handle
 * now, and the caller passes what the driver handed back, not what it asked for.
 */

/** @param {number} count rows upserted, @param {string} databaseName the open database's own name */
function mongoUpsertLine(count, databaseName, collection = 'courses') {
  const where = databaseName ? `${databaseName}.${collection}` : `an unnamed database.${collection}`;
  return `[MongoDB] Upserted ${count} verified courses into ${where}.`;
}

module.exports = { mongoUpsertLine };
