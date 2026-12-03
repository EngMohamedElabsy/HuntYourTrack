/**
 * HuntYourTrack - Courses Controller
 * Serves paginated verified course catalogs from MongoDB (with JSON fallback).
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { getMongoDb, getMysqlPool } = require('../config/db');
const { sendJSON, handleError, handleNotFound, handleBadRequest } = require('../middleware/error.middleware');

const CATALOG_PATH = path.join(__dirname, '..', '..', 'database', 'nosql', 'courses-catalog.json');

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

            const tokens = term.split(/\s+/).filter(Boolean);
            const hay = [title, provider, desc, track, skills].join(' ');
            return tokens.every(tok => hay.includes(tok));
        });
    }
    return filtered;
}

async function getCoursesList(req, res, query = {}) {
    try {
        const { page, limit, skip } = parsePagination(query);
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
                const escaped = query.q.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
                const rx = new RegExp(escaped, 'i');
                filter.$or = [{ title: rx }, { provider: rx }, { description: rx }, { track: rx }, { skills: rx }];
            }

            const [total, items] = await Promise.all([
                col.countDocuments(filter),
                col.find(filter, { projection: { _id: 0 } }).skip(skip).limit(limit).toArray()
            ]);

            return sendJSON(res, 200, {
                success: true,
                page,
                limit,
                total,
                totalPages: Math.max(1, Math.ceil(total / limit)),
                count: items.length,
                courses: items
            });
        }

        if (!fs.existsSync(CATALOG_PATH)) {
            return sendJSON(res, 200, { success: true, page, limit, total: 0, totalPages: 1, count: 0, courses: [] });
        }
        const allCourses = JSON.parse(fs.readFileSync(CATALOG_PATH, 'utf-8'));
        const filtered = filterCoursesInMemory(allCourses, query);
        const total = filtered.length;
        const items = filtered.slice(skip, skip + limit);

        return sendJSON(res, 200, {
            success: true,
            page,
            limit,
            total,
            totalPages: Math.max(1, Math.ceil(total / limit)),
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

        if (!fs.existsSync(CATALOG_PATH)) {
            return handleNotFound(res, 'Course');
        }
        const courses = JSON.parse(fs.readFileSync(CATALOG_PATH, 'utf-8'));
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

async function verifyCourseCompletion(req, res, courseId, body) {
    try {
        const payload = JSON.parse(body || '{}');
        const type = String(payload.verificationType || '').trim().toLowerCase();
        const evidenceUrl = String(payload.evidenceUrl || '').trim();
        const quizAnswers = Array.isArray(payload.quizAnswers) ? payload.quizAnswers : [];
        const userEmail = String(payload.email || '').trim().toLowerCase();

        if (!courseId) {
            return handleBadRequest(res, 'Course ID is required.');
        }

        let verified = false;
        let score = null;
        let message = '';

        if (type === 'certificate_url') {
            verified = CERTIFICATE_PATTERNS.some(rx => rx.test(evidenceUrl));
            message = verified
                ? 'Certificate URL matched a verified provider pattern.'
                : 'Certificate URL did not match a recognized verification format (e.g. coursera.org/verify/...).';
        } else if (type === 'github_project') {
            verified = GITHUB_REPO_PATTERN.test(evidenceUrl);
            message = verified
                ? 'GitHub project repository URL verified.'
                : 'Please provide a valid public GitHub repository URL (https://github.com/user/repo).';
        } else if (type === 'quiz') {
            const correctCount = quizAnswers.filter(a => Boolean(a && a.correct)).length;
            const total = Math.max(1, quizAnswers.length);
            score = Math.round((correctCount / total) * 100);
            verified = quizAnswers.length >= 2 && score >= 67;
            message = verified
                ? `Assessment passed (${score}%).`
                : `Assessment score (${score}%) did not meet the 67% passing threshold.`;
        } else {
            return handleBadRequest(res, 'verificationType must be certificate_url, github_project, or quiz.');
        }

        const status = verified ? 'verified' : 'rejected';
        const verificationId = `ver_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;

        const pool = await getMysqlPool();
        if (pool && userEmail) {
            const [users] = await pool.execute('SELECT id FROM users WHERE email = ? LIMIT 1', [userEmail]);
            if (users.length > 0) {
                await pool.execute(
                    `INSERT INTO completion_verifications (id, user_id, course_id, verification_type, evidence_url, score, verified_status, verified_at)
                     VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                     ON DUPLICATE KEY UPDATE verification_type = VALUES(verification_type), evidence_url = VALUES(evidence_url), score = VALUES(score), verified_status = VALUES(verified_status), verified_at = VALUES(verified_at)`,
                    [verificationId, users[0].id, courseId, type, evidenceUrl || null, score, status, verified ? new Date() : null]
                ).catch(() => {});
            }
        }

        return sendJSON(res, verified ? 200 : 422, {
            success: verified,
            verified,
            message,
            verification: {
                id: verificationId,
                courseId,
                verificationType: type,
                evidenceUrl: evidenceUrl || null,
                score,
                status,
                verifiedAt: verified ? new Date().toISOString() : null
            }
        });
    } catch {
        return handleBadRequest(res, 'Invalid JSON payload for course verification.');
    }
}

module.exports = {
    getCoursesList,
    getCourseById,
    getRoadmapTree,
    verifyCourseCompletion
};
