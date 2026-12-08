/* HuntYourTrack · static frontend server with compression on by default.
   The three stylesheets are 190KB uncompressed; gzipped they are 43KB, which is the
   difference between a first paint at 1.7s and one at 3.2s on a slow connection.
   Run: node frontend/serve.js   (PORT=8080 by default) */
const http = require('http');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const PORT = Number(process.env.PORT || 8080);
const ROOT = __dirname;

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.webp': 'image/webp', '.gif': 'image/gif', '.ico': 'image/x-icon',
  '.woff2': 'font/woff2', '.woff': 'font/woff', '.txt': 'text/plain; charset=utf-8',
  '.map': 'application/json; charset=utf-8'
};
const COMPRESSIBLE = /^(text\/|application\/(javascript|json|xml)|image\/svg)/;

http.createServer((req, res) => {
  let url = decodeURIComponent((req.url || '/').split('?')[0]);
  if (url.endsWith('/')) url += 'index.html';
  const file = path.normalize(path.join(ROOT, url));
  if (!file.startsWith(ROOT)) { res.writeHead(403, { 'Content-Type': 'text/plain' }); return res.end('Forbidden'); }
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) {
      // unknown paths fall back to the site root, so deep links do not 404 in a demo
      const fb = path.join(ROOT, 'index.html');
      if (url !== '/' && fs.existsSync(fb)) {
        res.writeHead(200, { 'Content-Type': TYPES['.html'], 'Cache-Control': 'no-store' });
        return fs.createReadStream(fb).pipe(res);
      }
      res.writeHead(404, { 'Content-Type': 'text/plain' }); return res.end('Not found');
    }
    const type = TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream';
    const wantsGzip = COMPRESSIBLE.test(type) && /\bgzip\b/.test(req.headers['accept-encoding'] || '');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Content-Type', type);
    if (wantsGzip) {
      res.setHeader('Content-Encoding', 'gzip');
      res.writeHead(200);
      fs.createReadStream(file).pipe(zlib.createGzip({ level: 6 })).pipe(res);
    } else {
      res.writeHead(200, { 'Content-Length': st.size });
      fs.createReadStream(file).pipe(res);
    }
  });
}).listen(PORT, () => console.log('HuntYourTrack frontend on http://localhost:' + PORT + ' (gzip on)'));
