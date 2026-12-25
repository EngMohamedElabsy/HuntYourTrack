'use strict';
/**
 * The sentence a floor prints when a keyed file loses a key.
 *
 * The export refused the 25 December nightly with "FLOOR country-courses.json: the database holds 132
 * row(s), below the floor of 133, and the merge report does not explain the difference" - a number a
 * reader cannot act on, when the answer was one word away: Uruguay, carried by one row,
 * coursera-SpWNUyTfEeWxbhIkPfddLQ "¡A Programar! Una introducción a la programación", whose region
 * came back from the provider as "Latin America & Caribbean" instead of the country. The same fault as
 * a guard that prints "23 row(s)" without the ids: a count is a fact about the file, not about the
 * world, and the thing a person acts on is the key and the row behind it.
 *
 * This names both, and it reads the file that is about to be overwritten rather than a copy: the
 * current shipped file says which keys it had, and the shipped catalogue says which rows carried them.
 */

/**
 * @param {object} options
 * @param {object} options.built the value the database produced, keyed by the file's own keys
 * @param {object} options.current the file on disk, the same shape
 * @param {object[]} [options.rows] the shipped catalogue rows, for naming what carried a lost key
 * @returns {string} '' when nothing is missing, otherwise '; missing key(s): ...'
 */
function missingKeysNote({ built, current, rows = [] }) {
    if (!built || typeof built !== 'object' || !current || typeof current !== 'object') return '';
    const now = new Set(Object.keys(built));
    const lost = Object.keys(current).filter((key) => !now.has(key));
    if (!lost.length) return '';
    const named = lost.map((key) => {
        const carriers = (Array.isArray(rows) ? rows : [])
            .filter((row) => String((row && row.region) || '').trim() === key)
            .map((row) => `${row.id} "${String(row.title || '').slice(0, 60)}"`);
        if (!carriers.length) return `${JSON.stringify(key)} (no row in the shipped catalogue names it any more)`;
        const shown = carriers.slice(0, 3).join(', ');
        return `${JSON.stringify(key)} (last carried by ${shown}${carriers.length > 3 ? `, and ${carriers.length - 3} more` : ''})`;
    });
    return `; missing key(s): ${named.join('; ')}`;
}

module.exports = { missingKeysNote };
