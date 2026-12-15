#!/usr/bin/env node
/**
 * Rebuild TRACK_SKILL_FALLBACK from the catalogue.
 *
 * The rule, and nothing beyond it: a track qualifies when it has at least ten rows and at least a
 * quarter of them publish a skill list. The skills kept are those appearing in at least 12% of that
 * track's publishing rows. Tracks that do not qualify get no entry, which is how the card ends up
 * saying nothing instead of guessing.
 *
 *   node scripts/enrichment/build-track-skills.js           # print
 *   node scripts/enrichment/build-track-skills.js --json    # machine readable
 */
const fs = require('fs');
const path = require('path');
const catalog = JSON.parse(fs.readFileSync(path.join(__dirname, '../../frontend/data/courses-catalog.json'), 'utf8'));
const rows = Array.isArray(catalog) ? catalog : (catalog.courses || []);
const total = new Map(), publishing = new Map(), counts = new Map();
for (const row of rows) {
    const track = String(row.track || '').trim();
    if (!track) continue;
    total.set(track, (total.get(track) || 0) + 1);
    const skills = (Array.isArray(row.skills) ? row.skills : []).filter(s => typeof s === 'string' && s.trim());
    if (!skills.length) continue;
    publishing.set(track, (publishing.get(track) || 0) + 1);
    const seen = new Set();
    for (const s of skills) {
        const key = s.trim();
        if (seen.has(key)) continue;
        seen.add(key);
        if (!counts.has(track)) counts.set(track, new Map());
        counts.get(track).set(key, (counts.get(track).get(key) || 0) + 1);
    }
}
const out = {};
for (const [track, n] of total) {
    const pub = publishing.get(track) || 0;
    if (n < 10 || pub < 10 || pub / n < 0.25) continue;
    const need = Math.max(5, Math.floor(pub * 0.12));
    const skills = [...(counts.get(track) || new Map())].filter(([, c]) => c >= need).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([s]) => s);
    if (skills.length) out[track] = { rows: n, publishing: pub, skills };
}
if (process.argv.includes('--json')) console.log(JSON.stringify(out, null, 2));
else {
    for (const [track, v] of Object.entries(out).sort()) console.log(`${track}: ${v.publishing}/${v.rows} rows publish skills -> ${v.skills.join(', ')}`);
    const skipped = [...total.keys()].filter(t => !out[t]).sort();
    console.log(`\nno fallback (${skipped.length} tracks): ${skipped.join(', ')}`);
}
