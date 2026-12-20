#!/usr/bin/env node
'use strict';
/*
 * What colour a mark is drawn in, measured from its own pixels.
 *
 * WHY THIS EXISTS. A card draws an employer's mark on a plate. The plate cannot be one constant
 * colour: a white band across a dark card reads as a hole cut in the card, and a white-on-
 * transparent mark disappears into a white ground. So the ground has to follow the mark, and the
 * only place the mark can be read is its own bytes.
 *
 * WHAT IS MEASURED, AND WHERE. The card's map is frontend/data/card-images-og.json. For every
 * record that has a url, this downloads that url once, reads it through sharp, and writes two
 * fields beside the url:
 *
 *   dominant  the average colour of the pixels the file actually draws (alpha >= 32), as #rrggbb
 *   ink       'light' or 'dark' - the mean luminance of those same pixels
 *
 * The card then tints its plate from `dominant` and, when the ink is light, takes the dark end of
 * that same colour so the mark still reads. A record that cannot be measured is left exactly as it
 * was and the plate falls back to the card's own surface; nothing is guessed at render time.
 *
 *   npm i --no-save sharp
 *   node scripts/covers/measure-mark-ink.js --plan      what is unmeasured, write nothing
 *   node scripts/covers/measure-mark-ink.js --run       measure everything unmeasured
 *   node scripts/covers/measure-mark-ink.js --remake    re-measure every record with a url
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');
const FILE = path.join(ROOT, 'frontend', 'data', 'card-images-og.json');
const args = new Set(process.argv.slice(2));
const HEX = (r, g, b) => '#' + [r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');

function readJson(file, dflt) { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (err) { return dflt; } }

async function measure(sharp, url) {
    const res = await fetch(url, { redirect: 'follow', signal: AbortSignal.timeout(15000), headers: { 'user-agent': 'Mozilla/5.0 (compatible; HuntYourTrack card build)' } });
    if (!res.ok) throw new Error('http ' + res.status);
    const buf = Buffer.from(await res.arrayBuffer());
    const { data, info } = await sharp(buf, { limitInputPixels: 40e6 }).resize(64, 64, { fit: 'inside', withoutEnlargement: true }).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    let n = 0, r = 0, g = 0, b = 0, lum = 0;
    for (let i = 0; i < data.length; i += 4) {
        if (data[i + 3] < 32) continue;
        const R = data[i], G = data[i + 1], B = data[i + 2];
        r += R; g += G; b += B; n++;
        lum += (0.2126 * R + 0.7152 * G + 0.0722 * B) / 255;
    }
    if (!n) throw new Error('nothing drawn');
    return { dominant: HEX(r / n, g / n, b / n), ink: lum / n >= 0.6 ? 'light' : 'dark', coverage: +(n / (info.width * info.height)).toFixed(2) };
}

(async () => {
    const map = readJson(FILE, {});
    const sharp = require('sharp');
    const keys = Object.keys(map).filter((k) => map[k] && map[k].url && (args.has('--remake') || !map[k].dominant));
    if (args.has('--plan')) {
        console.log(`${keys.length} records with a url are unmeasured; ${Object.keys(map).filter((k) => map[k] && map[k].dominant).length} measured`);
        return;
    }
    let done = 0, failed = 0;
    const queue = keys.slice();
    const worker = async () => {
        while (queue.length) {
            const key = queue.shift();
            try {
                const m = await measure(sharp, map[key].url);
                map[key] = Object.assign({}, map[key], m);
                done++;
            } catch (err) {
                map[key] = Object.assign({}, map[key], { ink: '', dominant: '', measureError: String(err.message || err).slice(0, 80) });
                failed++;
            }
        }
    };
    await Promise.all(Array.from({ length: 8 }, worker));
    fs.writeFileSync(FILE, JSON.stringify(map, null, 1) + '\n');
    console.log(`measured ${done}; unmeasurable ${failed}; ${Object.keys(map).filter((k) => map[k] && map[k].dominant).length} records now carry a colour`);
})();
