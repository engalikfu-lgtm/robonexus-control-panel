import test from 'node:test';
import assert from 'node:assert/strict';
import { parse, socketUrl, simulator, Link } from '../src/link.js';

test('a message from the firmware is read', () => {
  const r = parse('{"p":1,"t":1000,"bat":24.80,"weapon":{"v":24.62,"a":35.20,"c":41,"rpm":7714,"mah":120},"left":null,"right":null,"stick":{"weapon":0.50,"left":0.50,"right":-0.50}}');
  assert.equal(r.weapon.rpm, 7714); assert.equal(r.bat, 24.8); assert.equal(r.left, null); assert.equal(r.stick.right, -0.5);
});
test('rubbish is refused and odd values become empty', () => {
  for (const s of ['', 'hello', '[]', '{"p":2}', 'null']) assert.equal(parse(s), null);
  const r = parse('{"p":1,"bat":"<img>","weapon":{"v":1e9,"a":5}}');
  assert.equal(r.bat, null); assert.equal(r.weapon.v, null); assert.equal(r.weapon.a, 5); assert.equal(r.stick, null);
});
test('addresses', () => {
  assert.equal(socketUrl('192.168.4.1'), 'ws://192.168.4.1/ws'); assert.equal(socketUrl(' http://robonexus.local/ '), 'ws://robonexus.local/ws'); assert.equal(socketUrl('localhost:8080'), 'ws://localhost:8080/ws');
  for (const a of ['', 'a b', 'x:y', '1.2.3.4:123456', '"><script>']) assert.equal(socketUrl(a), null);
});
test('the simulated robot stays inside sensible values', () => {
  const next = simulator(() => ({ rpm: 13885, ampW: 87, ampD: 27, cells: 6 }));
  for (let i = 0; i < 900; i++) { const r = next(0.1); assert.ok(r.weapon.rpm >= 0 && r.weapon.rpm <= 13886); assert.ok(r.weapon.a <= 87.01); assert.ok(r.bat > 21 && r.bat < 25.3); }
});
test('it connects, reports a silent board, and tries again after a cut', async () => {
  const { createServer } = await import('node:http'); const { createHash } = await import('node:crypto'); let sock, joins = 0;
  const s = createServer().on('upgrade', (q, c) => { joins++; sock = c; c.on('error', () => {}); c.write(`HTTP/1.1 101 x\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${createHash('sha1').update(q.headers['sec-websocket-key'] + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64')}\r\n\r\n`); });
  await new Promise(r => s.listen(0, r));
  const seen = [], got = []; const link = new Link({ onState: x => seen.push(x), onReading: r => got.push(r) }), wait = ms => new Promise(r => setTimeout(r, ms)), send = t => { const b = Buffer.from(t); sock.write(Buffer.concat([Buffer.from([0x81, b.length]), b])); };
  assert.ok(link.connect(`localhost:${s.address().port}`)); await wait(300); send('{"p":1,"bat":24}'); await wait(100); assert.equal(link.state, 'live'); assert.equal(got[0].bat, 24);
  await wait(1700); assert.equal(link.state, 'quiet');
  sock.destroy(); await wait(200); assert.equal(link.state, 'lost'); await wait(1400); assert.equal(joins, 2); send('{"p":1,"bat":23}'); await wait(100); assert.equal(link.state, 'live');
  link.stop(); assert.equal(link.state, 'off'); await wait(100); s.closeAllConnections?.(); sock.destroy(); s.close();
  assert.deepEqual(seen, ['joining', 'live', 'quiet', 'lost', 'live', 'off']);
});
