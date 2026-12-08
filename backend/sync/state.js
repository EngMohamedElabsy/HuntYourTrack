'use strict';
/**
 * Live state of the sync that is running right now, so the admin page can show
 * the run instead of staring at a spinner. One process, one run at a time.
 */
let current = null;

const EMPTY = {
  active: false,
  runId: null,
  phase: 'idle',
  currentSource: null,
  sourcesDone: 0,
  sourcesTotal: null,
  rowsSeen: 0,
  added: 0,
  updated: 0,
  staled: 0,
  unchanged: 0,
  errors: [],
  startedAt: null,
  finishedAt: null,
  trigger: null,
  mode: null,
};

function reserve(extra = {}) {
  const runId = `sync-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  current = {
    ...EMPTY,
    ...extra,
    active: true,
    runId,
    phase: 'starting',
    startedAt: new Date().toISOString(),
  };
  return runId;
}

function update(patch) {
  if (current) Object.assign(current, patch);
  return current;
}

function finish(patch = {}) {
  if (!current) return null;
  const errors = [...(current.errors || []), ...(patch.errors || [])];
  Object.assign(current, patch, {
    active: false,
    // a run that hit errors is not "done": the admin screen needs to see that plainly
    phase: errors.length ? 'failed' : (patch.phase || 'done'),
    errors,
    finishedAt: new Date().toISOString(),
  });
  return current;
}

function fail(message) {
  if (!current) return null;
  current.active = false;
  current.phase = 'failed';
  current.errors = [...(current.errors || []), String(message)];
  current.finishedAt = new Date().toISOString();
  return current;
}

function status() {
  return current ? { ...current } : { ...EMPTY };
}

function isActive() {
  return !!(current && current.active);
}

/** One plain sentence for the end of the run, e.g. "Added 412 rows from ... in 3.1s." */
function summarise(run) {
  if (!run) return 'No sync has run yet.';
  const sources = run.sources || [];
  const failed = sources.filter((s) => (s.errors || []).length).length || ((run.errors || []).length ? 1 : 0);
  const biggest = sources.slice().sort((a, b) => (b.added || 0) - (a.added || 0))[0];
  const bits = [];
  if (run.added) bits.push(`Added ${run.added} row${run.added === 1 ? '' : 's'}${biggest && biggest.added ? ` from ${biggest.source}` : ''}`);
  else bits.push('Added nothing');
  if (run.updated) bits.push(`updated ${run.updated}`);
  if (run.staled) bits.push(`marked ${run.staled} stale`);
  if (failed) bits.push(`${failed} source${failed === 1 ? '' : 's'} failed`);
  if (!run.updated && !run.staled && !failed && !run.added) bits.push('nothing changed');
  const seconds = run.durationMs ? `${(run.durationMs / 1000).toFixed(1)}s` : 'no duration recorded';
  return `${bits.join(', ')} in ${seconds}.`;
}

module.exports = { reserve, update, finish, fail, status, isActive, summarise, EMPTY };
