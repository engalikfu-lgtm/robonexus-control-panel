// Live readings from the ESP32 over Wi-Fi. It only listens: nothing is ever sent to the robot.
export const ADDRESS = '192.168.4.1';

const num = (v, lo, hi) => (typeof v === 'number' && v >= lo && v <= hi ? v : null);
const esc = e => (e && typeof e === 'object'
  ? { v: num(e.v, 0, 80), a: num(e.a, 0, 700), c: num(e.c, -40, 250), rpm: num(e.rpm, 0, 200000), mah: num(e.mah, 0, 65535) } : null);

// Turns one message into a reading, or null when it is not one. Nothing from the network reaches the page unchecked.
export function parse(text) {
  let m;
  try { m = JSON.parse(text); } catch { return null; }
  if (!m || m.p !== 1) return null;
  const s = m.stick;
  return {
    t: num(m.t, 0, 2 ** 32), bat: num(m.bat, 0, 80), weapon: esc(m.weapon), left: esc(m.left), right: esc(m.right),
    stick: s && typeof s === 'object' ? { weapon: num(s.weapon, 0, 1), left: num(s.left, -1, 1), right: num(s.right, -1, 1) } : null,
  };
}

// '192.168.4.1' or 'robonexus.local:80' becomes a WebSocket address. Anything else is refused.
export function socketUrl(address) {
  const a = String(address).trim().replace(/^(https?|wss?):\/\//, '').replace(/\/.*$/, '');
  return /^[a-z0-9.-]+(:\d{1,5})?$/i.test(a) ? `ws://${a}/ws` : null;
}

// state: off, joining, live, quiet (connected but no readings), lost (trying again)
export class Link {
  constructor({ onState, onReading }) { this.onState = onState; this.onReading = onReading; this.state = 'off'; this.sim = false; }
  set(s) { if (s !== this.state) { const was = this.state; this.state = s; this.onState(s, was); } }
  connect(address) {
    this.stop(true);
    const url = socketUrl(address);
    if (!url) return false;
    this.want = url; this.wait = 1000; this.set('joining'); this.open();
    return true;
  }
  open() {
    let ws;
    try { ws = new WebSocket(this.want); } catch { this.retry(); return; }
    this.ws = ws;
    const slow = setTimeout(() => ws.close(), 6000);
    ws.onopen = () => { clearTimeout(slow); this.wait = 1000; this.heard(); };
    ws.onmessage = e => {
      if (ws !== this.ws) return;
      const r = typeof e.data === 'string' && parse(e.data);
      if (r) { this.heard(); this.set('live'); this.onReading(r); }
    };
    ws.onclose = () => { clearTimeout(slow); if (ws === this.ws) this.retry(); };
  }
  heard() { clearTimeout(this.watch); this.watch = setTimeout(() => { this.set('quiet'); this.watch = setTimeout(() => this.ws?.close(), 3000); }, 1500); }
  retry() {
    clearTimeout(this.watch); this.ws = null;
    if (!this.want) return;
    this.set('lost');
    this.timer = setTimeout(() => this.open(), this.wait);
    this.wait = Math.min(this.wait * 1.6, 5000);
  }
  stop(silent) {
    clearTimeout(this.timer); clearTimeout(this.watch); clearInterval(this.simTimer);
    this.want = null; const ws = this.ws; this.ws = null; ws?.close(); this.sim = false;
    if (!silent) this.set('off');
  }
  simulate(limits) {
    this.stop(true); this.sim = true; this.set('live');
    const next = simulator(limits);
    this.simTimer = setInterval(() => this.onReading(next(0.1)), 100);
  }
}

// A made-up robot, so the page can be tried without the board. 'limits' returns the current settings.
export function simulator(limits) {
  let t = 0, w = 0, used = 0, tW = 27, tL = 27, tR = 27, d = 0;
  return dt => {
    const { rpm, ampW, ampD, cells } = limits();
    t += dt; const u = t % 40;
    const stick = u < 3 ? 0 : u < 30 ? 0.95 : 0;
    const hit = Math.abs(u - 16) < dt / 2 || Math.abs(u - 23) < dt / 2;
    if (hit) w *= 0.55;
    const goal = rpm * stick / 0.95, up = goal > w;
    w += up ? Math.min(goal - w, rpm / 8 * dt) : Math.max(goal - w, -rpm / 9 * dt);
    const aW = up && stick ? ampW * Math.min(1, (goal - w) / rpm * 6 + 0.09) : 0;
    const drive = u > 9 && u < 30 ? Math.sin(t * 0.9) : 0, turn = u > 9 && u < 30 ? 0.35 * Math.sin(t * 0.37) : 0;
    const L = Math.max(-1, Math.min(1, drive + turn)), R = Math.max(-1, Math.min(1, drive - turn));
    d += (Math.abs(drive) - d) * dt * 2;
    const aL = Math.abs(L) * ampD * 0.55, aR = Math.abs(R) * ampD * 0.55, amps = aW + aL + aR;
    used += amps * dt / 3.6;
    tW += (aW * 0.35 + 27 - tW) * dt / 9; tL += (aL * 0.6 + 27 - tL) * dt / 9; tR += (aR * 0.6 + 27 - tR) * dt / 9;
    const v = cells * 4.18 - used / 6000 * 3 - amps * 0.009, one = (a, c, r, m) => ({ v, a, c: Math.round(c), rpm: Math.round(r), mah: Math.round(m) });
    return { t: t * 1000, bat: v, weapon: one(aW, tW, w, used * 0.7), left: one(aL, tL, Math.abs(L) * 3024, used * 0.15), right: one(aR, tR, Math.abs(R) * 3024, used * 0.15), stick: { weapon: stick, left: L, right: R } };
  };
}
