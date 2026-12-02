// Local development server: serves /public and routes /api/* to the same handler Vercel uses.
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { handle } from '../server/routes.js';

const root = path.resolve('public'), uploads = path.resolve('uploads');
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.json': 'application/json', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp', '.mp4': 'video/mp4', '.mov': 'video/quicktime', '.webm': 'video/webm' };
const port = +(process.env.PORT || 3000);

http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://local');
  if (url.pathname.startsWith('/api/')) return handle(req, res);
  const isUpload = url.pathname.startsWith('/uploads/'), base = isUpload ? uploads : root;
  let file = path.join(base, decodeURIComponent(isUpload ? url.pathname.slice(8) : url.pathname === '/' ? '/index.html' : url.pathname));
  if (!file.startsWith(base)) { res.statusCode = 403; return res.end(); }
  try {
    const body = await fs.readFile(file);
    res.setHeader('Content-Type', types[path.extname(file)] || 'application/octet-stream');
    res.end(body);
  } catch { res.statusCode = 404; res.end('Not found'); }
}).listen(port, () => console.log(`Page Management running at http://localhost:${port}`));
