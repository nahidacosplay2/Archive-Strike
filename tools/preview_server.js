// Local/preview static server serving web/public + all 289 GLB models + voices.
const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const PORT = Number(process.env.PORT || 8080);
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.glb': 'model/gltf-binary', '.ogg': 'audio/ogg', '.png': 'image/png',
  '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.wav': 'audio/wav', '.mp3': 'audio/mpeg',
};

http.createServer((req, res) => {
  let urlPath;
  try { urlPath = decodeURIComponent(new URL(req.url, 'http://localhost').pathname); }
  catch (_) { res.writeHead(400); res.end(); return; }
  if (urlPath === '/') urlPath = '/index.html';

  let filePath;
  if (urlPath.startsWith('/BlueArchiveModels-main/')) {
    filePath = path.join(ROOT, urlPath);
  } else if (urlPath.startsWith('/shared/')) {
    filePath = path.join(ROOT, urlPath);
  } else if (urlPath === '/Arisu_(Battle)_Gachaget.ogg' || urlPath === '/audio.txt') {
    filePath = path.join(ROOT, urlPath);
  } else {
    filePath = path.join(ROOT, 'web', 'public', urlPath);
  }
  if (!filePath.startsWith(ROOT)) { res.writeHead(403); res.end(); return; }
  fs.stat(filePath, (err, st) => {
    if (err || !st.isFile()) {
      // fallback to shared/ or repo root for convenience
      const alt = path.join(ROOT, urlPath.replace(/^\/+/, ''));
      if (alt.startsWith(ROOT) && fs.existsSync(alt) && fs.statSync(alt).isFile()) {
        res.writeHead(200, { 'Content-Type': MIME[path.extname(alt)] || 'application/octet-stream', 'Access-Control-Allow-Origin': '*' });
        fs.createReadStream(alt).pipe(res);
        return;
      }
      res.writeHead(404, { 'Content-Type': 'text/plain' });
      res.end('404 ' + urlPath);
      return;
    }
    res.writeHead(200, {
      'Content-Type': MIME[path.extname(filePath)] || 'application/octet-stream',
      'Content-Length': st.size,
      'Cache-Control': 'no-cache',
      'Access-Control-Allow-Origin': '*',
    });
    fs.createReadStream(filePath).pipe(res);
  });
}).listen(PORT, '0.0.0.0', () => console.log('ARCHIVE STRIKE preview on 0.0.0.0:' + PORT));
