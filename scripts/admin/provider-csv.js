'use strict';
/*
 * The provider and connector picture as a CSV.
 *
 * It reads frontend/data/provider-connectors.json and nothing else. There is no code path here
 * that opens an environment variable, a .env file or a secret store, so a credential value cannot
 * reach this file even by accident: the only credential column is whether one is registered and,
 * at most, the name it is registered under.
 *
 * The file is made to be opened in Excel and forwarded, so a cell that starts with = + - or @ is
 * prefixed with an apostrophe. A provider whose name starts with "=" is a provider, not a formula.
 */

const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const SOURCE = path.join(ROOT, 'frontend', 'data', 'provider-connectors.json');

const COLUMNS = [
    ['provider', 'Provider'],
    ['provider_type', 'Provider type'],
    ['country', 'Country'],
    ['region', 'Region'],
    ['website', 'Website'],
    ['connector_type', 'Connector type'],
    ['also_reachable_via', 'Also reachable via'],
    ['connector_name', 'Connector'],
    ['source_ref', 'Source / board reference'],
    ['board_ref', 'Board ref'],
    ['secret_registered', 'Secret registered'],
    ['secret_name', 'Secret name'],
    ['enabled', 'Enabled'],
    ['last_checked_at', 'Last checked at'],
    ['last_status', 'Last status'],
    ['consecutive_failures', 'Consecutive failures'],
    ['next_check_at', 'Next check at'],
    ['last_error', 'Last error'],
    ['unknown_reason', 'Reason when the source is unknown'],
];

function cell(value) {
    let text = value === null || value === undefined ? '' : String(value);
    if (/^[=+\-@]/.test(text)) text = `'${text}`;
    if (/[",\r\n]/.test(text) || /^\s|\s$/.test(text)) text = `"${text.replace(/"/g, '""')}"`;
    return text;
}

function toCsv(rows) {
    const lines = [COLUMNS.map(([, label]) => cell(label)).join(',')];
    for (const row of rows || []) {
        lines.push(COLUMNS.map(([key]) => cell(row && row[key])).join(','));
    }
    return `${lines.join('\r\n')}\r\n`;
}

function loadRows(file) {
    const doc = JSON.parse(fs.readFileSync(file || SOURCE, 'utf-8'));
    return Array.isArray(doc.rows) ? doc.rows : [];
}

function write(file) {
    const rows = loadRows();
    const target = path.resolve(file || path.join(ROOT, 'provider-connectors.csv'));
    fs.writeFileSync(target, toCsv(rows), 'utf-8');
    return { file: target, rows: rows.length };
}

if (require.main === module) {
    const out = process.argv[2] || '';
    const result = write(out);
    console.log(`${result.rows} provider row(s) written to ${result.file}`);
}

module.exports = { COLUMNS, toCsv, write, loadRows, SOURCE };
