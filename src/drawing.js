// The robot as a line drawing. The model is drawn once into two hidden pictures (surface direction, part number and
// depth); a second pass turns every jump between neighbouring pixels into an ink line.
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { BASE } from './calc.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z), FAR = 6000;
const VERT = `out vec3 n; out vec3 w; out float d;
void main(){ vec4 p = modelMatrix * vec4(position, 1.); w = p.xyz; n = mat3(modelMatrix) * normal; vec4 v = viewMatrix * p; d = -v.z; gl_Position = projectionMatrix * v; }`;
const FRAG = `precision highp float; layout(location=0) out vec4 a; layout(location=1) out vec4 b;
in vec3 n; in vec3 w; in float d; uniform vec2 id; uniform float mark; uniform float cut;
void main(){ if (w.x > cut) discard; vec3 m = normalize(n); if (!gl_FrontFacing) m = -m;
 float z = clamp(d / ${FAR}., 0., 1.) * 65535.; float hi = floor(z / 256.); a = vec4(m * .5 + .5, mark); b = vec4(id, hi / 255., (z - hi * 256.) / 255.); }`;
const POST = `precision highp float; in vec2 v; out vec4 c; uniform sampler2D A; uniform sampler2D B; uniform float dots; uniform float px; uniform vec3 sun;
float dep(vec4 b){ return (floor(b.z * 255. + .5) * 256. + b.w * 255.) / 65535. * ${FAR}.; }
void main(){ vec3 sum = vec3(0.); float alpha = 0.; ivec2 o = ivec2(gl_FragCoord.xy) * 2;
 for (int i = 0; i < 4; i++) { ivec2 p = o + ivec2(i & 1, i >> 1);
  vec4 b = texelFetch(B, p, 0), a = texelFetch(A, p, 0); vec4 bl = texelFetch(B, p - ivec2(1,0), 0), br = texelFetch(B, p + ivec2(1,0), 0), bd = texelFetch(B, p - ivec2(0,1), 0), bu = texelFetch(B, p + ivec2(0,1), 0);
  bool on = b.x + b.y > 0.; float ink = 0.;
  if (any(notEqual(b.xy, bl.xy)) || any(notEqual(b.xy, br.xy)) || any(notEqual(b.xy, bd.xy)) || any(notEqual(b.xy, bu.xy))) ink = 1.;
  else if (on) { float z = dep(b), t = 1.2 + z * .0022;
   if (abs(dep(bl) + dep(br) - 2. * z) > t || abs(dep(bd) + dep(bu) - 2. * z) > t) ink = .95;
   vec3 n = a.xyz * 2. - 1.; float k = min(dot(n, texelFetch(A, p + ivec2(1,0), 0).xyz * 2. - 1.), dot(n, texelFetch(A, p + ivec2(0,1), 0).xyz * 2. - 1.)); if (k < .86) ink = max(ink, .8); }
  vec3 fill = vec3(1.); if (a.w > .75) fill = vec3(.965,.80,.815); else if (a.w > .25) fill = vec3(.80,.865,.965);
  if (on && dots > .5) { float cell = 5. * px; vec2 q = mat2(.7071,.7071,-.7071,.7071) * gl_FragCoord.xy / cell; float tone = clamp(.92 - dot(normalize(a.xyz * 2. - 1.), sun), 0., 1.) * .8; float r = .62 * sqrt(tone); float e = .8 / cell; fill = mix(fill, vec3(.09), (1. - smoothstep(r - e, r + e, length(fract(q) - .5))) * step(.03, tone)); }
  float cover = on ? 1. : ink; sum += mix(fill, vec3(.085,.095,.105), ink) * cover; alpha += cover; }
 c = vec4(sum / 4., alpha / 4.); }`;

export class Drawing {
  constructor(host, data) {
    this.host = host; this.need = true; this.cut = 1e4; this.dots = false; this.explode = 0; this.parts = {}; this.meshes = []; this.marked = new Map(); this.after = () => {};
    this.scene = new THREE.Scene(); this.over = new THREE.Scene();
    this.cam = new THREE.PerspectiveCamera(26, 1, 40, FAR); this.cam.up.set(0, 0, 1);
    this.ren = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: false }); this.ren.setClearColor(0, 0); this.ren.autoClear = false;
    this.rt = new THREE.WebGLRenderTarget(4, 4, { count: 2, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
    this.post = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: 'out vec2 v; void main(){ v = uv; gl_Position = vec4(position.xy, 0., 1.); }', fragmentShader: POST, depthTest: false, depthWrite: false, transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      uniforms: { A: { value: this.rt.textures[0] }, B: { value: this.rt.textures[1] }, dots: { value: 0 }, px: { value: 1 }, sun: { value: V(.38, -.42, .86).normalize() } } });
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.post); quad.frustumCulled = false; this.flat = new THREE.Scene(); this.flat.add(quad); this.none = new THREE.Camera();
    this.spinner = new THREE.Group(); this.motor = new THREE.Group(); this.motor.position.set(0, 33.209, 44); this.scene.add(this.spinner, this.motor);
    this.wheels = [];
    host.prepend(this.ren.domElement);
    this.ctl = new OrbitControls(this.cam, this.ren.domElement); this.ctl.maxDistance = 4200; this.ctl.minDistance = 120; this.ctl.enablePan = true; this.ctl.addEventListener('change', () => { this.need = true; });
    this.view('corner'); this.data = data; this.nextId = 1;
    this.ballast = this.solid(new THREE.BoxGeometry(200, 40, 22), 'Ballast'); this.scene.add(this.ballast);
    new ResizeObserver(() => this.resize()).observe(host); this.resize();
  }
  material() {
    const k = this.nextId++;
    return new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: VERT, fragmentShader: FRAG, side: THREE.DoubleSide, blending: THREE.NoBlending, uniforms: { id: { value: new THREE.Vector2((k >> 8) / 255, (k & 255) / 255) }, mark: { value: 0 }, cut: { value: this.cut } } });
  }
  solid(g, name) { const m = new THREE.Mesh(g, this.material()); m.userData = { name, extra: true }; return m; }
  async load() {
    const D = this.data, bin = Uint8Array.from(atob(D.g), c => c.charCodeAt(0));
    const buf = await new Response(new Blob([bin]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
    let nv = 0; for (const b of D.B) nv += b[4];
    let pv = 0, pi = D.no;
    for (const [name, group, , mat, n, ni, rot, key, mass] of D.B) {
      const q = new Int16Array(buf, pv * 6, n * 3), pos = new Float32Array(n * 3); for (let i = 0; i < n * 3; i++) pos[i] = q[i] / D.S;
      const nor = new Int8Array(buf.slice(nv * 6 + pv * 3, nv * 6 + pv * 3 + n * 3)), ix = new Uint16Array(buf.slice(pi, pi + ni * 2)); pv += n; pi += ni * 2;
      const off = rot === 'S' ? [0, BASE.axY, 137.385] : rot === 'M' ? [0, 33.209, 44] : [0, 0, 0];
      if (rot) for (let i = 0; i < n; i++) { pos[3 * i + 1] -= off[1]; pos[3 * i + 2] -= off[2]; }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3, true)); g.setIndex(new THREE.BufferAttribute(ix, 1)); g.computeBoundingBox(); g.computeBoundingSphere();
      const me = new THREE.Mesh(g, this.material()); me.userData = { name, group, key, rot };
      (rot === 'S' ? this.spinner : rot === 'M' ? this.motor : this.scene).add(me); this.meshes.push(me);
      const box = g.boundingBox.clone().translate(V(...off)); (this.parts[key] ??= { box: new THREE.Box3(), meshes: [], name, mat, mass, group }).box.union(box); this.parts[key].meshes.push(me);
    }
    const C = V(0, -10, 20);
    for (const k in this.parts) { // where each part goes when the robot is pulled apart
      const q = this.parts[k], c = q.box.getCenter(V(0, 0, 0)).sub(C), v = V(c.x * .9, c.y * .9, Math.max(0, c.z) * 1.1);
      if (q.group === 'shell') { v.multiplyScalar(1.2); if (q.name.includes('Top')) v.set(0, 0, 420); }
      if (q.group === 'ramp') v.set(0, -330, 0);
      if (q.group === 'deck') v.z += 170;
      if (q.name === 'Floor plate') v.set(0, 0, -150);
      if (q.group === 'lock') v.z += 130;
      q.out = v;
    }
    this.ready = true; this.need = true;
  }
  place(p, o) { // follow the settings that change the shape
    this.p = p; this.o = o; this.spinner.position.set(0, BASE.axY, 137.385 + (p.ax - 154.9)); const s = p.r / 125, dy = Number.isFinite(o.slot) ? o.slot : 0; this.motor.position.y = 33.209 + dy;
    for (const m of this.meshes) { const u = m.userData, q = this.parts[u.key], e = q.out ?? V(0, 0, 0);
      if (u.name === 'Spinner disc') m.scale.set(1, s, s);
      const slides = (u.name === 'Weapon motor' || u.name === 'Weapon motor mount') && !u.rot, lifts = !u.rot && (u.name === 'Spinner axle' || (u.name === '6904 bearing' && u.group === 'weapon') || u.group === 'lock');
      m.position.set(e.x * this.explode, e.y * this.explode + (slides ? dy : 0), e.z * this.explode + (lifts ? p.ax - 154.9 : 0) + (u.group === 'ramp' ? p.gap - 2 : 0)); }
    this.ballast.visible = p.mb > 0; this.ballast.position.set(0, p.by, 8); this.ballast.scale.setScalar(Math.cbrt(Math.max(p.mb, .05) / 2)); this.need = true;
  }
  show(vis) { for (const m of this.meshes) m.visible = vis[m.userData.group]; this.need = true; }
  mark(name, kind) { // tint parts: 0 none, .5 blue, 1 red
    for (const m of [...this.meshes, this.ballast]) { const on = name && (typeof name === 'string' ? m.userData.name === name || m.userData.key === name : name(m)); m.material.uniforms.mark.value = on ? kind : 0; } this.need = true;
  }
  section(x) { this.cut = x; for (const m of [...this.meshes, this.ballast]) m.material.uniforms.cut.value = x; this.need = true; }
  view(name) {
    const P = { corner: [600, -1200, 860], front: [0, -1750, 80], side: [1750, -30, 80], top: [0, -30.5, 1800] }[name]; this.name = name;
    this.cam.position.set(...P); this.ctl.target.set(0, -30, name === 'corner' ? 14 : 70); this.fit(); this.ctl.update(); this.need = true;
  }
  fit() { // keep the robot clear of the callouts on both sides
    const r = this.host.getBoundingClientRect(); if (r.width < 2) return; const free = r.width > 1000 ? r.width - 560 : r.width - 24, need = this.name === 'side' ? 560 : 830;
    const f = Math.tan(13 * Math.PI / 180) * 2, dW = need / free * r.height / f, dH = 520 / (r.height - 150) * r.height / f, t = this.ctl.target, dir = this.cam.position.clone().sub(t).normalize();
    this.cam.position.copy(t).addScaledVector(dir, Math.max(dW, dH));
  }
  resize() { const r = this.host.getBoundingClientRect(); if (r.width < 2 || r.height < 2) return; const px = Math.min(devicePixelRatio, 2); this.ren.setPixelRatio(px); this.ren.setSize(r.width, r.height, false); const s = this.ren.getDrawingBufferSize(new THREE.Vector2()); this.rt.setSize(s.x * 2, s.y * 2); this.post.uniforms.px.value = px; const was = this.cam.aspect; this.cam.aspect = r.width / r.height; this.cam.updateProjectionMatrix(); if (Math.abs(was - this.cam.aspect) > .01) this.fit(); this.need = true; }
  screen(v) { const r = this.host.getBoundingClientRect(), q = v.clone().project(this.cam); return [(q.x + 1) / 2 * r.width, (1 - q.y) / 2 * r.height, q.z < 1]; }
  turn(rad) { this.spinner.rotation.x += rad; this.motor.rotation.x += rad * (this.p ? this.p.n2 / this.p.n1 : 1.8); this.need = true; }
  tick() { if (!this.need) return; this.need = false; const g = this.ren; this.post.uniforms.dots.value = this.dots ? 1 : 0;
    g.setRenderTarget(this.rt); g.clear(); g.render(this.scene, this.cam); g.setRenderTarget(null); g.clear(); g.render(this.flat, this.none); g.clearDepth(); g.render(this.over, this.cam); this.after(); }
  // measuring
  hit(x, y, snap) { const r = this.host.getBoundingClientRect(), q = new THREE.Vector2(x / r.width * 2 - 1, 1 - y / r.height * 2), ray = this.ray ??= new THREE.Raycaster(); ray.setFromCamera(q, this.cam);
    for (const m of this.meshes) m.material.side = THREE.DoubleSide;
    const h = ray.intersectObjects(this.meshes.filter(m => m.visible), false).find(k => k.point.x <= this.cut); if (!h) return null; let pt = h.point.clone(), snapped = false;
    if (snap) { const a = h.object.geometry.attributes.position; let best = 14; for (const i of [h.face.a, h.face.b, h.face.c]) { const v = V(0, 0, 0).fromBufferAttribute(a, i).applyMatrix4(h.object.matrixWorld), s = this.screen(v), d = Math.hypot(s[0] - x, s[1] - y); if (d < best) { best = d; pt = v; snapped = true; } } }
    return { key: h.object.userData.key, pt, snapped }; }
}
export { THREE, V };
