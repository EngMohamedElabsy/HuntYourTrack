/**
 * HuntYourTrack - CV & ATS Keywords Matching Controller
 * Domain-aware resume keyword extraction and career track scoring
 */

const fs = require('fs');
const path = require('path');
const https = require('https');
const { sendJSON, handleError, handleBadRequest } = require('../middleware/error.middleware');

const KEYWORDS_PATH = path.join(__dirname, '..', '..', 'database', 'mongodb', 'ats_keywords.json');

function loadKeywords() {
    if (fs.existsSync(KEYWORDS_PATH)) {
        return JSON.parse(fs.readFileSync(KEYWORDS_PATH, 'utf-8'));
    }
    return {
        'ai-deeplearning': ['python', 'pytorch', 'machine learning', 'deep learning'],
        'fullstack-web': ['javascript', 'react', 'node.js', 'typescript'],
        'cloud-devops': ['docker', 'kubernetes', 'aws', 'ci/cd'],
        'cybersecurity': ['wireshark', 'penetration testing', 'owasp']
    };
}

function matchesKeyword(text, kw) {
    const cleanKw = String(kw || '').trim().toLowerCase();
    if (!cleanKw) return false;
    const escaped = cleanKw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (/^[a-z0-9]+$/.test(cleanKw)) {
        return new RegExp(`\\b${escaped}\\b`, 'i').test(text);
    }
    return text.includes(cleanKw);
}

function handleParseKeywords(req, res, body) {
    try {
        const payload = JSON.parse(body || '{}');
        const text = (payload.text || '').toLowerCase();

        if (!text.trim()) {
            return handleBadRequest(res, 'text field is required for ATS keyword extraction');
        }

        const keywordsByTrack = loadKeywords();
        const matchedKeywords = {};
        const trackScores = {};
        let topTrack = 'ai-deeplearning';
        let maxMatches = -1;

        for (const [track, keywords] of Object.entries(keywordsByTrack)) {
            const matches = keywords.filter(kw => matchesKeyword(text, kw));
            matchedKeywords[track] = matches;
            trackScores[track] = matches.length;

            if (matches.length > maxMatches) {
                maxMatches = matches.length;
                topTrack = track;
            }
        }

        // Calculate a normalized match rate (0 to 100%)
        const totalTopKeywords = (keywordsByTrack[topTrack] || []).length || 1;
        const atsMatchScore = Math.min(100, Math.round(((maxMatches > 0 ? maxMatches : 0) / totalTopKeywords) * 100));

        return sendJSON(res, 200, {
            success: true,
            recommendedTrack: topTrack,
            atsMatchScore,
            totalMatches: maxMatches > 0 ? maxMatches : 0,
            matchedKeywords,
            trackScores
        });
    } catch {
        return handleBadRequest(res, 'Invalid JSON body for CV parsing');
    }
}

function getKeywordsCatalog(req, res) {
    try {
        const keywords = loadKeywords();
        return sendJSON(res, 200, {
            success: true,
            keywords
        });
    } catch (err) {
        return handleError(res, err, 'Failed to retrieve keywords catalog');
    }
}

async function callGeminiSummary(promptText) {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) return null;

    const payload = JSON.stringify({
        contents: [{ parts: [{ text: promptText }] }]
    });

    return new Promise((resolve) => {
        const req = https.request(
            `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(apiKey)}`,
            {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) },
                timeout: 8000
            },
            (res) => {
                let data = '';
                res.on('data', c => { data += c; });
                res.on('end', () => {
                    try {
                        const parsed = JSON.parse(data);
                        const text = parsed?.candidates?.[0]?.content?.parts?.[0]?.text;
                        resolve(text ? text.trim() : null);
                    } catch {
                        resolve(null);
                    }
                });
            }
        );
        req.on('error', () => resolve(null));
        req.on('timeout', () => { req.destroy(); resolve(null); });
        req.write(payload);
        req.end();
    });
}

async function handleGenerateCv(req, res, body) {
    try {
        const payload = JSON.parse(body || '{}');
        const name = String(payload.name || 'Student Candidate').trim();
        const faculty = String(payload.faculty || 'Computing & AI').trim();
        const track = String(payload.track || 'ai-deeplearning').trim();
        const skills = Array.isArray(payload.skills) ? payload.skills.slice(0, 12) : [];
        const completedCourses = Array.isArray(payload.completedCourses) ? payload.completedCourses.slice(0, 10) : [];

        const deterministicSummary = `${name} is a ${faculty} student specializing in ${track}, building practical competence in ${skills.join(', ') || 'foundational engineering'}${completedCourses.length ? ` with ${completedCourses.length} recorded course completion(s)` : ''}.`;

        const aiSummary = await callGeminiSummary(
            `Write a concise, 2-sentence ATS-ready professional resume summary in English for ${name} (${faculty}, track: ${track}, skills: ${skills.join(', ')}, completed courses: ${completedCourses.join(', ')}).`
        );

        return sendJSON(res, 200, {
            success: true,
            poweredBy: aiSummary ? 'gemini-api' : 'structured-template',
            cv: {
                fullName: name,
                faculty,
                track,
                summary: aiSummary || deterministicSummary,
                skills,
                verifiedCourses: completedCourses,
                updatedAt: new Date().toISOString()
            }
        });
    } catch {
        return handleBadRequest(res, 'Invalid JSON body for CV generation.');
    }
}

module.exports = {
    handleParseKeywords,
    getKeywordsCatalog,
    handleGenerateCv
};
