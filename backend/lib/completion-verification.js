'use strict';
/**
 * Completion verification, decided on the server.
 *
 * Two rules this file exists to keep:
 *   1. The client never says whether it passed. A certificate or repository URL
 *      is matched against the provider patterns here, and a quiz is issued by
 *      the server with its answer key signed into the token, so a client only
 *      ever sends back option indexes. There is no field a caller can set to
 *      claim a pass.
 *   2. The account is the one holding the session. Nothing in this file reads
 *      an email, a user id or a score out of the request body.
 *
 * Used by both modes: the full-mode controller (backend/controllers/courses.controller.js)
 * and the lite router (backend/lite/routes.js), so the two answer the same shape.
 */
const crypto = require('crypto');
const { ApiError } = require('./http');

const CERTIFICATE_PATTERNS = [
  /^https:\/\/(www\.)?coursera\.org\/(verify|account\/accomplishments)\/[A-Za-z0-9_-]+/i,
  /^https:\/\/courses\.edx\.org\/certificates\/[A-Za-z0-9_-]+/i,
  /^https:\/\/cs50\.harvard\.edu\/certificates\/[A-Za-z0-9_-]+/i,
  /^https:\/\/(www\.)?credly\.com\/badges\/[A-Za-z0-9-]+/i,
  /^https:\/\/(www\.)?freecodecamp\.org\/certification\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_-]+/i,
];

const GITHUB_REPO_PATTERN = /^https:\/\/(www\.)?github\.com\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+\/?$/i;

const TYPES = ['certificate_url', 'github_project', 'quiz'];
const LEVELS = ['Beginner', 'Intermediate', 'Advanced', 'Mixed'];
const QUIZ_TTL_MS = 30 * 60 * 1000;
const PASS_PERCENT = 67;
const MIN_ANSWERS = 2;

function normalizeType(value) {
  const type = String(value || '').trim().toLowerCase();
  if (!TYPES.includes(type)) {
    throw new ApiError(400, `verificationType must be one of: ${TYPES.join(', ')}.`);
  }
  return type;
}

function evidenceVerdict(type, evidenceUrl) {
  const url = String(evidenceUrl || '').trim();
  if (!url) throw new ApiError(400, `evidenceUrl is required for ${type}.`);
  if (type === 'certificate_url') {
    const ok = CERTIFICATE_PATTERNS.some((rx) => rx.test(url));
    return {
      verified: ok,
      score: null,
      message: ok
        ? 'Certificate URL matched a known provider certificate format.'
        : 'Certificate URL did not match a recognized verification format (for example coursera.org/verify/...).',
    };
  }
  const ok = GITHUB_REPO_PATTERN.test(url);
  return {
    verified: ok,
    score: null,
    message: ok
      ? 'GitHub repository URL matched the public repository format.'
      : 'Please provide a valid public GitHub repository URL (https://github.com/user/repo).',
  };
}

// --------------------------------------------------------------------- quiz

function randomInt(n) {
  return crypto.randomInt(n);
}

function shuffle(list) {
  const out = list.slice();
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = randomInt(i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

function sample(pool, count) {
  const clean = [...new Set((pool || []).filter(Boolean).map((v) => String(v)))];
  return shuffle(clean).slice(0, count);
}

/**
 * Build the question set from what the catalogue stores about the course.
 * There is no hand-written question bank in this project, and inventing one
 * would be content work nobody asked for: every question here is answerable
 * from the stored course row, which is also where the key comes from.
 */
function buildQuestions(course, pools = {}) {
  const questions = [];
  const key = {};
  const title = String(course.title || 'this course').slice(0, 120);

  const provider = String(course.provider_name || '').trim();
  const providerDistractors = sample((pools.providers || []).filter((p) => p !== provider), 3);
  if (provider && providerDistractors.length >= 2) {
    const options = shuffle([provider, ...providerDistractors]);
    key.q1 = options.indexOf(provider);
    questions.push({ id: 'q1', prompt: `Which provider publishes "${title}"?`, options });
  }

  const taught = [...new Set((course.skills || []).filter(Boolean).map((s) => String(s)))];
  const skillDistractors = sample((pools.skills || []).filter((s) => !taught.includes(s)), 3);
  if (taught.length && skillDistractors.length >= 2) {
    const right = taught[randomInt(taught.length)];
    const options = shuffle([right, ...skillDistractors]);
    key.q2 = options.indexOf(right);
    questions.push({ id: 'q2', prompt: `Which of these does "${title}" teach?`, options });
  }

  const level = LEVELS.find((l) => l.toLowerCase() === String(course.level || '').trim().toLowerCase());
  if (level) {
    const options = shuffle(LEVELS);
    key.q3 = options.indexOf(level);
    questions.push({ id: 'q3', prompt: `What level is "${title}"?`, options });
  }

  if (questions.length < MIN_ANSWERS) {
    throw new ApiError(409, 'This course does not store enough detail to build a quiz. Use a certificate or repository URL instead.');
  }
  return { questions, key };
}

function sign(payload, secret) {
  const body = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', String(secret)).update(body).digest('base64url');
  return `${body}.${sig}`;
}

function verifyToken(token, secret, now) {
  const [body, sig] = String(token || '').split('.');
  if (!body || !sig) throw new ApiError(400, 'quizId is missing or was not issued by this server.');
  const expected = crypto.createHmac('sha256', String(secret)).update(body).digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    throw new ApiError(400, 'quizId is missing or was not issued by this server.');
  }
  let payload;
  try {
    payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
  } catch {
    throw new ApiError(400, 'quizId is missing or was not issued by this server.');
  }
  if (!payload || typeof payload !== 'object' || !payload.k) {
    throw new ApiError(400, 'quizId is missing or was not issued by this server.');
  }
  if (Number(payload.e) < now) {
    throw new ApiError(410, 'This quiz has expired. Request a new one with GET /api/v1/courses/:id/quiz.', { code: 'QUIZ_EXPIRED' });
  }
  return payload;
}

function issueQuiz({ course, providers = [], skills = [], userId, secret, now = Date.now() }) {
  const { questions, key } = buildQuestions(course, { providers, skills });
  const expiresAt = now + QUIZ_TTL_MS;
  const quizId = sign({ c: String(course.id), u: String(userId), k: key, e: expiresAt }, secret);
  return { quizId, questions, expiresAt: new Date(expiresAt).toISOString() };
}

/**
 * Grade a submitted quiz. `answers` maps question id to the chosen option
 * index, nothing else. A payload carrying its own `correct` flags has no
 * quizId that verifies, so it is rejected before this point.
 */
function gradeQuiz({ quizId, answers, courseId, userId, secret, now = Date.now() }) {
  const payload = verifyToken(quizId, secret, now);
  if (payload.c !== String(courseId)) throw new ApiError(400, 'This quiz was issued for a different course.');
  if (payload.u !== String(userId)) throw new ApiError(403, 'This quiz was issued to another account.', { code: 'FORBIDDEN_OTHER_ACCOUNT' });

  const key = payload.k;
  const asked = Object.keys(key);
  const given = answers && typeof answers === 'object' && !Array.isArray(answers) ? answers : {};
  let correct = 0;
  let answered = 0;
  for (const qid of asked) {
    const value = given[qid];
    if (value === undefined || value === null || value === '') continue;
    const index = Number(value);
    if (!Number.isInteger(index)) throw new ApiError(400, `The answer to ${qid} must be an option index.`);
    answered += 1;
    if (index === key[qid]) correct += 1;
  }
  const score = Math.round((correct / asked.length) * 100);
  const verified = answered >= Math.min(MIN_ANSWERS, asked.length) && score >= PASS_PERCENT;
  return {
    verified,
    score,
    correct,
    asked: asked.length,
    answered,
    message: verified
      ? `Assessment passed (${score}%).`
      : `Assessment score (${score}%) did not meet the ${PASS_PERCENT}% passing threshold.`,
  };
}

module.exports = {
  CERTIFICATE_PATTERNS,
  GITHUB_REPO_PATTERN,
  TYPES,
  LEVELS,
  PASS_PERCENT,
  MIN_ANSWERS,
  QUIZ_TTL_MS,
  normalizeType,
  evidenceVerdict,
  buildQuestions,
  issueQuiz,
  gradeQuiz,
};
