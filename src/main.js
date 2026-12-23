import { P, DEF, BASE, LIM, RAMP, calc, checks } from './calc.js';
import { Drawing, THREE, V } from './drawing.js';
import { Link, ADDRESS } from './link.js';

const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };
const store = { get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private window */ } } };
const nf = (v, d = 1) => (Number.isFinite(v) ? v.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d }).replace('-', '\u2212') : 'none');
const clock = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const save = (name, text, type) => { const a = el('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); };
const toCsv = rows => '\ufeff' + rows.map(r => r.map(s => '"' + String(s ?? '').replace(/"/g, '""') + '"').join(',')).join('\r\n');

let p = { ...DEF }, o, C, tab = 'live';
const saved = store.get('rbnx.setup') ?? {}; for (const k in DEF) if (typeof saved[k] === typeof DEF[k]) p[k] = saved[k];
const INFO = Object.fromEntries(P.flatMap(g => g[3].map(a => [a[0], a]))), base = calc(DEF);

/* ---------- settings: one setting can have a control in several places ---------- */
const controls = {}, fill = s => s.style.setProperty('--f', `${100 * (s.value - s.min) / (s.max - s.min)}%`);
function set(k, v) { p[k] = v; update(); }
function control(k, big) {
  const [, label, unit, def, lo, hi, step] = INFO[k], pick = Array.isArray(lo), box = el('div', big ? 'co ctl' : 'row'), id = `${big ? 'c' : 's'}_${k}`, u = unit ? `<u>${unit}</u>` : '';
  if (pick && big) { box.classList.add('two'); box.innerHTML = `<span class="l">${label}</span><button class="blue"></button><span class="s"></span>`; box.querySelector('button').onclick = () => set(k, p[k] === lo[0] ? lo[1] : lo[0]); }
  else if (pick) { box.innerHTML = `<label for="${id}">${label}</label><select id="${id}">${lo.map(v => `<option>${v}</option>`).join('')}</select>`; box.querySelector('select').onchange = e => set(k, e.target.value); }
  else {
    box.innerHTML = `<label class="l" for="${id}">${label}</label><span class="${big ? 'v' : 'n'}"><input id="${id}" type="number" min="${lo}" max="${hi}" step="${step}">${u}</span><input type="range" aria-label="${label}" min="${lo}" max="${hi}" step="${step}">${big ? '<span class="s"></span>' : ''}`;
    const [n, s] = box.querySelectorAll('input');
    n.oninput = () => { const v = parseFloat(n.value), good = v >= lo && v <= hi; n.toggleAttribute('aria-invalid', false); if (good) { p[k] = v; update(n); } else n.setAttribute('aria-invalid', 'true'); };
    n.onchange = () => { const v = parseFloat(n.value); n.removeAttribute('aria-invalid'); set(k, Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : p[k]); };
    s.oninput = () => set(k, +s.value);
  }
  const back = el('button', 'text was', `Back to ${def}${unit ? ' ' + unit : ''}`); back.hidden = true; back.onclick = () => set(k, def); box.append(back);
  (controls[k] ??= []).push({ box, k, pick, big, n: box.querySelector('input[type=number]'), s: box.querySelector('input[type=range]'), sel: box.querySelector('select'), b: big && pick ? box.querySelector('button') : null, back });
  return box;
}
for (const [title, t, , list] of P) {
  const rows = () => list.map(a => control(a[0], false));
  if (t === 'elec') $('#set_elec').append(el('h3', '', title), ...rows()); else $('#set_all').append(el('h3', '', title), ...rows());
}

/* ---------- live link ---------- */
const WEB = location.protocol === 'https:' || location.hash === '#web'; // on a website the board cannot be reached, so it shows the simulated robot
let R = null, startedAt = 0, events = [], rec = null, peak = 0, warned = new Set();
const live = () => link.state === 'live' && R;
const say = (text, red) => { events.push([clock(startedAt ? (Date.now() - startedAt) / 1000 : 0), text, red]); if (events.length > 200) events.shift(); };
const link = new Link({
  onState(s, was) {
    if (s === 'live' && was !== 'quiet') { if (!startedAt) startedAt = Date.now(); say(link.sim ? 'Simulated robot started' : 'Connected to the ESP32'); }
    if (s === 'quiet') say('No readings are coming in', true);
    if (s === 'lost' && was !== 'lost') say(was === 'joining' ? 'No answer from the board' : 'Wi-Fi connection lost', true);
    if (s !== 'live') { R = null; }
    if (s === 'off') { startedAt = 0; warned.clear(); }
    refresh();
  },
  onReading(r) {
    R = r; const w = spinnerRpm(); peak = Math.max(peak, w ?? 0);
    for (const a of alarms()) if (!warned.has(a.id)) { warned.add(a.id); say(a.title, true); }
    const now = new Set(alarms().map(a => a.id)); for (const id of warned) if (!now.has(id)) warned.delete(id);
    if (rec) rec.rows.push([new Date().toISOString(), r.t, r.bat, ...['weapon', 'left', 'right'].flatMap(k => ['v', 'a', 'c', 'rpm', 'mah'].map(q => r[k]?.[q])), r.stick?.weapon, r.stick?.left, r.stick?.right]);
    refresh();
  },
});
const spinnerRpm = () => (R?.weapon?.rpm == null ? null : R.weapon.rpm * p.n1 / p.n2);
const volts = () => R?.bat ?? R?.weapon?.v ?? R?.left?.v ?? R?.right?.v ?? null;
const total = () => { const a = ['weapon', 'left', 'right'].map(k => R?.[k]?.a).filter(v => v != null); return a.length ? a.reduce((x, y) => x + y, 0) : null; };
const HOT = 80, LOWCELL = 3.5;
function alarms() { // worst first: [part to circle, what is wrong, what to do]
  if (!live()) return [];
  const a = [], add = (id, at, title, text) => a.push({ id, at, title, text }), names = { weapon: 'Weapon ESC', left: 'Left drive ESC', right: 'Right drive ESC' };
  if (!R.stick) add('stick', 'rx', 'Receiver signal lost', 'Everything on the robot must have stopped by now.');
  for (const k in names) if (R[k]?.c >= HOT) add('hot' + k, k, `${names[k]} is hot`, `${R[k].c} °C. Stop and let it cool below ${HOT} °C.`);
  const v = volts(); if (v != null && v / p.cells < LOWCELL) add('low', 'bat', 'Battery is low', `${nf(v / p.cells, 2)} V per cell. Stop and charge it.`);
  if (R.weapon?.a > p.ampW * 1.1) add('aw', 'weapon', 'Weapon current is high', `${nf(R.weapon.a, 0)} A. The limit is set to ${p.ampW} A.`);
  for (const k of ['left', 'right']) if (R[k]?.a > p.ampD * 1.1) add('a' + k, k, `${k === 'left' ? 'Left' : 'Right'} drive current is high`, `${nf(R[k].a, 0)} A. The limit is set to ${p.ampD} A.`);
  const w = spinnerRpm(); if (w != null && w * Math.PI / 30 * p.r / 1000 > LIM.tip) add('tip', 'disc', 'Spinner is too fast', `${nf(w * Math.PI / 30 * p.r / 1000, 0)} m/s at the teeth. The rules allow ${LIM.tip}.`);
  return a;
}

/* ---------- callouts ---------- */
const lift = () => p.ax - 154.9;
const AT = { // where each leader line ends, mm in the CAD axes. Parts under the deck are pointed at from above.
  disc: () => V(-84, BASE.axY - p.r * .5, 137.4 + lift() + p.r * .64), motor: () => V(66, 33, 81), wheelL: () => V(-233, -150, 118), wheelR: () => V(233, -150, 118), axle: () => V(-149, BASE.axY, 137.4 + lift()), ramp: () => V(-205, -258, 8), gear: () => V(118, 150, 82), ball: () => V(80, p.by, 14), cg: () => V(o.x, o.y, o.h - 17.5),
  weapon: () => V(-96, 63, 81), left: () => V(-55, -60, 81), right: () => V(-15, -60, 81), bat: () => V(28, -10, 81), rx: () => V(54, 80, 98), sw: () => V(-20, 75, 112),
};
const deg = e => (e?.c == null ? 'No reading' : `ESC at ${e.c} °C`);
const rd = (label, unit, at, part, value, sub, bad) => ({ label, unit, at, part, value, sub, bad });
const CALL = {
  design: {
    L: [{ k: 'r', at: 'disc', part: 'Spinner disc', sub: () => `Stores ${nf(o.E / 1000)} kJ, full speed in ${nf(o.spin)} s` }, { k: 'thr', at: 'motor', part: 'Weapon motor', sub: () => `${nf(o.tip, 0)} m/s at the teeth, limit ${LIM.tip}`, ck: ['tip'] }, { k: 'ax', at: 'axle', part: 'Spinner axle', sub: () => `Discs clear the floor by ${nf(o.cFloor)} mm`, ck: ['floor', 'wall', 'shell', 'belt'] }, { k: 'ramp', at: 'ramp', part: 'Front ramp', sub: () => (p.ramp === 'Fitted' ? `${nf(RAMP.mass)} kg, ${+p.gap} mm gap` : 'Not on the robot'), ck: ['gap', 'ramp'] }],
    R: [{ k: 'gear', at: 'gear', part: 'Gearbox, 5:1', sub: () => `Pushes with ${nf(o.push, 0)} N${o.slip ? ', wheels slip' : ''}` }, { k: 'wd', at: 'wheelR', part: 'Wheel', sub: () => `Top speed ${nf(o.vmax)} m/s` }, { k: 'mb', at: 'ball', part: 'Ballast', sub: () => 'Added at the front of the floor' }, rd('Mass centre height', 'mm', null, null, () => nf(o.h, 0), () => `${nf(o.front, 0)} % of the weight in front`), rd('Size', 'mm', null, null, () => `${nf(o.len, 0)} x ${nf(o.wid, 0)}`, () => `${nf(o.hei, 0)} mm high. Limit 500 x 700 x 500`, () => !by.size[2])],
  },
  live: {
    L: [rd('Spinner', 'rpm', 'disc', 'Spinner disc', () => nf(spinnerRpm() ?? NaN, 0), () => { const w = spinnerRpm(); return w == null ? 'No reading' : `${nf(w * Math.PI / 30 * p.r / 1000, 0)} m/s at the teeth, ${nf(.5 * o.I * (w * Math.PI / 30) ** 2 / 1000)} kJ`; }, () => has('tip')), rd('Weapon motor', 'A', 'motor', 'Weapon motor', () => nf(R?.weapon?.a ?? NaN, 0), () => deg(R?.weapon), () => has('hotweapon', 'aw')), rd('Left drive', 'A', 'wheelL', 'Drive Assembly', () => nf(R?.left?.a ?? NaN, 0), () => deg(R?.left), () => has('hotleft', 'aleft'))],
    R: [rd('Total current', 'A', 'sw', 'Master switch', () => nf(total() ?? NaN, 0), () => `Plug takes ${o.plugA} A for a moment`, () => total() > o.plugA), rd('Receiver', '', 'rx', 'Receiver', () => (R?.stick ? 'On' : 'Lost'), () => (R?.stick ? `Weapon stick at ${nf(100 * (R.stick.weapon ?? 0), 0)} %` : 'No signal from the transmitter'), () => has('stick')), rd('Battery', 'V', 'bat', 'Battery 6S', () => nf(volts() ?? NaN), () => (volts() == null ? 'No reading' : `${nf(volts() / p.cells, 2)} V per cell`), () => has('low')), rd('Right drive', 'A', 'wheelR', 'Drive Assembly', () => nf(R?.right?.a ?? NaN, 0), () => deg(R?.right), () => has('hotright', 'aright'))],
  },
};
let by = {}; const has = (...ids) => alarms().some(a => ids.includes(a.id));
const built = {};
for (const t in CALL) for (const side of ['L', 'R']) for (const c of CALL[t][side]) {
  c.side = side; c.box = c.k ? control(c.k, true) : el('div', 'co', `<span class="l">${c.label}</span><span class="v"><b style="font-weight:600"></b>${c.unit ? `<u>${c.unit}</u>` : ''}</span><span class="s"></span>`);
  c.v = c.box.querySelector('.v b'); c.s = c.box.querySelector('.s');
  c.box.onpointerenter = () => { hover = c; tint(); }; c.box.onpointerleave = () => { hover = null; tint(); };
  (built[t] ??= []).push(c);
}
let hover = null;
function tint() { if (!draw?.ready || tab === 'measure') return; const h = hover?.part; if (h) draw.mark(m => m.userData.name === h || (h === 'Drive Assembly' && m.userData.group === 'drive' && (m.getWorldPosition(V(0, 0, 0)), draw.parts[m.userData.key]?.box.getCenter(V(0, 0, 0)).x * (hover.side === 'L' ? -1 : 1) > 0)) || (m.userData.name ?? '').toLowerCase().includes(h.toLowerCase()), .5); else draw.mark(null, 0); }
function fillCalls() {
  for (const side of ['L', 'R']) { const h = $('#call' + side), want = CALL[tab]?.[side].map(c => c.box) ?? []; if (h.children.length !== want.length || want.some((b, i) => h.children[i] !== b)) h.replaceChildren(...want); }
  for (const c of built[tab] ?? []) {
    if (tab === 'live' && !live()) { c.v.textContent = '\u2013'; c.s.textContent = ''; c.box.className = 'co off'; continue; }
    if (c.v) { const t = c.value(); c.v.textContent = t === 'none' ? '\u2013' : t; c.box.classList.toggle('off', t === 'none'); }
    c.s.textContent = c.sub(); c.box.classList.toggle('bad', !!(c.bad?.() || c.ck?.some(k => !by[k][2])));
  }
}

/* ---------- 3D drawing ---------- */
let draw = null; try { draw = new Drawing($('#view'), window.__MODEL); } catch (e) { console.warn(e); $('#nogl').hidden = false; $('#load').hidden = true; }
const vis = { shell: false, ramp: true, deck: true, covers: true, lock: false, weapon: true, drive: true, power: true, frame: true }, opt = { shell: false, spin: false, cg: false, dims: false, dots: false };
const lead = $('#lead'), NS = 'http://www.w3.org/2000/svg', sv = (t, a) => { const e = document.createElementNS(NS, t); for (const k in a) e.setAttribute(k, a[k]); return e; };
function leaders() {
  const out = [], S = $('#stage').getBoundingClientRect(), line = (d, cls) => { const g = sv('g', { class: cls }); for (const [t, a] of d) { const e = sv(t, a); if (a.text) { e.textContent = a.text; e.removeAttribute('text'); } g.append(e); } out.push(g); };
  if (draw?.ready && innerWidth > 1000 && !opt.dims && (tab === 'live' || tab === 'design')) for (const c of built[tab]) {
    if (!c.at || (c.k === 'mb' && !p.mb) || (c.k === 'ramp' && p.ramp !== 'Fitted')) continue; const v = AT[c.at](); if (c.at === 'ramp') v.z += p.gap - 2; const [x, y] = draw.screen(v), b = c.box.getBoundingClientRect(), left = c.side === 'L', x0 = left ? b.right - S.left + 7 : b.left - S.left - 7, y0 = b.top - S.top + 27, x1 = x0 + (left ? 46 : -46);
    line([['path', { d: `M${x0} ${y0}H${x1}L${x.toFixed(1)} ${y.toFixed(1)}` }], ['circle', { cx: x, cy: y, r: 3.8 }]], 'c');
  }
  const al = $('#alarm'); if (draw?.ready && innerWidth > 1000 && al.classList.contains('on') && al.dataset.at && (tab === 'live' || tab === 'design')) { const [x, y] = draw.screen(AT[al.dataset.at]()), b = al.getBoundingClientRect(), s = al.querySelector('strong').getBoundingClientRect(), y0 = s.top - S.top + 21, x0 = b.left - S.left + Math.min(b.width, measureText(al.querySelector('strong'))) + 14, x1 = Math.max(x0 + 40, b.right - S.left + 30), a = Math.atan2(y0 - y, x1 - x); line([['path', { d: `M${x0} ${y0}H${x1}L${x + 14 * Math.cos(a)} ${y + 14 * Math.sin(a)}` }], ['circle', { cx: x, cy: y, r: 14 }]], 'r'); }
  if (draw?.ready && opt.cg && ['live', 'design', 'measure'].includes(tab)) { const [x, y] = draw.screen(AT.cg()); line([['path', { d: `M${x - 13} ${y}H${x + 13}M${x} ${y - 13}V${y + 13}`, style: 'stroke:var(--blue);stroke-width:2' }], ['circle', { cx: x, cy: y, r: 7, style: 'fill:none;stroke:var(--blue);stroke-width:2' }], ['text', { x, y: y - 20, text: 'Mass centre' }]], 'g'); }
  if (draw?.ready && opt.dims && draw.explode < .01 && ['live', 'design', 'measure'].includes(tab)) {
    const g = -17.5, f = o.front_y, r = BASE.rear, w = BASE.width / 2, ay = BASE.axY;
    const dim = (a, b, e, text) => { const A = a.clone().add(e), B = b.clone().add(e), n = e.clone().normalize(), q = v => draw.screen(v), [a0, b0, a1, b1, A2, B2] = [a.clone().addScaledVector(n, 8), b.clone().addScaledVector(n, 8), A.clone().addScaledVector(n, 10), B.clone().addScaledVector(n, 10), A, B].map(q), an = Math.atan2(B2[1] - A2[1], B2[0] - A2[0]), ar = (s, t) => [.32, -.32].map(k => `M${s[0]} ${s[1]}l${9 * Math.cos(t + k)} ${9 * Math.sin(t + k)}`).join(''); line([['path', { d: `M${a0[0]} ${a0[1]}L${a1[0]} ${a1[1]}M${b0[0]} ${b0[1]}L${b1[0]} ${b1[1]}M${A2[0]} ${A2[1]}L${B2[0]} ${B2[1]}${ar(A2, an)}${ar(B2, an + Math.PI)}` }], ['text', { x: (A2[0] + B2[0]) / 2, y: (A2[1] + B2[1]) / 2 + 5, text }]], 'g'); };
    dim(V(w, f, g), V(w, r, g), V(55, 0, 0), `${nf(o.len, 0)} mm`); dim(V(-w, f, g), V(w, f, g), V(0, -55, 0), `${nf(o.wid, 0)} mm`); dim(V(-150, ay, g), V(-150, ay, g + o.hei), V(-250, 0, 0), `${nf(o.hei, 0)} mm`);
  }
  if (tab === 'measure' && picks.length) { const q = picks.map(v => draw.screen(v)); line([['path', { d: q.map((s, i) => `${i ? 'L' : 'M'}${s[0]} ${s[1]}`).join('') + (mode === 'circ' && q.length === 3 ? 'Z' : '') }], ...q.map(s => ['circle', { cx: s[0], cy: s[1], r: 4.5, class: 'dot' }])], 'm'); }
  lead.replaceChildren(...out);
}
const measureText = e => { const r = document.createRange(); r.selectNodeContents(e); return r.getBoundingClientRect().width; };

/* ---------- strip at the bottom ---------- */
const table = (title, cols, rows) => { $('#table table').innerHTML = `<thead><tr><th class="h">${title}</th>${cols.map(c => `<th>${c}</th>`).join('')}</tr></thead><tbody>${rows.map(([n, v]) => `<tr><th>${n}</th>${v.map(x => (Array.isArray(x) ? `<td class="${x[1] ? 'r' : ''}">${x[0]}</td>` : `<td>${x}</td>`)).join('')}</tr>`).join('')}</tbody>`; };
const log = (title, rows) => { $('#log h2').textContent = title; $('#log ul').innerHTML = rows.map(r => (r.length === 3 ? `<li class="${r[2] ? 'r' : ''}"><time>${r[0]}</time><span>${r[1]}</span></li>` : `<li class="w ${r[2] ? 'r' : ''}"><span>${r[0]}</span><span>${r[1]}</span></li>`)).join(''); };
function strip() {
  const bad = C.filter(c => !c[2]), b1 = $('#b1'), b2 = $('#b2'), dash = (v, d, u = '') => (v == null ? '\u2013' : nf(v, d) + u);
  if (tab === 'live') {
    log('Run log', events.length ? events.slice(-4) : [['0:00', 'Not connected yet', false]]);
    const L = ['weapon', 'left', 'right'].map(k => (live() ? R[k] : null)), lim = [p.ampW, p.ampD, p.ampD], over = (v, m) => v != null && v > m;
    table('Speed controllers', ['Weapon', 'Left drive', 'Right drive'], [['Current and limit, A', L.map((e, i) => [`${dash(e?.a, 0)} of ${lim[i]}`, over(e?.a, lim[i] * 1.1)])], ['Temperature, °C', L.map(e => [dash(e?.c, 0), over(e?.c, HOT - 1)])], ['Motor speed, rpm', L.map(e => dash(e?.rpm, 0))], ['Used so far, mAh', L.map(e => dash(e?.mah, 0))]]);
    $('#name p').textContent = link.state === 'live' ? (link.sim ? 'Simulated robot' : 'Live from the ESP32') : { off: 'Not connected', joining: 'Looking for the board', quiet: 'Waiting for readings', lost: 'Trying again' }[link.state];
    $('#big p').textContent = 'Time'; $('#big strong').textContent = clock(startedAt ? (Date.now() - startedAt) / 1000 : 0);
    b1.textContent = rec ? `Stop recording, ${clock((Date.now() - rec.at) / 1000)}` : 'Record'; b1.className = rec ? 'no' : ''; b1.disabled = !live() && !rec;
    const on = link.state !== 'off'; b2.textContent = WEB ? (on ? 'Stop demo' : 'Start demo') : on ? 'Disconnect' : 'Connect'; b2.className = on ? '' : 'go';
  } else {
    const E = tab === 'elec', list = C.filter(c => (E ? c[4] === 'elec' : true)), close = list.filter(c => c[2] && c[5]).sort((a, b) => b[5] - a[5]);
    log(bad.length ? 'To fix' : 'Closest to a limit', bad.length ? bad.slice(0, 5).map(c => [c[1], 'Fail', true, 0]) : close.slice(0, 4).map(c => [c[1], `${nf(Math.min(100, 100 * c[5]), 0)} %`]));
    const q = (v, k) => [v, !by[k][2]];
    if (E) table('Peak load against the limits', ['Battery', 'Plug', 'Fuse', 'Wires', 'Weapon', 'Each drive'], [['At peak', [q(nf(o.volt) + ' V', 'volt'), q(o.amps + ' A', 'plug'), q(o.amps + ' A', 'fuse'), q(o.amps + ' A', 'wire'), q(nf(o.pW, 2) + ' kW', 'motW'), q(nf(o.pD, 0) + ' W', 'motD')]], ['Limit', [`${LIM.volt} V`, `${o.plugA} A`, `${p.fuse} A`, `${o.wireA} A`, '2.2 kW', '700 W']], ['Used', ['volt', 'plug', 'fuse', 'wire', 'motW', 'motD'].map(k => q(nf(100 * by[k][5], 0) + ' %', k))]]);
    else table('Against the rules', ['Weight', 'Length', 'Width', 'Height', 'Tip speed', 'Battery'], [['This robot', [q(nf(o.mass) + ' kg', 'mass'), [nf(o.len, 0) + ' mm', o.len > LIM.len], [nf(o.wid, 0) + ' mm', o.wid > LIM.wid], [nf(o.hei, 0) + ' mm', o.hei > LIM.hei], q(nf(o.tip, 0) + ' m/s', 'tip'), q(nf(o.volt) + ' V', 'volt')]], ['Limit', [`${LIM.mass} kg`, `${LIM.len} mm`, `${LIM.wid} mm`, `${LIM.hei} mm`, `${LIM.tip} m/s`, `${LIM.volt} V`]], ['Left over', [[o.mass, LIM.mass, 'kg', 1], [o.len, LIM.len, 'mm', 0], [o.wid, LIM.wid, 'mm', 0], [o.hei, LIM.hei, 'mm', 0], [o.tip, LIM.tip, 'm/s', 0], [o.volt, LIM.volt, 'V', 1]].map(([v, m, u, d]) => [`${nf(m - v, d)} ${u}`, v > m])]]);
    $('#name p').textContent = 'Team ROBOKFU'; $('#big p').textContent = E ? 'Peak current' : 'Weight'; $('#big strong').textContent = E ? `${o.amps} A` : `${nf(o.mass)} kg`;
    b1.textContent = 'Save setup'; b1.className = ''; b1.disabled = false; b2.textContent = bad.length ? `${bad.length} to fix` : 'All pass'; b2.className = bad.length ? 'no' : '';
  }
}
const TITLE = { mass: 'Too heavy', tip: 'Spinner too fast', size: 'Too big', belt: 'Belt does not fit', mesh: 'Belt may slip', floor: 'Discs too low', wall: 'Discs too close', shell: 'Discs too close', ramp: 'Discs too close', reach: 'Discs do not reach', gap: 'Ramp gap too big', volt: 'Voltage too high', cells: 'Too many cells', plug: 'Plug overloaded', fuse: 'Fuse will blow', fusew: 'Fuse too big', wire: 'Wires overloaded', escW: 'Weapon ESC overloaded', escD: 'Drive ESC overloaded', motW: 'Weapon motor overloaded', motD: 'Drive motor overloaded' };
function alarm() {
  const a = $('#alarm'); let x = null;
  if (tab === 'live') x = alarms()[0];
  else if (tab === 'design') { const c = C.find(q => !q[2] && q[4] === 'robot') ?? C.find(q => !q[2]); if (c) x = { title: TITLE[c[0]] ?? c[1], text: c[3], at: { mass: 'cg', tip: 'disc', size: 'ramp', belt: 'motor', mesh: 'motor', floor: 'disc', wall: 'disc', shell: 'disc', reach: 'disc', ramp: 'ramp', gap: 'ramp', volt: 'bat', cells: 'bat', plug: 'bat', fuse: 'sw', fusew: 'sw', wire: 'sw', escW: 'weapon', escD: 'left', motW: 'motor', motD: 'gear' }[c[0]] }; }
  a.classList.toggle('on', !!x); a.querySelector('strong').textContent = x?.title ?? ''; a.querySelector('span').textContent = x?.text ?? ''; a.dataset.at = x?.at ?? '';
}
function refresh() { // everything that follows the live readings
  document.body.classList.toggle('idle', link.state !== 'live'); $('#joinmsg').textContent = { joining: 'Looking for the board.', quiet: 'Connected, but no readings are coming in.', lost: 'No answer. Check that you are on the RoboNexus Wi-Fi and that the board has power. Trying again.' }[link.state] ?? '';
  if (tab === 'live') { fillCalls(); alarm(); strip(); if (draw) draw.need = true; } $('#ablive').hidden = !live();
}

/* ---------- pages ---------- */
const NUM = [['Robot', [['Spinner speed', o => nf(o.rpm, 0), 'rpm'], ['Spinner energy', o => nf(o.E / 1000), 'kJ'], ['Spin-up time', o => nf(o.spin), 's'], ['Bite per tooth at 2.5 m/s', o => nf(o.bite), 'mm'], ['Torque at the spinner', o => nf(o.torqueW, 2), 'N\u00b7m'], ['Belt centre distance', o => nf(o.C), 'mm'], ['Top speed', o => nf(o.vmax), 'm/s'], ['Push force', o => nf(o.push, 0), 'N'], ['Acceleration', o => nf(o.acc), 'm/s\u00b2'], ['Mass centre height', o => nf(o.h, 0), 'mm'], ['Mass centre ahead of middle', o => nf(-o.y, 0), 'mm'], ['Load on front wheels', o => nf(o.front, 0), '%'], ['Tips forward at', o => nf(o.tipFwd, 0), '\u00b0'], ['Tips sideways at', o => nf(o.tipSide, 0), '\u00b0'], ['Turn rate that lifts a wheel', o => nf(o.gyro), 'rad/s']]],
  ['Electrical', [['Peak battery power', o => nf(o.pkW, 2), 'kW'], ['Peak discharge', o => nf(o.crate, 0), 'C'], ['Battery energy', o => nf(o.wh, 0), 'Wh'], ['Run time at average load', o => nf(o.run), 'min'], ['Average current', o => nf(o.avg, 0), 'A'], ['Voltage lost in main wires', o => nf(o.drop, 2), 'V'], ['Heat in main wires at peak', o => nf(o.heat, 0), 'W'], ['Weapon motor torque', o => nf(o.tqW, 2), 'N\u00b7m'], ['Drive torque at each wheel set', o => nf(o.tqD), 'N\u00b7m'], ['Full spin-ups per charge', o => nf(o.spins, 0), '']]]];
const numCells = []; for (const [t, l] of NUM) { const b = el('table'); for (const [n, f, u] of l) { const r = el('tr', '', `<td>${n}</td><td><span></span>${u.startsWith('\u00b0') ? '' : ' '}${u}<small></small></td>`); b.append(r); numCells.push({ n, f, u, v: r.querySelector('span'), w: r.querySelector('small') }); } $('#nums').append(el('h3', '', t), b); }
$('#cks').append(el('h3', '', 'Checks'), el('table'));
const LV = [['l_bat', o => nf(o.volt) + ' V', o => `${nf(p.mah, 0)} mAh, ${nf(o.wh, 0)} Wh`, 'volt'], ['l_plug', o => o.amps + ' A', o => `${p.plug}, peak ${o.plugA} A`, 'plug'], ['l_fuse', o => o.amps + ' A', () => p.fuse + ' A fuse', 'fuse'], ['l_sw', o => o.amps + ' A', () => 'rated 300 A', null, o => o.amps / 300], ['l_wire', o => o.amps + ' A', o => `${p.wire}, ${o.wireA} A`, 'wire'], ['l_ew', () => p.ampW + ' A', () => 'rated 150 A', 'escW'], ['l_el', () => p.ampD + ' A', () => 'rated 80 A', 'escD'], ['l_er', () => p.ampD + ' A', () => 'rated 80 A', 'escD'], ['l_mw', o => nf(o.pW, 2) + ' kW', () => 'rated 2.2 kW', 'motW'], ['l_ml', o => nf(o.pD, 0) + ' W', () => 'rated 700 W', 'motD'], ['l_mr', o => nf(o.pD, 0) + ' W', () => 'rated 700 W', 'motD']];
{ const card = (i, x, y, n, w = 196, h = 128) => `<g id="${i}" transform="translate(${x} ${y})"><rect class="c" width="${w}" height="${h}"/><text class="n" x="14" y="29">${n}</text><text class="a" x="14" y="65"></text><text class="b" x="14" y="92"></text><rect class="t" x="14" y="106" width="${w - 28}" height="7"/><rect class="f" x="14" y="106" width="0" height="7"/></g>`; let s = '<svg viewBox="0 0 1064 640" role="img" aria-label="Peak load on each electrical part, from battery to motors"><path class="w" d="M196 82H880M962 130V240M182 240H962M182 240V310M532 240V310M882 240V310M182 420V500M532 420V500M882 420V500"/>'; [['l_bat', 4, 'Battery'], ['l_plug', 219, 'Battery plug'], ['l_fuse', 434, 'Main fuse'], ['l_sw', 649, 'Master switch'], ['l_wire', 864, 'Main wires']].forEach(([i, x, n]) => { s += card(i, x, 20, n); }); [['l_ew', 72, 'Weapon ESC'], ['l_el', 422, 'Left drive ESC'], ['l_er', 772, 'Right drive ESC']].forEach(([i, x, n]) => { s += card(i, x, 300, n, 220); }); [['l_mw', 72, 'Weapon motor'], ['l_ml', 422, 'Left drive motor'], ['l_mr', 772, 'Right drive motor']].forEach(([i, x, n]) => { s += card(i, x, 496, n, 220); }); $('#load_').innerHTML = s + '</svg>'; }
{ const F = window.__FIGHTS, K = ['Win by knockout', 'Win on points', 'Draw', 'Loss on points', 'Loss by knockout'], col = [['#16181a', '#fff'], ['#9aa3aa', '#16181a'], ['#fff', '#16181a'], ['#efb3b8', '#16181a'], ['#c4101f', '#fff']], w = v => v[0] + v[1], l = v => v[3] + v[4], sum = (k, f) => F.opponents.reduce((a, q) => a + f(q[k]), 0), bar = (v, c) => `<div class="bar ${c}">${v.map((n, i) => (n ? `<span style="flex:${n};background:${col[i][0]};color:${col[i][1]}" title="${K[i]}: ${n}">${n}</span>` : '')).join('')}</div>`;
  $('#fights').innerHTML = `<div class="in"><h2>Simulated fights, with and without the front ramp</h2><p>24 starts against each of ten made-up robots of 27 kg, in the MuJoCo physics engine. Nothing can bend or break in it, so real fights will differ.</p><div class="tot">${[['Won', w], ['Lost', l], ['Drawn', v => v[2]]].map(([n, f]) => `<div>${n}<b><s>${sum('before', f)}</s> to ${sum('ramp', f)}</b></div>`).join('')}</div><div class="key">${K.map((n, i) => `<span><i style="background:${col[i][0]}"></i>${n}</span>`).join('')}<span>Thin bar: without the ramp</span></div>${F.opponents.map(q => `<div class="fr"><b>${q.name}</b><div class="bars">${bar(q.before, 'o')}${bar(q.ramp, '')}</div><div class="d">Won ${w(q.before)} to <b>${w(q.ramp)}</b></div></div>`).join('')}<p style="margin-top:22px">Fights won against the low wedge, by ramp gap: ${Object.entries(F.wedgeWinsByGap).map(([g, n]) => `${g} mm ${n} of 24`).join(', ')}.</p></div>`; }

/* ---------- as-built sheet ---------- */
const AB = [['Weight, ready to fight', 'kg', o => o.mass, m => m <= 27, '27 or less'], ['Length', 'mm', o => o.len, m => m <= 500, '500 or less'], ['Width', 'mm', o => o.wid, m => m <= 700, '700 or less'], ['Height', 'mm', o => o.hei, m => m <= 500, '500 or less'], ['Load on the front wheels (two scales)', '%', o => o.front, (m, t) => Math.abs(m - t) <= 4, 'within 4'], ['Axle height above ground', 'mm', () => p.ax, (m, t) => Math.abs(m - t) <= 1, 'within 1'], ['Ramp edge above ground', 'mm', () => (p.ramp === 'Fitted' ? p.gap : null), m => m >= 1 && m <= 2, '1 to 2'], ['Disc to floor plate, closest', 'mm', o => o.cFloor, m => m >= 5, '5 or more'], ['Disc to upper firewall, closest', 'mm', o => o.cWall, m => m >= 3, '3 or more'], ['Tyre to floor plate', 'mm', () => 2.5, m => m >= 2, '2 or more'], ['Shell above the ground', 'mm', () => 5, m => m >= 4, '4 or more'], ['Belt deflection under thumb', 'mm', () => 5, (m, t) => Math.abs(m - t) <= 2, 'within 2'], ['Chain slack, left', 'mm', () => 4, m => m >= 3 && m <= 6, '3 to 6'], ['Chain slack, right', 'mm', () => 4, m => m >= 3 && m <= 6, '3 to 6'], ['Battery voltage, full', 'V', o => o.volt, (m, t) => m <= t + .05 && m >= t - .6, 'up to 0.6 below', 'volts'], ['Receiver supply (U4 output)', 'V', () => 5, m => m >= 4.9 && m <= 5.3, '4.9 to 5.3'], ['Spinner speed (closed test box)', 'rpm', o => o.rpm, (m, t) => m * Math.PI / 30 * p.r / 1000 <= 113 && m >= .85 * t, 'at least 85%, tip under 113 m/s', 'peak'], ['Spin-up time', 's', o => o.spin, (m, t) => m <= t * 1.4, 'up to 40% longer'], ['Spin-down time after stop', 's', () => null, m => m <= 30, '30 or less'], ['Top speed', 'm/s', o => o.vmax, (m, t) => m >= .75 * t, 'at least 75%'], ['Radio off: everything stops within', 's', () => 1, m => m <= 1, '1 or less']];
let ab = store.get('rbnx.built') ?? {};
const rows = AB.map(([n, u, , , l], i) => { const r = el('tr', '', `<td>${n}</td><td class="t"></td><td>${l}</td><td><input type="number" step="any" aria-label="Measured ${n} in ${u}"> ${u}</td><td class="s"></td>`), q = r.querySelector('input'); if (ab[n] != null) q.value = ab[n]; q.oninput = () => { ab[n] = q.value === '' ? null : +q.value; store.set('rbnx.built', ab); asBuilt(); }; $('#ab tbody').append(r); return r; });
const abState = i => { const t = AB[i][2](o), m = ab[AB[i][0]]; return [t, m, m == null ? '' : AB[i][3](m, t) ? 'Good' : 'Check']; };
function asBuilt() { let n = 0, b = 0; AB.forEach((a, i) => { const [t, , s] = abState(i), c = rows[i].querySelector('.s'); rows[i].querySelector('.t').textContent = t == null ? '' : `${nf(t, a[1] === 'rpm' ? 0 : 1)} ${a[1]}`; c.textContent = s; c.className = 's ' + (s === 'Good' ? 'ok' : s ? 'bad' : ''); if (s) { n++; if (s === 'Check') b++; } }); $('#absum').textContent = n ? `${n} of ${AB.length} measured, ${b} to check` : ''; }
$('#ablive').onclick = () => { AB.forEach((a, i) => { const v = a[5] === 'volts' ? volts() : a[5] === 'peak' ? peak : null; if (v) { ab[a[0]] = +v.toFixed(a[5] === 'peak' ? 0 : 2); rows[i].querySelector('input').value = ab[a[0]]; } }); store.set('rbnx.built', ab); asBuilt(); };

/* ---------- update after a setting changes ---------- */
function update(typing) {
  o = calc(p); C = checks(p, o); by = Object.fromEntries(C.map(c => [c[0], c]));
  for (const k in controls) for (const c of controls[k]) { const changed = c.pick ? p[k] !== DEF[k] : Math.abs(p[k] - DEF[k]) > 1e-9; if (c.sel) c.sel.value = p[k]; if (c.b) c.b.textContent = p[k] === 'Fitted' ? 'Take off' : 'Fit it'; if (c.n) { if (c.n !== typing) { c.n.value = +p[k].toFixed(4); c.n.style.width = `${Math.max(2, String(c.n.value).length) + .6}ch`; } c.s.value = p[k]; fill(c.s); } c.back.hidden = !changed || !!c.b; }
  for (const c of numCells) { const v = c.f(o), b = c.f(base); c.v.textContent = v; c.w.textContent = v === b ? '' : `was ${b}`; }
  $('#cks table').innerHTML = C.map(c => `<tr class="${c[2] ? '' : 'bad'}"><td>${c[1]}${c[2] ? '' : `<em>${c[3]}</em>`}</td><td>${c[2] ? 'Pass' : 'Fail'}</td></tr>`).join('');
  for (const [id, a, b, ck, fr] of LV) { const g = $('#' + id), q = ck && by[ck], f = q ? q[5] : fr(o); g.classList.toggle('no', q ? !q[2] : f > 1); g.querySelector('.a').textContent = a(o); g.querySelector('.b').textContent = b(o); g.querySelector('.f').setAttribute('width', (+g.querySelector('.t').getAttribute('width') * Math.min(1, f)).toFixed(1)); }
  for (const t of ['robot', 'elec']) { const n = C.filter(c => c[4] === t && !c[2]).length, b = $('#b_' + t); b.hidden = !n; b.textContent = n || ''; }
  const same = q => Object.keys(q).every(k => p[k] === q[k]); $('#pre_rec').setAttribute('aria-pressed', same(REC)); $('#pre_max').setAttribute('aria-pressed', same(MAX));
  store.set('rbnx.setup', p); vis.ramp = p.ramp === 'Fitted'; if (draw) { draw.place(p, o); draw.show(vis); }
  fillCalls(); alarm(); strip(); asBuilt();
}
const REC = Object.fromEntries(['ampW', 'ampD', 'fuse', 'plug', 'wire'].map(k => [k, DEF[k]])), MAX = { ampW: 120, ampD: 31, fuse: 300, plug: 'XT90', wire: '10 AWG' };
$('#pre_rec').onclick = () => { Object.assign(p, REC); update(); }; $('#pre_max').onclick = () => { Object.assign(p, MAX); update(); };

/* ---------- buttons ---------- */
$('#addr').value = store.get('rbnx.address') ?? (/^https?:$/.test(location.protocol) && /^(192\.168\.|10\.|localhost|127\.|.*\.local$)/.test(location.hostname) ? location.host : ADDRESS);
const join = () => { if (link.connect($('#addr').value)) store.set('rbnx.address', $('#addr').value.trim()); else $('#joinmsg').textContent = `That is not an address. The board normally has ${ADDRESS}.`; };
$('#addr').onkeydown = e => { if (e.key === 'Enter') join(); };
const demo = () => link.simulate(() => ({ rpm: o.rpmMotor, ampW: p.ampW, ampD: p.ampD, cells: p.cells }));
$('#simb').onclick = demo;
if (WEB) { $('#demo').hidden = $('#far').hidden = false; $('#near').hidden = true; setTimeout(demo); }
const HEAD = ['Time', 'Board time, ms', 'Battery, V', ...['Weapon', 'Left', 'Right'].flatMap(k => ['V', 'A', '°C', 'rpm', 'mAh'].map(u => `${k}, ${u}`)), 'Weapon stick', 'Left stick', 'Right stick'];
$('#b1').onclick = () => { if (tab !== 'live') { save('robonexus setup.json', JSON.stringify({ parameters: p, measured: ab }, null, 1), 'application/json'); return; } if (rec) { save(`robonexus ${link.sim ? 'simulated ' : ''}run.csv`, toCsv([HEAD, ...rec.rows]), 'text/csv'); say('Recording saved'); rec = null; } else { rec = { at: Date.now(), rows: [] }; say('Recording started'); } strip(); };
$('#b2').onclick = () => { if (tab === 'live') { if (link.state === 'off') (WEB ? demo : join)(); else link.stop(); } else go('all'); };
$('#open').onclick = () => $('#file').click(); $('#reset').onclick = () => { p = { ...DEF }; update(); };
$('#file').onchange = async e => { try { const j = JSON.parse(await e.target.files[0].text()); if (!j.parameters) throw 0; for (const k in DEF) { const v = j.parameters[k], [, , , , lo, hi] = INFO[k]; if (Array.isArray(lo) ? lo.includes(v) : Number.isFinite(v) && v >= lo && v <= hi) p[k] = v; } ab = {}; for (const a of AB) if (Number.isFinite(j.measured?.[a[0]])) ab[a[0]] = j.measured[a[0]]; rows.forEach((r, i) => { r.querySelector('input').value = ab[AB[i][0]] ?? ''; }); store.set('rbnx.built', ab); update(); } catch { alert('That file is not a saved RoboNexus setup.'); } e.target.value = ''; };
$('#csv').onclick = () => { const l = [['Group', 'Name', 'Value', 'Unit', 'Design value']], raw = s => s.replace(/,/g, '').replace('\u2212', '-'); for (const [g, t, , a] of P) for (const [k, n, u, d] of a) l.push([`${t === 'elec' ? 'Electrical' : 'Robot'}: ${g}`, n, p[k], u, d]); for (const c of numCells) l.push(['Result', c.n, raw(c.f(o)), c.u, raw(c.f(base))]); for (const c of C) l.push(['Check', c[1], c[2] ? 'Pass' : 'Fail', '', c[2] ? '' : c[3]]); save('robonexus results.csv', toCsv(l), 'text/csv'); };
$('#abcsv').onclick = () => save('robonexus as built.csv', toCsv([['Item', 'Target', 'Unit', 'Allowed', 'Measured', 'Result'], ...AB.map((a, i) => { const [t, m, s] = abState(i); return [a[0], t == null ? '' : +t.toFixed(2), a[1], a[4], m, s]; })]), 'text/csv');
$$('#views [data-v]').forEach(b => { b.onclick = () => draw?.view(b.dataset.v); });
$$('#views [data-o]').forEach(b => { b.onclick = () => { const k = b.dataset.o; opt[k] = !opt[k]; b.setAttribute('aria-pressed', opt[k]); if (k === 'shell') { vis.shell = opt.shell; const c = $('#vis input'); c.checked = vis.shell; } if (draw) { draw.dots = opt.dots; draw.show(vis); } }; });
for (const [k, n] of [['shell', 'Shell'], ['deck', 'Deck'], ['weapon', 'Spinner'], ['drive', 'Wheels and drive'], ['power', 'Electronics'], ['covers', 'Belt guard'], ['lock', 'Weapon lock'], ['frame', 'Frame']]) { const l = el('label', '', `<input type="checkbox" ${vis[k] ? 'checked' : ''}>${n}`); l.querySelector('input').onchange = e => { vis[k] = e.target.checked; if (k === 'shell') { opt.shell = vis.shell; $('#views [data-o=shell]').setAttribute('aria-pressed', vis.shell); } draw?.show(vis); }; $('#vis').append(l); }
$('#ex').oninput = e => { fill(e.target); if (draw) { draw.explode = e.target.value / 100; draw.place(p, o); } }; $('#cut').oninput = e => { fill(e.target); const v = +e.target.value; $('#cutv').textContent = v >= 345 ? 'off' : `at ${v} mm`; draw?.section(v >= 345 ? 1e4 : v); }; fill($('#ex')); fill($('#cut'));
$$('#sheets [data-s]').forEach(b => { b.onclick = () => { $$('#sheets [data-s]').forEach(x => x.setAttribute('aria-pressed', x === b)); const k = b.dataset.s, lv = k === 'live', q = $('#paper'); $('#load_').hidden = !lv; q.hidden = lv; $('#zoom').hidden = lv; if (!lv) { q.innerHTML = window.__SHEETS[+k]; q.classList.remove('big'); $('#zoom').textContent = 'Zoom in'; q.scrollTo(0, 0); } }; });
$('#zoom').onclick = () => { $('#zoom').textContent = $('#paper').classList.toggle('big') ? 'Fit to window' : 'Zoom in'; };

/* ---------- measuring ---------- */
let mode = 'info', picks = [], res = []; const HINT = { info: 'Click a part to see its size, weight and material.', dist: 'Click two points. It snaps to the nearest corner.', circ: 'Click three points on the edge of a hole or a round part.' };
const setMode = m => { mode = m; picks = []; draw?.mark(null, 0); $('#read').textContent = HINT[m]; $$('#modes button').forEach(b => b.setAttribute('aria-pressed', b.dataset.m === m)); }; $$('#modes button').forEach(b => { b.onclick = () => setMode(b.dataset.m); });
function pick(x, y) {
  const h = draw.hit(x, y, mode !== 'info');
  if (mode === 'info') { if (!h) { setMode('info'); return; } const q = draw.parts[h.key], z = q.box.getSize(V(0, 0, 0)); draw.mark(h.key, .5); $('#read').innerHTML = `<strong>${q.name}</strong><table>${[['Width', nf(z.x) + ' mm'], ['Length', nf(z.y) + ' mm'], ['Height', nf(z.z) + ' mm'], ['Weight in CAD', q.mass == null ? 'Not in the CAD' : nf(q.mass * 1000, 0) + ' g'], ['Material', q.mat]].map(r => `<tr><td>${r[0]}</td><td>${r[1]}</td></tr>`).join('')}</table>`; return; }
  if (!h) return; const need = mode === 'dist' ? 2 : 3; if (picks.length >= need) picks = []; picks.push(h.pt);
  const done = (n, v, t) => { res.push([n, v, t]); $('#read').innerHTML = `<strong>${nf(v, 2)} mm</strong><p>${n}. ${t}</p>`; $('#mlist').innerHTML = res.map(r => `<li>${r[0]} ${nf(r[1], 2)} mm<span>${r[2]}</span></li>`).join(''); $('#mtools').hidden = false; };
  if (picks.length < need) $('#read').textContent = `Point ${picks.length} of ${need}. ${h.snapped ? 'Snapped to a corner.' : ''}`;
  else if (mode === 'dist') { const d = picks[1].clone().sub(picks[0]); done('Distance', d.length(), `Across ${nf(Math.abs(d.x))}, along ${nf(Math.abs(d.y))}, up ${nf(Math.abs(d.z))}`); }
  else { const [a, b, c] = picks, ar = new THREE.Triangle(a, b, c).getArea(); if (ar < 1e-3) { picks = []; $('#read').textContent = 'Those points are in a straight line. Pick three points around the edge.'; } else done('Diameter', a.distanceTo(b) * b.distanceTo(c) * c.distanceTo(a) / (2 * ar), 'Circle through three points'); }
  draw.need = true;
}
$('#mcsv').onclick = () => save('robonexus measurements.csv', toCsv([['Type', 'mm', 'Detail'], ...res.map(r => [r[0], r[1].toFixed(3), r[2]])]), 'text/csv'); $('#mclear').onclick = () => { res = []; $('#mlist').innerHTML = ''; $('#mtools').hidden = true; setMode(mode); };
if (draw) { let d; const c = draw.ren.domElement; c.onpointerdown = e => { d = [e.clientX, e.clientY]; }; c.onpointerup = e => { if (tab === 'measure' && d && Math.hypot(e.clientX - d[0], e.clientY - d[1]) < 5) { const r = c.getBoundingClientRect(); pick(e.clientX - r.left, e.clientY - r.top); } }; }

/* ---------- tabs and loop ---------- */
const tabs = $$('#tabs button');
function go(t) { tab = t; tabs.forEach(b => { const on = b.dataset.t === t; b.setAttribute('aria-selected', on); b.tabIndex = on ? 0 : -1; }); document.body.dataset.tab = t; hover = null; if (t === 'measure') setMode('info'); else { draw?.mark(null, 0); picks = []; } if (draw && t !== 'measure' && (draw.explode || draw.cut < 1e4)) { $('#ex').value = 0; $('#ex').oninput({ target: $('#ex') }); $('#cut').value = 345; $('#cut').oninput({ target: $('#cut') }); } fillCalls(); alarm(); strip(); refresh(); draw?.resize(); }
tabs.forEach((b, i) => { b.onclick = () => go(b.dataset.t); b.onkeydown = e => { const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0; if (d) { const n = tabs[(i + d + tabs.length) % tabs.length]; n.focus(); go(n.dataset.t); } }; });
if (draw) draw.after = leaders;
let last = 0; const loop = t => { requestAnimationFrame(loop); const dt = Math.min(.1, (t - last) / 1000); last = t; const w = tab === 'live' && live() ? (spinnerRpm() ?? 0) : opt.spin ? o.rpm : 0; if (w > 5) draw.turn(w / 60 * 2 * Math.PI / 200 * dt); draw.tick(); };
update(); go('live'); addEventListener('resize', () => { if (draw) draw.need = true; });
if (draw) { requestAnimationFrame(loop); draw.load().then(() => { $('#load').hidden = true; update(); window.__ready = true; }).catch(e => { console.warn(e); $('#load').textContent = 'The drawing could not load in this browser. Use a current Chrome, Edge, Firefox or Safari. The numbers still work.'; }); }
window.__app = { link, go };
