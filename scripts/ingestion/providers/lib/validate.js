'use strict';
/**
 * The gate every connector's record passes before it can be published.
 *
 * A record that fails is counted and dropped, never repaired: the alternative is a card that
 * claims a title the page never printed, which is the failure this whole pipeline is fixing.
 */

function hasValue(value) {
    if (value === null || value === undefined) return false;
    if (typeof value === 'string') return value.trim().length > 0;
    if (Array.isArray(value)) return value.length > 0;
    if (typeof value === 'number') return Number.isFinite(value);
    if (typeof value === 'boolean') return true;
    return false;
}

/** @returns {{ok: boolean, missing: string[]}} */
function validateRecord(record, requiredFields) {
    const missing = [];
    if (!record || typeof record !== 'object') {
        return { ok: false, missing: (requiredFields || []).slice() };
    }
    for (const field of requiredFields || []) {
        if (!hasValue(record[field])) missing.push(field);
    }
    return { ok: missing.length === 0, missing };
}

/**
 * Fields the catalogue must never carry a value in unless the source stated it. This mirrors the
 * build guard (scripts/ci/verify-data-counts.js) so a connector cannot hand the guard a row it
 * will reject later, and so a test can assert it on one recorded response.
 */
const NEVER_INVENTED_FIELDS = [
    'startDate',
    'endDate',
    'enrolledCount',
    'verifiedAt',
    'applicantsCount',
    'rating',
    'reviewsCount',
];

/** @returns {string[]} the never-invented fields this record filled anyway */
function inventedFields(record) {
    return NEVER_INVENTED_FIELDS.filter((field) => hasValue(record && record[field]));
}

module.exports = { hasValue, validateRecord, inventedFields, NEVER_INVENTED_FIELDS };
