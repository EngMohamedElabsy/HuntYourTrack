'use strict';
/*
 * The figures README.md prints, in one place, so the checker and the writer cannot disagree.
 *
 * The README states the catalogue's counts, the jobs meta block's counts and two dates. Those are a
 * copy of files that change nightly, and a copy drifts: when this check was written three rows of its
 * table were wrong at once, and the posting sentence quoted a run that no longer existed. The guard
 * reads every figure back out of the README and compares it to the file it claims to copy. This module
 * holds the locators it reads with, and the same locators are what the updater writes with, so a figure
 * cannot be found by one and missed by the other.
 *
 * Nothing here invents a value. Every figure is computed from counts.json, the jobs meta block, the
 * manual postings document, the catalogue and the connector registry - the files the README claims to
 * copy - and a figure with no source is an error, never a zero.
 */
const fs = require('fs');
const path = require('path');

const MONTHS = { january: '01', february: '02', march: '03', april: '04', may: '05', june: '06', july: '07', august: '08', september: '09', october: '10', november: '11', december: '12' };
const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

function readJson(root, rel) {
    try { return JSON.parse(fs.readFileSync(path.join(root, rel), 'utf-8')); } catch (err) { return null; }
}

const toNumber = (text) => {
    const found = String(text === undefined || text === null ? '' : text).replace(/,/g, '').match(/\d+/);
    return found ? Number(found[0]) : null;
};
const group = (value) => String(value).replace(/\B(?=(\d{3})+(?!\d))/g, ',');

/** "2026-12-15" as the README writes it: "15 December 2026" */
function humanDate(iso) {
    const m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!m) return null;
    return `${Number(m[3])} ${MONTH_NAMES[Number(m[2]) - 1]} ${m[1]}`;
}

/** "15 December 2026" as a date, without a clock: new Date() would move a Cairo midnight to the 14th */
function isoDate(text) {
    const parts = String(text || '').trim().match(/^(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})$/);
    if (!parts) return null;
    const month = MONTHS[parts[2].toLowerCase()];
    if (!month) return null;
    return `${parts[3]}-${month}-${parts[1].padStart(2, '0')}`;
}

/** the README's table rows, every cell with where it sits in the file */
function tableRows(readme) {
    const rows = [];
    const lines = readme.split('\n');
    let cursor = 0;
    for (const line of lines) {
        if (line.trim().startsWith('|')) {
            const cells = [];
            let offset = 0;
            for (const part of line.split('|')) {
                const lead = part.search(/\S|$/);
                cells.push({ text: part.trim(), start: cursor + offset + lead });
                offset += part.length + 1;
            }
            rows.push({ cells, index: cursor });
        }
        cursor += line.length + 1;
    }
    return rows;
}

/** a figure inside one table cell, found by the row label and the cell number */
function tableFigure(rows, labelPattern, cellIndex, innerPattern) {
    const row = rows.find((r) => r.cells[1] && labelPattern.test(r.cells[1].text));
    if (!row || !row.cells[cellIndex]) return null;
    const cell = row.cells[cellIndex];
    /* A cell can be a number or a sentence with the number in it - "10,063 collected into counts.json
     * + 457 added by an administrator = 10,520 total". Only the number the check reads may be
     * replaced, so the span is the number token, never the whole cell. */
    const inner = innerPattern ? innerPattern.exec(cell.text) : /\d{1,3}(?:,\d{3})*(?!\d)/.exec(cell.text);
    if (!inner) return null;
    const token = innerPattern ? inner[1] : inner[0];
    const start = cell.start + inner.index + inner[0].indexOf(token);
    return { value: toNumber(token), text: token, start, end: start + token.length };
}

/** a figure in a sentence, found by one regex with the figure in the given group */
function proseFigure(readme, pattern, groupIndex) {
    const m = pattern.exec(readme);
    if (!m || m[groupIndex] === undefined) return null;
    const start = m.index + m[0].indexOf(m[groupIndex]);
    return { value: toNumber(m[groupIndex]), text: m[groupIndex], start, end: start + m[groupIndex].length };
}

const BUDGET = /found\s+([\d,]+)\s+postings[^.]*?returned\s+([\d,]+)[^.]*?left\s+([\d,]+)\s+outside/i;
const DATES = /`counts\.json`'s `generated`\s+\(([^)]+)\)[\s\S]*?`jobs-live\.json`'s `meta\.generated`\s+\(([^)]+)\)/;
const DATE_BUCKETS = /([\d,]+)\s+rows have `startDate` and `endDate`\s+present and empty,\s*([\d,]+)\s+have no such keys/i;
const UNSOURCED = /([\d,]+)\s+of the catalogue's\s+([\d,]+)\s+rows have no named connector/i;

/** every figure the README prints: how to find it, and what it should say */
const FIGURES = [
    { key: 'catalogue courses', label: 'catalogue courses', locate: (r, rows) => tableFigure(rows, /^Courses in the catalogue/i, 2), expected: (c) => c.counts.courses },
    { key: 'track families', label: 'track families', locate: (r, rows) => tableFigure(rows, /^Courses in the catalogue/i, 1, /across\s+([\d,]+)\s+track families/i), expected: (c) => c.counts.trackFamilies },
    { key: 'Arabic catalogue', label: 'Arabic catalogue', locate: (r, rows) => tableFigure(rows, /Arabic-language catalogue/i, 2), expected: (c) => c.counts.localisations },
    { key: 'providers', label: 'providers', locate: (r, rows) => tableFigure(rows, /^Course providers/i, 2), expected: (c) => c.counts.providers },
    { key: 'internships', label: 'internships', locate: (r, rows) => tableFigure(rows, /^Internships/i, 2), expected: (c) => c.counts.internships },
    { key: 'live postings', label: 'live postings', locate: (r, rows) => tableFigure(rows, /^Live postings/i, 2), expected: (c) => c.counts.jobs },
    { key: 'hand-added courses', label: 'hand-added courses', locate: (r, rows) => tableFigure(rows, /added by hand/i, 2), expected: (c) => c.manual.length },
    { key: 'employer boards', label: 'employer boards', locate: (r, rows) => tableFigure(rows, /^Employers' boards/i, 2), expected: (c) => (c.meta.boards || []).length },
    { key: 'ATS sources', label: 'ATS sources', locate: (r, rows) => tableFigure(rows, /^Employers' boards/i, 2, /over\s+([\d,]+)\s+ATS/i), expected: (c) => new Set((c.meta.boards || []).map((b) => b.source)).size },
    { key: 'postings found', label: 'postings found', locate: (r) => proseFigure(r, BUDGET, 1), expected: (c) => Number(c.meta.postings_the_boards_returned_this_run || 0) + Number(c.meta.rows_left_out_by_the_board_cap || 0) },
    { key: 'postings returned', label: 'postings returned', locate: (r) => proseFigure(r, BUDGET, 2), expected: (c) => Number(c.meta.postings_the_boards_returned_this_run || 0) },
    { key: 'postings left out', label: 'postings left out', locate: (r) => proseFigure(r, BUDGET, 3), expected: (c) => Number(c.meta.rows_left_out_by_the_board_cap || 0) },
    { key: 'catalogue date', label: 'catalogue date', isDate: true, locate: (r) => proseFigure(r, DATES, 1), expected: (c) => c.counts.generated },
    { key: 'postings date', label: 'postings date', isDate: true, locate: (r) => proseFigure(r, DATES, 2), expected: (c) => c.meta.generated },
    { key: 'courses page total', label: 'courses page total', locate: (r) => proseFigure(r, /added:\s+([\d,]+)\s+today/, 1), expected: (c) => c.counts.courses + c.manual.length },
    { key: 'rows with an empty start date', label: 'rows with an empty start date', locate: (r) => proseFigure(r, DATE_BUCKETS, 1), expected: (c) => c.catalogue.filter((r) => ('startDate' in r || 'endDate' in r) && !r.startDate && !r.endDate).length },
    { key: 'rows with no date keys', label: 'rows with no date keys', locate: (r) => proseFigure(r, DATE_BUCKETS, 2), expected: (c) => c.catalogue.filter((r) => !('startDate' in r) && !('endDate' in r)).length },
    { key: 'rows with no named connector', label: 'rows with no named connector', locate: (r) => proseFigure(r, UNSOURCED, 1), expected: (c) => (c.named ? c.catalogue.filter((r) => !c.named.has(String(r.platform || '').trim())).length : null) },
    { key: 'catalogue rows the unsourced figure is out of', label: 'catalogue rows the unsourced figure is out of', locate: (r) => proseFigure(r, UNSOURCED, 2), expected: (c) => c.counts.courses },
];

/** the files every figure is computed from */
function context(root) {
    const counts = readJson(root, 'frontend/data/counts.json') || {};
    const jobs = readJson(root, 'frontend/data/jobs-live.json') || {};
    const manualDoc = readJson(root, 'frontend/data/manual-postings.json');
    const manual = Array.isArray(manualDoc) ? manualDoc : ((manualDoc && manualDoc.rows) || []);
    const catalogue = readJson(root, 'frontend/data/courses-catalog.json') || [];
    const named = (() => {
        const set = new Set();
        try {
            const connectors = require(path.join(root, 'scripts', 'ingestion', 'providers'));
            for (const mod of connectors.concat(connectors.disabled || [])) {
                const spec = mod.spec();
                if (spec && spec.platform) set.add(String(spec.platform).trim());
            }
        } catch (err) { return null; }
        const registry = readJson(root, 'frontend/data/provider-connectors.json');
        if (!registry) return null;
        const rows = Array.isArray(registry) ? registry : (registry.providers || registry.rows || []);
        for (const row of rows) if (row && row.provider) set.add(String(row.provider).trim());
        return set;
    })();
    return { counts, meta: jobs.meta || {}, manual, catalogue, named };
}

/** every figure as the README states it, with where it sits */
function readmeFigures(readme) {
    const rows = tableRows(readme);
    const found = {};
    for (const figure of FIGURES) found[figure.key] = figure.locate(readme, rows);
    return found;
}

/** every figure as the files say it should be, formatted the way the README writes it */
function expectedFigures(root) {
    const ctx = context(root);
    const out = {};
    for (const figure of FIGURES) {
        const value = figure.expected(ctx);
        if (value === null || value === undefined) { out[figure.key] = { error: 'no source in the data files' }; continue; }
        const text = figure.isDate ? humanDate(value) : group(value);
        if (text === null || text === undefined) { out[figure.key] = { error: 'the source value is not a date the README can print' }; continue; }
        out[figure.key] = { value, text };
    }
    return out;
}

/** the README with every figure written from the files; refuses rather than inventing one */
function rewriteReadme(readme, expected) {
    const found = readmeFigures(readme);
    const edits = [];
    const problems = [];
    for (const figure of FIGURES) {
        const want = expected[figure.key];
        const have = found[figure.key];
        if (!want || want.error) { problems.push(`${figure.key}: ${(want && want.error) || 'no source'}`); continue; }
        if (!have) { problems.push(`${figure.key}: the README does not state this figure, so it cannot be corrected`); continue; }
        if (String(have.text) === String(want.text)) continue;
        edits.push({ start: have.start, end: have.end, text: want.text });
    }
    if (problems.length) return { readme, problems, changed: 0 };
    let out = readme;
    for (const edit of edits.sort((a, b) => b.start - a.start)) out = out.slice(0, edit.start) + edit.text + out.slice(edit.end);
    return { readme: out, problems: [], changed: edits.length };
}

/** the failures, worded exactly as the guard has always worded them */
function compareReadme(root, readme) {
    const found = readmeFigures(readme);
    const expected = expectedFigures(root);
    const failures = [];
    for (const figure of FIGURES) {
        const want = expected[figure.key];
        const have = found[figure.key];
        if (want && want.error) { failures.push(`${figure.label}: ${want.error}`); continue; }
        if (!have || have.value === null) { failures.push(`${figure.label}: no figure found`); continue; }
        if (figure.isDate) {
            if (isoDate(have.text) === String(want.value)) continue;
            failures.push(`${figure.label}: the README says ${have.text}, the file says ${want.text}`);
            continue;
        }
        if (String(have.value) === String(want.value)) continue;
        failures.push(`${figure.label}: the README says ${have.text}, the file says ${want.value}`);
    }
    return failures;
}

module.exports = { FIGURES, readmeFigures, expectedFigures, rewriteReadme, compareReadme, humanDate, isoDate, toNumber };
