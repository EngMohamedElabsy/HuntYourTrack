#!/usr/bin/env node
'use strict';
/**
 * Every step on the roadmap is a course the catalogue actually ships.
 *
 * The ladders in frontend/data/track-ladders.json are authored: a person chose the order and
 * the courses. The catalogue is the only thing that decides whether a course exists, so this
 * check resolves every step against frontend/data/courses-catalog.json and fails the build when
 * one does not resolve, when the title or provider a ladder prints has drifted from the row, or
 * when a step would never reach a student (wrong language, a degree programme page, a track the
 * ladder does not claim, or a title its own layer's pattern does not match).
 *
 * It also holds the shape the plan is built on: up to five layers per family, three nodes in every
 * layer (a layer may hold two only where the file itself declares the missing step under
 * meta.gaps, because the catalogue holds no honest course for it), and every node behind a real
 * course. A hole that is declared and a hole that is not are different things: the first is the
 * plan telling the truth, the second is the plan quietly thinning out.
 *
 *   node scripts/ci/verify-track-ladders.js          # gate
 *   node scripts/ci/verify-track-ladders.js --print  # gate, then every ladder, layer by layer
 *
 * Exit code 1 on any failure. Nothing here rewrites the data.
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const LADDERS_PATH = path.join(ROOT, 'frontend/data/track-ladders.json');
const CATALOGUE_PATH = path.join(ROOT, 'frontend/data/courses-catalog.json');
const PRINT = process.argv.includes('--print');

/* a row that is not a course a person can start: a degree or programme page, a provider landing
   page, an exam dump. The ladders must not name one of these as a step. */
const NOT_A_COURSE = /\b(bachelor|master of|master in|master'?s|masters|m[aá]ster|mestrado|phd|doctor of|doctora|diplomado|diploma in|associate degree|graduate certificate|b\.?sc|m\.?sc|mba|pgdm|hons|oferta|estudios de|admisi[oó]n|admission|tuition|open day|exam prep|test prep|esame|learning cent(er|re)|professional services|career explorer)\b/i;

const problems = [];
const fail = (msg) => problems.push(msg);
const readJson = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));

function main() {
  const ladders = readJson(LADDERS_PATH);
  const catalogue = readJson(CATALOGUE_PATH);
  const byId = new Map();
  for (const row of catalogue) if (row && row.id) byId.set(String(row.id), row);

  if (!ladders || !Array.isArray(ladders.tracks) || !ladders.tracks.length) {
    fail('track-ladders.json has no tracks: the gate would pass without checking anything');
    return report();
  }

  /* which catalogue track value each ladder answers for: one value, one ladder */
  /* the file's own declaration of where the catalogue has nothing to offer. A layer may hold two
     nodes only when it is declared here, and a declaration that no longer matches a thin layer
     is stale and fails too. */
  const declaredGaps = new Map();
  const declaredPerLayer = new Map();
  for (const g of (ladders.meta && Array.isArray(ladders.meta.gaps) ? ladders.meta.gaps : [])) {
    const layerKey = `${g.family}|${g.layer}`;
    const key = `${layerKey}|${String(g.node || '')}`;
    if (declaredGaps.has(key)) fail(`meta.gaps declares ${key} twice`);
    if (!String(g.node || '').trim()) fail(`meta.gaps: ${layerKey} declares a gap with no step name`);
    if (!String(g.why || '').trim()) fail(`meta.gaps: ${layerKey} declares a gap with no reason`);
    declaredGaps.set(key, g);
    declaredPerLayer.set(layerKey, (declaredPerLayer.get(layerKey) || 0) + 1);
  }
  const usedGaps = new Set();
  const LAYERS_PER_FAMILY = 5;
  const NODES_PER_LAYER = 3;

  const claimed = new Map();
  let layers = 0;
  let steps = 0;
  const perFamily = [];

  for (const ladder of ladders.tracks) {
    const id = String(ladder.id || '');
    if (!id) { fail('a ladder has no id'); continue; }
    const tracks = (ladder.courseTracks || []).map((t) => String(t).trim()).filter(Boolean);
    if (!tracks.length) fail(`${id}: claims no catalogue track, so no student ever lands on it`);
    for (const t of tracks) {
      if (claimed.has(t)) fail(`"${t}" is claimed by both ${claimed.get(t)} and ${id}`);
      else claimed.set(t, id);
    }
    const draws = (ladder.drawsOn || []).map((t) => String(t).trim()).filter(Boolean);
    const allowed = new Set(tracks.concat(draws));

    const seenCourses = new Set();
    const seenLayers = new Set();
    let expect = 1;
    let familySteps = 0;
    let familyNodes = 0;

    for (const layer of ladder.layers || []) {
      const n = Number(layer.n);
      if (!Number.isFinite(n) || n < 1) { fail(`${id}: a layer has no layer number`); continue; }
      if (seenLayers.has(n)) fail(`${id}: layer ${n} is numbered twice`);
      seenLayers.add(n);
      if (n !== expect) fail(`${id}: layers are numbered ${n} where ${expect} was due`);
      expect = n + 1;
      if (!String(layer.name || '').trim()) fail(`${id} layer ${n}: the layer has no name`);

      const patterns = ((layer.match || {}).any || []).map((p) => {
        try { return new RegExp(p, 'i'); } catch (e) { fail(`${id} layer ${n}: "${p}" is not a pattern`); return null; }
      }).filter(Boolean);

      /* a stage whose courses the catalogue files in another family says so on the layer, and
         the check reads that declaration instead of trusting the ladder's own claim */
      for (const t of (layer.drawsOn || [])) allowed.add(String(t).trim());
      const list = Array.isArray(layer.steps) ? layer.steps : [];
      const layerKey = `${id}|${n}`;
      const declaredCount = declaredPerLayer.get(layerKey) || 0;
      /* a stage the catalogue cannot pay for at all says so: every one of its steps is declared a
         hole, and the layer is drawn empty rather than deleted from the path */
      if (!list.length && declaredCount < NODES_PER_LAYER) fail(`${id} layer ${n}: the layer names no course`);
      layers += 1;

      /* the nodes are what the student sees side by side: a layer that holds two is a hole, and
         only a declared one may pass */
      const nodes = Array.isArray(layer.nodes) ? layer.nodes : [];
      /* one hole per missing step, named: a layer that lost two steps declares two, and may then
         draw one. What it may not do is draw fewer than it declared, or hold a course in a step it
         declared empty. */
      const floor = Math.max(0, NODES_PER_LAYER - declaredCount);
      if (nodes.length < floor) {
        fail(`${id} layer ${n} "${layer.name}": ${nodes.length} node${nodes.length === 1 ? '' : 's'}, `
          + (declaredCount ? `${declaredCount} gap(s) declared so ${floor} expected` : `the plan needs ${floor} and no gap is declared`));
      }
      if (nodes.length > 4) fail(`${id} layer ${n}: ${nodes.length} nodes is a list, not a step`);
      if (layer.fork && nodes.length < 2) fail(`${id} layer ${n}: marked as a fork with one node`);
      familyNodes += nodes.length;
      const nodeCourses = new Set();
      for (const node of nodes) {
        const name = String(node.name || '').trim();
        if (!name) { fail(`${id} layer ${n}: a node has no name`); continue; }
        const courses = Array.isArray(node.courses) ? node.courses.map(String) : [];
        if (!courses.length) fail(`${id} layer ${n} "${name}": the node names no course, so it is a hole`);
        const nodePatterns = (Array.isArray(node.match) ? node.match : []).map((p) => {
          try { return new RegExp(p, 'i'); } catch (e) { fail(`${id} layer ${n} "${name}": "${p}" is not a pattern`); return null; }
        }).filter(Boolean);
        const gapKey = `${layerKey}|${name}`;
        if (declaredGaps.has(gapKey)) fail(`${id} layer ${n}: step "${name}" is declared a gap and also holds courses`);
        for (const cid of courses) {
          if (nodeCourses.has(cid)) fail(`${id} layer ${n}: ${cid} sits in two nodes of the same layer`);
          nodeCourses.add(cid);
          if (!list.some((s) => String(s.course || '') === cid)) {
            fail(`${id} layer ${n} "${name}": ${cid} is not in the layer's steps, so the node would print nothing`);
          }
          const row = byId.get(cid);
          if (row && nodePatterns.length && !nodePatterns.some((rx) => rx.test(String(row.title || '')))) {
            fail(`${id} layer ${n} "${name}": ${cid} ("${row.title}") does not match the step's own pattern`);
          }
        }
      }
      for (const s of list) {
        if (!nodeCourses.has(String(s.course || ''))) {
          fail(`${id} layer ${n}: ${s.course} is a step that belongs to no node, so no student reaches it`);
        }
      }

      for (const step of list) {
        steps += 1;
        familySteps += 1;
        const slug = String(step.course || '').trim();
        if (!slug) { fail(`${id} layer ${n}: a step names no course id`); continue; }
        const row = byId.get(slug);
        if (!row) { fail(`${id} layer ${n}: "${slug}" does not resolve in courses-catalog.json`); continue; }
        if (seenCourses.has(slug)) fail(`${id}: ${slug} appears twice in one ladder`);
        seenCourses.add(slug);
        if (String(row.title || '') !== String(step.title || '')) {
          fail(`${id} layer ${n}: ${slug} is titled "${row.title}" in the catalogue, the ladder says "${step.title}"`);
        }
        if (String(row.provider || '') !== String(step.provider || '')) {
          fail(`${id} layer ${n}: ${slug} is by "${row.provider}" in the catalogue, the ladder says "${step.provider}"`);
        }
        if (String(row.language || '').trim().toLowerCase() !== 'english') {
          fail(`${id} layer ${n}: ${slug} ("${row.title}") is recorded in ${row.language || 'no language'}, so the English plan can never print it`);
        }
        if (NOT_A_COURSE.test(String(row.title || ''))) {
          fail(`${id} layer ${n}: ${slug} ("${row.title}") is a programme page, not a course a student starts`);
        }
        if (!allowed.has(String(row.track || ''))) {
          fail(`${id} layer ${n}: ${slug} is filed under "${row.track}", which this ladder neither claims nor draws on`);
        }
        if (patterns.length && !patterns.some((rx) => rx.test(String(row.title || '')))) {
          fail(`${id} layer ${n}: ${slug} ("${row.title}") does not match the layer's own pattern, so the canvas would count a step the plan does not hold`);
        }
      }
    }
    if (!familySteps) fail(`${id}: the ladder names no course at all`);
    /* A ladder may hold fewer stages than the five the plan is built on, and it may not hold more.
       The case that exists is a family whose last stage found nothing in the catalogue: dropping it
       leaves a path of four stages that all hold a course, where keeping it printed a fifth stage
       with nothing behind it. What no ladder may do is end on a stage with no course in it - the
       empty stage the plan draws is for a stage someone adds by hand, not for a shipped path. */
    const layerCount = (ladder.layers || []).length;
    if (layerCount > LAYERS_PER_FAMILY) {
      fail(`${id}: ${layerCount} layers, the plan holds ${LAYERS_PER_FAMILY}`);
    }
    if (!layerCount) fail(`${id}: the ladder holds no layer`);
    const last = ladder.layers[layerCount - 1] || {};
    if (!(Array.isArray(last.nodes) ? last.nodes.length : 0)) {
      fail(`${id}: the last stage "${String(last.name || '')}" holds no course, so the path ends on an empty step`);
    }
    perFamily.push({ id, family: tracks[0], layers: (ladder.layers || []).length, nodes: familyNodes, steps: familySteps });
  }

  /* every family the catalogue files a real course under has to answer to a ladder: the empty
     state that says "nobody has written this path" is the thing this whole file removes. A
     family of one or two mis-filed rows is reported and not treated as a missing path. */
  const counts = new Map();
  for (const row of catalogue) {
    const t = String((row && row.track) || '').trim();
    if (t) counts.set(t, (counts.get(t) || 0) + 1);
  }
  const uncovered = [...counts.entries()].filter(([t]) => !claimed.has(t)).sort((a, b) => b[1] - a[1]);
  const missing = uncovered.filter(([, n]) => n >= 3);
  if (missing.length) {
    fail(`${missing.length} track famil${missing.length === 1 ? 'y has' : 'ies have'} a path-less catalogue and no ladder: `
      + missing.map(([t, n]) => `${t} (${n})`).join(', '));
  }
  const coveredCourses = [...counts.entries()]
    .filter(([t]) => claimed.has(t))
    .reduce((sum, [, n]) => sum + n, 0);

  for (const [key, g] of declaredGaps.entries()) {
    const family = ladders.tracks.find((t) => String(t.id) === String(g.family)) || {};
    const found = (family.layers || []).find((l) => Number(l.n) === Number(g.layer));
    const holds = found && (found.nodes || []).some((node) => String(node.name) === String(g.node));
    if (holds) fail(`meta.gaps declares ${key} as a hole, but that step holds courses: the declaration is stale`);
  }

  if (PRINT) {
    for (const ladder of ladders.tracks) {
      console.log(`\n${ladder.id} — ${ladder.name}`);
      for (const layer of ladder.layers || []) {
        console.log(`  ${layer.n}. ${layer.name}${layer.fork ? ' [forks]' : ''}  (${(layer.nodes || []).length} nodes)`);
        for (const node of layer.nodes || []) {
          console.log(`      ▸ ${node.name}`);
          for (const cid of node.courses || []) {
            const step = (layer.steps || []).find((s) => String(s.course) === String(cid)) || {};
            console.log(`          · ${step.title} — ${step.provider}  (${cid})`);
          }
        }
      }
    }
  }

  const totalCourses = [...counts.values()].reduce((a, b) => a + b, 0);
  const familiesCovered = [...counts.keys()].filter((t) => claimed.has(t)).length;
  const nodeTotal = perFamily.reduce((sum, f) => sum + f.nodes, 0);
  const thin = perFamily.filter((f) => f.layers !== 5 || f.nodes < f.layers * 3).map((f) => `${f.id} (${f.layers} layers, ${f.nodes} nodes)`);
  console.log(`track ladders: ${ladders.tracks.length} ladders, ${layers} layers, ${nodeTotal} nodes, ${steps} steps, every step resolved against the catalogue`);
  if (thin.length) console.log(`ladders holding a declared hole: ${thin.join(', ')}`);
  console.log(`families with a ladder: ${familiesCovered} of ${counts.size} (${coveredCourses} of ${totalCourses} catalogue courses are in a family that has a path)`);
  if (uncovered.length) {
    console.log('families with no ladder (fewer than 3 courses, reported not enforced): '
      + uncovered.map(([t, n]) => `${t} (${n})`).join(', '));
  }
  return report();
}

function report() {
  if (!problems.length) {
    console.log('OK: every ladder step is a real catalogue course, in the language the plan prints, under the track the ladder claims.');
    return 0;
  }
  console.error(`\nFAIL: ${problems.length} problem${problems.length === 1 ? '' : 's'} in frontend/data/track-ladders.json\n`);
  for (const p of problems) console.error('  - ' + p);
  return 1;
}

process.exit(main());
