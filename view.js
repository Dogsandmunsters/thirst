/* THIRST: everything you see. Reads the simulation, never changes it. */
(function (root) {
'use strict';
const T3 = root.THREE, S = root.Thirst, clamp = S.clamp, hyp = Math.hypot;
const C = h => new T3.Color(h);
const PAL = { water: '#4cc3ff', poison: '#9be33a', blood: '#e8402c', white: '#efe9df', black: '#1d1a20', bone: '#d9c9b0', ochre: '#c98a4b', rust: '#9c4a2a', dark: '#5c2a20', ore: '#c79bff' };
const TEAM = [{ suit: '#f1ece2', trim: '#2f8fd8', glow: '#59c8ff', hull: '#e9e2d4' }, { suit: '#201c22', trim: '#d2331f', glow: '#ff5a3c', hull: '#3a2a2c' }, { suit: '#8a7a58', trim: '#8a7a58', glow: '#b9a878', hull: '#8a7a58' }];

/* ---------- small geometry kit: merge coloured pieces into one flat-shaded mesh ---------- */
class Kit {
  constructor() { this.p = []; this.c = []; }
  add(geo, color, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
    const g = geo.index ? geo.toNonIndexed() : geo.clone(); g.applyMatrix4(new T3.Matrix4().compose(new T3.Vector3(x, y, z), new T3.Quaternion().setFromEuler(new T3.Euler(rx, ry, rz)), new T3.Vector3(sx, sy, sz)));
    const a = g.attributes.position.array, col = C(color); for (let i = 0; i < a.length; i++) this.p.push(a[i]); for (let i = 0; i < a.length / 3; i++) this.c.push(col.r, col.g, col.b); return this;
  }
  seg(a, b, r0, r1, color) { // a tapering limb from point a to point b
    const A = new T3.Vector3(...a), B = new T3.Vector3(...b), d = B.clone().sub(A), L = d.length(), g = cyl(r1, r0, L, 5).toNonIndexed(); g.applyMatrix4(new T3.Matrix4().compose(A.add(B).multiplyScalar(0.5), new T3.Quaternion().setFromUnitVectors(new T3.Vector3(0, 1, 0), d.normalize()), new T3.Vector3(1, 1, 1)));
    const p = g.attributes.position.array, c = C(color); for (let i = 0; i < p.length; i++) this.p.push(p[i]); for (let i = 0; i < p.length / 3; i++) this.c.push(c.r, c.g, c.b); return this;
  }
  tri(a, b, c, col) { this.p.push(...a, ...b, ...c); for (let i = 0; i < 3; i++) this.c.push(col.r, col.g, col.b); }
  quad(a, b, c, d, col) { this.tri(a, b, c, col); this.tri(a, c, d, col); }
  geo() { const g = new T3.BufferGeometry(); g.setAttribute('position', new T3.Float32BufferAttribute(this.p, 3)); g.setAttribute('color', new T3.Float32BufferAttribute(this.c, 3)); g.computeVertexNormals(); return g; }
}
const box = (a, b, c) => new T3.BoxGeometry(a, b, c), cyl = (a, b, h, n = 6, open) => new T3.CylinderGeometry(a, b, h, n, 1, !!open), sph = (r, a = 7, b = 5) => new T3.SphereGeometry(r, a, b), ico = (r, d = 0) => new T3.IcosahedronGeometry(r, d), tor = (r, t, a = 5, b = 14, arc) => new T3.TorusGeometry(r, t, a, b, arc);
let seedN = 7; const rnd = () => { seedN = (seedN * 16807) % 2147483647; return seedN / 2147483647; };
const noise2 = (x, z) => { const h = (a, b) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); }; const i = Math.floor(x), j = Math.floor(z), f = x - i, g = z - j, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g); return (h(i, j) * (1 - u) + h(i + 1, j) * u) * (1 - v) + (h(i, j + 1) * (1 - u) + h(i + 1, j + 1) * u) * v; };
const fbm = (x, z) => noise2(x, z) * 0.55 + noise2(x * 2.1 + 5, z * 2.1) * 0.3 + noise2(x * 4.3, z * 4.3 + 9) * 0.15;

/* ---------- particles ---------- */
class Parts {
  constructor(n, add, scene) {
    this.n = n; this.i = 0; this.pos = new Float32Array(n * 3); this.vel = new Float32Array(n * 3); this.col = new Float32Array(n * 4); this.size = new Float32Array(n); this.life = new Float32Array(n); this.max = new Float32Array(n); this.grow = new Float32Array(n); this.grav = new Float32Array(n); this.a0 = new Float32Array(n);
    const g = this.g = new T3.BufferGeometry(); g.setAttribute('position', new T3.BufferAttribute(this.pos, 3)); g.setAttribute('pc', new T3.BufferAttribute(this.col, 4)); g.setAttribute('ps', new T3.BufferAttribute(this.size, 1));
    this.mat = new T3.ShaderMaterial({ transparent: true, depthWrite: false, blending: add ? T3.AdditiveBlending : T3.NormalBlending, uniforms: { h: { value: 600 }, soft: { value: add ? 1 : 0 } },
      vertexShader: 'attribute vec4 pc;attribute float ps;varying vec4 c;uniform float h;void main(){c=pc;vec4 m=modelViewMatrix*vec4(position,1.);gl_PointSize=min(ps*h/-m.z,300.);gl_Position=projectionMatrix*m;}',
      fragmentShader: 'varying vec4 c;uniform float soft;void main(){float d=length(gl_PointCoord-.5)*2.;if(d>1.||c.a<.004)discard;float a=soft>.5?pow(1.-d,1.6):smoothstep(1.,.25,d);vec3 k=soft>.5?c.rgb:pow(c.rgb,vec3(.4545));gl_FragColor=vec4(k,c.a*a);}' });
    this.pts = new T3.Points(g, this.mat); this.pts.frustumCulled = false; this.pts.renderOrder = add ? 6 : 5; scene.add(this.pts); this.tmp = {};
  }
  put(x, y, z, vx, vy, vz, col, a, size, life, grow = 0, grav = 0) {
    const i = this.i = (this.i + 1) % this.n, c = this.tmp[col] || (this.tmp[col] = C(col)); this.pos[i * 3] = x; this.pos[i * 3 + 1] = y; this.pos[i * 3 + 2] = z; this.vel[i * 3] = vx; this.vel[i * 3 + 1] = vy; this.vel[i * 3 + 2] = vz;
    this.col[i * 4] = c.r; this.col[i * 4 + 1] = c.g; this.col[i * 4 + 2] = c.b; this.a0[i] = a; this.col[i * 4 + 3] = a; this.size[i] = size; this.life[i] = this.max[i] = life; this.grow[i] = grow; this.grav[i] = grav;
  }
  step(dt) {
    for (let i = 0; i < this.n; i++) { if (this.life[i] <= 0) { if (this.col[i * 4 + 3]) this.col[i * 4 + 3] = 0; continue; } this.life[i] -= dt; const f = Math.max(0, this.life[i] / this.max[i]); this.vel[i * 3 + 1] -= this.grav[i] * dt; for (let k = 0; k < 3; k++) this.pos[i * 3 + k] += this.vel[i * 3 + k] * dt; this.size[i] += this.grow[i] * dt; this.col[i * 4 + 3] = this.a0[i] * Math.min(1, f * 1.6) * Math.min(1, (1 - f) * 8 + 0.15); }
    this.g.attributes.position.needsUpdate = this.g.attributes.pc.needsUpdate = this.g.attributes.ps.needsUpdate = true;
  }
}

class View {
  constructor(canvas, over) {
    this.cv = canvas; this.ov = over; this.ox = over.getContext('2d');
    const r = this.r = new T3.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' }); r.shadowMap.enabled = true; r.shadowMap.type = T3.PCFSoftShadowMap; r.toneMapping = T3.ACESFilmicToneMapping; r.toneMappingExposure = 1.12;
    this.cam = new T3.PerspectiveCamera(42, 1, 0.5, 900); this.look = { x: 0, z: 0, d: 52, yaw: 0, tx: 0, tz: 0, td: 52, tyaw: 0 };
    this.sel = new Set(); this.hover = null; this.t = 0; this.plots = []; this.shake = 0; this.quality = 1;
    this.mats(); this.models();
  }
  mats() {
    this.U = { fow: { value: null }, time: { value: 0 }, fowOn: { value: 1 } };
    const fow = m => { m.onBeforeCompile = s => { s.uniforms.fowT = this.U.fow; s.uniforms.fowOn = this.U.fowOn; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvec4 wq=vec4(position,1.);\n#ifdef USE_INSTANCING\nwq=instanceMatrix*wq;\n#endif\nvWP=(modelMatrix*wq).xyz;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D fowT;uniform float fowOn;varying vec3 vWP;').replace('#include <dithering_fragment>', 'float fv=texture2D(fowT,(vWP.xz+100.)/200.).r;fv=mix(1.,fv,fowOn);gl_FragColor.rgb*=mix(vec3(.40,.36,.46),vec3(1.),fv);\n#include <dithering_fragment>'); }; return m; };
    this.mGround = fow(new T3.MeshLambertMaterial({ vertexColors: true, flatShading: true }));
    this.mUnit = new T3.MeshLambertMaterial({ vertexColors: true, flatShading: true });
    this.mShiny = new T3.MeshPhongMaterial({ vertexColors: true, flatShading: true, shininess: 60, specular: 0x8899aa });
    this.mGlass = new T3.MeshPhongMaterial({ color: 0xbfe9ff, transparent: true, opacity: 0.28, shininess: 90, flatShading: true, depthWrite: false });
    this.mWing = new T3.MeshBasicMaterial({ color: 0xe8f4ff, transparent: true, opacity: 0.42, side: T3.DoubleSide, depthWrite: false });
    this.mHot = new T3.MeshBasicMaterial({ color: 0xfff6d8 }); this.mGlow = TEAM.map(t => new T3.MeshBasicMaterial({ color: C(t.glow) }));
  }
  /* ---------- models ---------- */
  models() {
    const G = this.G = {}; this.glyph = [0, 1].map(t => this.makeGlyph(t));
    const man = (k, t, gun) => { const q = TEAM[t]; k.add(box(0.62, 0.72, 0.4), q.suit, 0, 1.12, 0).add(box(0.66, 0.16, 0.44), q.trim, 0, 0.86, 0).add(sph(0.27, 8, 6), q.suit, 0, 1.72, 0).add(box(0.3, 0.16, 0.34), t ? '#ff8a5c' : '#24303c', 0, 1.74, 0.07).add(box(0.42, 0.5, 0.24), t ? '#39313a' : '#cfc5b4', 0, 1.2, -0.3).add(box(0.18, 0.56, 0.2), q.suit, 0.42, 1.12, gun ? 0.1 : 0.12, -0.5).add(box(0.18, 0.56, 0.2), q.suit, -0.42, 1.12, 0.12, -0.8); return k; };
    for (const t of [0, 1]) {
      const q = TEAM[t];
      G['leg' + t] = new Kit().add(box(0.22, 0.74, 0.26), q.suit, 0, -0.34, 0).add(box(0.24, 0.16, 0.38), t ? '#120f14' : '#8b7f70', 0, -0.7, 0.05).geo();
      G['inf' + t] = man(new Kit(), t).add(cyl(0.05, 0.05, 2.7, 5), '#4b4038', 0.42, 1.15, 0.45, 1.05).add(cyl(0.11, 0.06, 0.34, 6), q.trim, 0.42, 1.74, 1.48, 1.05).geo();
      G['art' + t] = man(new Kit(), t, true).geo();
      G['gun' + t] = new Kit().add(cyl(0.2, 0.24, 2.3, 8), '#5b5f66', 0, 0, 0.3, Math.PI / 2).add(cyl(0.3, 0.22, 0.4, 8), q.trim, 0, 0, 1.5, Math.PI / 2).add(cyl(0.3, 0.3, 0.5, 8), '#3b3d44', 0, 0, -0.8, Math.PI / 2).add(box(0.12, 0.4, 0.2), '#3b3d44', 0, -0.25, 0.1).geo();
      G['bod' + t] = this.kelid(t, true); G['wild'] = G['wild'] || this.kelid(2, false);
      G['ski' + t] = new Kit().add(cyl(0.05, 0.13, 1.5, 6), t ? '#7a2b22' : '#2f6f8f', 0, 0, -0.5, -Math.PI / 2).add(sph(0.24, 7, 5), t ? '#33222a' : '#cfe0e4', 0, 0.02, 0.35).add(sph(0.18, 7, 5), t ? '#ff7a4c' : '#5fd0ff', 0, 0.05, 0.62).geo();
      G['air' + t] = this.airship(t);
    }
    G.legsA = this.legs(0); G.legsB = this.legs(1); G.tri = new Kit().add(cyl(0.05, 0.05, 1.3, 4), '#3b3d44', 0.35, 0.5, 0.2, 0.3, 0, 0.5).add(cyl(0.05, 0.05, 1.3, 4), '#3b3d44', -0.35, 0.5, 0.2, 0.3, 0, -0.5).add(cyl(0.05, 0.05, 1.3, 4), '#3b3d44', 0, 0.5, -0.4, -0.6).geo();
    G.wing = new T3.PlaneGeometry(1.5, 0.32); G.wing.rotateX(-Math.PI / 2); G.wing.translate(0.78, 0, 0); G.tip = sph(0.13, 6, 5); G.eye = sph(0.11, 6, 5);
    G.prop = new Kit().add(box(0.12, 2, 0.22), '#8d8378').add(box(2, 0.12, 0.22), '#8d8378').geo();
    G.sack = new Kit().add(ico(0.32), PAL.ore).geo();
  }
  makeGlyph(t) { // an invented hieroglyph for each side
    const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'); g.strokeStyle = g.fillStyle = t ? '#ff5a3c' : '#1e6fb4'; g.lineWidth = 9; g.lineCap = 'round'; g.beginPath();
    if (t) { g.moveTo(24, 98); g.lineTo(64, 26); g.lineTo(104, 98); g.moveTo(42, 98); g.quadraticCurveTo(64, 70, 86, 98); g.moveTo(64, 26); g.lineTo(64, 12); } else { g.arc(64, 50, 26, 0, 6.3); g.moveTo(26, 92); g.quadraticCurveTo(45, 78, 64, 92); g.quadraticCurveTo(83, 106, 102, 92); g.moveTo(26, 112); g.quadraticCurveTo(45, 98, 64, 112); g.quadraticCurveTo(83, 126, 102, 112); }
    g.stroke(); g.beginPath(); g.arc(64, t ? 62 : 50, 8, 0, 6.3); g.fill(); const x = new T3.CanvasTexture(c); x.colorSpace = T3.SRGBColorSpace; return new T3.MeshBasicMaterial({ map: x, transparent: true, side: T3.DoubleSide, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
  }
  kelid(t, rider) { // a scorpion-like insect with its rider held in the cage of its jaws [outline]
    const k = new Kit(), a = t === 1 ? '#3b2320' : t === 0 ? '#3f4a3a' : '#7d6a45', b = t === 1 ? '#5a2f26' : t === 0 ? '#5b6a4d' : '#9a8658', q = TEAM[t];
    k.add(sph(1, 8, 6), a, 0, 1.15, -0.5, 0, 0, 0, 0.95, 0.62, 1.15).add(sph(0.8, 8, 6), b, 0, 1.32, -0.9, 0, 0, 0, 0.95, 0.62, 1).add(sph(0.7, 7, 5), a, 0, 1.2, -1.75, 0, 0, 0, 0.8, 0.6, 0.9).add(sph(0.42, 7, 5), b, 0, 1.62, 0.55, 0, 0, 0, 1.1, 0.7, 0.9);
    [[1.5, -2.35, 0.34], [2.05, -2.65, 0.28], [2.6, -2.5, 0.24], [2.95, -2.1, 0.2]].forEach(p => k.add(sph(p[2], 6, 5), b, 0, p[0], p[1])); k.add(cyl(0.02, 0.13, 0.7, 5), '#1b1512', 0, 2.95, -1.65, 1.9);
    if (rider) k.add(box(1.7, 0.1, 0.3), q.trim, 0, 1.72, -0.7);
    for (const s of [-1, 1]) { k.add(cyl(0.16, 0.24, 1.3, 6), a, s * 0.78, 1.0, 0.95, 1.35, 0, s * 0.35).add(cyl(0.05, 0.17, 1.15, 6), b, s * 0.72, 0.98, 1.95, 1.5, 0, -s * 0.55).add(cyl(0.03, 0.09, 0.8, 5), b, s * 0.5, 1.6, 1.2, 1.1, 0, -s * 0.5); }
    if (rider) k.add(box(0.5, 0.62, 0.36), q.suit, 0, 1.1, 1.05).add(sph(0.25, 8, 6), q.suit, 0, 1.6, 1.1).add(box(0.27, 0.14, 0.3), t ? '#ff8a5c' : '#24303c', 0, 1.62, 1.18).add(cyl(0.05, 0.07, 1.6, 5), '#75808c', 0.3, 1.22, 1.75, 1.5).add(box(0.12, 0.2, 0.5), q.trim, 0.3, 1.2, 1.3);
    return k.geo();
  }
  legs(set) { const k = new Kit(); for (let i = 0; i < 3; i++) for (const s of [-1, 1]) if ((i + (s > 0 ? 1 : 0)) % 2 === set) { const z = 0.3 - i * 0.62, o = (1 - i) * 0.55; k.seg([s * 0.7, 1.1, z], [s * 1.55, 1.95, z + o * 0.6], 0.15, 0.1, '#2f2520').seg([s * 1.55, 1.95, z + o * 0.6], [s * 2.35, 0, z + o * 1.5], 0.11, 0.03, '#1c1613'); } return k.geo(); }
  airship(t) {
    const q = TEAM[t], k = new Kit(), n = 14, L = 13, prof = u => 2.5 * Math.pow(Math.sin(Math.PI * Math.pow(u, 0.85)), 0.62);
    for (let i = 0; i < 16; i++) for (let j = 0; j < n; j++) { const u0 = i / 16, u1 = (i + 1) / 16, a0 = j / n * 6.2832, a1 = (j + 1) / n * 6.2832, P = (u, a) => [Math.cos(a) * prof(u), Math.sin(a) * prof(u), (0.5 - u) * L], up = Math.sin((a0 + a1) / 2); const c = up > 0.25 ? ((i + j) % 2 ? '#16233f' : '#22365e') : (i === 3 || i === 12) ? q.trim : up > -0.1 ? q.hull : t ? '#4a3336' : '#d3c8b6'; k.quad(P(u0, a0), P(u1, a0), P(u1, a1), P(u0, a1), C(c)); }
    k.add(box(1.3, 1, 3.6), t ? '#2a2226' : '#8c7a63', 0, -3, 0.4).add(box(1.34, 0.24, 3.4), t ? '#ff8a5c' : '#9fe0ff', 0, -2.9, 0.42).add(box(0.12, 1, 0.12), '#443a34', 0.5, -2.3, 1.6).add(box(0.12, 1, 0.12), '#443a34', -0.5, -2.3, 1.6).add(box(0.12, 1, 0.12), '#443a34', 0.5, -2.3, -0.9).add(box(0.12, 1, 0.12), '#443a34', -0.5, -2.3, -0.9);
    k.add(box(0.12, 2.6, 1.9), q.trim, 0, 1.9, -5.6).add(box(0.12, 2, 1.7), q.trim, 0, -1.7, -5.6).add(box(4.6, 0.12, 1.8), q.trim, 0, 0, -5.7).add(box(3.6, 0.14, 0.3), '#443a34', 0, -2.4, -1).geo; return k.geo();
  }
  building(b) {
    const g = new T3.Group(), q = TEAM[b.team], k = new Kit(), t = b.team, st = t ? '#5a4646' : '#ddd2bf', st2 = t ? '#3b2d30' : '#b3a48c'; g.userData = {};
    if (b.k === 'cp') { k.add(cyl(2.7, 3, 0.7, 8), st2, 0, 0.35, 0).add(cyl(2.2, 2.6, 1, 8), st, 0, 1.15, 0).add(sph(2, 8, 6), st, 0, 1.6, 0, 0, 0, 0, 1, 0.85, 1).add(cyl(2.3, 2.3, 0.24, 8), q.trim, 0, 1.7, 0); for (let i = 0; i < 4; i++) k.add(box(0.3, 2.6, 1), q.trim, Math.cos(i * 1.571 + 0.78) * 2.35, 1.5, Math.sin(i * 1.571 + 0.78) * 2.35, 0, -i * 1.571 - 0.78 + 1.571, 0); k.add(cyl(0.08, 0.16, 3, 5), st2, 0, 4.4, 0); this.lamp(g, t, 0, 6, 0, 0.3); }
    if (b.k === 'pylon') { for (let i = 0; i < 4; i++) { const a = i * 1.571 + 0.785; k.add(cyl(0.07, 0.13, 12.2, 4), st2, Math.cos(a) * 0.62, 6, Math.sin(a) * 0.62, Math.sin(a) * -0.07, 0, Math.cos(a) * 0.07); } for (let i = 0; i < 6; i++) k.add(box(1.7 - i * 0.24, 0.1, 1.7 - i * 0.24), i % 2 ? q.trim : st, 0, 1 + i * 2, 0); k.add(cyl(0.9, 1.2, 0.5, 6), st2, 0, 0.25, 0); const h = new T3.Mesh(tor(1.1, 0.07, 5, 20), new T3.MeshBasicMaterial({ color: 0xbfe6ff, transparent: true, opacity: 0.8, blending: T3.AdditiveBlending, depthWrite: false })); h.rotation.x = Math.PI / 2; h.position.y = 12.4; g.add(h); g.userData.halo = h; this.lamp(g, t, 0, 12.4, 0, 0.26); }
    if (b.k === 'farm') { k.add(cyl(1.9, 2.05, 0.5, 9), st, 0, 0.25, 0).add(tor(1.85, 0.1, 5, 9), q.trim, 0, 0.55, 0, Math.PI / 2); for (let i = 0; i < 9; i++) { const a = i * 2.4, r = 0.45 + (i % 3) * 0.42; k.add(ico(0.36 + (i % 2) * 0.12), i % 3 ? '#4f9a3c' : '#86c452', Math.cos(a) * r, 0.8 + (i % 2) * 0.18, Math.sin(a) * r); } const d = new T3.Mesh(new T3.SphereGeometry(1.8, 9, 4, 0, 6.2832, 0, 1.571), this.mGlass); d.position.y = 0.5; g.add(d); const m = this.game.map.mesas[b.mesa], p = m && m.plots[b.plot]; if (p && p.a !== undefined) { const ca = Math.cos(p.a), sa = Math.sin(p.a); k.add(cyl(0.2, 0.2, 2, 6), '#7fb8d6', ca * 2.6, 0.4, sa * 2.6, 0, -p.a, Math.PI / 2).add(cyl(0.24, 0.24, 7.4, 6), '#7fb8d6', ca * 3.7, -3.2, sa * 3.7).add(tor(0.34, 0.09, 4, 8), q.trim, ca * 3.7, -1.6, sa * 3.7, Math.PI / 2).add(tor(0.34, 0.09, 4, 8), q.trim, ca * 3.7, -4.4, sa * 3.7, Math.PI / 2); } }
    if (b.k === 'turret') { k.add(cyl(0.8, 1.2, 0.8, 6), st2, 0, 0.4, 0).add(cyl(0.22, 0.42, 2.8, 6), st, 0, 2, 0); for (let i = 0; i < 4; i++) k.add(tor(0.62 - i * 0.08, 0.09, 4, 10), i % 2 ? '#b9793c' : q.trim, 0, 1.3 + i * 0.5, 0, Math.PI / 2); this.lamp(g, t, 0, 3.6, 0, 0.46); }
    if (b.k === 'hangar') { k.add(box(4.2, 0.3, 4), st2, 0, 0.15, 0).add(new T3.CylinderGeometry(1.8, 1.8, 3.6, 10, 1, true, 0, Math.PI), st, 0, 0.3, 0, Math.PI / 2, 0, Math.PI / 2, 1, 1, 1).add(box(0.2, 1.4, 3), q.trim, 1.9, 0.9, 0).add(cyl(0.1, 0.16, 4.6, 5), st2, -1.7, 2.4, 1.5).add(cyl(0.6, 0.1, 0.4, 6), q.trim, -1.7, 4.7, 1.5); this.lamp(g, t, -1.7, 5.1, 1.5, 0.18); }
    if (b.k === 'bridge') { const l = this.game.map.links[b.link], L = l.len, n = Math.max(4, Math.round(L / 1.6)); for (let i = 0; i < n; i++) k.add(box(L / n * 0.94, 0.16, 2.6), i % 2 ? '#8b6b4d' : '#765739', (i + 0.5) / n * L - L / 2, 0, 0); for (const s of [-1, 1]) { k.add(box(L, 0.12, 0.12), st2, 0, 0.1, s * 1.35); for (const e of [-1, 1]) k.add(cyl(0.14, 0.2, 3.2, 5), st, e * L / 2, 1.2, s * 1.45); for (let i = 0; i < 12; i++) { const f = i / 12, f2 = (i + 1) / 12, y = u => 0.7 + Math.pow(u * 2 - 1, 2) * 2, x0 = f * L - L / 2, x1 = f2 * L - L / 2; k.add(cyl(0.045, 0.045, hyp(x1 - x0, y(f2) - y(f)) * 1.03, 4), s > 0 ? q.trim : '#3f3a38', (x0 + x1) / 2, (y(f) + y(f2)) / 2, s * 1.42, 0, 0, Math.atan2(y(f2) - y(f), x1 - x0) - Math.PI / 2); } } g.rotation.y = -l.an; }
    const m = new T3.Mesh(k.geo(), b.k === 'cp' || b.k === 'turret' ? this.mShiny : this.mUnit); m.castShadow = m.receiveShadow = true; g.add(m); g.position.set(b.x, b.y, b.z);
    if (b.k === 'cp') { const M = this.game.map.mesas[b.mesa], sh = new T3.Mesh(this.gBub || (this.gBub = new T3.SphereGeometry(1, 40, 16, 0, 6.2832, 0, 1.6)), new T3.ShaderMaterial({ transparent: true, depthWrite: false, side: T3.DoubleSide, blending: T3.AdditiveBlending, uniforms: { col: { value: C(q.glow) }, p: { value: 1 }, time: this.U.time, hit: { value: new T3.Vector3(0, 1, 0) }, ht: { value: 9 } }, vertexShader: 'varying vec3 n,v,o;void main(){o=position;vec4 m=modelViewMatrix*vec4(position,1.);n=normalize(normalMatrix*normal);v=normalize(-m.xyz);gl_Position=projectionMatrix*m;}', fragmentShader: 'varying vec3 n,v,o;uniform vec3 col,hit;uniform float p,time,ht;void main(){float f=pow(1.-abs(dot(n,v)),2.4);float b=smoothstep(.93,1.,sin(o.y*34.-time*1.4)*.5+.5)*.10;float d=distance(o,hit);float r=exp(-ht*2.2)*smoothstep(.16,.0,abs(d-ht*1.1))*.7+exp(-ht*5.)*smoothstep(.2,0.,d)*.7;float a=(f*.55+b+.025)*p+r;gl_FragColor=vec4(mix(col,vec3(1.),r*.6)*a,a);}' })); sh.scale.set(M.r + 1.4, 9, M.r + 1.4); sh.renderOrder = 4; g.add(sh); g.userData.bub = sh; }
    return g;
  }
  lamp(g, t, x, y, z, r) { const m = new T3.Mesh(ico(r, 1), new T3.MeshBasicMaterial({ color: C(TEAM[t].glow) })); m.position.set(x, y, z); g.add(m); g.userData.lamp = m; }
  unit(u) {
    const g = new T3.Group(), t = Math.min(u.team, 1), G = this.G, add = (geo, mat, sh = true) => { const m = new T3.Mesh(geo, mat); m.castShadow = sh; g.add(m); return m; }; const d = g.userData = { ph: Math.random() * 6 };
    if (u.k === 'inf' || u.k === 'art') { d.body = add(G[u.k + t], this.mUnit); d.l = add(G['leg' + t], this.mUnit); d.r = add(G['leg' + t], this.mUnit); d.l.position.set(0.17, 0.78, 0); d.r.position.set(-0.17, 0.78, 0); if (u.k === 'inf') { d.tip = add(G.tip, this.mHot, false); d.tip.position.set(0.42, 1.86, 1.72); } else { d.gun = add(G['gun' + t], this.mUnit); d.tri = add(G.tri, this.mUnit); } g.scale.setScalar(1.18); }
    else if (u.k === 'rid' || u.k === 'wild') { d.body = add(u.k === 'wild' ? G.wild : G['bod' + t], this.mShiny); d.a = add(G.legsA, this.mUnit); d.b = add(G.legsB, this.mUnit); for (const s of [-1, 1]) { const e = add(G.eye, u.k === 'wild' ? this.mGlow[2] : this.mGlow[t], false); e.position.set(s * 0.26, 1.82, 0.82); } g.scale.setScalar(0.92); }
    else if (u.k === 'air') { d.body = add(G['air' + t], this.mShiny); d.p1 = add(G.prop, this.mUnit); d.p2 = add(G.prop, this.mUnit); d.p1.position.set(1.8, -2.4, -1.3); d.p2.position.set(-1.8, -2.4, -1.3); for (const s of [-1, 1]) { const m = new T3.Mesh(new T3.PlaneGeometry(2.7, 2.7), this.glyph[t]); m.position.set(s * 2.52, -0.35, 0.6); m.rotation.y = s * Math.PI / 2; g.add(m); } }
    else { d.body = add(G['ski' + t], this.mUnit); d.w = []; for (const s of [-1, 1]) for (const z of [0.25, -0.15]) { const w = add(G.wing, this.mWing, false); w.position.set(0, 0.12, z); w.rotation.y = s > 0 ? 0 : Math.PI; w.userData.s = s; d.w.push(w); } d.sack = add(G.sack, this.mUnit); d.sack.position.set(0, -0.35, 0.1); }
    return g;
  }

  /* ---------- the landscape ---------- */
  setGame(game, fow) {
    this.game = game; const keep = this.sc; if (keep) { keep.traverse(o => { if (o.geometry && !Object.values(this.G).includes(o.geometry) && o.geometry !== this.gBub) o.geometry.dispose(); }); }
    const sc = this.sc = new T3.Scene(); this.un = new Map(); this.bl = new Map(); this.or = new Map(); this.sel.clear(); this.plots = []; seedN = 7;
    sc.fog = new T3.FogExp2(0xc79a78, 0.0042); this.fogC = [C('#c79a78'), C('#b98352')];
    const N = S.N; this.fowD = new Uint8Array(N * N * 4).fill(255); this.fowS = new Float32Array(N * N).fill(1); const ft = new T3.DataTexture(this.fowD, N, N, T3.RGBAFormat); ft.minFilter = ft.magFilter = T3.LinearFilter; ft.needsUpdate = true; this.U.fow.value = ft; this.U.fowOn.value = fow ? 1 : 0; this.fow = fow;
    sc.add(new T3.HemisphereLight(0x9db8ea, 0x8a4a2a, 1.55)); const sun = this.sun = new T3.DirectionalLight(0xffe2bd, 3); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.06; sun.shadow.camera.near = 10; sun.shadow.camera.far = 260; sc.add(sun, sun.target);
    this.sky(sc); this.land(sc); this.pa = new Parts(2600, true, sc); this.pn = new Parts(1700, false, sc);
    const im = (geo, mat, n) => { const m = new T3.InstancedMesh(geo, mat, n); m.count = 0; m.frustumCulled = false; m.instanceMatrix.setUsage(T3.DynamicDrawUsage); sc.add(m); return m; };
    this.beams = im(box(1, 1, 1), new T3.MeshBasicMaterial({ transparent: true, blending: T3.AdditiveBlending, depthWrite: false }), 500); this.beams.setColorAt(0, C('#fff')); this.beamL = [];
    this.balls = im(sph(0.42, 8, 6), new T3.MeshBasicMaterial(), 160); this.balls.setColorAt(0, C('#fff'));
    const ring = new T3.RingGeometry(0.86, 1, 28); ring.rotateX(-Math.PI / 2); this.rings = im(ring, new T3.MeshBasicMaterial({ transparent: true, opacity: 0.95, depthWrite: false, side: T3.DoubleSide }), 260); this.rings.setColorAt(0, C('#fff')); this.rings.renderOrder = 3;
    const disc = new T3.CircleGeometry(1, 24); disc.rotateX(-Math.PI / 2); this.discs = im(disc, new T3.MeshBasicMaterial({ transparent: true, opacity: 0.62, depthWrite: false, toneMapped: false }), 60); this.discs.setColorAt(0, C('#fff')); this.discs.renderOrder = 3;
    this.vague = im(new T3.OctahedronGeometry(0.9), new T3.MeshBasicMaterial({ color: 0xd8d2c8, transparent: true, opacity: 0.85 }), 120); this.marks = [];
  }
  sky(sc) {
    const m = new T3.Mesh(new T3.SphereGeometry(620, 24, 14), new T3.ShaderMaterial({ side: T3.BackSide, depthWrite: false, fog: false, uniforms: { sun: { value: new T3.Vector3(-0.55, 0.62, 0.42).normalize() } }, vertexShader: 'varying vec3 d;void main(){d=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'varying vec3 d;uniform vec3 sun;void main(){float h=clamp(d.y,0.,1.);vec3 a=vec3(.80,.52,.34),b=vec3(.42,.47,.66),c=vec3(.05,.15,.46);vec3 k=mix(a,b,smoothstep(0.,.16,h));k=mix(k,c,smoothstep(.12,.6,h));float s=dot(normalize(d),sun);k+=vec3(1.,.9,.7)*smoothstep(.9994,.9997,s)*3.+vec3(1.,.75,.5)*pow(max(s,0.),60.)*.35;gl_FragColor=vec4(k,1.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}' })); m.frustumCulled = false; sc.add(m); this.skyM = m;
    this.moons = [6, 3.4].map((r, i) => { const g = ico(r, 1), a = g.attributes.position; for (let j = 0; j < a.count; j++) { const f = 0.85 + 0.2 * noise2(a.getX(j) * 0.5 + 9, a.getY(j) * 0.5 + a.getZ(j)); a.setXYZ(j, a.getX(j) * f * 1.2, a.getY(j) * f, a.getZ(j) * f); } const q = new T3.Mesh(g, new T3.MeshBasicMaterial({ color: i ? 0xb9b4c4 : 0xd6cdc6, fog: false })); sc.add(q); return q; });
  }
  land(sc) {
    const M = this.game.map, xs = []; for (let v = -104; v <= 104.01; v += 1.6) xs.push(v); for (let s = 3, v = 104; v < 330; s *= 1.35) { v += s; xs.push(v); xs.unshift(-v); }
    const H = (x, z) => { const o = Math.max(Math.abs(x), Math.abs(z)); let h = M.dune(x, z); if (o > 100) h += (fbm(x * 0.021 + 3, z * 0.021) - 0.25) * Math.min(26, (o - 100) * 0.16); const d = M.chasms.length ? M.chasmD(x, z) : 99; if (d < 5) h -= 15 * clamp((5 - d) / 1.6, 0, 1); for (const m of M.mesas) { const q = hyp(x - m.x, z - m.z); if (q < m.r + 4) h -= clamp((m.r - 1 - q) * 0.3, 0, 1); } return h; };
    const n = xs.length, hs = new Float32Array(n * n); for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) hs[j * n + i] = H(xs[i], xs[j]);
    const k = new Kit(), oc = C('#cf9254'), oc2 = C('#b46f3c'), ru = C('#9a4f2d'), li = C('#8a8a4a'), wall = C('#6a3a2c'), salt = C('#7fd8cf'), tmp = new T3.Color();
    const near = (x, z) => { let b = 99; for (const m of M.mesas) b = Math.min(b, hyp(x - m.x, z - m.z) - m.r); return b; };
    for (let j = 0; j + 1 < n; j++) for (let i = 0; i + 1 < n; i++) {
      const x0 = xs[i], x1 = xs[i + 1], z0 = xs[j], z1 = xs[j + 1], a = [x0, hs[j * n + i], z0], b = [x1, hs[j * n + i + 1], z0], c = [x1, hs[(j + 1) * n + i + 1], z1], d = [x0, hs[(j + 1) * n + i], z1]; const mx = (x0 + x1) / 2, mz = (z0 + z1) / 2;
      const f = fbm(mx * 0.035 + 11, mz * 0.035), l = fbm(mx * 0.055 + 40, mz * 0.055 + 7), lo = Math.min(a[1], c[1], b[1], d[1]);
      tmp.copy(oc).lerp(oc2, clamp((f - 0.35) * 2.6, 0, 1)); if (l > 0.56) tmp.lerp(li, clamp((l - 0.56) * 5, 0, 0.62)); if (f > 0.62) tmp.lerp(ru, 0.5); const nd = Math.abs(mx) < 104 && Math.abs(mz) < 104 ? near(mx, mz) : 99; if (nd < 5) tmp.lerp(ru, clamp((5 - nd) * 0.12, 0, 0.5)); if (lo < -2) { tmp.copy(wall).lerp(salt, clamp((-lo - 3) / 12, 0, 1) * (noise2(mx * 0.9, mz * 0.9) > 0.45 ? 0.75 : 0.15)); }
      const q = tmp.clone().multiplyScalar(0.95 + rnd() * 0.1), q2 = tmp.clone().multiplyScalar(0.95 + rnd() * 0.1); if ((i + j) % 2) { k.tri(a, d, c, q); k.tri(a, c, b, q2); } else { k.tri(a, d, b, q); k.tri(b, d, c, q2); }
    }
    for (const m of M.mesas) this.mesa(k, M, m);
    const g = new T3.Mesh(k.geo(), this.mGround); g.receiveShadow = g.castShadow = true; sc.add(g);
    // the water at the bottom of the fissures
    for (const c of M.chasms) { const w = new Kit(), col = C('#fff'); for (let i = 0; i + 1 < c.length; i++) { const dx = c[i + 1][0] - c[i][0], dz = c[i + 1][1] - c[i][1], L = hyp(dx, dz), nx = -dz / L * 4.4, nz = dx / L * 4.4; w.quad([c[i][0] + nx, -11.5, c[i][1] + nz], [c[i + 1][0] + nx, -11.5, c[i + 1][1] + nz], [c[i + 1][0] - nx, -11.5, c[i + 1][1] - nz], [c[i][0] - nx, -11.5, c[i][1] - nz], col); } const q = new T3.Mesh(w.geo(), new T3.ShaderMaterial({ side: T3.DoubleSide, uniforms: { time: this.U.time }, vertexShader: 'varying vec3 w;void main(){w=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'varying vec3 w;uniform float time;void main(){float a=sin(w.x*.9-time*3.+sin(w.z*1.3+time)*1.4)*.5+.5;float b=sin(w.x*2.3-time*5.+w.z*2.)*.5+.5;gl_FragColor=vec4(mix(vec3(.01,.14,.34),vec3(.32,.72,.92),pow(a*b,3.)),1.);\n#include <colorspace_fragment>\n}' })); sc.add(q); }
    // sandstone boulders "like giant fossilized eggs"
    const bs = []; for (const m of M.mesas) for (let i = 0; i < 11; i++) { const a = rnd() * 6.28; if (m.ramps.some(r => Math.abs(Math.atan2(Math.sin(a - r), Math.cos(a - r))) < 0.5)) continue; const R = M.rim(m, a) + 1.3 + rnd() * 1.3; bs.push([m.x + Math.cos(a) * R, m.z + Math.sin(a) * R, 0.5 + rnd() * 1.1]); } for (let i = 0; i < 170; i++) { const x = (rnd() - 0.5) * 300, z = (rnd() - 0.5) * 300, o = Math.max(Math.abs(x), Math.abs(z)); if (M.mesas.some(m => hyp(x - m.x, z - m.z) < m.r + 17) || (M.chasms.length && M.chasmD(x, z) < 8)) continue; bs.push([x, z, o > 101 ? 1 + rnd() * 3 : 0.18 + rnd() * 0.3]); }
    const bi = new T3.InstancedMesh(ico(1, 1), this.mGround.clone(), bs.length); bi.material.vertexColors = false; bi.material.onBeforeCompile = this.mGround.onBeforeCompile; bi.castShadow = bi.receiveShadow = true; const mt = new T3.Matrix4(), qu = new T3.Quaternion(); bs.forEach((b, i) => { qu.setFromEuler(new T3.Euler(rnd() * 0.7 - 0.35, rnd() * 6.28, rnd() * 0.9 - 0.45)); mt.compose(new T3.Vector3(b[0], H(b[0], b[1]) + b[2] * 0.55, b[1]), qu, new T3.Vector3(b[2] * 0.82, b[2] * 1.12, b[2] * 0.82)); bi.setMatrixAt(i, mt); bi.setColorAt(i, C(['#8e4630', '#a3563a', '#7b3a2a'][i % 3])); }); sc.add(bi);
    // jet streams
    this.jets = M.streams.map(s => { const g2 = new T3.RingGeometry(s.r - 4, s.r + 4, 160, 1); g2.rotateX(-Math.PI / 2); const q = new T3.Mesh(g2, new T3.ShaderMaterial({ transparent: true, depthWrite: false, side: T3.DoubleSide, blending: T3.AdditiveBlending, uniforms: { time: this.U.time, dir: { value: s.dir }, R: { value: s.r }, op: { value: 0.06 } }, vertexShader: 'varying vec3 w;void main(){w=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'varying vec3 w;uniform float time,dir,R,op;float h(float n){return fract(sin(n)*43758.5);}void main(){float r=length(w.xz),a=atan(w.z,w.x);float e=1.-abs(r-R)/4.;float lane=floor((r-R+4.)*3.);float s=a*R*.09*dir-time*(.42+.1*h(lane))+h(lane)*9.;float d=smoothstep(.55,.95,fract(s))*smoothstep(1.,.95,fract(s));gl_FragColor=vec4(vec3(.72,.86,1.),(d*.9+.1)*op*smoothstep(0.,.4,e));}' })); q.position.y = S.HIGH; q.renderOrder = 4; sc.add(q); return q; });
  }
  mesa(k, M, m) {
    const n = 56, prof = [[-1.6, 2.2], [0.5, 1.5], [1.5, 0.9], [2.3, 0.62], [2.7, 0.95], [3.9, 0.5], [4.4, 0.72], [5.6, 0.2], [5.9, 0.42], [6.5, 0]], cols = ['#7d3f2a', '#6e3525', '#8a4a30', '#5d2c21', '#96543a', '#6a3224', '#7f4029', '#5a2a20', '#8d4c33'].map(C), top = C('#c38a56'), top2 = C('#a9693f');
    const J = prof.map(() => Array.from({ length: n }, () => (rnd() - 0.5) * 0.45)); const P = (i, j) => { const a = (j % n) / n * 6.2832, R = M.rim(m, a) + prof[i][1] + (i === prof.length - 1 ? 0 : J[i][j % n]); return [m.x + Math.cos(a) * R, prof[i][0], m.z + Math.sin(a) * R]; };
    for (let i = 0; i + 1 < prof.length; i++) for (let j = 0; j < n; j++) { const c = cols[i].clone().multiplyScalar(0.9 + rnd() * 0.2); k.quad(P(i, j), P(i + 1, j), P(i + 1, j + 1), P(i, j + 1), c); }
    const rs = [0, 0.3, 0.6, 0.85, 1]; for (let r = 0; r < 4; r++) for (let j = 0; j < n; j++) { const q = (f, jj) => { const a = (jj % n) / n * 6.2832, R = M.rim(m, a) * f; return [m.x + Math.cos(a) * R, 6.5, m.z + Math.sin(a) * R]; }; const w = fbm(m.x + Math.cos(j / n * 6.28) * rs[r] * m.r * 0.2, m.z + Math.sin(j / n * 6.28) * rs[r] * m.r * 0.2 + 30); const c = top.clone().lerp(top2, clamp((w - 0.3) * 2 + (r === 3 ? 0.25 : 0), 0, 1)).multiplyScalar(0.96 + rnd() * 0.08); if (r) k.quad(q(rs[r], j), q(rs[r], j + 1), q(rs[r + 1], j + 1), q(rs[r + 1], j), c); else k.tri([m.x, 6.5, m.z], q(rs[1], j + 1), q(rs[1], j), c); }
    for (const a of m.ramps) { const R0 = M.rim(m, a) - 0.8, c = Math.cos(a), s = Math.sin(a), W = M.rampW, L = M.rampLen, p = (u, v, y) => [m.x + c * u - s * v, y, m.z + s * u + c * v]; const st = 9; for (let i = 0; i < st; i++) { const u0 = R0 + L * i / st, u1 = R0 + L * (i + 1) / st, y0 = 6.55 * (1 - i / st), y1 = 6.55 * (1 - (i + 1) / st); const cc = top.clone().lerp(C('#a8683c'), i / st * 0.75).multiplyScalar(i % 2 ? 0.86 : 1.06); k.quad(p(u0, -W, y0), p(u0, W, y0), p(u1, W, y1), p(u1, -W, y1), cc); for (const q of [-1, 1]) { const o = W + 1.3 + 0.6, sc = cols[(i + (q > 0 ? 3 : 0)) % 9].clone().multiplyScalar(0.95 + rnd() * 0.15), A = p(u0, q * W, y0), B = p(u1, q * W, y1), D = p(u0, q * (o + rnd() * 0.4), -1.5), E = p(u1, q * (o + rnd() * 0.4), -1.5); q > 0 ? k.quad(A, D, E, B, sc) : k.quad(B, E, D, A, sc); } } }
  }
  oreMesh(o) { const k = new Kit(), n = 7; seedN = o.id * 7919 % 2147483647 || 3; for (let i = 0; i < n; i++) { const a = i * 2.4, r = i ? 0.5 + rnd() * 0.8 : 0, h = 0.7 + rnd() * 1.2; k.add(cyl(0, 0.24 + rnd() * 0.2, h, 5), ['#c79bff', '#a77be6', '#e2ccff'][i % 3], Math.cos(a) * r, h / 2 - 0.15, Math.sin(a) * r, (rnd() - 0.5) * 0.9, 0, (rnd() - 0.5) * 0.9); } k.add(cyl(1.3, 1.7, 0.3, 7), '#6b3a34', 0, 0, 0); const m = new T3.Mesh(k.geo(), this.mShiny); m.castShadow = true; m.position.set(o.x, this.game.map.height(o.x, o.z), o.z); return m; }

  /* ---------- events from the simulation become light and smoke ---------- */
  beam(a, b, col, w, life) { if (this.beamL.length < 480) this.beamL.push({ a, b, col, w, life, max: life }); }
  zap(a, b, col, w, life) { const n = 6; let p = a; for (let i = 1; i <= n; i++) { const f = i / n, j = i < n ? 0.9 : 0, q = [a[0] + (b[0] - a[0]) * f + (Math.random() - 0.5) * j, a[1] + (b[1] - a[1]) * f + (Math.random() - 0.5) * j, a[2] + (b[2] - a[2]) * f + (Math.random() - 0.5) * j]; this.beam(p, q, col, w, life); p = q; } }
  sees(x, z) { return !this.fow || this.game.vis[0][S.cellOf(x, z)] >= 1; }
  event(e) {
    const R = () => Math.random() - 0.5, pa = this.pa, pn = this.pn; if (e.x !== undefined && !['contact', 'meteor', 'storm', 'raze', 'domedown', 'domeup'].includes(e.t) && !this.sees(e.x, e.z)) return;
    switch (e.t) {
      case 'arc': this.zap([e.x + (e.tx - e.x) * 0.45, e.y + 1.4, e.z + (e.tz - e.z) * 0.45], [e.tx, e.ty + 1, e.tz], '#fff2c0', 0.07, 0.12); for (let i = 0; i < 3; i++) pa.put(e.tx, e.ty + 1, e.tz, R() * 5, 2 + Math.random() * 3, R() * 5, '#ffd98a', 1, 0.35, 0.4, 0, 9); break;
      case 'weld': pa.put(e.x, e.y, e.z, 0, 0, 0, '#fff4d0', 1, 1.5, 0.12); for (let i = 0; i < 2; i++) pa.put(e.x, e.y, e.z, R() * 4, 2 + Math.random() * 3, R() * 4, '#ffc46a', 1, 0.26, 0.5, 0, 10); break;
      case 'plasma': pa.put(e.x, e.y, e.z, 0, 0, 0, '#ff9a4a', 0.9, 2.6, 0.16); for (let i = 0; i < 4; i++) pn.put(e.x, e.y, e.z, R() * 2, 0.6 + Math.random(), R() * 2, '#c9b8a2', 0.4, 0.8, 0.8, 1.2); break;
      case 'blast': pa.put(e.x, e.y, e.z, 0, 0, 0, e.dome ? '#ffe0b0' : '#ffb060', 1, e.dome ? 2.6 : 6, 0.22, 6); if (!e.dome) { for (let i = 0; i < 9; i++) pa.put(e.x, e.y + 0.3, e.z, R() * 11, Math.random() * 7, R() * 11, '#ff7a2c', 1, 0.6, 0.55, 0, 12); for (let i = 0; i < 6; i++) pn.put(e.x + R() * 1.5, e.y + 0.4, e.z + R() * 1.5, R() * 2.5, 1.4 + Math.random() * 1.5, R() * 2.5, '#8a5236', 0.55, 1.2, 1.3, 1.8); } break;
      case 'spark': pa.put(e.x, e.y, e.z, R() * 3, 1.5, R() * 3, '#cfe4ff', 1, 0.45, 0.25, 0, 6); break;
      case 'bolt': { const c = e.p < 0.6 ? '#8fb4d8' : '#d6ecff'; this.zap([e.x, e.y, e.z], [e.tx, e.ty, e.tz], c, 0.13, 0.16); this.zap([e.x, e.y, e.z], [e.tx, e.ty, e.tz], '#7fb6ff', 0.07, 0.22); pa.put(e.x, e.y, e.z, 0, 0, 0, '#bfe0ff', 1, 2.8, 0.18); pa.put(e.tx, e.ty, e.tz, 0, 0, 0, '#bfe0ff', 1, 2, 0.2); break; }
      case 'gas': for (let i = 0; i < 20; i++) { const a = Math.random() * 6.28, v = 1 + Math.random() * 3.4; pn.put(e.x, e.y + 0.6, e.z, Math.cos(a) * v, 0.4 + Math.random(), Math.sin(a) * v, i % 3 ? '#8fc93a' : '#b9dc62', 0.34, 2, 1.8, 1.9); } break;
      case 'dome': { const g = this.bl.get(e.id), b = this.game.get(e.id); if (g && g.userData.bub && b) { const M = this.game.map.mesas[b.mesa], u = g.userData.bub.material.uniforms; u.hit.value.set((e.x - M.x) / (M.r + 1.4), (e.y - 6.5) / 9, (e.z - M.z) / (M.r + 1.4)).normalize(); u.ht.value = 0; } break; }
      case 'domedown': { const b = this.game.get(e.id); if (b) { const M = this.game.map.mesas[b.mesa]; for (let i = 0; i < 90; i++) { const a = Math.random() * 6.28, h = Math.random(), r = Math.sqrt(1 - h * h) * (M.r + 1); pa.put(M.x + Math.cos(a) * r, 6.5 + h * 9, M.z + Math.sin(a) * r, Math.cos(a) * 3, 1 - h * 4, Math.sin(a) * 3, TEAM[b.team].glow, 1, 1.1, 1.1, 0, 5); } } break; }
      case 'die': for (let i = 0; i < 7; i++) pn.put(e.x, e.y + 0.8, e.z, R() * 3, 1 + Math.random() * 2, R() * 3, e.k === 'air' ? '#4a3a36' : '#a5714a', 0.6, 1, 0.9, 1.4); if (e.k === 'air') { this.shake = 0.5; for (let i = 0; i < 70; i++) { const a = Math.random() * 6.28; pa.put(e.x + Math.cos(e.dir) * R() * 11, e.y + R() * 3, e.z + Math.sin(e.dir) * R() * 11, Math.cos(a) * 5, R() * 7 + 2, Math.sin(a) * 5, i % 2 ? '#ff8a3c' : '#ffd890', 1, 2.6, 0.9 + Math.random() * 0.8, 2, 3); } for (let i = 0; i < 26; i++) pn.put(e.x + R() * 9, e.y + R() * 2, e.z + R() * 9, R() * 2, -3 - Math.random() * 3, R() * 2, '#2f2624', 0.7, 2.4, 2, 1.4); } else if (e.k === 'rid' || e.how === 'gas') for (let i = 0; i < 5; i++) pn.put(e.x, e.y + 0.7, e.z, R() * 4, 2, R() * 4, e.how === 'gas' ? '#9be33a' : '#4a5a35', 0.8, 0.5, 0.7, 0, 8); break;
      case 'raze': this.shake = Math.max(this.shake, e.k === 'cp' ? 1 : 0.25); for (let i = 0; i < (e.k === 'cp' ? 60 : 24); i++) { const a = Math.random() * 6.28, r = Math.random() * 2; pa.put(e.x + Math.cos(a) * r, e.y + 1 + Math.random() * 2, e.z + Math.sin(a) * r, Math.cos(a) * 6, 3 + Math.random() * 6, Math.sin(a) * 6, i % 2 ? '#ff8a3c' : '#ffd890', 1, 1.6, 0.8, 1, 10); pn.put(e.x + Math.cos(a) * r, e.y + 1, e.z + Math.sin(a) * r, R() * 3, 1.5 + Math.random() * 3, R() * 3, '#5b4238', 0.6, 1.8, 1.9, 1.8); } break;
      case 'impact': this.shake = 0.8; for (let i = 0; i < 50; i++) { const a = Math.random() * 6.28, v = 3 + Math.random() * 9; pa.put(e.x, e.y + 0.4, e.z, Math.cos(a) * v, 4 + Math.random() * 9, Math.sin(a) * v, '#ffb060', 1, 1.2, 0.9, 0, 13); pn.put(e.x, e.y + 0.4, e.z, Math.cos(a) * v * 0.6, 1 + Math.random() * 5, Math.sin(a) * v * 0.6, '#a8683e', 0.6, 2, 2.2, 2.4); } break;
      case 'home': case 'trained': pa.put(e.x, e.y + 1, e.z, 0, 0.6, 0, TEAM[e.team].glow, 0.8, 2.4, 0.5, 2); break;
      case 'built': for (let i = 0; i < 14; i++) { const a = i / 14 * 6.28; pa.put(e.x + Math.cos(a) * 2, e.y + 0.3, e.z + Math.sin(a) * 2, 0, 3, 0, TEAM[e.team].glow, 0.9, 0.7, 0.7); } break;
    }
  }
  mark(x, z, col) { this.marks.push({ x, z, col, t: 0 }); }

  /* ---------- a frame ---------- */
  size() { const w = this.cv.clientWidth, h = this.cv.clientHeight, pr = Math.min(devicePixelRatio || 1, 2) * this.quality; if (this.w !== w || this.h !== h || this.pr !== pr) { this.w = w; this.h = h; this.pr = pr; this.r.setPixelRatio(pr); this.r.setSize(w, h, false); this.cam.aspect = w / h; this.cam.updateProjectionMatrix(); const d = Math.min(devicePixelRatio || 1, 2); this.ov.width = w * d; this.ov.height = h * d; this.od = d; } }
  camera(dt) {
    const l = this.look, f = Math.min(1, dt * 11); l.tx = clamp(l.tx, -100, 100); l.tz = clamp(l.tz, -100, 100); l.x += (l.tx - l.x) * f; l.z += (l.tz - l.z) * f; l.d += (l.td - l.d) * f; l.yaw += (l.tyaw - l.yaw) * f;
    const p = clamp(0.5 + (l.d - 16) / 62 * 0.5, 0.42, 1.12), gy = this.gy = (this.gy || 0) + (Math.max(0, this.game.map.height(clamp(l.x, -99, 99), clamp(l.z, -99, 99))) * 0.8 - (this.gy || 0)) * Math.min(1, dt * 4); const c = this.cam; c.position.set(l.x + Math.sin(l.yaw) * Math.cos(p) * l.d, gy + Math.sin(p) * l.d, l.z + Math.cos(l.yaw) * Math.cos(p) * l.d); if (this.shake > 0 && !this.calm) { this.shake -= dt * 1.4; const s = Math.max(0, this.shake) * 0.5; c.position.x += (Math.random() - 0.5) * s; c.position.y += (Math.random() - 0.5) * s; } c.lookAt(l.x, gy, l.z); c.updateMatrixWorld();
    const s = clamp(l.d * 0.95, 34, 96); if (Math.abs((this.ss || 0) - s) > 4) { this.ss = s; const q = this.sun.shadow.camera; q.left = q.bottom = -s; q.right = q.top = s; q.updateProjectionMatrix(); } const g = s * 2 / 2048 * 8; const X = Math.round(l.x / g) * g, Z = Math.round((l.z - 4) / g) * g; this.sun.position.set(X - 66, 84, Z + 50); this.sun.target.position.set(X, 0, Z); this.sun.target.updateMatrixWorld();
    this.pa.mat.uniforms.h.value = this.pn.mat.uniforms.h.value = this.h * this.pr / (2 * Math.tan(c.fov * Math.PI / 360));
  }
  frame(dt, live) {
    const G = this.game; this.size(); if (!this.w || !this.h) return; this.t += dt; this.U.time.value = this.t; this.camera(dt); const T = this.t, lead = Math.min(1, dt * 13);
    if (this.fow && live) { const v = G.vis[0]; for (let i = 0; i < v.length; i++) { const w = v[i] === 2 ? 1 : v[i] ? 0.55 : 0; const s = this.fowS[i] += (w - this.fowS[i]) * Math.min(1, dt * 5); this.fowD[i * 4] = s * 255; } this.U.fow.value.needsUpdate = true; }
    const st = G.storm, inS = st ? clamp(1.4 - hyp(this.look.x - st.x, this.look.z - st.z) / st.r, 0, 1) : 0; this.sc.fog.density += ((0.0042 + inS * 0.013) - this.sc.fog.density) * Math.min(1, dt * 2); this.sc.fog.color.copy(this.fogC[0]).lerp(this.fogC[1], inS); this.sun.intensity = 3 - inS * 1.5;
    this.skyM.position.set(this.cam.position.x, 0, this.cam.position.z); this.moons.forEach((m, i) => { const a = T * (i ? 0.007 : 0.016) + i * 2.1; m.position.set(this.cam.position.x + Math.cos(a) * 380, 90 + Math.sin(a * 0.7 + i) * 60 + 60, this.cam.position.z - 300 + Math.sin(a) * 160); m.rotation.y = T * 0.05; });
    /* units */
    const seen = new Set(); let nv = 0; const mt = this.mt || (this.mt = new T3.Matrix4()), q = this.qq || (this.qq = new T3.Quaternion()), v3 = this.v3 || (this.v3 = new T3.Vector3()), s3 = this.s3 || (this.s3 = new T3.Vector3()), eu = this.eu || (this.eu = new T3.Euler());
    for (const u of G.units) {
      const vis = !this.fow || u.team === 0 ? 2 : u.vs[0];
      if (vis === 1 && u.k !== 'ski') { if (nv < 120) { eu.set(0, T * 1.5, 0); mt.compose(v3.set(u.x, u.y + 2.2 + Math.sin(T * 3 + u.id) * 0.2, u.z), q.setFromEuler(eu), s3.set(0.8, 1.1, 0.8)); this.vague.setMatrixAt(nv++, mt); } }
      let g = this.un.get(u.id); if (vis < 2) { if (g) g.visible = false; continue; } seen.add(u.id);
      if (!g) { g = this.unit(u); this.un.set(u.id, g); this.sc.add(g); g.position.set(u.x, u.y, u.z); g.rotation.y = Math.PI / 2 - u.dir; } g.visible = true;
      const p = g.position; if (hyp(p.x - u.x, p.z - u.z) > 6) p.set(u.x, u.y, u.z); p.x += (u.x - p.x) * lead; p.y += (u.y - p.y) * lead; p.z += (u.z - p.z) * lead; let dr = Math.PI / 2 - u.dir - g.rotation.y; dr = Math.atan2(Math.sin(dr), Math.cos(dr)); g.rotation.y += dr * Math.min(1, dt * 12); const d = g.userData, mv = live ? clamp((u.mv || 0) / 3, 0, 1.4) : 0; d.ph += dt * (u.mv || 0) * (live ? 3.1 : 0);
      if (d.l) { const a = Math.sin(d.ph) * 0.7 * Math.min(1, mv * 1.3); d.l.rotation.x = a; d.r.rotation.x = -a; const lunge = u.k === 'inf' && u.cd > 0.6 ? 0.28 : 0; d.body.rotation.x = 0.08 * mv + lunge + (u.carry ? 0.22 : 0); d.body.position.y = Math.abs(Math.cos(d.ph)) * 0.07 * mv; if (d.tip) { d.tip.visible = u.armed; d.tip.scale.setScalar(0.8 + Math.random() * 0.5); if (!u.armed) d.body.rotation.x = 0.3; if (u.carry) { if (!d.sack) { d.sack = new T3.Mesh(this.G.sack, this.mUnit); d.sack.position.set(0, 1.5, -0.55); g.add(d.sack); } d.sack.visible = true; } else if (d.sack) d.sack.visible = false; }
        if (d.gun) { const k = clamp(u.dep / 1.8, 0, 1); d.gun.visible = u.armed; d.gun.position.set(0.44 - 0.02 * k, 1.62 - 0.42 * k, 0.1 + 0.62 * k); let up = -0.35; const t = u.tgt && G.get(u.tgt); if (t && k > 0.9) up = -clamp(Math.atan2(t.y - u.y, hyp(t.x - u.x, t.z - u.z)) + 0.12, -0.2, 1.2); d.gun.rotation.x += (up - d.gun.rotation.x) * Math.min(1, dt * 6); if (k > 0.95 && u.cd > 2.6) d.gun.position.z -= 0.3; d.tri.visible = k > 0.4 && u.armed; d.tri.position.set(0.42, 0, 0.72); d.body.position.y -= 0.28 * k; } }
      if (d.a) { const a = Math.sin(d.ph * 1.5) * 0.24 * Math.min(1, mv * 1.6); d.a.rotation.y = a; d.b.rotation.y = -a; d.a.position.y = Math.max(0, Math.cos(d.ph * 1.5)) * 0.2 * mv; d.b.position.y = Math.max(0, -Math.cos(d.ph * 1.5)) * 0.2 * mv; d.body.position.y = Math.sin(d.ph * 3) * 0.05 * mv + Math.sin(T * 2 + d.ph) * 0.03; if (u.burn) for (let i = 0; i < 2; i++) this.pa.put(p.x + (Math.random() - 0.5) * 2, p.y + 1.2, p.z + (Math.random() - 0.5) * 2, 0, 2.5, 0, Math.random() < 0.5 ? '#ff6a20' : '#ffc060', 0.9, 1.7, 0.5); else if (mv > 0.4 && Math.random() < dt * 5) this.pn.put(p.x, p.y + 0.2, p.z, 0, 0.5, 0, '#c99a68', 0.32, 1, 0.9, 1.6); }
      if (d.p1) { d.p1.rotation.z = T * 16; d.p2.rotation.z = -T * 16; g.rotation.z = Math.sin(T * 0.7 + d.ph) * 0.03; p.y += Math.sin(T * 0.9 + d.ph) * 0.012; if (u.hp < u.max * 0.5 && Math.random() < dt * 9) this.pn.put(p.x, p.y, p.z, (Math.random() - 0.5), 1.4, (Math.random() - 0.5), '#2f2624', 0.5, 1.6, 1.6, 1.6); }
      if (d.w) { for (const w of d.w) w.rotation.z = Math.sin(T * 58 + d.ph) * 0.6 * w.userData.s; d.sack.visible = !!u.carry; }
    }
    this.vague.count = nv; this.vague.instanceMatrix.needsUpdate = true;
    for (const [id, g] of this.un) if (!seen.has(id) && !G.get(id)) { this.sc.remove(g); this.un.delete(id); }
    /* buildings */
    const sb = new Set(); for (const b of G.blds) {
      if (this.fow && !b.known[0]) continue; sb.add(b.id); let g = this.bl.get(b.id); if (!g) { g = this.building(b); this.bl.set(b.id, g); this.sc.add(g); } const k = b.prog < 1 ? 0.12 + 0.88 * b.prog : 1; if (b.k === 'bridge') g.scale.set(k, 1, 1); else g.scale.set(1, k, 1); const d = g.userData, pw = b.prog < 1 ? 0 : b.pw;
      if (d.halo) { d.halo.visible = b.prog >= 1; d.halo.scale.setScalar(1 + Math.sin(T * 5 + b.id) * 0.14); d.halo.material.opacity = 0.5 + Math.random() * 0.4; if (live && b.prog >= 1 && Math.random() < dt * 0.9) this.zap([b.x, b.y + 12.5, b.z], [b.x + (Math.random() - 0.5) * 6, b.y + 15.5, b.z + (Math.random() - 0.5) * 6], '#bfe0ff', 0.05, 0.16); }
      if (d.lamp) { const l = b.k === 'turret' ? 0.7 + pw * 0.5 + Math.random() * 0.12 * pw : 1; d.lamp.scale.setScalar(l); d.lamp.material.color.set(TEAM[b.team].glow).multiplyScalar(0.25 + 0.85 * pw); }
      if (d.bub) { const u = d.bub.material.uniforms; d.bub.visible = b.prog >= 1 && b.sh > 0; u.p.value = 0.25 + 0.95 * clamp(b.sh / S.BUBBLE, 0, 1); u.ht.value += dt; }
      if (b.hp < b.max * 0.55 && b.prog >= 1 && Math.random() < dt * 6) { this.pn.put(b.x + (Math.random() - 0.5) * 2, b.y + 1.5, b.z + (Math.random() - 0.5) * 2, 0.4, 2, 0, '#2f2624', 0.5, 1.2, 1.8, 1.4); if (Math.random() < 0.4) this.pa.put(b.x, b.y + 1.4, b.z, 0, 1.6, 0, '#ff8a3c', 0.8, 1.3, 0.5); }
    }
    for (const [id, g] of this.bl) if (!sb.has(id)) { this.sc.remove(g); this.bl.delete(id); }
    /* ore */
    const so = new Set(); for (const o of G.ore) { so.add(o.id); let m = this.or.get(o.id); if (!m) { m = this.oreMesh(o); this.or.set(o.id, m); this.sc.add(m); } m.scale.setScalar(0.45 + 0.75 * Math.sqrt(clamp(o.n / 1000, 0.02, 1.8))); } for (const [id, m] of this.or) if (!so.has(id)) { this.sc.remove(m); m.geometry.dispose(); this.or.delete(id); }
    /* shots, bombs, gas, meteorites */
    let nb = 0; const c1 = this.c1 || (this.c1 = C('#ffd9a0')), c2 = this.c2 || (this.c2 = C('#a8f03c')), c3 = this.c3 || (this.c3 = C('#ff9a50')); const ball = (x, y, z, s, c) => { if (nb < 160) { mt.makeScale(s, s, s); mt.setPosition(x, y, z); this.balls.setMatrixAt(nb, mt); this.balls.setColorAt(nb++, c); } };
    for (const s of G.shots) { if (!this.sees(s.x, s.z) && !this.sees(s.tx, s.tz)) continue; let y = s.y; if (s.k === 'p') { if (s.arc) { const L = hyp(s.tx - s.x0, s.tz - s.z0) || 1, f = clamp(hyp(s.x - s.x0, s.z - s.z0) / L, 0, 1); y += Math.sin(f * Math.PI) * L * 0.13; } ball(s.x, y, s.z, 1, c1); this.pa.put(s.x, y, s.z, 0, 0, 0, '#ff9a4a', 0.55, 1.7, 0.22, -3); } else { const dx = s.tx - s.x, dy = s.ty - s.y, dz = s.tz - s.z, d = hyp(dx, dy, dz) || 1, L = Math.min(1.7, d); this.beamL.push({ a: [s.x, s.y, s.z], b: [s.x + dx / d * L, s.y + dy / d * L, s.z + dz / d * L], col: '#cfe0f0', w: 0.07, life: 0.0001, max: 0.0001 }); } }
    for (const g of G.gas) { if (!this.sees(g.x, g.z)) continue; if (g.fall > 0) { const f = 1 - g.fall / g.fall0; ball(g.x, g.y0 + (g.y - g.y0) * f * f, g.z, 1.5, c2); } else if (live) { const n = dt * 34 * clamp(g.life / 2, 0.2, 1); for (let i = 0; i < n || Math.random() < n - i; i++) { if (i > 3) break; const a = Math.random() * 6.28, r = Math.sqrt(Math.random()) * S.GASR; this.pn.put(g.x + Math.cos(a) * r, g.y + 0.5 + Math.random() * 1.1, g.z + Math.sin(a) * r, Math.cos(a) * 0.5, 0.25 + Math.random() * 0.4, Math.sin(a) * 0.5, Math.random() < 0.7 ? '#7fb52e' : '#a9cf55', 0.24, 3, 2, 1.5); } } }
    for (const m of G.mets) if (m.t < 2.4) { const f = m.t / 2.4, x = m.x + f * 60, y = f * 110, z = m.z - f * 34; ball(x, y, z, 3, c3); for (let i = 0; i < 4; i++) this.pa.put(x + (Math.random() - 0.5) * 2, y + (Math.random() - 0.5) * 2, z, 6, 9, -3, i % 2 ? '#ff7a2c' : '#ffd890', 0.9, 4, 0.7, -3); }
    this.balls.count = nb; this.balls.instanceMatrix.needsUpdate = true; if (this.balls.instanceColor) this.balls.instanceColor.needsUpdate = true;
    this.dust = Math.min(4, (this.dust || 0) + dt * 60); if (!st) this.dust = 0; if (st && live) for (let i = 0; this.dust >= 1; i++) { this.dust--; const a = Math.random() * 6.28, r = Math.sqrt(Math.random()) * st.r, x = st.x + Math.cos(a) * r, z = st.z + Math.sin(a) * r; if (hyp(x - this.look.x, z - this.look.z) > 90) continue; const vx = st.vx * 4 || 9, vz = st.vz * 4 || 3; this.pn.put(x, 1 + Math.random() * 9, z, vx, Math.random() - 0.4, vz, i % 2 ? '#d9a26c' : '#c48852', 0.3, 7 + Math.random() * 5, 2.2, 1.6); }
    /* beams */
    let k = 0; const col = this.bc || (this.bc = new T3.Color()), up = this.vu || (this.vu = new T3.Vector3(0, 0, 1)), dv = this.dv || (this.dv = new T3.Vector3()); for (const b of this.beamL) { if (k >= 500) break; dv.set(b.b[0] - b.a[0], b.b[1] - b.a[1], b.b[2] - b.a[2]); const L = dv.length() || 0.01; q.setFromUnitVectors(up, dv.divideScalar(L)); mt.compose(v3.set((b.a[0] + b.b[0]) / 2, (b.a[1] + b.b[1]) / 2, (b.a[2] + b.b[2]) / 2), q, s3.set(b.w, b.w, L)); this.beams.setMatrixAt(k, mt); this.beams.setColorAt(k++, col.set(b.col).multiplyScalar(0.3 + 0.7 * clamp(b.life / b.max, 0, 1))); b.life -= dt; } this.beamL = this.beamL.filter(b => b.life > 0); this.beams.count = k; this.beams.instanceMatrix.needsUpdate = true; if (this.beams.instanceColor) this.beams.instanceColor.needsUpdate = true;
    /* rings and plots */
    let n = 0; const ring = (x, y, z, r, c) => { if (n < 260) { mt.makeScale(r, 1, r); mt.setPosition(x, y + 0.14, z); this.rings.setMatrixAt(n, mt); this.rings.setColorAt(n++, col.set(c)); } }; for (const id of this.sel) { const u = G.get(id); if (!u) { this.sel.delete(id); continue; } const g = this.un.get(id); if (u.mesa === undefined) { const r = u.k === 'air' ? 3.6 : u.k === 'rid' ? 1.9 : 1, p = g ? g.position : u; ring(p.x, u.k === 'air' ? Math.max(0, G.map.height(u.x, u.z)) : p.y, p.z, r, '#8fe0ff'); if (u.k === 'air') ring(p.x, p.y - 3.8, p.z, 2.4, '#8fe0ff'); } else ring(u.x, u.y, u.z, S.BSPEC[u.k].rad + 1.1, '#8fe0ff'); }
    if (this.hover) { const h = this.hover, e = G.get(h.id) || h; if (e.x !== undefined) ring(e.x, e.k === 'air' ? G.map.height(e.x, e.z) : (e.y !== undefined ? e.y : G.map.height(e.x, e.z)), e.z, h.r || 1.6, h.c || '#fff'); }
    for (const m of this.marks) { m.t += dt; ring(m.x, Math.max(-1, G.map.height(m.x, m.z)), m.z, 0.5 + (0.5 - m.t) * 3.4, m.col); } this.marks = this.marks.filter(m => m.t < 0.45);
    for (const m of G.mets) ring(m.x, G.map.height(m.x, m.z), m.z, 5 + Math.sin(T * 6), '#ffb060');
    this.rings.count = n; this.rings.instanceMatrix.needsUpdate = true; if (this.rings.instanceColor) this.rings.instanceColor.needsUpdate = true;
    let dn = 0; for (const p of this.plots) { if (dn >= 60) break; const r = (p.hot ? 1.9 : 1.45) + Math.sin(T * 4) * 0.08; mt.makeScale(r, 1, r); mt.setPosition(p.x, p.y + 0.18, p.z); this.discs.setMatrixAt(dn, mt); this.discs.setColorAt(dn++, col.set(p.hot ? '#ffffff' : '#2aa7f0')); } this.discs.count = dn; this.discs.instanceMatrix.needsUpdate = true; if (this.discs.instanceColor) this.discs.instanceColor.needsUpdate = true;
    const jo = this.showJets ? 0.5 : 0.07; for (const j of this.jets) j.material.uniforms.op.value += (jo - j.material.uniforms.op.value) * Math.min(1, dt * 4);
    this.pa.step(live ? dt : 0); this.pn.step(live ? dt : 0); this.r.render(this.sc, this.cam); this.overlay();
  }
  project(x, y, z) { const v = this.pv || (this.pv = new T3.Vector3()); v.set(x, y, z).project(this.cam); return [(v.x + 1) / 2 * this.w, (1 - v.y) / 2 * this.h, v.z < 1]; }
  overlay() {
    const g = this.ox, G = this.game; g.setTransform(this.od, 0, 0, this.od, 0, 0); g.clearRect(0, 0, this.w, this.h); const z = clamp(46 / this.look.d, 0.6, 1.7);
    const bar = (x, y, w, f, c) => { g.fillStyle = 'rgba(20,8,6,.78)'; g.fillRect(x - w / 2 - 1, y - 1, w + 2, 5); g.fillStyle = c; g.fillRect(x - w / 2, y, w * clamp(f, 0, 1), 3); };
    for (const u of G.units) { if (this.fow && u.team && u.vs[0] < 2) continue; const s = this.sel.has(u.id); if (u.team === 2 || u.k === 'ski' || u.burn || (!s && u.hp >= u.max * 0.99)) continue; const o = this.un.get(u.id); if (!o) continue; const p = this.project(o.position.x, o.position.y + (u.k === 'air' ? 4 : u.k === 'rid' ? 3.4 : 2.7), o.position.z); if (!p[2] || p[0] < -20 || p[0] > this.w + 20) continue; bar(p[0], p[1], (u.k === 'air' ? 46 : u.k === 'rid' ? 24 : 18) * z, u.hp / u.max, u.team ? '#ff6a52' : u.hp < u.max * 0.4 ? '#ffd36a' : '#7fdcff'); if (u.group && s) { g.fillStyle = '#fff'; g.font = '600 11px Saira, sans-serif'; g.fillText(u.group, p[0] - 16 * z, p[1] + 4); } }
    for (const b of G.blds) { if (this.fow && !b.known[0]) continue; const s = this.sel.has(b.id); if (!s && b.hp >= b.max * 0.99 && b.prog >= 1 && !(b.k === 'cp' && b.sh < S.BUBBLE * 0.98 && this.game.t - b.hit < 20)) continue; const p = this.project(b.x, b.y + (b.k === 'cp' ? 6.6 : b.k === 'pylon' ? 6 : 4), b.z); if (!p[2]) continue; const w = 44 * z; if (b.prog < 1) bar(p[0], p[1], w, b.prog, '#ffe2a0'); else { bar(p[0], p[1], w, b.hp / b.max, b.team ? '#ff6a52' : '#7fdcff'); if (b.k === 'cp') bar(p[0], p[1] - 6, w, b.sh / S.BUBBLE, '#f4f0ff'); } }
    if (this.fow) { g.fillStyle = 'rgba(240,232,220,.95)'; g.font = `700 ${13 * z | 0}px Saira, sans-serif`; g.textAlign = 'center'; for (const u of G.units) if (u.team && u.vs[0] === 1 && u.k !== 'ski') { const p = this.project(u.x, u.y + 4.4, u.z); if (p[2]) g.fillText('?', p[0], p[1]); } g.textAlign = 'left'; }
    if (this.box) { const b = this.box; g.fillStyle = 'rgba(120,210,255,.14)'; g.strokeStyle = '#9fe2ff'; g.lineWidth = 1.5; g.fillRect(b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0); g.strokeRect(b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0); }
  }
  /* where on the ground is the pointer? march the ray against the height field */
  ground(px, py) {
    const c = this.cam, d = new T3.Vector3(px / this.w * 2 - 1, 1 - py / this.h * 2, 0.5).unproject(c).sub(c.position).normalize(), o = c.position, M = this.game.map; let t = 0; for (let i = 0; i < 400; i++) { const x = o.x + d.x * t, y = o.y + d.y * t, z = o.z + d.z * t; if (Math.abs(x) > 130 || Math.abs(z) > 130) { if (d.y >= 0) return null; } const h = Math.abs(x) < 100 && Math.abs(z) < 100 ? Math.max(M.height(x, z), -1) : 0; if (y <= h + 0.05) return { x: clamp(x, -97, 97), z: clamp(z, -97, 97), y: h }; t += Math.max(0.25, Math.min(6, (y - h) * 0.45)); if (t > 700) break; } return null;
  }
  pick(px, py) { // nearest thing on screen: units first, then buildings
    let b = null, bd = 1e9; const G = this.game; for (const u of G.units) { if (u.k === 'ski' && u.team === 0) continue; const o = this.un.get(u.id); if (!o || !o.visible) { if (!(this.fow && u.team && u.vs[0] === 1)) continue; } const p = this.project(u.x, u.y + (u.k === 'air' ? 0 : 1.1), u.z), r = (u.k === 'air' ? 90 : u.k === 'rid' ? 38 : 26) * clamp(40 / this.look.d, 0.45, 1.6), d = hyp(p[0] - px, p[1] - py); if (p[2] && d < r && d / r < bd) { bd = d / r; b = u; } } if (b) return b;
    bd = 1e9; for (const u of G.blds) { if (this.fow && !u.known[0]) continue; const h = u.k === 'pylon' ? 5 : u.k === 'bridge' ? 0 : 1.6, r = (BR[u.k] || 50) * clamp(40 / this.look.d, 0.45, 1.8); let d; if (u.k === 'bridge') { const l = G.map.links[u.link], a = this.project(l.x0, l.y, l.z0), c = this.project(l.x1, l.y, l.z1), dx = c[0] - a[0], dy = c[1] - a[1], f = clamp(((px - a[0]) * dx + (py - a[1]) * dy) / (dx * dx + dy * dy + 1), 0.1, 0.9); d = hyp(px - a[0] - dx * f, py - a[1] - dy * f); } else { const p = this.project(u.x, u.y + h, u.z); d = p[2] ? hyp(p[0] - px, p[1] - py) : 999; } if (d < r && d / r < bd) { bd = d / r; b = u; } } if (b) return b;
    const g = this.ground(px, py); if (g) for (const o of G.ore) if (hyp(o.x - g.x, o.z - g.z) < 2.4) return { ore: true, id: o.id, x: o.x, z: o.z, n: o.n, max: o.max }; return null;
  }
}
const BR = { cp: 72, pylon: 40, farm: 46, turret: 38, hangar: 54, bridge: 24 };

/* ---------- the title: the advertisement from the dream, three dots beside an image of Mars ---------- */
class Title {
  constructor(r) {
    this.r = r; const sc = this.sc = new T3.Scene(); this.cam = new T3.PerspectiveCamera(30, 1, 0.1, 100); this.cam.position.set(0, 0, 9); this.t = 0;
    this.m = new T3.Mesh(new T3.SphereGeometry(2.05, 96, 64), new T3.ShaderMaterial({ uniforms: { time: { value: 0 } }, vertexShader: 'varying vec3 p,n;void main(){p=position;n=normalize(normalMatrix*normal);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: `varying vec3 p,n;float h(vec3 q){return fract(sin(dot(q,vec3(127.1,311.7,74.7)))*43758.5453);}float N(vec3 q){vec3 i=floor(q),f=fract(q);f=f*f*(3.-2.*f);return mix(mix(mix(h(i),h(i+vec3(1,0,0)),f.x),mix(h(i+vec3(0,1,0)),h(i+vec3(1,1,0)),f.x),f.y),mix(mix(h(i+vec3(0,0,1)),h(i+vec3(1,0,1)),f.x),mix(h(i+vec3(0,1,1)),h(i+vec3(1,1,1)),f.x),f.y),f.z);}
      float F(vec3 q){float a=0.,s=.5;for(int i=0;i<6;i++){a+=s*N(q);q=q*2.03+3.1;s*=.5;}return a;}
      void main(){vec3 q=p*1.15;float a=F(q+F(q*1.3)*1.1),b=F(q*3.4+7.);vec3 c=mix(vec3(.40,.15,.07),vec3(.80,.40,.18),smoothstep(.3,.68,a));c=mix(c,vec3(.17,.07,.06),smoothstep(.5,.7,b)*.6*smoothstep(.62,.35,a));c=mix(c,vec3(.93,.62,.36),smoothstep(.62,.82,a));
      float cr=smoothstep(.018,.0,abs(F(q*1.7+20.)-.5))*smoothstep(.45,.6,a);c=mix(c,vec3(.12,.05,.05),cr*.7);float cap=smoothstep(1.76,1.86,abs(p.y)+(b-.5)*.35);c=mix(c,vec3(.62,.66,.74),cap*.92);
      vec3 l=normalize(vec3(-.75,.42,.55));float d=max(dot(n,l),0.);float e=F(q*6.)-.5;d=clamp(d+e*.22*d,0.,1.);float rim=pow(1.-max(n.z,0.),3.);gl_FragColor=vec4(c*(pow(d,.8)*1.5+.012)+vec3(.55,.62,.95)*rim*smoothstep(-.1,.6,dot(n,l))*.55,1.);\n#include <colorspace_fragment>\n}` }));
    sc.add(this.m); const g = new T3.BufferGeometry(), a = []; for (let i = 0; i < 900; i++) { const v = new T3.Vector3().randomDirection().multiplyScalar(40); a.push(v.x, v.y, v.z - 10); } g.setAttribute('position', new T3.Float32BufferAttribute(a, 3)); sc.add(new T3.Points(g, new T3.PointsMaterial({ color: 0xffeedd, size: 1.3, sizeAttenuation: false, transparent: true, opacity: 0.7 })));
  }
  frame(dt, w, h) { this.t += dt; this.m.rotation.y = this.t * 0.045 + 1.2; this.m.rotation.z = 0.42; const c = this.cam; c.aspect = w / h; const wide = w / h > 1.05; c.position.z = wide ? 9 : 12.5; const hw = Math.tan(c.fov * Math.PI / 360) * c.position.z * c.aspect; this.m.position.set(wide ? Math.min(hw * 0.42, 2.7) : hw * 0.8, wide ? 0 : 2.3, 0); c.updateProjectionMatrix(); this.r.render(this.sc, c); }
}
root.ThirstView = { View, Title, TEAM, PAL };
})(window);
