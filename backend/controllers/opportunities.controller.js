/**
 * HuntYourTrack - Opportunities Controller
 * Serves paginated opportunities from MongoDB (with JSON fallback) and persists
 * applications to MySQL 8.0 when connected.
 */

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { getMongoDb, getMysqlPool } = require('../config/db');
const postingsLib = require('../lib/postings');
const { sendJSON, handleError, handleNotFound, handleBadRequest } = require('../middleware/error.middleware');
const { resolveUser } = require('../middleware/auth');

/* The list the fallback reads. database/registry/opportunities.json is the hand-kept input the seed
   reads, so it is the one to read; a tree without it (the published site, which ships only
   frontend/) falls back to the shipped copy, so the API answers instead of returning nothing.
   Resolved per call, because a data run can put the registry copy on disk after the server started. */
const OPPORTUNITY_FILES = [
    path.join(__dirname, '..', '..', 'database', 'registry', 'opportunities.json'),
    path.join(__dirname, '..', '..', 'frontend', 'data', 'opportunities.json')
];
const opportunitiesFile = () => OPPORTUNITY_FILES.find((file) => fs.existsSync(file)) || null;

function parsePagination(query) {
    const page = Math.max(1, parseInt(query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(query.limit, 10) || 20));
    return { page, limit, skip: (page - 1) * limit };
}

function isNotExpired(opp, now) {
    if (!opp.deadline) return true;
    return new Date(`${opp.deadline}T23:59:59`).getTime() >= now;
}

async function getOpportunitiesList(req, res, query = {}) {
    try {
        const { page, limit, skip } = parsePagination(query);
        const now = Date.now();
        const db = await getMongoDb();

        let opportunities;
        if (db) {
            const filter = {};
            if (query.discipline && query.discipline !== 'all') filter.discipline = query.discipline;
            if (query.type && query.type !== 'all') filter.type = query.type;
            opportunities = await db.collection('opportunities').find(filter, { projection: { _id: 0 } }).toArray();
        } else {
            const listFile = opportunitiesFile();
            if (!listFile) {
                return sendJSON(res, 200, { success: true, page, limit, total: 0, totalPages: 1, count: 0, opportunities: [] });
            }
            opportunities = JSON.parse(fs.readFileSync(listFile, 'utf-8'));
            if (query.discipline && query.discipline !== 'all') {
                opportunities = opportunities.filter(o => o.discipline === query.discipline);
            }
            if (query.type && query.type !== 'all') {
                opportunities = opportunities.filter(o => o.type === query.type);
            }
        }

        // Approved employer postings join the same list in this legacy path too, and they join it
        // at the front rather than after the catalogue. Appended, a posting an administrator
        // approved a minute ago came back last: measured on the real stack 2026-12-12 00:47 EET,
        // /opportunities page 1 did not contain it and page 4 carried it at index 333 of 334, while
        // /internships showed it first only because that page sorts the rows it was given. An
        // approved posting is the freshest row in the list, so it leads the list before the window
        // is cut, not after it. The lite route has ordered them this way since it was written
        // (backend/lite/routes.js, livePostingOpportunities); this is the same rule here.
        try {
            const pool = await getMysqlPool();
            if (pool) {
                const [approved] = await pool.query(
                    /* A stopped posting is not on the board. Without this clause the two reads of one
                       list disagreed: the API route (opportunities.api.routes.js) and the three detail
                       checks already exclude it, and this one left a posting the employer had stopped
                       in the list with no field the page could filter it on. */
                    "SELECT * FROM employer_postings WHERE status IN ('approved_permanent','approved_once') AND stopped_at IS NULL ORDER BY created_at DESC"
                );
                opportunities = approved.map(postingsLib.toOpportunity).concat(opportunities);
            }
        } catch (err) {
            /* no MySQL in this mode, or the migration has not run yet */
        }

        if (query.includeExpired !== 'true') {
            opportunities = opportunities.filter(o => isNotExpired(o, now));
        }

        if (query.q) {
            const term = query.q.trim().toLowerCase();
            const isAi = (term === 'ai');
            opportunities = opportunities.filter(o => {
                const title = (o.title || '').toLowerCase();
                const org = (o.orgName || '').toLowerCase();
                const desc = (o.description || o.desc || '').toLowerCase();
                const skills = (o.skills || []).join(' ').toLowerCase();

                if (isAi) {
                    return /\bai\b/.test(title) || /\bai\b/.test(desc) || /\bai\b/.test(skills) ||
                           title.includes('artificial intelligence') || desc.includes('artificial intelligence') ||
                           title.includes('machine learning');
                }
                const tokens = term.split(/\s+/).filter(Boolean);
                const hay = [title, org, desc, skills].join(' ');
                return tokens.every(tok => hay.includes(tok));
            });
        }

        const total = opportunities.length;
        const items = opportunities.slice(skip, skip + limit);

        /* HOW MANY PEOPLE APPLIED, for the rows this page is serving.
         *
         * The catalogue's applicants_count column is a figure the dataset publishes, and the card and
         * the details dialog printed it as "Applicants: N candidates" - so a student read a published
         * number as a count of people who applied to this posting, and a posting nobody had applied to
         * could print a crowd while one somebody had applied to printed nothing. The count now comes
         * from the applications table, keyed by the id the row carries: an internship's external_id, a
         * job's external_id, or an employer posting's posting_id. A row with no application reads 0,
         * which the card prints as no line at all. The stored column is still seeded and still synced;
         * no route reads it any more. */
        await attachApplicationCounts(items);
        /* The total names its parts. This list is the harvested catalogue plus the employer postings
           an admin approved, and counts.json counts only the first: without the split the page
           printed 310 in one place and 311 in another and neither said why. */
        const totalPostings = opportunities.filter((o) => o && o.source === 'employer').length;

        return sendJSON(res, 200, {
            success: true,
            page,
            limit,
            total,
            totalCatalogue: total - totalPostings,
            totalPostings,
            totalPages: Math.max(1, Math.ceil(total / limit)),
            count: items.length,
            opportunities: items
        });
    } catch (err) {
        return handleError(res, err, 'Failed to fetch opportunities');
    }
}

/* The number of application rows behind each opportunity on this page, written onto the rows as
   applicantsCount. One query per kind, over the ids the page actually holds, so a page of 20 rows
   costs three small indexed reads rather than a count per row. When MySQL is not there (lite mode,
   or a deployment without the migration) the rows keep whatever they arrived with and no card
   prints a count it cannot support. */
async function attachApplicationCounts(items) {
    if (!Array.isArray(items) || !items.length) return;
    let pool = null;
    try { pool = await getMysqlPool(); } catch (err) { pool = null; }
    if (!pool) return;
    const ids = items.map((item) => String(item && item.id)).filter(Boolean);
    if (!ids.length) return;
    const counts = new Map();
    const collect = async (sql) => {
        try {
            const [rows] = await pool.query(sql, [ids]);
            for (const row of rows) counts.set(String(row.id), Number(row.n) || 0);
        } catch (err) { /* a database without that table keeps the rows as they are */ }
    };
    await collect('SELECT i.external_id AS id, COUNT(*) AS n FROM applications a JOIN internships i ON i.id = a.internship_id WHERE i.external_id IN (?) GROUP BY i.external_id');
    await collect('SELECT j.external_id AS id, COUNT(*) AS n FROM applications a JOIN jobs j ON j.id = a.job_id WHERE j.external_id IN (?) GROUP BY j.external_id');
    await collect('SELECT a.posting_id AS id, COUNT(*) AS n FROM applications a WHERE a.posting_id IN (?) GROUP BY a.posting_id');
    for (const item of items) {
        if (!item) continue;
        item.applicantsCount = counts.get(String(item.id)) || 0;
    }
}

/* An employer's posting is not in the catalogue collection. It lives in MySQL
   employer_postings, and the list above merges the approved ones in - so the single read, which
   only ever looked in Mongo and the JSON file, answered "not found" for a posting the list served
   first. A shared link, a bookmark and the details page all 404'd for a record that exists.
   Same rule as the list: approved, and not stopped. */
async function employerPostingById(id) {
    try {
        const pool = await getMysqlPool();
        if (!pool) return null;
        const [rows] = await pool.query(
            "SELECT * FROM employer_postings WHERE posting_id = ? AND status IN ('approved_permanent','approved_once') AND stopped_at IS NULL LIMIT 1",
            [id]
        );
        return rows && rows[0] ? postingsLib.toOpportunity(rows[0]) : null;
    } catch (err) {
        /* no MySQL in this mode, or the migration has not run yet */
        return null;
    }
}

async function getOpportunityById(req, res, id) {
    try {
        const db = await getMongoDb();
        if (db) {
            const opp = await db.collection('opportunities').findOne({ id }, { projection: { _id: 0 } });
            if (!opp) {
                const posting = await employerPostingById(id);
                if (posting) return sendJSON(res, 200, { success: true, opportunity: posting });
                return handleNotFound(res, `Opportunity with ID ${id}`);
            }
            return sendJSON(res, 200, { success: true, opportunity: opp });
        }

        const listFile = opportunitiesFile();
        if (!listFile) {
            return handleNotFound(res, 'Opportunity');
        }
        const opportunities = JSON.parse(fs.readFileSync(listFile, 'utf-8'));
        const opp = opportunities.find(o => o.id === id);

        if (!opp) {
            const posting = await employerPostingById(id);
            if (posting) return sendJSON(res, 200, { success: true, opportunity: posting });
            return handleNotFound(res, `Opportunity with ID ${id}`);
        }

        return sendJSON(res, 200, { success: true, opportunity: opp });
    } catch (err) {
        return handleError(res, err, 'Failed to retrieve opportunity details');
    }
}

/* Applying is an act a signed-in account takes about itself. This legacy endpoint used to file an
   application for whatever applicantEmail the caller typed into the body, with no session at all:
   in full mode that is an application in someone else's name, and in lite mode it was a 201 for a
   row no read can ever show. It now asks for the session and takes the applicant from it, so the
   only thing a caller can choose is which posting they apply to. POST /api/v1/applications is the
   same write with the same rule, and is the path the pages use. */
async function handleApply(req, res, body) {
    try {
        const pool = await getMysqlPool();
        if (!pool) {
            return sendJSON(res, 501, {
                success: false,
                mode: 'lite',
                error: 'Applications need the full stack (MySQL). Lite mode serves the shipped dataset only.',
                message: 'Applications need the full stack (MySQL). Lite mode serves the shipped dataset only.'
            });
        }

        const user = await resolveUser(req);
        if (!user) {
            return sendJSON(res, 401, {
                success: false,
                error: 'Authentication required.',
                message: 'Authentication required.'
            });
        }

        const payload = JSON.parse(body || '{}');
        const { opportunityId, opportunityTitle, companyName, resumeUrl, notes } = payload;

        if (!opportunityId) {
            return handleBadRequest(res, 'opportunityId is required');
        }

        /* A posting id is not an opportunity id in this table's sense. opportunity_applications
           has no foreign key and would take one, and nothing in this project reads that table,
           so a posting filed here would be an application no read can show. POST /applications
           is the one write path for a posting (applications.posting_id, migration 027), and this
           endpoint says so instead of filing a row nobody will see. */
        let postingRows = [];
        try {
            const [postings] = await pool.execute('SELECT posting_id FROM employer_postings WHERE posting_id = ? LIMIT 1', [String(opportunityId)]);
            postingRows = postings;
        } catch (err) {
            /* a database that has not run the employer_postings migration holds no postings */
            postingRows = [];
        }
        if (postingRows.length > 0) {
            return sendJSON(res, 410, {
                success: false,
                error: 'Postings are applied to through POST /applications.',
                message: 'This endpoint no longer files an application to an employer posting. Apply through POST /applications with the posting id.'
            });
        }

        const applicationId = `app_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
        await pool.execute(
            `INSERT INTO opportunity_applications (id, user_id, opportunity_id, opportunity_title, company_name, status, resume_url, notes)
             VALUES (?, ?, ?, ?, ?, 'submitted', ?, ?)
             ON DUPLICATE KEY UPDATE status = 'submitted', updated_at = CURRENT_TIMESTAMP`,
            [applicationId, user.id, opportunityId, opportunityTitle || opportunityId, companyName || 'Partner Organization', resumeUrl || null, notes || null]
        );

        return sendJSON(res, 201, {
            success: true,
            message: 'Application submitted successfully',
            application: {
                id: applicationId,
                opportunityId,
                applicantEmail: user.email,
                status: 'submitted',
                submittedAt: new Date().toISOString()
            }
        });
    } catch {
        return handleBadRequest(res, 'Invalid JSON payload for application');
    }
}

module.exports = {
    getOpportunitiesList,
    getOpportunityById,
    handleApply
};
