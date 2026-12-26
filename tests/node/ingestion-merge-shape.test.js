'use strict';
/**
 * mergeRecords answers an object, and every caller must read it as one.
 *
 * WHY THIS EXISTS. mergeRecords returned a plain array until 4a9b1f93 (2026-12-14) changed it to
 * { records, dropped } so the opportunities merge could name the record it dropped. Two of the four
 * call sites were updated and two were not, so the nightly's first step threw
 * "existingCatalogue.map is not a function" on the next run - a refactor that changed a return type
 * and passed CI because nothing exercised the callers.
 *
 * So there are two tests here and they guard different things: the shape the function answers, and
 * the shape every call site assumes. The second is a source scan on purpose - it is the only way to
 * catch a caller that CI never executes.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const SCRIPT = path.join(__dirname, '..', '..', 'scripts', 'ingestion', 'reverse-api-ingestion.js');
const { mergeRecords, opportunityIdKey } = require('../../scripts/ingestion/reverse-api-ingestion');

test('mergeRecords answers { records, dropped } and both are arrays', () => {
    const out = mergeRecords([{ id: 'a', title: 'kept' }], [{ id: 'a', title: 'replaced' }, { id: 'b', title: 'new' }], (r) => r.id);
    assert.equal(Array.isArray(out), false, 'mergeRecords must not answer a bare array: callers read .records');
    assert.deepStrictEqual(Object.keys(out).sort(), ['dropped', 'records']);
    assert.ok(Array.isArray(out.records), 'records must be an array');
    assert.ok(Array.isArray(out.dropped), 'dropped must be an array');
    assert.deepStrictEqual(out.records.map((r) => r.id), ['a', 'b'], 'the incoming record wins and the new one is appended');
    assert.equal(out.dropped.length, 1, 'the record it chose between is named, not discarded');
    assert.equal(out.dropped[0].key, 'a');
    assert.equal(out.dropped[0].loser.title, 'kept');
});

test('mergeRecords with keepExisting keeps the stored record and names the fetched one', () => {
    const out = mergeRecords([{ id: 'a', title: 'curated' }], [{ id: 'a', title: 'fetched' }], opportunityIdKey, {
        keepExisting: true,
        sides: ['curated', 'fetched'],
    });
    assert.equal(out.records[0].title, 'curated');
    assert.equal(out.dropped.length, 1);
    assert.equal(out.dropped[0].keptSide, 'curated');
    assert.equal(out.dropped[0].loserSide, 'fetched');
});

test('every call site of mergeRecords reads the object it answers', () => {
    const source = fs.readFileSync(SCRIPT, 'utf-8');
    const lineOf = (index) => source.slice(0, index).split('\n').length;
    const callers = [];

    let from = source.indexOf('mergeRecords(');
    while (from !== -1) {
        const isDefinition = /function\s+$/.test(source.slice(Math.max(0, from - 20), from));
        if (!isDefinition) callers.push(from);
        from = source.indexOf('mergeRecords(', from + 1);
    }
    assert.ok(callers.length >= 4, `expected to find the call sites in ${SCRIPT}, found ${callers.length}`);

    const offenders = [];
    for (const at of callers) {
        // the call's own closing paren, so a call written across several lines is read as one statement
        let depth = 0;
        let end = at + 'mergeRecords'.length;
        for (; end < source.length; end += 1) {
            if (source[end] === '(') depth += 1;
            else if (source[end] === ')') {
                depth -= 1;
                if (depth === 0) break;
            }
        }
        const after = source.slice(end + 1, end + 40);
        // the statement the call sits in, back to the previous newline-delimited boundary
        const statementStart = source.lastIndexOf('\n', at);
        const before = source.slice(Math.max(0, statementStart - 200), at);
        const readsRecords = /^\s*\.records\b/.test(after) || /\{[^}]*\brecords\s*:/.test(before);
        if (!readsRecords) offenders.push(`${lineOf(at)}: ${source.slice(at, at + 60).split('\n')[0].trim()}`);
    }
    assert.deepStrictEqual(offenders, [],
        `these call sites treat mergeRecords as if it still answered an array:\n  ${offenders.join('\n  ')}`);
});
