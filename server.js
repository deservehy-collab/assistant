const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { exec } = require('child_process');

const root = __dirname;
const port = 8000;
const types = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon'
};

const reloadClients = new Set();
const liveReloadSnippet = `
<script>
(function () {
  var es;
  function connect() {
    es = new EventSource('/__livereload');
    es.addEventListener('reload', function () {
      location.reload();
    });
    es.onerror = function () {
      es.close();
      setTimeout(connect, 1000);
    };
  }
  connect();
})();
</script>`;

let reloadTimer = null;
function scheduleReload() {
  clearTimeout(reloadTimer);
  reloadTimer = setTimeout(() => {
    for (const res of reloadClients) {
      try {
        res.write('event: reload\ndata: now\n\n');
      } catch (e) {
        reloadClients.delete(res);
      }
    }
  }, 120);
}

const watchExts = new Set(['.html', '.css', '.js', '.json', '.svg', '.png', '.jpg', '.ico']);
try {
  fs.watch(root, (eventType, filename) => {
    if (!filename) return;
    if (filename === 'server.js') return;
    const ext = path.extname(filename).toLowerCase();
    if (watchExts.has(ext)) {
      scheduleReload();
    }
  });
} catch (e) {
  console.warn('Live reload watcher unavailable:', e.message);
}

http.createServer((req, res) => {
  let p;
  try {
    p = decodeURIComponent(req.url.split('?')[0]);
  } catch (e) {
    res.writeHead(400);
    res.end('bad request');
    return;
  }
  if (p === '/__livereload') {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      'Connection': 'keep-alive'
    });
    res.write(': connected\n\n');
    reloadClients.add(res);
    req.on('close', () => reloadClients.delete(res));
    return;
  }
  if (p === '/') p = '/index.html';
  const file = path.join(root, p);
  if (!file.startsWith(root)) {
    res.writeHead(403);
    res.end('forbidden');
    return;
  }
  fs.readFile(file, (err, buf) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('not found');
      return;
    }
    const ext = path.extname(file).toLowerCase();
    res.writeHead(200, {
      'Content-Type': types[ext] || 'application/octet-stream',
      'Cache-Control': 'no-store'
    });
    if (ext === '.html') {
      const html = buf.toString('utf8');
      const injected = html.includes('</body>')
        ? html.replace('</body>', liveReloadSnippet + '\n</body>')
        : html + liveReloadSnippet;
      res.end(injected);
      return;
    }
    res.end(buf);
  });
}).listen(port, () => {
  console.log('Preview (Live Reload): http://localhost:' + port);
  const nets = os.networkInterfaces();
  Object.values(nets).forEach(list => (list || []).forEach(n => {
    if (n && n.family === 'IPv4' && !n.internal) {
      console.log('Phone (same Wi-Fi): http://' + n.address + ':' + port);
    }
  }));
  if (process.argv.includes('--open')) {
    exec('start "" http://localhost:' + port + '/');
  }
});
