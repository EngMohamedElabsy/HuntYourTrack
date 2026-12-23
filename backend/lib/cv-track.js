'use strict';
/**
 * The track a CV points at, from the skills the check found in it.
 *
 * One rule, and it is the wizard's rule (frontend/js/onboarding-flow.js, analyseCvText): a track's
 * authored ladder names the skills it is built on, in `layers[].match.any`, and the track whose
 * ladder names the most of the skills the reader found is the one the CV points at. The first
 * ladder wins a tie, so the same CV always answers the same track.
 *
 * The track id a ladder stands for is its first `courseTracks` entry, which is the catalogue's own
 * key - the value career_track holds and the roadmap opens by. The ladder's `name` is the label a
 * reader sees.
 *
 * Why this is here rather than in the check itself: backend/cv/analyse.js is pure and is bundled
 * into the browser engine (scripts/build/build-cv-index.js), so it must not read a file. The track is a
 * fact about the account, not about the ranking, and it is written by the route that stores the
 * check, where the catalogue and the ladders are both on disk.
 *
 * The answer carries the skills it counted, so a page can print why instead of asserting a label.
 *
 * A track needs MIN_NAMED_SKILLS of its ladder's skills, not one: see the note on that constant.
 */
const fs = require('fs');
const path = require('path');
const env = require('../config/env');

const LADDERS_FILE = path.join(env.dataDir, 'track-ladders.json');

/* How many of a ladder's skills a CV has to name before the check calls it the CV's track.
 *
 * The ladder patterns are stems ('plant', 'water', 'cost'), so one shared word is a coincidence:
 * "underwater basket weaving" answers the agriculture ladder's 'water' and nothing else. Two named
 * skills is the same floor backend/cv/analyse.js puts on a posting before it is called a match, and
 * it is what a reader would accept as evidence for "this CV is about X". A CV that names only one
 * skill gets no track rather than a guess, and the page says so. */
const MIN_NAMED_SKILLS = 2;

let cached = null;

/** The ladders, read once. A missing or broken file is no tracks, not a crash: a CV check that
    cannot name a track still stores the CV, and the page says no track was named. */
function ladders() {
  if (cached) return cached;
  let tracks = [];
  try {
    const parsed = JSON.parse(fs.readFileSync(LADDERS_FILE, 'utf8'));
    tracks = Array.isArray(parsed && parsed.tracks) ? parsed.tracks : [];
  } catch (err) {
    tracks = [];
  }
  cached = tracks;
  return cached;
}

/** Every pattern one ladder names, compiled. A pattern the data cannot compile is skipped, the
    same way the wizard's reader skips it, so a typo in one layer cannot take the whole ladder out. */
function patternsOf(ladder) {
  const out = [];
  const layers = Array.isArray(ladder && ladder.layers) ? ladder.layers : [];
  for (const layer of layers) {
    const any = layer && layer.match && Array.isArray(layer.match.any) ? layer.match.any : [];
    for (const pattern of any) {
      try {
        out.push(new RegExp(String(pattern), 'i'));
      } catch (err) {
        /* a pattern the data cannot compile is not a match */
      }
    }
  }
  return out;
}

/**
 * The track these skills point at, or null when none of them is named by any ladder.
 *
 * @param {string[]} skills the skills the check found, in any case
 * @returns {{track: string, name: string, ladder: string, named: string[], matched: number, considered: number}|null}
 */
function trackForSkills(skills) {
  const list = (Array.isArray(skills) ? skills : [])
    .map((skill) => String(skill === undefined || skill === null ? '' : skill).trim())
    .filter(Boolean);
  if (!list.length) return null;

  let best = null;
  for (const ladder of ladders()) {
    const patterns = patternsOf(ladder);
    if (!patterns.length) continue;
    const named = list.filter((skill) => patterns.some((pattern) => pattern.test(skill)));
    /* Strictly greater, so the ladder listed first keeps a tie: the order in the data file is the
       tie-break, and it does not depend on how the skills happened to be sorted. */
    if (!best || named.length > best.named.length) best = { ladder, named };
  }
  if (!best || best.named.length < MIN_NAMED_SKILLS) return null;

  const courseTracks = Array.isArray(best.ladder.courseTracks) ? best.ladder.courseTracks : [];
  const track = String(courseTracks[0] || best.ladder.id || '').trim();
  if (!track) return null;
  return {
    track,
    name: String(best.ladder.name || track).trim(),
    ladder: String(best.ladder.id || '').trim(),
    named: best.named,
    matched: best.named.length,
    considered: list.length,
  };
}

/** Forget the file, for a test that points DATA_DIR somewhere else. */
function reload() {
  cached = null;
}

module.exports = { trackForSkills, reload, LADDERS_FILE, MIN_NAMED_SKILLS };
