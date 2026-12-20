// Local and Render server for the app, APIs and voice relay.
// Run:  npm start   then open http://localhost:3000
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import plan from './api/plan.js';
import { voiceConfig } from './lib/voice-config.js';
import { checkAccess } from './lib/access.js';
import session from './api/session.js';
import generate from './api/generate.js';
import whiteboard from './api/whiteboard.js';

const root = path.dirname(fileURLToPath(import.meta.url));
loadEnv(path.join(root, '.env'));
// Loaded after .env so the relay sees your settings.
const { attachLiveRelay } = await import('./lib/live-relay.js');

const routes = {
  '/api/plan': plan,
  '/api/access': (req, res) => {
    if (checkAccess(req, res)) res.end(JSON.stringify({live:voiceConfig().live}));
  },
  '/api/session': session,
  '/api/generate': generate,
  '/api/whiteboard': whiteboard,
};
const types = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.map': 'application/json',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
};

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  const route = routes[url.pathname];
  if (route) {
    let raw = '';
    req.setEncoding('utf8');
    for await (const chunk of req) {
      raw += chunk;
      if (raw.length > 512000) {
        res.writeHead(413);
        return res.end();
      }
    }
    try {
      req.body = raw ? JSON.parse(raw) : {};
    } catch {
      req.body = {};
    }
    return route(req, res);
  }
  const file = path.join(root, 'public', url.pathname === '/' ? 'index.html' : path.normalize(url.pathname));
  if (
    !file.startsWith(path.join(root, 'public')) ||
    !fs.existsSync(file) ||
    fs.statSync(file).isDirectory()
  ) {
    res.statusCode = 404;
    return res.end('Not found');
  }
  res.setHeader('Content-Type', types[path.extname(file)] || 'application/octet-stream');
  fs.createReadStream(file).pipe(res);
});
attachLiveRelay(server); // GPT-Live voice: ws://localhost:3000/api/live
server.listen(process.env.PORT || 3000, process.env.TUTOR_HOST, () => {
  console.log(`Avatar tutor running at http://localhost:${process.env.PORT || 3000}`);
});

function loadEnv(file) {
  if (!fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
}
