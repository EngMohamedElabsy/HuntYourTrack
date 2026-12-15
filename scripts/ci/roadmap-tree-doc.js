#!/usr/bin/env node
'use strict';
/**
 * The roadmap tree, written from the ladders.
 *
 * docs/reference/roadmaps/COMPUTERS_AND_AI_ROADMAP_TREE.md used to be a hand-written tree of course names
 * that no longer all existed: seven of its names were not in the catalogue, and nothing in it
 * pointed at a row. The ladders are the data now, so the tree is generated from them and every
 * step it prints is a catalogue row with an id. Do not hand-edit the page: edit the ladders.
 *
 *   node scripts/ci/roadmap-tree-doc.js           # rewrite the page
 *   node scripts/ci/roadmap-tree-doc.js --check   # fail if the page is out of date
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const LADDERS_PATH = path.join(ROOT, 'frontend/data/track-ladders.json');
const CATALOGUE_PATH = path.join(ROOT, 'frontend/data/courses-catalog.json');
const OUT_PATH = path.join(ROOT, 'docs/reference/roadmaps/COMPUTERS_AND_AI_ROADMAP_TREE.md');
const CHECK = process.argv.includes('--check');

const ladders = JSON.parse(fs.readFileSync(LADDERS_PATH, 'utf8'));
const catalogue = JSON.parse(fs.readFileSync(CATALOGUE_PATH, 'utf8'));
const byId = new Map();
for (const row of catalogue) if (row && row.id) byId.set(String(row.id), row);

const gaps = (ladders.meta && Array.isArray(ladders.meta.gaps)) ? ladders.meta.gaps : [];
let layerTotal = 0;
let nodeTotal = 0;
let courseTotal = 0;

function cell(s) { return String(s == null ? '' : s).replace(/\|/g, '\\|').replace(/\n/g, ' '); }

const out = [];
out.push('# The roadmap tree');
out.push('');
out.push('Generated from `frontend/data/track-ladders.json` by `node scripts/ci/roadmap-tree-doc.js`.');
out.push('The ladders are the data; this page is what they say. Do not hand-edit it.');
out.push('');
out.push('A family is a track family in the catalogue. A layer is a stage of the path, in order. A step is');
out.push('what a student does in that stage, and the courses under a step are real rows of');
out.push('`frontend/data/courses-catalog.json`, printed with the id the catalogue gives them.');
out.push('`scripts/ci/verify-track-ladders.js` fails the build when a step names a course that does not');
out.push('resolve, so nothing on this page is a course that does not exist.');
out.push('');
out.push('The path is HuntYourTrack\'s own recommendation. It is not a requirement or a stated');
out.push('prerequisite of any provider or university, and it is not drawn from a provider syllabus.');
out.push('');

for (const ladder of ladders.tracks || []) {
  layerTotal += (ladder.layers || []).length;
  nodeTotal += (ladder.layers || []).reduce((n, l) => n + ((l.nodes || []).length), 0);
  courseTotal += (ladder.layers || []).reduce((n, l) => n + ((l.steps || []).length), 0);
}

out.push(`${(ladders.tracks || []).length} families · ${layerTotal} layers · ${nodeTotal} steps · ${courseTotal} courses`);
out.push('');
out.push('| # | Family | Layers | Steps | Courses | Where a step has no course |');
out.push('|---|---|---|---|---|---|');
(ladders.tracks || []).forEach((ladder, i) => {
  const steps = (ladder.layers || []).reduce((n, l) => n + ((l.steps || []).length), 0);
  const nodes = (ladder.layers || []).reduce((n, l) => n + ((l.nodes || []).length), 0);
  const own = gaps.filter((g) => g.family === ladder.id).length;
  out.push(`| ${i + 1} | ${cell(ladder.name)} | ${(ladder.layers || []).length} | ${nodes} | ${steps} | ${own ? own + ' named below' : '—'} |`);
});
out.push('');

(ladders.tracks || []).forEach((ladder, i) => {
  out.push(`## ${i + 1}. ${ladder.name}`);
  out.push('');
  if (ladder.tagline) { out.push(`_${ladder.tagline}_`); out.push(''); }
  for (const layer of ladder.layers || []) {
    out.push(`### Layer ${layer.n} — ${layer.name}${layer.fork ? ' (pick one)' : ''}`);
    out.push('');
    if (layer.blurb) { out.push(`${layer.blurb}`); out.push(''); }
    out.push('| Step | Courses |');
    out.push('|---|---|');
    for (const node of layer.nodes || []) {
      const courses = (node.courses || []).map((cid) => {
        const row = byId.get(String(cid));
        return row ? `${cell(row.title)} — ${cell(row.provider)} \`${cid}\`` : `${cid} (does not resolve)`;
      });
      out.push(`| **${cell(node.name)}** | ${courses.length ? courses.join('<br>') : '—'} |`);
    }
    const missing = gaps.filter((g) => g.family === ladder.id && Number(g.layer) === Number(layer.n));
    for (const g of missing) {
      out.push(`| **${cell(g.node)}** | _the catalogue holds no course for this step: ${cell(g.why)}_ |`);
    }
    out.push('');
  }
});

out.push('## Where the catalogue has nothing');
out.push('');
if (!gaps.length) {
  out.push('Every step in every layer is backed by a catalogue course.');
} else {
  out.push(`${gaps.length} step${gaps.length === 1 ? '' : 's'} across ${new Set(gaps.map((g) => g.family)).size} families have no honest course in the catalogue.`);
  out.push('The ladder says so instead of filling the step with a course that is not about it.');
  out.push('');
  out.push('| Family | Layer | Step |');
  out.push('|---|---|---|');
  for (const g of gaps) out.push(`| ${cell(g.family)} | ${g.layer}. ${cell(g.layerName)} | ${cell(g.node)} |`);
}
out.push('');
out.push('## Regenerating');
out.push('');
out.push('```');
out.push('node scripts/ci/roadmap-tree-doc.js          # rewrite this page from the ladders');
out.push('node scripts/ci/roadmap-tree-doc.js --check  # fail if it is out of date');
out.push('node scripts/ci/verify-track-ladders.js      # every step is a real catalogue course');
out.push('```');
out.push('');

const text = out.join('\n');
if (CHECK) {
  const current = fs.existsSync(OUT_PATH) ? fs.readFileSync(OUT_PATH, 'utf8') : '';
  if (current !== text) {
    console.error('docs/reference/roadmaps/COMPUTERS_AND_AI_ROADMAP_TREE.md is out of date: run node scripts/ci/roadmap-tree-doc.js');
    process.exit(1);
  }
  console.log('roadmap tree doc: up to date');
  process.exit(0);
}
fs.writeFileSync(OUT_PATH, text);
console.log(`roadmap tree doc: wrote ${OUT_PATH} (${text.split('\n').length} lines, ${nodeTotal} steps, ${courseTotal} courses)`);
