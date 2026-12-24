/**
 * HuntYourTrack - Courses Controller
 * Serves paginated verified course catalogs from MongoDB (with JSON fallback).
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { getMongoDb, getMysqlPool } = require('../config/db');
const env = require('../config/env');
const { resolveUser } = require('../middleware/auth');
const verification = require('../lib/completion-verification');
const { sendJSON, handleFailure, handleError, handleNotFound, handleBadRequest } = require('../middleware/error.middleware');
const { arabicPattern } = require('../lib/arabic-fold');

/* The catalogue the fallback reads. The harvest writes database/registry/courses-catalog.json - the
   seed's input, and the copy the pipeline keeps in step - so that is the one to read. A tree
   without it (the published site, which ships only frontend/) falls back to the shipped excerpt,
   so the API answers instead of returning an empty list. Resolved per call, because a scrape can
   put the harvest copy on disk after the server started. */
const CATALOGUE_FILES = [
    path.join(__dirname, '..', '..', 'database', 'registry', 'courses-catalog.json'),
    path.join(__dirname, '..', '..', 'frontend', 'data', 'courses-catalog.json')
];
const catalogueFile = () => CATALOGUE_FILES.find((file) => fs.existsSync(file)) || null;

function parsePagination(query) {
    const page = Math.max(1, parseInt(query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(query.limit, 10) || 20));
    return { page, limit, skip: (page - 1) * limit };
}

function filterCoursesInMemory(courses, query) {
    let filtered = courses;
    if (query.faculty && query.faculty !== 'all') {
        filtered = filtered.filter(c => c.faculty === query.faculty);
    }
    if (query.track && query.track !== 'all') {
        filtered = filtered.filter(c => c.track === query.track);
    }
    if (query.level && query.level !== 'all') {
        filtered = filtered.filter(c => c.level && c.level.toLowerCase() === query.level.toLowerCase());
    }
    if (query.region && query.region !== 'all') {
        filtered = filtered.filter(c => (c.region || 'Global').toLowerCase() === query.region.toLowerCase());
    }
    if (query.language && query.language !== 'all') {
        filtered = filtered.filter(c => (c.language || 'English').toLowerCase() === query.language.toLowerCase());
    }
    if (query.q) {
        const term = query.q.trim().toLowerCase();
        const isAi = (term === 'ai');
        filtered = filtered.filter(c => {
            const title = (c.title || '').toLowerCase();
            const provider = (c.provider || c.institution || '').toLowerCase();
            const desc = (c.description || '').toLowerCase();
            const track = (c.track || '').toLowerCase();
            const skills = (c.skills || []).join(' ').toLowerCase();

            if (isAi) {
                return /\bai\b/.test(title) || /\bai\b/.test(desc) || /\bai\b/.test(skills) ||
                       title.includes('artificial intelligence') || desc.includes('artificial intelligence') ||
                       title.includes('deep learning') || title.includes('machine learning') ||
                       track.includes('ai') || title.includes('langchain') || title.includes('neural');
            }

            /* The same fold the other two matchers use (backend/lib/arabic-fold.js): lite folds
               through arabicMatches and the Mongo filter folds through arabicPattern, and this
               in-memory branch was the one that did not, so أ did not find ا here and did there.
               The pattern is applied per token and not to the whole query, because the query is
               split on whitespace and a folded whole-query string would stop matching two words
               that each match on their own. A term with no Arabic in it takes the same path it
               always did: arabicPattern leaves a Latin character as itself. */
            const tokens = term.split(/\s+/).filter(Boolean);
            const hay = [title, provider, desc, track, skills].join(' ');
            return tokens.every(tok => new RegExp(arabicPattern(tok), 'i').test(hay));
        });
    }
    return filtered;
}

async function getCoursesList(req, res, query = {}) {
    try {
        /* ?all=1 is the contract this list advertises: app.js answers it for /courses by name
           ("every row in one page"), and the catalogue page's client asks for it first and reads a
           paged answer as a partial one - so a page that ignored it sent that client off to walk
           sixty pages of two hundred, which is the request storm the catalogue page was paying for.
           One page, no skip, no limit, and totalPages 1 says so. */
        const wantsAll = String(query.all || '') === '1';
        const { page, limit, skip } = wantsAll ? { page: 1, limit: 0, skip: 0 } : parsePagination(query);
        const db = await getMongoDb();

        if (db) {
            const col = db.collection('courses');
            const filter = {};
            if (query.faculty && query.faculty !== 'all') filter.faculty = query.faculty;
            if (query.track && query.track !== 'all') filter.track = query.track;
            if (query.level && query.level !== 'all') {
                const escapedLevel = query.level.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
                filter.level = new RegExp(`^${escapedLevel}$`, 'i');
            }
            if (query.region && query.region !== 'all') {
                const escapedRegion = query.region.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
                filter.region = new RegExp(`^${escapedRegion}$`, 'i');
            }
            if (query.language && query.language !== 'all') {
                const escapedLang = query.language.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
                filter.language = new RegExp(`^${escapedLang}$`, 'i');
            }
            if (query.q) {
                /* The same word typed two ways is one word: أ and ا, ة and ه, ى and ي. The pattern
                   below is the account-name fold written as character classes (backend/lib/
                   arabic-fold.js), so the catalogue needs no folded column and no reindex, and the
                   rule cannot drift from the one the people search uses. A term with no Arabic in
                   it is escaped and used exactly as before. */
                const rx = new RegExp(arabicPattern(query.q), 'i');
                filter.$or = [{ title: rx }, { provider: rx }, { description: rx }, { track: rx }, { skills: rx }];
            }

            const cursor = col.find(filter, { projection: { _id: 0 } });
            const [total, items] = await Promise.all([
                col.countDocuments(filter),
                (wantsAll ? cursor : cursor.skip(skip).limit(limit)).toArray()
            ]);

            return sendJSON(res, 200, {
                success: true,
                page: wantsAll ? 1 : page,
                limit: wantsAll ? items.length : limit,
                total,
                totalPages: wantsAll ? 1 : Math.max(1, Math.ceil(total / limit)),
                count: items.length,
                courses: items
            });
        }

        const catalogue = catalogueFile();
        if (!catalogue) {
            return sendJSON(res, 200, { success: true, page, limit, total: 0, totalPages: 1, count: 0, courses: [] });
        }
        const allCourses = JSON.parse(fs.readFileSync(catalogue, 'utf-8'));
        const filtered = filterCoursesInMemory(allCourses, query);
        const total = filtered.length;
        const items = wantsAll ? filtered : filtered.slice(skip, skip + limit);

        return sendJSON(res, 200, {
            success: true,
            page: wantsAll ? 1 : page,
            limit: wantsAll ? items.length : limit,
            total,
            totalPages: wantsAll ? 1 : Math.max(1, Math.ceil(total / limit)),
            count: items.length,
            courses: items
        });
    } catch (err) {
        return handleError(res, err, 'Failed to fetch courses catalog');
    }
}

async function getCourseById(req, res, id) {
    try {
        const db = await getMongoDb();
        if (db) {
            const course = await db.collection('courses').findOne({ id }, { projection: { _id: 0 } });
            if (!course) return handleNotFound(res, `Course with ID ${id}`);
            return sendJSON(res, 200, { success: true, course });
        }

        const catalogue = catalogueFile();
        if (!catalogue) {
            return handleNotFound(res, 'Course');
        }
        const courses = JSON.parse(fs.readFileSync(catalogue, 'utf-8'));
        const course = courses.find(c => c.id === id);

        if (!course) {
            return handleNotFound(res, `Course with ID ${id}`);
        }

        return sendJSON(res, 200, { success: true, course });
    } catch (err) {
        return handleError(res, err, 'Failed to retrieve course details');
    }
}

function getRoadmapTree(req, res) {
    return sendJSON(res, 200, {
        success: true,
        faculty: 'Faculty of Computers & Artificial Intelligence',
        tracks: [
            { id: 'ai-deeplearning', name: 'Artificial Intelligence & Deep Learning', phasesCount: 4 },
            { id: 'cybersecurity', name: 'Cybersecurity & SOC Operations', phasesCount: 4 },
            { id: 'cloud-devops', name: 'Cloud Architecture & DevOps', phasesCount: 4 },
            { id: 'fullstack-web', name: 'Full-Stack Web Engineering', phasesCount: 4 }
        ]
    });
}

const CERTIFICATE_PATTERNS = [
    /^https:\/\/(www\.)?coursera\.org\/(verify|account\/accomplishments)\/[A-Za-z0-9_-]+/i,
    /^https:\/\/courses\.edx\.org\/certificates\/[A-Za-z0-9_-]+/i,
    /^https:\/\/cs50\.harvard\.edu\/certificates\/[A-Za-z0-9_-]+/i,
    /^https:\/\/(www\.)?credly\.com\/badges\/[A-Za-z0-9-]+/i,
    /^https:\/\/(www\.)?freecodecamp\.org\/certification\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_-]+/i
];

const GITHUB_REPO_PATTERN = /^https:\/\/(www\.)?github\.com\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+\/?$/i;

/**
 * Resolve the course a verification is about, by external id or numeric id, and
 * hand back the id every mode stores and binds a quiz to.
 */
async function resolveCourse(pool, courseId) {
    const numeric = /^\d+$/.test(String(courseId)) ? Number(courseId) : -1;
    const [rows] = await pool.execute(
        'SELECT id, external_id, title, provider_name, level FROM courses WHERE external_id = ? OR id = ? LIMIT 1',
        [String(courseId), numeric]
    );
    if (!rows.length) return null;
    const row = rows[0];
    return { ...row, canonicalId: String(row.external_id || row.id) };
}

/**
 * GET /api/v1/courses/:id/quiz
 *
 * The quiz is built from the stored course row, so its answer key exists only
 * on the server, inside the signed quizId. A client sends back option indexes
 * and nothing else.
 */
async function getCourseQuiz(req, res, courseId) {
    const user = await resolveUser(req).catch(() => null);
    if (!user) {
        return sendJSON(res, 401, {
            success: false,
            error: 'Authentication required.',
            message: 'Sign in to take a course assessment.'
        });
    }

    const pool = await getMysqlPool();
    if (!pool) {
        return sendJSON(res, 503, {
            success: false,
            error: 'A database is required to build a quiz.',
            message: 'Assessments are built from the stored catalogue, so they are not available in lite mode.'
        });
    }

    let course;
    let skills;
    let providers;
    let skillPool;
    try {
        course = await resolveCourse(pool, courseId);
        if (!course) return handleNotFound(res, 'Course');
        const [skillRows] = await pool.execute('SELECT skill FROM course_skills WHERE course_id = ?', [course.id]);
        skills = skillRows.map((r) => r.skill);
        const [providerRows] = await pool.execute('SELECT DISTINCT provider_name FROM courses ORDER BY RAND() LIMIT 12');
        providers = providerRows.map((r) => r.provider_name);
        const [skillPoolRows] = await pool.execute('SELECT DISTINCT skill FROM course_skills ORDER BY RAND() LIMIT 40');
        skillPool = skillPoolRows.map((r) => r.skill);
    } catch (err) {
        console.error('[quiz] could not read the catalogue:', err && (err.code || err.message));
        return sendJSON(res, 500, {
            success: false,
            error: 'The assessment could not be built.',
            message: 'The catalogue could not be read. Try again.'
        });
    }

    let quiz;
    try {
        quiz = verification.issueQuiz({
            course: { ...course, id: course.canonicalId, skills },
            providers,
            skills: skillPool,
            userId: user.id,
            secret: env.auth.secret
        });
    } catch (err) {
        return handleFailure(res, err, 'The assessment could not be built. Try again.', { success: false });
    }

    return sendJSON(res, 200, {
        success: true,
        courseId: course.canonicalId,
        quizId: quiz.quizId,
        expiresAt: quiz.expiresAt,
        questions: quiz.questions
    });
}

/**
 * POST /api/v1/courses/:id/verify
 *
 * Who you are comes from the session; whether you passed is decided by
 * backend/lib/completion-verification.js. The request body can carry
 * verificationType, evidenceUrl, quizId and answers, and nothing else that
 * matters: an email, a user id or a score in the body is ignored.
 */
async function verifyCourseCompletion(req, res, courseId, body) {
    const user = await resolveUser(req).catch(() => null);
    if (!user) {
        return sendJSON(res, 401, {
            success: false,
            verified: false,
            error: 'Authentication required.',
            message: 'Sign in to record a course completion.'
        });
    }

    let payload;
    try {
        payload = JSON.parse(body || '{}');
    } catch {
        return handleBadRequest(res, 'Invalid JSON payload for course verification.');
    }

    let type;
    try {
        type = verification.normalizeType(payload.verificationType);
    } catch (err) {
        return handleFailure(res, err, 'The verification type could not be read. Send certificate_url, github_project or quiz.', { success: false, verified: false });
    }

    const pool = await getMysqlPool();
    if (!pool) {
        return sendJSON(res, 503, {
            success: false,
            verified: false,
            error: 'A database is required to record a verification.',
            message: 'Completion verification is stored in MySQL, so it is not available in lite mode.'
        });
    }

    let course;
    try {
        course = await resolveCourse(pool, courseId);
    } catch (err) {
        console.error('[verify] could not read the course:', err && (err.code || err.message));
        return sendJSON(res, 500, {
            success: false,
            verified: false,
            error: 'The verification could not be recorded.',
            message: 'The catalogue could not be read. Try again.'
        });
    }
    // A certificate or a repository URL does not need a catalogue row to be
    // checked, and this endpoint answered for ids the catalogue does not hold
    // before the change; a quiz does, because its questions come from the row.
    if (!course && type === 'quiz') return handleNotFound(res, 'Course');
    const courseKey = course ? course.canonicalId : String(courseId);

    let verdict;
    try {
        verdict = type === 'quiz'
            ? verification.gradeQuiz({
                quizId: payload.quizId,
                answers: payload.answers,
                courseId: courseKey,
                userId: user.id,
                secret: env.auth.secret
            })
            : verification.evidenceVerdict(type, payload.evidenceUrl);
    } catch (err) {
        return handleFailure(res, err, 'The verification could not be read. Try again.', { success: false, verified: false });
    }

    const evidenceUrl = type === 'quiz' ? null : (String(payload.evidenceUrl || '').trim() || null);
    const status = verdict.verified ? 'verified' : 'rejected';
    const verificationId = `ver_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
    const score = verdict.score === undefined ? null : verdict.score;

    // No .catch on the write on purpose: a result the caller cannot see stored
    // is not a verification, so a failed write answers 500 instead of success.
    //
    // verified_at comes from the database clock (NOW()) rather than a Date built
    // in this process. This pool is not pinned to a timezone, so mysql2 formats a
    // JS Date in the Node process's zone; on a host that is not UTC the column
    // then holds a wall clock the readers interpret as UTC, and the row reports a
    // time two hours into the future next to its own created_at. NOW() uses the
    // session zone, which is the same clock CURRENT_TIMESTAMP fills created_at
    // from, so the two columns of one row agree whatever the process zone is.
    try {
        await pool.execute(
            `INSERT INTO completion_verifications (id, user_id, course_id, verification_type, evidence_url, score, verified_status, verified_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, IF(? = 'verified', NOW(), NULL))
             ON DUPLICATE KEY UPDATE verification_type = VALUES(verification_type), evidence_url = VALUES(evidence_url), score = VALUES(score), verified_status = VALUES(verified_status), verified_at = VALUES(verified_at)`,
            [verificationId, user.id, courseKey, type, evidenceUrl, score, status, status]
        );
    } catch (err) {
        console.error('[verify] could not record the verification:', err && (err.code || err.message));
        return sendJSON(res, 500, {
            success: false,
            verified: false,
            error: 'The verification could not be recorded.',
            message: 'Your evidence was checked but the result could not be saved. Try again.'
        });
    }

    return sendJSON(res, verdict.verified ? 200 : 422, {
        success: verdict.verified,
        verified: verdict.verified,
        message: verdict.message,
        verification: {
            id: verificationId,
            courseId: courseKey,
            verificationType: type,
            evidenceUrl,
            score,
            status,
            verifiedAt: verdict.verified ? new Date().toISOString() : null
        }
    });
}

module.exports = {
    filterCoursesInMemory,
    getCoursesList,
    getCourseById,
    getRoadmapTree,
    getCourseQuiz,
    verifyCourseCompletion
};
