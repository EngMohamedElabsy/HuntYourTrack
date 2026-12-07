const fs = require('fs');
const path = require('path');
const { sendJSON } = require('../middleware/error.middleware');

const ROOT = path.resolve(__dirname, '..', '..');
const PROVIDERS_FILE = path.join(ROOT, 'database', 'registry', 'providers', 'providers.json');
const REPORTS_FILE = path.join(ROOT, 'database', 'registry', 'reports.json');
const MESSAGES_FILE = path.join(ROOT, 'database', 'registry', 'messages.json');

function readJson(filePath, fallback) {
    try {
        return JSON.parse(fs.readFileSync(filePath, 'utf8'));
    } catch {
        return fallback;
    }
}

function writeJson(filePath, data) {
    try {
        fs.mkdirSync(path.dirname(filePath), { recursive: true });
        fs.writeFileSync(filePath, JSON.stringify(data, null, 2));
    } catch {}
}

function parseBody(body) {
    try {
        return body ? JSON.parse(body) : {};
    } catch {
        return {};
    }
}

function registryRoutes(req, res, pathname, query, body) {
    // Providers Control Center API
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

    const provStatusMatch = pathname.match(/^\/api\/v1\/providers\/([^/]+)\/status$/);
    if (provStatusMatch && req.method === 'PATCH') {
        const id = decodeURIComponent(provStatusMatch[1]);
        const payload = parseBody(body);
        const reg = readJson(PROVIDERS_FILE, { total: 0, providers: [] });
        const item = (reg.providers || []).find(p => p.id === id);
        if (!item) {
            sendJSON(res, 404, { error: 'Provider not found' });
            return true;
        }
        item.status = payload.status === 'paused' ? 'paused' : 'active';
        reg.updatedAt = new Date().toISOString();
        writeJson(PROVIDERS_FILE, reg);
        sendJSON(res, 200, { success: true, provider: item });
        return true;
    }

    const provDeleteMatch = pathname.match(/^\/api\/v1\/providers\/([^/]+)$/);
    if (provDeleteMatch && req.method === 'DELETE') {
        const id = decodeURIComponent(provDeleteMatch[1]);
        const reg = readJson(PROVIDERS_FILE, { total: 0, providers: [] });
        reg.providers = (reg.providers || []).filter(p => p.id !== id);
        reg.total = reg.providers.length;
        reg.updatedAt = new Date().toISOString();
        writeJson(PROVIDERS_FILE, reg);
        sendJSON(res, 200, { success: true, total: reg.total });
        return true;
    }

    // Course Issue Reports API
    if (pathname === '/api/v1/reports' && req.method === 'GET') {
        const reports = readJson(REPORTS_FILE, []);
        sendJSON(res, 200, { total: reports.length, reports });
        return true;
    }

    if (pathname === '/api/v1/reports' && req.method === 'POST') {
        const payload = parseBody(body);
        const reports = readJson(REPORTS_FILE, []);
        const report = {
            id: payload.id || `rep-${Date.now()}`,
            itemType: payload.itemType || 'course',
            courseId: payload.courseId || '',
            courseTitle: payload.courseTitle || 'Reported Course',
            courseUrl: payload.courseUrl || '',
            reason: payload.reason || 'Other',
            message: payload.message || '',
            userEmail: payload.userEmail || 'guest@huntyourtrack.io',
            userName: payload.userName || 'Student',
            userRole: payload.userRole || 'student',
            status: 'open',
            createdAt: payload.createdAt || new Date().toISOString()
        };
        reports.unshift(report);
        writeJson(REPORTS_FILE, reports);

        // Also create/append support chat thread
        const chats = readJson(MESSAGES_FILE, []);
        chats.unshift({
            id: `chat-${Date.now()}`,
            userEmail: report.userEmail,
            userName: report.userName,
            userRole: report.userRole,
            courseId: report.courseId,
            courseTitle: report.courseTitle,
            reason: report.reason,
            messages: [{ sender: 'user', senderName: report.userName, text: `[${report.reason}] ${report.message}`, at: report.createdAt }]
        });
        writeJson(MESSAGES_FILE, chats);

        sendJSON(res, 201, { success: true, report });
        return true;
    }

    const repPatchMatch = pathname.match(/^\/api\/v1\/reports\/([^/]+)$/);
    if (repPatchMatch && req.method === 'PATCH') {
        const id = decodeURIComponent(repPatchMatch[1]);
        const payload = parseBody(body);
        const reports = readJson(REPORTS_FILE, []);
        const item = reports.find(r => r.id === id);
        if (!item) {
            sendJSON(res, 404, { error: 'Report not found' });
            return true;
        }
        if (payload.status) item.status = payload.status;
        writeJson(REPORTS_FILE, reports);
        sendJSON(res, 200, { success: true, report: item });
        return true;
    }

    // Student <-> Admin Support Chat API
    if (pathname === '/api/v1/messages' && req.method === 'GET') {
        const chats = readJson(MESSAGES_FILE, []);
        const list = query.email
            ? chats.filter(c => String(c.userEmail || '').toLowerCase() === String(query.email).toLowerCase())
            : chats;
        sendJSON(res, 200, { total: list.length, threads: list });
        return true;
    }

    if (pathname === '/api/v1/messages' && req.method === 'POST') {
        const payload = parseBody(body);
        const chats = readJson(MESSAGES_FILE, []);
        let thread = chats.find(c => c.id === payload.threadId);
        if (!thread) {
            thread = {
                id: payload.threadId || `chat-${Date.now()}`,
                userEmail: payload.userEmail || 'student@huntyourtrack.io',
                userName: payload.userName || 'Student',
                userRole: payload.userRole || 'student',
                courseId: payload.courseId || '',
                courseTitle: payload.courseTitle || 'General Support',
                reason: payload.reason || 'Support',
                messages: []
            };
            chats.unshift(thread);
        }
        thread.messages.push({
            sender: payload.sender || 'user',
            senderName: payload.senderName || 'User',
            text: String(payload.text || '').trim(),
            at: new Date().toISOString()
        });
        writeJson(MESSAGES_FILE, chats);
        sendJSON(res, 201, { success: true, thread });
        return true;
    }

    return false;
}

module.exports = { registryRoutes };
