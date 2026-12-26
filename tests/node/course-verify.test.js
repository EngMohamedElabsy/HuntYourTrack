'use strict';
/**
 * Completion verification: the server decides, the session identifies.
 *
 *   npm test
 *
 * Runs against the real Express app in lite mode, so it needs no MySQL and no
 * MongoDB. What it pins down:
 *   - a verification needs a session (401 without one);
 *   - a quiz is issued without its answer key and graded on the server;
 *   - a client cannot assert its own pass with `quizAnswers[].correct`;
 *   - a quiz issued to one account cannot be spent by another;
 *   - the stored row belongs to the session user, not to an email in the body.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

process.env.DATABASE_MODE = 'lite';
const STATE_FILE = path.join(os.tmpdir(), `hyt-verify-test-${process.pid}.json`);
process.env.LITE_STATE_FILE = STATE_FILE;

const { createApp } = require('../../backend/app');
const verification = require('../../backend/lib/completion-verification');

const DATA_DIR = path.join(__dirname, '..', '..', 'frontend', 'data');
const courses = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'courses-catalog.json'), 'utf8'));

// A course the quiz can be built from: a provider, a level, and at least one skill.
const COURSE = courses.find(
  (c) =>
    c &&
    c.provider &&
    Array.isArray(c.skills) &&
    c.skills.length >= 1 &&
    verification.LEVELS.some((l) => l.toLowerCase() === String(c.level || '').toLowerCase())
);
const COURSE_ID = String(COURSE.id);

let server;
let base;

const json = async (method, url, token, body) => {
  const res = await fetch(base + url, {
    method,
    headers: {
      ...(body ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  return { status: res.status, body: await res.json() };
};

// The lite store writes through a 50ms debounce (backend/lite/state.js), so a row
// reaches the state file a tick after the response that created it. Read it once and
// the test passes on a slow local disk and fails on a fresh runner, which is what
// happened on CI. Poll for the condition, bounded, with a message that says what was
// missing when it gives up.
const waitFor = async (check, { timeoutMs = 5000, intervalMs = 20, what = 'the condition' } = {}) => {
  const deadline = Date.now() + timeoutMs;
  let lastError = null;
  for (;;) {
    try {
      const value = check();
      if (value) return value;
    } catch (err) {
      lastError = err;
    }
    if (Date.now() >= deadline) {
      throw new Error(
        `waited ${timeoutMs}ms for ${what}${lastError ? ` (last read error: ${lastError.message})` : ''}`
      );
    }
    await new Promise((resolve) => setTimeout(resolve, intervalMs));
  }
};

const register = async (email) => {
  const out = await json('POST', '/api/v1/auth/register', null, {
    email,
    password: 'Passw0rd!2345',
    name: 'Verify Tester',
  });
  assert.strictEqual(out.status, 201, `register ${email}: ${JSON.stringify(out.body)}`);
  // The public user id is a uuid; the stored row is keyed by the numeric id.
  return { token: out.body.token, id: out.body.user.numericId, uuid: out.body.user.id };
};

// The answers a student who knows the course would give: read off the stored
// course, matched against the options the server handed out.
function correctAnswers(course, questions) {
  const answers = {};
  for (const q of questions) {
    if (/Which provider publishes/.test(q.prompt)) {
      answers[q.id] = q.options.indexOf(course.provider);
    } else if (/Which of these does/.test(q.prompt)) {
      answers[q.id] = q.options.findIndex((o) => (course.skills || []).includes(o));
    } else if (/What level is/.test(q.prompt)) {
      const level = String(course.level || '').toLowerCase();
      answers[q.id] = q.options.findIndex((o) => o.toLowerCase() === level);
    }
  }
  return answers;
}

function wrongAnswers(course, questions) {
  const right = correctAnswers(course, questions);
  const answers = {};
  for (const q of questions) {
    const correct = right[q.id];
    answers[q.id] = correct === 0 ? q.options.length - 1 : 0;
    if (answers[q.id] === correct) answers[q.id] = (correct + 1) % q.options.length;
  }
  return answers;
}

let user;
let other;

test.before(async () => {
  const app = createApp({ mode: 'lite' });
  await new Promise((resolve) => {
    server = app.listen(0, '127.0.0.1', resolve);
  });
  base = `http://127.0.0.1:${server.address().port}`;
  user = await register('verify-one@example.com');
  other = await register('verify-two@example.com');
});

test.after(async () => {
  if (server) await new Promise((resolve) => server.close(resolve));
  fs.rmSync(STATE_FILE, { force: true });
});

test('a verification needs a session', async () => {
  const quiz = await json('GET', `/api/v1/courses/${encodeURIComponent(COURSE_ID)}/quiz`, null);
  assert.strictEqual(quiz.status, 401);

  const verify = await json('POST', `/api/v1/courses/${encodeURIComponent(COURSE_ID)}/verify`, null, {
    verificationType: 'certificate_url',
    evidenceUrl: 'https://www.coursera.org/verify/ABC123',
  });
  assert.strictEqual(verify.status, 401);
});

test('the quiz is issued without its answer key', async () => {
  const out = await json('GET', `/api/v1/courses/${encodeURIComponent(COURSE_ID)}/quiz`, user.token);
  assert.strictEqual(out.status, 200);
  assert.ok(Array.isArray(out.body.questions));
  assert.ok(out.body.questions.length >= 2, 'at least two questions');
  assert.ok(out.body.quizId, 'a signed quizId');
  for (const q of out.body.questions) {
    assert.ok(q.id && q.prompt, 'question has an id and a prompt');
    assert.ok(Array.isArray(q.options) && q.options.length >= 3, 'at least three options');
    assert.strictEqual(q.correct, undefined, 'no per-question answer leaks');
  }
  const raw = JSON.stringify(out.body);
  assert.ok(!/"correct"/.test(raw), 'the response carries no correct flags');
  assert.ok(!/"answer"/.test(raw), 'the response carries no answers');
});

test('the server grades a correct quiz as passed', async () => {
  const quiz = await json('GET', `/api/v1/courses/${encodeURIComponent(COURSE_ID)}/quiz`, user.token);
  const answers = correctAnswers(COURSE, quiz.body.questions);
  const out = await json('POST', `/api/v1/courses/${encodeURIComponent(COURSE_ID)}/verify`, user.token, {
    verificationType: 'quiz',
    quizId: quiz.body.quizId,
    answers,
  });
  assert.strictEqual(out.status, 200, JSON.stringify(out.body));
  assert.strictEqual(out.body.verified, true);
  assert.strictEqual(out.body.verification.score, 100);
  assert.strictEqual(out.body.verification.status, 'verified');
});

test('the server grades a wrong quiz as failed', async () => {
  const quiz = await json('GET', `/api/v1/courses/${encodeURIComponent(COURSE_ID)}/quiz`, user.token);
  const out = await json('POST', `/api/v1/courses/${encodeURIComponent(COURSE_ID)}/verify`, user.token, {
    verificationType: 'quiz',
    quizId: quiz.body.quizId,
    answers: wrongAnswers(COURSE, quiz.body.questions),
  });
  assert.strictEqual(out.status, 422, JSON.stringify(out.body));
  assert.strictEqual(out.body.verified, false);
});

test('a client cannot assert its own pass', async () => {
  const out = await json('POST', `/api/v1/courses/${encodeURIComponent(COURSE_ID)}/verify`, user.token, {
    verificationType: 'quiz',
    quizAnswers: [{ correct: true }, { correct: true }, { correct: true }],
  });
  assert.strictEqual(out.status, 400, JSON.stringify(out.body));
  assert.notStrictEqual(out.body.verified, true, 'the claim was not accepted');
});

test('a quiz issued to one account cannot be spent by another', async () => {
  const quiz = await json('GET', `/api/v1/courses/${encodeURIComponent(COURSE_ID)}/quiz`, user.token);
  const out = await json('POST', `/api/v1/courses/${encodeURIComponent(COURSE_ID)}/verify`, other.token, {
    verificationType: 'quiz',
    quizId: quiz.body.quizId,
    answers: correctAnswers(COURSE, quiz.body.questions),
  });
  assert.strictEqual(out.status, 403, JSON.stringify(out.body));
});

test('certificate and repository URLs are judged by the server', async () => {
  const good = await json('POST', `/api/v1/courses/${encodeURIComponent(COURSE_ID)}/verify`, user.token, {
    verificationType: 'certificate_url',
    evidenceUrl: 'https://www.coursera.org/verify/ABC123xyz',
  });
  assert.strictEqual(good.status, 200, JSON.stringify(good.body));
  assert.strictEqual(good.body.verified, true);

  const bad = await json('POST', `/api/v1/courses/${encodeURIComponent(COURSE_ID)}/verify`, user.token, {
    verificationType: 'certificate_url',
    evidenceUrl: 'https://example.com/my-certificate.png',
  });
  assert.strictEqual(bad.status, 422);

  const repo = await json('POST', `/api/v1/courses/${encodeURIComponent(COURSE_ID)}/verify`, user.token, {
    verificationType: 'github_project',
    evidenceUrl: 'https://github.com/student/final-project',
  });
  assert.strictEqual(repo.status, 200);
});

test('an evidence URL is still checked for a course id the catalogue does not hold', async () => {
  // The student page posts a fixed demo id, and evidence types never needed a
  // catalogue row; a quiz does, and that case is covered above.
  const out = await json('POST', '/api/v1/courses/demo-course-not-in-catalogue/verify', user.token, {
    verificationType: 'certificate_url',
    evidenceUrl: 'https://www.coursera.org/verify/ABC123xyz',
  });
  assert.strictEqual(out.status, 200, JSON.stringify(out.body));
  assert.strictEqual(out.body.verification.courseId, 'demo-course-not-in-catalogue');
});

test('the stored row belongs to the session user, not to an email in the body', async () => {
  const out = await json('POST', `/api/v1/courses/${encodeURIComponent(COURSE_ID)}/verify`, user.token, {
    verificationType: 'github_project',
    evidenceUrl: 'https://github.com/student/final-project',
    email: 'someone-else@example.com',
    userId: 999999,
    score: 100,
  });
  assert.strictEqual(out.status, 200, JSON.stringify(out.body));

  const rowsIn = (state) => (state.completion_verifications || []).filter((r) => r.course_id === COURSE_ID);
  const state = await waitFor(
    () => {
      const parsed = JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'));
      return rowsIn(parsed).length >= 1 ? parsed : null;
    },
    { what: `a stored verification row for course ${COURSE_ID} in ${STATE_FILE}` }
  );
  const rows = rowsIn(state);
  assert.ok(rows.length >= 1, 'a verification row was stored');
  assert.ok(
    rows.every((r) => String(r.user_id) === String(user.id)),
    'every row belongs to the caller'
  );
  assert.ok(!JSON.stringify(state).includes('someone-else@example.com'), 'the body email was not used');
});

test('a tampered or expired quizId is refused', async () => {
  const secret = 'test-secret';
  const quiz = verification.issueQuiz({
    course: { ...COURSE, id: COURSE_ID },
    providers: ['Coursera', 'edX', 'Udacity', 'FutureLearn'],
    skills: ['python', 'sql', 'excel', 'figma'],
    userId: 'u1',
    secret,
  });
  const [body, sig] = quiz.quizId.split('.');
  const tampered = `${body}.${sig.slice(0, -2)}xx`;
  assert.throws(
    () => verification.gradeQuiz({ quizId: tampered, answers: {}, courseId: COURSE_ID, userId: 'u1', secret }),
    (err) => err.status === 400
  );

  const expired = verification.issueQuiz({
    course: { ...COURSE, id: COURSE_ID },
    providers: ['Coursera', 'edX', 'Udacity', 'FutureLearn'],
    skills: ['python', 'sql', 'excel', 'figma'],
    userId: 'u1',
    secret,
    now: Date.now() - verification.QUIZ_TTL_MS - 1000,
  });
  assert.throws(
    () => verification.gradeQuiz({ quizId: expired.quizId, answers: {}, courseId: COURSE_ID, userId: 'u1', secret }),
    (err) => err.status === 410
  );
});
