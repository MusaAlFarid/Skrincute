// Proxy lokal yang dipakai Chromium: setiap koneksi (termasuk redirect) diperiksa,
// supaya server tidak bisa disuruh membuka alamat jaringan internal.
const http = require('http');
const net = require('net');
const dns = require('dns').promises;

const blocked = new net.BlockList();
for (const [ip, bits] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8],
  ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.168.0.0', 16], ['198.18.0.0', 15], ['224.0.0.0', 3]])
  blocked.addSubnet(ip, bits, 'ipv4');
for (const [ip, bits] of [['::', 127], ['fc00::', 7], ['fe80::', 10], ['ff00::', 8], ['64:ff9b::', 96], ['2002::', 16]])
  blocked.addSubnet(ip, bits, 'ipv6');

async function resolve(host) {
  const list = await dns.lookup(host.replace(/^\[|\]$/g, ''), { all: true });
  for (const { address, family } of list) {
    const type = family === 6 ? 'ipv6' : 'ipv4';
    if (blocked.check(address, type)) throw new Error('Internal network addresses are blocked: ' + host);
  }
  return list[0];
}

function startProxy() {
  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url);
      const { address } = await resolve(url.hostname);
      const upstream = http.request(
        { host: address, port: url.port || 80, path: url.pathname + url.search, method: req.method, headers: req.headers },
        (r) => { res.writeHead(r.statusCode, r.headers); r.pipe(res); });
      upstream.on('error', () => res.destroy());
      req.pipe(upstream);
    } catch {
      res.writeHead(403).end();
    }
  });
  server.on('connect', async (req, socket, head) => {
    socket.on('error', () => {});
    try {
      const url = new URL('http://' + req.url);
      const { address } = await resolve(url.hostname);
      const upstream = net.connect(Number(url.port || 443), address, () => {
        socket.write('HTTP/1.1 200 Connection Established\r\n\r\n');
        upstream.write(head);
        upstream.pipe(socket);
        socket.pipe(upstream);
      });
      upstream.on('error', () => socket.destroy());
      socket.on('close', () => upstream.destroy());
    } catch {
      socket.end('HTTP/1.1 403 Forbidden\r\n\r\n');
    }
  });
  return new Promise((ok) => server.listen(0, '127.0.0.1', () => ok(server)));
}

module.exports = { startProxy, resolve };
