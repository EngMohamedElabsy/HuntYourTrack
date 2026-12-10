/*
 * A GitHub-Pages-shaped static server for measuring the detail page: frontend/ served with gzip,
 * and every /api/ path answering 404, which is what a static host does. Used only for measurement.
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const ROOT = path.resolve(process.argv[3] || path.join(__dirname, '..', 'frontend'));
const PORT = Number(process.argv[2] || 8081);
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.woff2': 'font/woff2', '.ico': 'image/x-icon' };

http.createServer((req, res) => {
    const url = decodeURIComponent(req.url.split('?')[0]);
    if (url.startsWith('/api/')) { res.writeHead(404, { 'content-type': 'text/plain' }); res.end('no api on a static host'); return; }
    let file = path.join(ROOT, url === '/' ? 'index.html' : url);
    if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, 'index.html');
    if (!fs.existsSync(file)) { res.writeHead(404, { 'content-type': 'text/plain' }); res.end('not found'); return; }
    const body = fs.readFileSync(file);
    const type = TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream';
    const acceptsGzip = /\bgzip\b/.test(req.headers['accept-encoding'] || '');
    if (acceptsGzip) {
        const gz = zlib.gzipSync(body);
        res.writeHead(200, { 'content-type': type, 'content-encoding': 'gzip', 'content-length': gz.length });
        res.end(gz);
    } else {
        res.writeHead(200, { 'content-type': type, 'content-length': body.length });
        res.end(body);
    }
}).listen(PORT, '127.0.0.1', () => console.log(`static(gzip) on http://127.0.0.1:${PORT} root=${ROOT}`));
