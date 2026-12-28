'use strict';
/**
 * The file a data gate writes when it refuses a run.
 *
 * WHY A FILE AT ALL. A gate's reason has always existed in the step's console output, and on 27 and 28
 * December that was the one thing nobody could read: GitHub serves a job log to a signed-in browser or
 * an admin token, so a night that stopped cost an afternoon of guessing at which question had fired.
 * The workflow uploads its failure artifact whatever else happens, so a gate that refuses writes the
 * lines it printed here and the artifact carries them.
 *
 * ONE PATH, ONE NAME, because two gates writing two files would be the same fault this repository
 * keeps finding one layer up: a rule written twice, and the copies drifting. The export's floor and
 * the floor guard both write this file; `mode` says which one refused.
 *
 * WRITTEN ON THE REFUSAL PATH ONLY, AND REMOVED WHEN A GATE PASSES, so the file's presence in the
 * artifact means this run was refused rather than that one once was.
 */

const fs = require('fs');
const path = require('path');

const FILE_NAME = 'data-floor-failure.json';

/** Where the file goes: the registry a gate reads its record from, never a path of its own choosing. */
function refusalPath(dir) {
    return path.join(dir, FILE_NAME);
}

/**
 * Write what the gate printed, verbatim, where the run's failure artifact can pick it up.
 *
 * @param {{dir: string, mode: string, command?: string, lines: string[]}} refusal
 * @returns {string} the file written
 */
function writeRefusal({ dir, mode, command, lines }) {
    const file = refusalPath(dir);
    const doc = {
        about: 'What a data gate refused this run and why, in the lines it printed. Written only when a gate refuses and removed when it passes, so this file exists exactly on the runs that were stopped here.',
        generated: new Date().toISOString(),
        mode,
        command: command || '',
        lines: Array.isArray(lines) ? lines : []
    };
    try {
        fs.mkdirSync(dir, { recursive: true });
        fs.writeFileSync(file, `${JSON.stringify(doc, null, 1)}\n`);
    } catch (err) {
        /* A refusal that cannot be written down is still a refusal: the console has it, and a gate
           that threw here would turn a data fault into a file-system fault. */
        console.error(`[refusal] the refusal could not be written to ${file} (${err.code || err.message})`);
    }
    return file;
}

/** A gate that passes leaves no refusal behind, so presence means this run. */
function clearRefusal(dir) {
    try {
        fs.unlinkSync(refusalPath(dir));
    } catch (err) {
        /* nothing to remove */
    }
}

module.exports = { FILE_NAME, refusalPath, writeRefusal, clearRefusal };
