'use strict';
/**
 * The CV check itself: one text in, the postings it fits and the gaps it leaves out.
 *
 * This file is pure. It has no fs, no express, no database and no clock of its own: it
 * takes a text and a catalogue index and returns the answer. The server route calls it
 * with a catalogue read from lite mode or MySQL, and the browser calls it with the same
 * catalogue shipped as data/cv-index.json, so both surfaces run one implementation and
 * cannot drift apart. scripts/build/build-cv-index.js bundles this file and match.js into
 * frontend/js/cv-engine.js for the static site.
 */
const match = require('./match');

/* A posting has to ask for a real list before it can be called a match, and the CV has to
 * answer more than one of them. Below this, a shared skill is a coincidence rather than
 * evidence: see the note at the eligibility filter in run(). */
const MIN_LISTED_SKILLS = 5;
const MIN_MATCHED_SKILLS = 2;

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
  /* The shipped index carries the refusals it could not carry as courses: a skill whose
   * only candidate names it but is not about it, or names it only in a way the rule
   * refuses. The course itself is pruned (it can never be offered), so without this the
   * static build answered the same gap with "no course lists this skill or describes it",
   * which is a different and less true sentence than the server's. Reading them back here
   * keeps the two surfaces saying the same thing in the same words. */
  const finder = match.createCourseFinder(catalogue.courses);
  const refusals = (catalogue && catalogue.refusals) || null;
  /* The shipped map of answers, when this is the browser.
   *
   * The static page cannot search 10,063 courses: it ships a pruned catalogue. Run on that pool
   * alone, the finder answered "no course in the catalogue covers this" for AWS, C++, CNN, CRM,
   * Cybersecurity and fifteen other skills that the catalogue does cover, because the course that
   * covers them is not in the shipped pool. That is the nearest-thing lie inverted, and it is
   * worse: a student is told to give up on a gap the product could close.
   *
   * So scripts/build/skill-courses.js runs the same finder over the whole catalogue once, at build
   * time, and the shipped index carries its answers. Reading them back means the browser's "none"
   * is a statement about the catalogue, because that is the set it was computed over. A key the
   * map does not carry falls through to this pool's own finder, and then the sentence is about
   * this page's set, which is the only thing it can honestly say. */
  const answerMap = (catalogue && catalogue.courseMap) || null;
  const byId = new Map(catalogue.courses.map((c) => [String(c.id), c]));
  const courseFinder = (refusals || answerMap)
    ? Object.assign({}, finder, {
      find(key) {
        if (answerMap) {
          const entry = answerMap[key] || answerMap[match.canonicalSkill(key)];
          if (entry) {
            if (entry.none) {
              return { course: null, basis: null, refused: entry.refused || 'unindexed', why: entry.why || null };
            }
            const course = byId.get(String(entry.id));
            if (course) return { course, basis: entry.basis || 'skill' };
          }
        }
        const hit = finder.find(key);
        if (hit && (hit.course || hit.refused)) return hit;
        const shipped = refusals && (refusals[key] || refusals[match.canonicalSkill(key)]);
        return shipped ? { course: null, basis: null, refused: shipped.refused, why: shipped.why } : hit;
      },
    })
    : finder;

  return {
    catalogue,
    postings,
    vocab,
    totals,
    idf: match.buildIdf(postings),
    courseFinder,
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
  /* Eligibility, before anything is ranked. A posting that lists one or two skills
   * is not a match when the CV happens to share them, it is a coincidence of a short
   * list: on a Python and SQL CV the highest plain share in the catalogue was a
   * "Hardware Engineer" row that listed one skill. A posting has to ask for a real
   * list (MIN_LISTED) and the CV has to answer more than one of them (MIN_MATCHED)
   * before it can be shown at all. Measured on the shipped catalogue: 5 and 2 leave
   * 324 of the 2,254 postings that carry a skill list eligible for a plain software
   * CV, and the ten that come out are engineering roles rather than the three-skill
   * rows that 3 and 2 put on top. */
  const listedCount = (row) => row.matched.length + row.missing.length;
  const eligible = scored.filter((row) => listedCount(row) >= MIN_LISTED_SKILLS && row.matched.length >= MIN_MATCHED_SKILLS);
  const tiebreak = (a, b) => {
    const at = String(a.posting.title || '');
    const bt = String(b.posting.title || '');
    if (at !== bt) return at.localeCompare(bt);
    return String(a.posting.id).localeCompare(String(b.posting.id));
  };
  /* One number decides both what is shown and the order it is shown in: the plain
   * share of a posting's listed skills the CV covers, so the percentage on a row
   * always equals the skills printed beside it and the list never reads as sorted
   * by something the reader cannot see. The weighted fit only breaks a tie between
   * two postings the CV covers equally, and a longer list wins the next tie because
   * the same share of ten skills is stronger evidence than the same share of five. */
  const ranked = eligible.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if (b.fit !== a.fit) return b.fit - a.fit;
    if (listedCount(b) !== listedCount(a)) return listedCount(b) - listedCount(a);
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
  // Shown in the order they were chosen. There is no second sort: a list that is
  // picked by one number and printed by another reads as broken, and it was.
  const shown = uniquePostings.slice(0, 10);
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
    scored: scored.length, eligible: eligible.length, shown: matches.length, unscored,
  });

  const tGaps = Date.now();
  const gaps = match.buildGaps(ranked, idf, courseFinder, 8);
  const gapsMs = Date.now() - tGaps;
  say({
    stage: 'gaps', status: 'done', ms: gapsMs,
    gaps: gaps.length, withCourse: gaps.filter((g) => g.course).length,
  });

  const skills = [...found.values()].sort((a, b) => a.localeCompare(b));
  /* The headline figure for the overview tile and the card: the mean of the percentages
   * printed on the rows beside it. atsScoreBasis says what it is an average of, and says
   * in the same breath that it is an overlap with those postings rather than a grade on
   * the CV, because "56 out of 100" reads as a mark and this is not one. */
  const atsScore = matches.length
    ? Math.round(matches.reduce((sum, m) => sum + m.matchScore, 0) / matches.length)
    : null;
  /* "The postings shown" was false on the dashboard, where the ten rows this averages are not
   * the cards beside the tile: the tile sat next to a grid scored by another matcher. The
   * sentence now names the set the number is an average of, and the tile's own label says the
   * same thing, so the two cannot disagree. */
  const atsScoreBasis = matches.length
    ? `overlap with the ${matches.length} postings this check ranked highest: the average of their match percentages, each the share of that posting's listed skills your CV covers. It is not a mark on the CV, and it moves when the catalogue moves.`
    : 'no posting in the catalogue asked for five or more skills that this CV answers, so there is no overlap to average';
  const coursesWithSkills = totals.coursesWithSkills;

  return {
    success: true,
    mode,
    engine: 'deterministic skill overlap with idf weighting; no model calls',
    ranking: 'a posting is eligible only when it lists at least five skills and the CV answers at least two of them, so a shared skill on a one-line list cannot become a 100% match; the rows are then ordered by matchScore, the plain share of the skills that posting lists that the CV shows, and the same number is printed on the row, so every percentage equals the skills beside it; the weighted fit only breaks a tie between postings the CV covers equally, and a longer list breaks the next one',
    file: file,
    text: { characters: text.length, words, preview: text.slice(0, 600) },
    skills,
    profile: {
      skills,
      skillCount: found.size,
      yearsExperience: match.extractYears(text),
      education: match.extractEducation(text),
      languages: match.extractLanguages(text),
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
    postingsEligible: eligible.length,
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
