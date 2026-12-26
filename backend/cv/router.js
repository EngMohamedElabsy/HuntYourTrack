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
const analyse = require('./analyse');

const { refuseUnknown } = require('../lib/body-keys');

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
// (database/mongodb/ats_keywords.json) extends the built-in lists above.
try {
  const curated = JSON.parse(fs.readFileSync(path.resolve(__dirname, '..', '..', 'database', 'mongodb', 'ats_keywords.json'), 'utf8'));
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

/* The keys the analyze routes read. A CV is the one body where a dropped key is silent and
   expensive: a caller that posted `cvText` instead of `text` used to get a 200 back with nothing in
   it. The file itself arrives as the multipart field `file`, and multer refuses any other file field
   by name, so only the text fields are checked here. */
const ANALYZE_KEYS = ['text', 'sample'];

let indexCache = null;

/** Build the matching index once per dataset and reuse it, so a CV check is fast. */
async function getIndex(mode) {
  const catalogue = await loadCatalogue(mode);
  const stamp = `${mode}:${catalogue.courses.length}:${catalogue.postings.length}:${catalogue.postings[0] ? catalogue.postings[0].id : ''}`;
  if (indexCache && indexCache.stamp === stamp) return indexCache;
  // The index and the run live in ./analyse, which has no server dependencies: the same
  // two functions run in the browser against data/cv-index.json.
  const index = Object.assign({ stamp }, analyse.buildIndex(catalogue));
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
    refuseUnknown('A CV', req.body, ANALYZE_KEYS);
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

  /* One analysis, two ways to receive it.
   *
   * runAnalysis does the work and returns the same payload for both routes. The
   * stream route passes an emit function, so every stage is reported the moment it
   * has run - the file read, each skill as it is found, the match, the gaps - and
   * the page can show the machine working instead of a spinner. The JSON route
   * passes nothing and answers once, which is what a script wants.
   */
  async function runAnalysis(req, emit = null) {
    const started = Date.now();
    const say = (event) => { if (emit) { try { emit(event); } catch (err) { /* a dead client must not fail the run */ } } };

    const tRead = Date.now();
    const input = await readInput(req);
    const readMs = Date.now() - tRead;
    const words = input.text.split(/\s+/).filter(Boolean).length;
    say({ stage: 'read', status: 'done', ms: readMs, characters: input.text.length, words, file: input.file });

    const tIndex = Date.now();
    const index = await getIndex(mode);
    const indexMs = Date.now() - tIndex;
    const { catalogue, postings } = index;
    say({
      stage: 'index', status: 'done', ms: indexMs,
      courses: catalogue.courses.length, postings: postings.length,
    });

    // Everything below is analyse.run: the skills, the ranking, the gaps and the course
    // for each gap. It is the same function the static page calls with the shipped index,
    // so the two surfaces cannot answer differently.
    return analyse.run({
      text: input.text,
      file: input.file,
      index,
      mode,
      readMs,
      indexMs,
      startedAt: started,
      emit,
    });
  }

  router.post('/cv/analyze', receiveUpload, async (req, res, next) => {
    try {
      res.json(await runAnalysis(req));
    } catch (err) {
      next(err);
    }
  });

  /* The same analysis, reported stage by stage as NDJSON: one JSON object per line.
   * The page reads the body as it arrives, so each line is a step that has already
   * run by the time it is printed. */
  router.post('/cv/analyze/stream', receiveUpload, async (req, res) => {
    res.status(200);
    res.set({
      'Content-Type': 'application/x-ndjson; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Accel-Buffering': 'no',
    });
    res.flushHeaders();
    const send = (event) => {
      res.write(`${JSON.stringify(event)}\n`);
      if (typeof res.flush === 'function') res.flush();
    };
    try {
      const result = await runAnalysis(req, send);
      send({ stage: 'result', status: 'done', result });
    } catch (err) {
      // The status line is already sent, so the failure travels as an event.
      send({
        stage: 'error',
        status: 'failed',
        code: err.status || 500,
        message: err.message || 'The CV could not be analyzed.',
      });
    }
    res.end();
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
      refuseUnknown('CV text', req.body, ['text']);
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

module.exports = { createCvRouter, TRACK_KEYWORDS, ANALYZE_KEYS };
