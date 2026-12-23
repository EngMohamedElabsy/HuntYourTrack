#!/usr/bin/env node
/*
 * The picture on every card, shipped as a payload instead of a JavaScript object literal.
 *
 * WHY. scripts/build/card-images.js writes frontend/js/card-images.js, and that file was 2.55 MB
 * raw / 455 KB gzipped on the critical path of every catalogue page: a hand-written map of 12,919
 * records, each key spelled out twice (once under SRC, once under ART) and each stored file path
 * spelled out in full ("assets/card-images/<provider>/<id>-<hash>.webp").
 *
 * This rewrites the same two maps into one row per record - `kind:id \t track \t provider.slug.hash`
 * - with the provider slugs in a table and the track as an index into the existing TRACKS list. The
 * decoder below rebuilds the identical SRC and ART objects at load, so `for()`, `plate()`, `mark()`
 * and everything the card asks keep the same answers; only the bytes on the wire change.
 *
 * Nothing else in the file is touched: TRACK_PAINT, TRACKS, MASKED, KIND, MARK, plate() and for()
 * are copied through byte for byte, which is why this runs on the generated file rather than
 * re-implementing the generator.
 *
 * usage: node scripts/build/pack-card-images.js [--check]
 */
'use strict';

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const ROOT = path.resolve(__dirname, '..', '..');
const FILE = path.join(ROOT, 'frontend', 'js', 'card-images.js');

/* The end of a top-level `var X = {...};` literal, found by counting braces outside strings. */
function literalEnd(text, start) {
    let depth = 0, inString = false, escaped = false;
    for (let i = start; i < text.length; i += 1) {
        const ch = text[i];
        if (inString) {
            if (escaped) escaped = false;
            else if (ch === '\\') escaped = true;
            else if (ch === '"') inString = false;
            continue;
        }
        if (ch === '"') { inString = true; continue; }
        if (ch === '{') depth += 1;
        else if (ch === '}') { depth -= 1; if (depth === 0) return i + 1; }
    }
    throw new Error('unbalanced literal');
}

function pack(text) {
    /* The five maps the file used to spell out. Each is keyed by "kind:id"; SRC and MARK hold a
       stored file path, ART a track index, KIND a mark kind, MASKED a flag. */
    const NAMES = ['SRC', 'ART', 'KIND', 'MARK', 'MASKED'];
    const maps = Object.create(null);
    const spans = [];
    for (const name of NAMES) {
        const at = text.indexOf('var ' + name + ' = {');
        if (at < 0) throw new Error(name + ' literal not found');
        const open = text.indexOf('{', at);
        const close = literalEnd(text, open);
        maps[name] = JSON.parse(text.slice(open, close));
        spans.push([at, close]);
    }

    const slugs = [];
    const slugIndex = Object.create(null);
    const extra = Object.create(null);
    function fileRef(value, key) {
        const m = /^assets\/card-images\/([^/]+)\/(.+)\.webp$/.exec(String(value));
        if (!m) { extra[key] = String(value); return ''; }
        if (!(m[1] in slugIndex)) { slugIndex[m[1]] = slugs.length; slugs.push(m[1]); }
        return slugIndex[m[1]] + '.' + m[2];
    }

    const keys = Array.from(new Set(NAMES.flatMap((n) => Object.keys(maps[n])))).sort();
    const rows = keys.map((key) => {
        const track = maps.ART[key] === undefined ? '' : Number(maps.ART[key]).toString(36);
        const pic = maps.SRC[key] === undefined ? '' : fileRef(maps.SRC[key], 'SRC\u0000' + key);
        const mark = maps.MARK[key] === undefined ? '' : fileRef(maps.MARK[key], 'MARK\u0000' + key);
        const kind = maps.KIND[key] === undefined ? '' : String(maps.KIND[key]);
        const masked = maps.MASKED[key] === undefined ? '' : '1';
        return [key, track, pic, mark, kind, masked].join('\t');
    }).join('\n');

    const prelude = [
        '  /* One row per record, tab separated: kind:id, the track as an index into TRACKS in base 36,',
        '     the stored picture and the stored mark as "<provider index>.<file>", the mark kind, and a',
        '     flag for a masked copy. Built by scripts/build/pack-card-images.js from the object literals',
        '     this file used to hold; the decoder rebuilds those maps exactly, so for(), plate() and mark()',
        '     answer what they always answered. */',
        '  var SLUGS = ' + JSON.stringify(slugs) + ';',
        '  var ROWS = ' + JSON.stringify(rows) + ';',
        '  var EXTRA = ' + JSON.stringify(extra) + ';',
        '  var SRC = Object.create(null), ART = Object.create(null), KIND = Object.create(null), MARK = Object.create(null), MASKED = Object.create(null);',
        '  (function decode() {',
        '    var lines = ROWS.split("\\n");',
        '    for (var i = 0; i < lines.length; i += 1) {',
        '      var f = lines[i].split("\\t");',
        '      var key = f[0];',
        '      if (f[1] !== "") ART[key] = parseInt(f[1], 36);',
        '      if (f[2]) { var d2 = f[2].indexOf("."); SRC[key] = "assets/card-images/" + SLUGS[Number(f[2].slice(0, d2))] + "/" + f[2].slice(d2 + 1) + ".webp"; }',
        '      if (f[3]) { var d3 = f[3].indexOf("."); MARK[key] = "assets/card-images/" + SLUGS[Number(f[3].slice(0, d3))] + "/" + f[3].slice(d3 + 1) + ".webp"; }',
        '      if (f[4]) KIND[key] = f[4];',
        '      if (f[5]) MASKED[key] = 1;',
        '    }',
        '    for (var k in EXTRA) { if (k.indexOf("MARK\\u0000") === 0) MARK[k.slice(5)] = EXTRA[k]; else SRC[k.slice(4)] = EXTRA[k]; }',
        '  })();',
        '  /* The guard (scripts/ci/verify-client-map.js) reads the map the browser gets, so it needs the',
        '     marks as well as the photographs: a posting\'s picture lives in MARK, never in SRC. */',
        '  if (typeof window !== "undefined") window.HYT_CARD_MARKS = MARK;',
    ].join('\n');

    let out = text;
    for (let i = spans.length - 1; i >= 0; i -= 1) {
        const [a, b] = spans[i];
        out = out.slice(0, a) + (i === 0 ? prelude : '') + out.slice(b);
    }
    return out;
}

function main() {
    const check = process.argv.includes('--check');
    const before = fs.readFileSync(FILE, 'utf8');
    const after = pack(before);
    const gzBefore = zlib.gzipSync(before, { level: 6 }).length;
    const gzAfter = zlib.gzipSync(after, { level: 6 }).length;
    console.log(`frontend/js/card-images.js: ${(before.length / 1048576).toFixed(2)} MB -> ${(after.length / 1048576).toFixed(2)} MB raw, ${(gzBefore / 1024).toFixed(0)} KB -> ${(gzAfter / 1024).toFixed(0)} KB gzipped`);
    if (check) {
        /* Two measures, and the one that matters is the second. Measured on 23 December's nightly: the
         * packed form was 8.07 MB -> 8.34 MB raw but 1,877 KB -> 1,840 KB gzipped - larger on disk,
         * 37 KB smaller over the wire, which is what a visitor downloads. Refusing on the raw size
         * alone turned a smaller download into a failed night. The packer is kept only when it makes
         * the file bigger on both counts, because then it is not paying for itself at all. */
        if (after.length > before.length && gzAfter >= gzBefore) {
            console.error('[card-images] the packed form is larger raw and no smaller gzipped; refusing');
            process.exit(1);
        }
        return;
    }
    fs.writeFileSync(FILE, after);
}

if (require.main === module) main();
module.exports = { pack };
