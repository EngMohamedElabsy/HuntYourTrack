'use strict';
/**
 * CV routes: a real read of an uploaded CV, then the jobs and internships the
 * CV can actually go for, plus the skills worth learning next and a course for
 * each. Deterministic, no model calls, and it runs in lite mode.
 */
const express = require('express');
const multer = require('multer');

const { extract, normalise, MAX_BYTES } = require('./text');
const { loadCatalogue } = require('./source');
const { SAMPLE_TEXT, SAMPLE_FILENAME } = require('./sample');
const match = require('./match');

const fs = require('fs');
const path = require('path');

const TRACK_KEYWORDS = {
  'ai-deeplearning': ['python', 'pytorch', 'tensorflow', 'machine learning', 'deep learning', 'cnn', 'transformer', 'pandas', 'numpy', 'nlp'],
  cybersecurity: ['wireshark', 'nmap', 'siem', 'splunk', 'penetration testing', 'soc', 'cryptography', 'incident response', 'firewall'],
  'cloud-devops': ['docker', 'kubernetes', 'terraform', 'aws', 'gcp', 'azure', 'ci/cd', 'linux', 'bash', 'ansible'],
  'fullstack-web': ['javascript', 'typescript', 'react', 'node.js', 'express', 'mongodb', 'postgresql', 'html5', 'css3', 'rest api'],
  'data-science': ['sql', 'tableau', 'power bi', 'statistics', 'r', 'data visualization', 'excel', 'etl'],
};

// The curated ATS lexicon that shipped with the project
// (database/nosql/ats_keywords.json) extends the built-in lists above.
try {
  const curated = JSON.parse(fs.readFileSync(path.resolve(__dirname, '..', '..', 'database', 'nosql', 'ats_keywords.json'), 'utf8'));
  for (const [track, keywords] of Object.entries(curated)) {
    if (!TRACK_KEYWORDS[track] || !Array.isArray(keywords)) continue;
    TRACK_KEYWORDS[track] = Array.from(new Set([
      ...TRACK_KEYWORDS[track],
      ...keywords.map((k) => String(k).toLowerCase()),
    ]));
  }
} catch (err) {
  // the built-in lists stand on their own if the curated file is missing
}

function httpError(status, message) {
  const err = new Error(message);
  err.status = status;
  return err;
}

let indexCache = null;

/** Build the matching index once per dataset and reuse it, so a CV check is fast. */
async function getIndex(mode) {
  const catalogue = await loadCatalogue(mode);
  const stamp = `${mode}:${catalogue.courses.length}:${catalogue.postings.length}:${catalogue.postings[0] ? catalogue.postings[0].id : ''}`;
  if (indexCache && indexCache.stamp === stamp) return indexCache;
  const postings = match
    .normalisePostings(catalogue.postings)
    .filter((p) => /^https?:\/\//i.test(String(p.applyUrl || '')));
  const vocab = match.buildVocabulary([
    ...catalogue.courses.map((c) => c.skills),
    ...postings.map((p) => p.skills.map((s) => s.display)),
  ]);
  const index = {
    stamp,
    catalogue,
    postings,
    vocab,
    idf: match.buildIdf(postings),
    courseIndex: match.buildCourseIndex(catalogue.courses),
  };
  indexCache = index;
  return index;
}

function createCvRouter({ mode = 'full' } = {}) {
  const router = express.Router();
  const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_BYTES, files: 1 } });

  function receiveUpload(req, res, next) {
    if (!req.is('multipart/form-data')) return next();
    return upload.single('file')(req, res, (err) => {
      if (!err) return next();
      if (err.code === 'LIMIT_FILE_SIZE') {
        return next(httpError(413, 'The file is larger than 5MB. Trim the CV or export a smaller PDF.'));
      }
      return next(httpError(400, `The upload could not be read (${err.message}).`));
    });
  }

  async function readInput(req) {
    if (req.file) {
      const out = await extract(req.file.buffer, req.file.originalname, req.file.mimetype);
      return {
        text: out.text,
        file: {
          name: req.file.originalname,
          bytes: req.file.size,
          type: req.file.mimetype,
          kind: out.kind,
          pages: out.pages || null,
        },
      };
    }
    const wantsSample = String(req.query.sample || '') === '1' || String((req.body || {}).sample || '') === 'true';
    if (wantsSample) {
      return {
        text: SAMPLE_TEXT,
        file: { name: SAMPLE_FILENAME, bytes: Buffer.byteLength(SAMPLE_TEXT), type: 'text/plain', kind: 'txt', sample: true },
      };
    }
    const posted = (req.body || {}).text;
    if (typeof posted === 'string' && posted.trim()) {
      return {
        text: normalise(posted),
        file: { name: 'pasted-text.txt', bytes: Buffer.byteLength(posted), type: 'text/plain', kind: 'txt', pasted: true },
      };
    }
    throw httpError(400, 'No CV received. Upload a PDF, DOCX or TXT as the "file" form field, post JSON {"text": "..."}, or call /api/v1/cv/analyze?sample=1 for the built-in sample.');
  }

  router.post('/cv/analyze', receiveUpload, async (req, res, next) => {
    const started = Date.now();
    try {
      const input = await readInput(req);
      const index = await getIndex(mode);
      const { catalogue, postings, vocab, idf, courseIndex } = index;
      const found = match.findSkills(input.text, vocab);
      const tiebreak = (a, b) => {
        const at = String(a.posting.title || '');
        const bt = String(b.posting.title || '');
        if (at !== bt) return at.localeCompare(bt);
        return String(a.posting.id).localeCompare(String(b.posting.id));
      };
      // Which ten postings are shown: the highest weighted fit, so a posting that
      // lists one skill cannot take a place from one that lists ten.
      const ranked = match.rankPostings(postings, found, idf)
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
      const matches = shown.map((row, i) => ({
        rank: i + 1,
        type: row.posting.type,
        id: row.posting.id,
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

      const words = input.text.split(/\s+/).filter(Boolean).length;
      const gaps = match.buildGaps(ranked, idf, courseIndex, catalogue.courses, 8);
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
      res.json({
        success: true,
        mode,
        engine: 'deterministic skill overlap with idf weighting; no model calls',
        ranking: 'the ten postings shown are the ones with the highest fitScore, which is the share of a posting\'s skill weight the CV covers, smoothed by the weight of a typical posting so a posting that lists one skill cannot outrank one that lists ten; the rows are then ordered by matchScore, the plain share of the skills that posting lists that the CV shows, so every percentage equals the skills printed beside it; weightedScore is the same overlap weighted by how rare each skill is',
        file: input.file,
        text: { characters: input.text.length, words, preview: input.text.slice(0, 600) },
        skills,
        profile: {
          skills,
          skillCount: found.size,
          yearsExperience: match.extractYears(input.text),
          education: match.extractEducation(input.text),
        },
        matches,
        gaps,
        learnNext: gaps.map((gap) => ({ skill: gap.skill, course: gap.course, note: gap.note })),
        scanned: postings.length,
        postings: postings.length,
        totalMatches: matches.length,
        atsScore,
        atsScoreMax: 100,
        atsScoreBasis,
        catalogue: {
          courses: catalogue.courses.length,
          postings: postings.length,
          jobs: postings.filter((p) => p.type === 'job').length,
          internships: postings.filter((p) => p.type === 'internship').length,
          skills: vocab.size,
        },
        tookMs: Date.now() - started,
      });
    } catch (err) {
      next(err);
    }
  });

  router.get('/cv/sample', (req, res) => {
    res.json({
      success: true,
      mode,
      sample: {
        filename: SAMPLE_FILENAME,
        kind: 'txt',
        characters: SAMPLE_TEXT.length,
        text: SAMPLE_TEXT,
        downloadUrl: '/api/v1/cv/sample.txt',
        analyzeUrl: '/api/v1/cv/analyze?sample=1',
      },
    });
  });

  router.get('/cv/sample.txt', (req, res) => {
    res.set('Content-Disposition', `attachment; filename="${SAMPLE_FILENAME}"`);
    res.type('text/plain; charset=utf-8').send(SAMPLE_TEXT);
  });

  // The onboarding card posts CV text here; in lite mode this used to answer 501.
  router.post('/cv/parse-keywords', async (req, res, next) => {
    try {
      const text = String((req.body || {}).text || '');
      if (!text.trim()) throw httpError(400, 'CV text is required.');
      const catalogue = await loadCatalogue(mode);
      const vocab = match.buildVocabulary(catalogue.courses.map((c) => c.skills));
      const found = match.findSkills(text, vocab);
      const lowered = text.toLowerCase();
      const matchedKeywords = {};
      let recommendedTrack = 'ai-deeplearning';
      let maxCount = -1;
      for (const [track, keywords] of Object.entries(TRACK_KEYWORDS)) {
        const hits = keywords.filter((k) => lowered.includes(k));
        matchedKeywords[track] = hits;
        if (hits.length > maxCount) {
          maxCount = hits.length;
          recommendedTrack = track;
        }
      }
      res.json({
        success: true,
        mode,
        matchedKeywords,
        recommendedTrack,
        totalMatches: Math.max(maxCount, found.size),
        atsMatchScore: Math.min(100, Math.round((found.size / 12) * 100)),
        skills: [...found.values()].sort((a, b) => a.localeCompare(b)),
        engine: 'deterministic keyword matcher (no external AI call)',
      });
    } catch (err) {
      next(err);
    }
  });

  router.get('/cv/ats-keywords', async (req, res, next) => {
    try {
      const catalogue = await loadCatalogue(mode);
      const counts = new Map();
      for (const course of catalogue.courses) {
        for (const skill of new Set((course.skills || []).map(match.normSkill))) {
          if (!skill) continue;
          counts.set(skill, (counts.get(skill) || 0) + 1);
        }
      }
      const keywords = [...counts.entries()]
        .sort((a, b) => (b[1] - a[1]) || a[0].localeCompare(b[0]))
        .slice(0, 60)
        .map(([skill, courses]) => ({ skill, courses }));
      res.json({ success: true, mode, source: `catalogue skills (${mode})`, keywords, trackLexicon: TRACK_KEYWORDS });
    } catch (err) {
      next(err);
    }
  });

  return router;
}

module.exports = { createCvRouter, TRACK_KEYWORDS };
