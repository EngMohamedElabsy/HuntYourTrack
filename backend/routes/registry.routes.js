'use strict';
/**
 * The legacy registry handlers.
 *
 * Everything this module used to answer that wrote state, or returned state that belongs to an
 * account, is gone rather than guarded a second time. The API answers every one of those paths
 * before this module is reached (app.js mounts the API first, and lite mode declares the same
 * paths with the same guards), so the copy that lived here was an unauthenticated write waiting
 * for the mount order to change. Where each surface lives now:
 *
 *   PATCH  /api/v1/providers/:id/status      routes/admin.api.routes.js, lite/routes.js (manage_catalogue)
 *   DELETE /api/v1/providers/:id             routes/admin.api.routes.js, lite/routes.js (manage_catalogue)
 *   POST   /api/v1/reports                   routes/trust.api.routes.js, lite/routes.js (session)
 *   PATCH  /api/v1/reports/:id               routes/trust.api.routes.js, lite/routes.js (moderate_reports)
 *   POST   /api/v1/messages                  routes/messages.api.routes.js, lite/routes.js (session)
 *   GET    /api/v1/follows, POST /follows    routes/social.api.routes.js, lite/routes.js (session)
 *   GET    /api/v1/notifications,
 *   POST   /api/v1/notifications/read-all    routes/social.api.routes.js, lite/routes.js (session)
 *   POST   /api/v1/notifications/:id/read    routes/social.api.routes.js, lite/routes.js (session)
 *   POST   /api/v1/admin/sync                routes/admin.api.routes.js, lite/routes.js (manage_catalogue)
 *
 * The reads of /api/v1/reports and /api/v1/messages that used to answer anyone were removed the
 * same way. What is left is the one public read this module owned.
 */
const fs = require('fs');
const path = require('path');
const { sendJSON } = require('../middleware/error.middleware');

const ROOT = path.resolve(__dirname, '..', '..');
const PROVIDERS_FILE = path.join(ROOT, 'database', 'registry', 'providers', 'providers.json');

function readJson(filePath, fallback) {
    try {
        return JSON.parse(fs.readFileSync(filePath, 'utf8'));
    } catch {
        return fallback;
    }
}

function registryRoutes(req, res, pathname, query) {
    // Providers Control Center API (the public list; the API serves the same read)
    if (pathname === '/api/v1/providers' && req.method === 'GET') {
        const reg = readJson(PROVIDERS_FILE, { total: 0, providers: [] });
        let list = reg.providers || [];
        if (query.status && query.status !== 'all') {
            list = list.filter(p => p.status === query.status);
        }
        if (query.q) {
            const q = query.q.toLowerCase();
            list = list.filter(p => (p.name || '').toLowerCase().includes(q));
        }
        sendJSON(res, 200, { total: list.length, providers: list });
        return true;
    }

    return false;
}

module.exports = { registryRoutes };
