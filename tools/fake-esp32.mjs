// A stand-in for the ESP32, to test the Wi-Fi link without the robot.
//   node tools/fake-esp32.mjs        then open http://localhost:8080 and connect to localhost:8080
import http from 'node:http';
import { createHash } from 'node:crypto';
import { readFileSync, existsSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { simulator } from '../src/link.js';

const port = +(process.argv[2] || 8080), page = new URL('../dist/index.html', import.meta.url);
const next = simulator(() => ({ rpm: 13885, ampW: 87, ampD: 27, cells: 6 })), open = new Set();
let zipped;
const server = http.createServer((q, r) => {
  if (q.url !== '/' || !existsSync(page)) { r.writeHead(404).end('Run npm run build first'); return; }
  r.writeHead(200, { 'Content-Type': 'text/html', 'Content-Encoding': 'gzip' }).end(zipped ??= gzipSync(readFileSync(page)));
});
server.on('upgrade', (q, s) => {
  if (q.url !== '/ws') { s.destroy(); return; }
  const key = createHash('sha1').update(q.headers['sec-websocket-key'] + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
  s.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${key}\r\n\r\n`);
  open.add(s); s.on('close', () => open.delete(s)); s.on('error', () => open.delete(s)); s.on('data', () => {});
});
const e = x => ({ v: +x.v.toFixed(2), a: +x.a.toFixed(2), c: x.c, rpm: x.rpm, mah: x.mah });
setInterval(() => {
  const m = next(0.1), b = Buffer.from(JSON.stringify({ p: 1, t: Math.round(m.t), bat: +m.bat.toFixed(2), weapon: e(m.weapon), left: e(m.left), right: e(m.right), stick: m.stick }));
  const h = b.length < 126 ? Buffer.from([0x81, b.length]) : Buffer.from([0x81, 126, b.length >> 8, b.length & 255]);
  for (const s of open) s.write(Buffer.concat([h, b]));
}, 100);
server.listen(port, () => console.log(`Stand-in ESP32 on http://localhost:${port}`));
