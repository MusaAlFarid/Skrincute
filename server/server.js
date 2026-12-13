const http = require('http');
const crypto = require('crypto');
const { capture } = require('./capture');
const { startProxy, resolve } = require('./proxy');

const PORT = Number(process.env.PORT) || 8787;
const HOST = process.env.HOST || '127.0.0.1';
const API_KEY = process.env.API_KEY || '';

if (HOST !== '127.0.0.1' && !API_KEY) {
  console.error('API_KEY is required when the server is reachable from other machines.');
  process.exit(1);
}

const hash = (s) => crypto.createHash('sha256').update(s).digest();
let busy = false;

function send(res, status, body) {
  res.writeHead(status, {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': '*', // UI plugin Figma ber-origin "null"
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
  });
  res.end(JSON.stringify(body));
}

async function main() {
  const proxy = await startProxy();
  const proxyUrl = `http://127.0.0.1:${proxy.address().port}`;

  http.createServer((req, res) => {
    if (req.method === 'OPTIONS') return send(res, 204, {});
    if (req.method === 'GET' && req.url === '/') {
      res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8', 'Access-Control-Allow-Origin': '*' });
      return res.end('Skrincute server is running. Nothing to open here: use the Skrincute plugin in Figma.');
    }
    if (req.method !== 'POST' || req.url !== '/capture') return send(res, 404, { error: 'Not found' });
    if (API_KEY && !crypto.timingSafeEqual(hash(req.headers.authorization || ''), hash('Bearer ' + API_KEY)))
      return send(res, 401, { error: 'Wrong API key.' });
    // Tanpa kunci, hanya plugin (origin "null") atau alat lokal yang boleh, bukan situs web lain.
    if (!API_KEY && req.headers.origin && req.headers.origin !== 'null')
      return send(res, 403, { error: 'Origin not allowed' });

    let body = '';
    req.on('data', (chunk) => {
      body += chunk;
      if (body.length > 10000) req.destroy();
    });
    req.on('end', async () => {
      if (busy) return send(res, 429, { error: 'The server is busy capturing another page. Try again in a moment.' });
      busy = true;
      try {
        const options = JSON.parse(body);
        const url = new URL(options.url);
        if (!['http:', 'https:'].includes(url.protocol)) throw new Error('The URL must start with http:// or https://.');
        await resolve(url.hostname);
        console.log('capturing', url.href);
        // Streamed reply: one JSON object per line (progress, then the result or an error).
        res.writeHead(200, { 'Content-Type': 'application/x-ndjson', 'Access-Control-Allow-Origin': '*' });
        const line = (data) => res.write(JSON.stringify(data) + '\n');
        // The plugin's Stop button closes the connection: stop the capture too.
        const controller = new AbortController();
        res.on('close', () => { if (!res.writableEnded) controller.abort(); });
        const result = await capture({ ...options, url: url.href },
          { proxy: proxyUrl, signal: controller.signal, onProgress: (progress, text) => line({ progress, text }) });
        line({ result });
        res.end();
      } catch (error) {
        console.log(error.message);
        if (res.destroyed) return;
        const message = error.message.split('\n')[0];
        if (res.headersSent) res.end(JSON.stringify({ error: message }) + '\n');
        else send(res, 400, { error: message });
      } finally {
        busy = false;
      }
    });
  }).listen(PORT, HOST, () => console.log(`Skrincute server running at http://${HOST}:${PORT}`));
}

main();
