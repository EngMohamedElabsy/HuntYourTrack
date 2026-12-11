'use strict';
/**
 * The CV check itself: one text in, the postings it fits and the gaps it leaves out.
 *
 * This file is pure. It has no fs, no express, no database and no clock of its own: it
 * takes a text and a catalogue index and returns the answer. The server route calls it
 * with a catalogue read from lite mode or MySQL, and the browser calls it with the same
 * catalogue shipped as data/cv-index.json, so both surfaces run one implementation and
 * cannot drift apart. scripts/build-cv-index.js bundles this file and match.js into
 * frontend/js/cv-engine.js for the static site.
 */
const match = require('./match');

/* Everything the ranking needs, built once from a catalogue of courses and postings.
 * The server caches the result; the browser builds it on load from the shipped index. */
function buildIndex(catalogue) {
  const postings = match
    .normalisePostings(catalogue.postings)
    .filter((p) => /^https?:\/\//i.test(String(p.applyUrl || '')));
  const vocab = match.buildVocabulary([
    ...catalogue.courses.map((c) => c.skills),
    ...postings.map((p) => p.skills.map((s) => s.display)),
  ]);
  /* The shipped browser index holds only the courses the check can offer, so the true
   * totals travel with it: the page has to be able to say "141 of 10,241 courses" and
   * mean it. On the server they are counted from the catalogue itself. */
  const totals = catalogue.totals || {
    courses: catalogue.courses.length,
    coursesWithSkills: catalogue.courses.filter((c) => (c.skills || []).length).length,
    postings: postings.length,
    scanned: catalogue.postings.length,
    skills: vocab.size,
  };
  return {
    catalogue,
    postings,
    vocab,
    totals,
    idf: match.buildIdf(postings),
    courseFinder: match.createCourseFinder(catalogue.courses),
  };
}

/**
 * Run the check.
 *
 * options.text        the CV text, already extracted
 * options.file        what the text came out of, for the report
 * options.index       the result of buildIndex()
 * options.mode        'lite', 'full' or 'browser'
 * options.readMs      how long reading the text took, measured by the caller
 * options.indexMs     how long the catalogue took to load, measured by the caller
 * options.startedAt   when the caller started, so tookMs covers the whole request
 * options.emit        called with each stage event as it finishes, or null
 */
function run(options) {
  const text = String((options && options.text) || '');
  const file = (options && options.file) || null;
  const mode = (options && options.mode) || 'lite';
  const readMs = Number((options && options.readMs) || 0);
  const indexMs = Number((options && options.indexMs) || 0);
  const started = (options && options.startedAt) || Date.now();
  const index = (options && options.index) || buildIndex({ courses: [], postings: [] });
  const emit = (options && options.emit) || null;
  const { catalogue, postings, vocab, idf, courseFinder, totals } = index;
  const say = (event) => { if (emit) { try { emit(event); } catch (err) { /* a dead client must not fail the run */ } } };
  const words = text.split(/\s+/).filter(Boolean).length;

  const tSkills = Date.now();
  const found = match.findSkills(text, vocab, (skill, count) => {
    say({ stage: 'skill', status: 'found', skill, count });
  });
  const skillsMs = Date.now() - tSkills;
  say({ stage: 'skills', status: 'done', ms: skillsMs, found: found.size });

  const tRank = Date.now();
  // Only a posting that lists skills can be compared with the CV. The rest are
  // counted and reported as unscored: a title is not a list of requirements.
  const scored = match.rankPostings(postings, found, idf).filter((row) => row.basis === 'skills');
  const unscored = postings.length - scored.length;
  const tiebreak = (a, b) => {
    const at = String(a.posting.title || '');
    const bt = String(b.posting.title || '');
    if (at !== bt) return at.localeCompare(bt);
    return String(a.posting.id).localeCompare(String(b.posting.id));
  };
  // Which ten postings are shown: the highest weighted fit, so a posting that
  // lists one skill cannot take a place from one that lists ten.
  const ranked = scored
    .sort((a, b) => {
      if (b.fit !== a.fit) return b.fit - a.fit;
      if (b.score !== a.score) return b.score - a.score;
      return tiebreak(a, b);
    });
  // One row per posting: the same title at the same company is one row, so
  // ten matches still render as ten rows on the page.
  const seenPosting = new Set();
  const uniquePostings = ranked.filter((row) => {
    const key = `${String(row.posting.title || '').trim().toLowerCase()}|${String(row.posting.company || '').trim().toLowerCase()}`;
    if (seenPosting.has(key)) return false;
    seenPosting.add(key);
    return true;
  });
  // The order they are shown in is the order the page sorts by, so the API
  // and the card never disagree: the plain share of each posting's skills.
  const shown = uniquePostings.slice(0, 10).sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if (b.fit !== a.fit) return b.fit - a.fit;
    return tiebreak(a, b);
  });
  const rankMs = Date.now() - tRank;
  const matches = shown.map((row, i) => ({
    rank: i + 1,
    type: row.posting.type,
    id: row.posting.id,
    rowId: row.posting.rowId,
    externalId: row.posting.externalId || null,
    title: row.posting.title,
    company: row.posting.company,
    location: row.posting.location,
    applyUrl: row.posting.applyUrl,
    matchScore: Math.round(row.score * 100),
    score: Math.round(row.score * 100),
    fitScore: Math.round(row.fit * 100),
    weightedScore: Math.round((row.weighted === undefined ? row.score : row.weighted) * 100),
    matchedSkills: row.matched,
    missingSkills: row.missing,
    scoredOn: row.basis,
    reason: match.reasonFor(row),
  }));
  say({
    stage: 'match', status: 'done', ms: rankMs,
    scored: scored.length, shown: matches.length, unscored,
  });

  const tGaps = Date.now();
  const gaps = match.buildGaps(ranked, idf, courseFinder, 8);
  const gapsMs = Date.now() - tGaps;
  say({
    stage: 'gaps', status: 'done', ms: gapsMs,
    gaps: gaps.length, withCourse: gaps.filter((g) => g.course).length,
  });

  const skills = [...found.values()].sort((a, b) => a.localeCompare(b));
  // The headline figure for the overview tile and the card: the mean of the
  // percentages printed on the rows beside it. atsScoreBasis says so in
  // words, so the number can be explained from the page itself.
  const atsScore = matches.length
    ? Math.round(matches.reduce((sum, m) => sum + m.matchScore, 0) / matches.length)
    : null;
  const atsScoreBasis = matches.length
    ? `average of the match percentages across the ${matches.length} posting${matches.length === 1 ? '' : 's'} shown`
    : 'no posting in the catalogue came back with a working apply link, so there is no average to show';
  const coursesWithSkills = totals.coursesWithSkills;

  return {
    success: true,
    mode,
    engine: 'deterministic skill overlap with idf weighting; no model calls',
    ranking: 'the ten postings shown are the ones with the highest fitScore, which is the share of a posting\'s skill weight the CV covers, smoothed by the weight of a typical posting so a posting that lists one skill cannot outrank one that lists ten; the rows are then ordered by matchScore, the plain share of the skills that posting lists that the CV shows, so every percentage equals the skills printed beside it; weightedScore is the same overlap weighted by how rare each skill is',
    file: file,
    text: { characters: text.length, words, preview: text.slice(0, 600) },
    skills,
    profile: {
      skills,
      skillCount: found.size,
      yearsExperience: match.extractYears(text),
      education: match.extractEducation(text),
    },
    matches,
    gaps,
    learnNext: gaps.map((gap) => ({ skill: gap.skill, course: gap.course, note: gap.note })),
    // Every stage this request actually ran, in the order it ran, with what it
    // found. The page prints these lines; none of them is written by hand.
    stages: [
      { id: 'read', ms: readMs, characters: text.length, words, file: file },
      { id: 'index', ms: indexMs, courses: catalogue.courses.length, postings: postings.length },
      { id: 'skills', ms: skillsMs, found: found.size },
      { id: 'match', ms: rankMs, scored: scored.length, shown: matches.length, unscored },
      { id: 'gaps', ms: gapsMs, gaps: gaps.length, withCourse: gaps.filter((g) => g.course).length },
    ],
    scanned: postings.length,
    postings: postings.length,
    postingsWithSkills: scored.length,
    postingsWithoutSkills: unscored,
    totalMatches: matches.length,
    atsScore,
    atsScoreMax: 100,
    atsScoreBasis,
    catalogue: {
      courses: totals.courses,
      coursesWithSkills,
      postings: postings.length,
      jobs: postings.filter((p) => p.type === 'job').length,
      internships: postings.filter((p) => p.type === 'internship').length,
      skills: vocab.size,
    },
    tookMs: Date.now() - started,
  };
}

module.exports = { run, buildIndex };
