import test from 'node:test';
import assert from 'node:assert/strict';
import { DEF, calc, checks } from '../src/calc.js';

const near = (a, b, t) => assert.ok(Math.abs(a - b) <= t, `${a} is not within ${t} of ${b}`);
test('the design as it stands passes every check', () => {
  const o = calc(DEF); assert.deepEqual(checks(DEF, o).filter(c => !c[2]), []);
  near(o.mass, 26.32, .01); near(o.len, 498, .1); near(o.tip, 101, .1); near(o.E, 8180, 20);
});
test('without the ramp it is lighter and shorter', () => { const o = calc({ ...DEF, ramp: 'Off' }); near(o.mass, 24.53, .001); near(o.len, 494.5, .1); });
test('problems are caught', () => {
  const bad = q => { const p = { ...DEF, ...q }; return checks(p, calc(p)).filter(c => !c[2]).map(c => c[0]); };
  assert.ok(bad({ mb: 2 }).includes('mass')); assert.ok(bad({ gap: 4 }).includes('gap')); assert.ok(bad({ ampW: 120 }).includes('motW')); assert.ok(bad({ plug: 'XT90' }).includes('plug')); assert.ok(bad({ r: 140 }).includes('size') || bad({ r: 140 }).includes('floor'));
});
