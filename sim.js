/* THIRST: rules and simulation. No drawing in here, so it also runs in node for testing.
   Everything marked [outline] comes from the original design notes; everything marked [filled]
   is a gap the notes leave open and a number chosen here. */
(function (root) {
'use strict';

/* ---------- the outline's own table: armour, weapon, range, move [outline] ---------- */
const TABLE0 = {
  inf: { a: 3, w: 7, r: 1, m: 5 },
  art: { a: 3, w: 6, r: 9, m: 4 },
  rid: { a: 1, w: 3, r: 8, m: 7 },
  air: { a: 2, w: 9, r: 0, m: 4 },
  ski: { a: 0, w: 0, r: 0, m: 9 },
  tur: { a: 3, w: 8, r: 7, m: 0 }
};
const TABLE = JSON.parse(JSON.stringify(TABLE0));

/* ---------- [filled] scales, hit points, rates of fire, prices ---------- */
const RS = 2.2;          // one point of Range, in metres-ish world units (mesas are 6.5 high)
const SS = 0.72;         // one point of Move, in world units a second
const MESA_H = 6.5;      // [outline] mesas are height 6-7
const LOW = 10.5, HIGH = 18.5; // [outline] airships fly at 9-20
const SPEC = {
  inf: { name: 'Infantry', hp: 14, rof: 0.9, vision: 21, rad: 0.55, cost: 40, en: 10, time: 6, pop: 1 },
  art: { name: 'Plasma Artillery', hp: 17, rof: 2.9, vision: 23, rad: 0.65, cost: 70, en: 20, time: 9, pop: 1 },
  rid: { name: 'Kelid Rider', hp: 24, rof: 1.7, vision: 24, rad: 1.05, cost: 60, en: 15, time: 8, pop: 1 },
  air: { name: 'Airship', hp: 44, rof: 3.4, vision: 30, rad: 3, cost: 420, en: 120, time: 32, pop: 4 }, // [outline] one airship = about six artillery
  ski: { name: 'Skimmer', hp: 5, rof: 9, vision: 30, rad: 0.5, cost: 0, en: 0, time: 0, pop: 0 },
  wild: { name: 'Wild Kelid', hp: 24, rof: 9, vision: 0, rad: 1.05, cost: 0, en: 0, time: 0, pop: 0 }
};
const BSPEC = {
  cp: { name: 'Command Post', hp: 620, cost: 260, time: 40, rad: 2.7, draw: 2, prod: 0, pop: 4, store: 100, vision: 26 },
  pylon: { name: 'Pylon', hp: 110, cost: 80, time: 11, rad: 1.3, draw: 0, prod: 3, pop: 0, store: 50, vision: 22 },
  farm: { name: 'Hydroponic Farm', hp: 130, cost: 80, time: 12, rad: 1.9, draw: 0, prod: 0, pop: 6, store: 0, vision: 14 },
  turret: { name: 'Fulmin Turret', hp: 150, cost: 90, time: 12, rad: 1.2, draw: 1, prod: 0, pop: 0, store: 0, vision: 22 },
  hangar: { name: 'Hangar', hp: 220, cost: 150, time: 24, rad: 2.2, draw: 0, prod: 0, pop: 0, store: 0, vision: 14 },
  bridge: { name: 'Bridge', hp: 170, cost: 70, time: 14, rad: 1.5, draw: 0, prod: 0, pop: 0, store: 0, vision: 10 }
};
const BARM = 2;                 // building armour
const BUBBLE = 360;             // force bubble strength at full power
const MINR = 5;                 // artillery cannot fire closer than this [outline: "point-blank"]
const BLAST = 2.7;              // plasma detonation radius
const DEPLOY = 1.8;             // seconds for a bazooka to set up on its base
const GASR = 4.6, GASLIFE = 6.5, GASK = 1.85;
const HILL = 0.14;                // harpoons gain or lose this much per metre of height
const HALF = 100, N = 100, CELL = 2;
const MAXSPAN = 26;

const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const hyp = Math.hypot;
const dmgOf = (w, a) => w <= 0 ? 0 : w * w / (w + a);

/* ---------- maps ---------- */
const rad = d => d * Math.PI / 180;
function skirmishDef() {
  const half = [
    { x: -62, z: 62, r: 17, ramps: [-16] },
    { x: -26, z: 72, r: 12, ramps: [-30] },
    { x: -72, z: 24, r: 12, ramps: [40] },
    { x: -30, z: 26, r: 13, ramps: [22, -110] },
    { x: 36, z: 40, r: 13, ramps: [150] }
  ];
  const mesas = half.concat([{ x: 0, z: 0, r: 15, ramps: [90, -90] }],
    half.map(m => ({ x: -m.x, z: -m.z, r: m.r, ramps: m.ramps.map(a => a + 180) })));
  const oh = [[-40, 88, 500], [-84, 84, 700], [-90, 46, 500], [-4, 84, 600], [-51, 12, 600], [16, 24, 500], [62, 44, 900], [72, 70, 1200], [46, 66, 700], [-88, 4, 600]];
  const ore = oh.concat(oh.map(o => [-o[0], -o[1], o[2]]));
  const ch = [[-104, -14], [-86, -8], [-62, -11], [-44, -7], [-27, -12]];
  return {
    name: 'skirmish', mesas, ore,
    chasms: [ch, ch.map(p => [-p[0], -p[1]])],
    chasmLinks: [[-62, -19, -62, -3], [62, 19, 62, 3]],
    streams: [{ r: 78, dir: 1 }, { r: 36, dir: -1 }],
    homes: [0, 6]
  };
}
function arenaDef() {
  return {
    name: 'arena',
    mesas: [{ x: 0, z: -56, r: 15, ramps: [90] }, { x: 62, z: 27, r: 13, ramps: [90] }, { x: 62, z: -4, r: 13, ramps: [-90] }],
    ore: [], chasms: [], chasmLinks: [], streams: [], homes: []
  };
}

const mapCache = {};
function buildMap(name) {
  if (mapCache[name]) return mapCache[name];
  const D = name === 'arena' ? arenaDef() : skirmishDef();
  const M = { name, chasms: D.chasms, streams: D.streams, homes: D.homes, ore0: D.ore };
  M.mesas = D.mesas.map((m, i) => ({ i, x: m.x, z: m.z, r: m.r, ramps: m.ramps.map(rad), ph: (Math.abs(m.x) * 0.37 + m.r * 1.3) % 6.28, mir: i > 5 ? Math.PI : 0 }));
  const rim = M.rim = (m, a) => (m.x || m.z) ? m.r * (1 + 0.05 * Math.sin(3 * (a - m.mir) + m.ph) + 0.03 * Math.sin(7 * (a - m.mir) + m.ph * 2.3)) : m.r * (1 + 0.05 * Math.sin(4 * a) + 0.03 * Math.sin(6 * a));
  const RL = M.rampLen = 14, RW = M.rampW = 3.7;
  M.dune = (x, z) => 0.55 * Math.cos(x * 0.071 + z * 0.043) + 0.4 * Math.cos(z * 0.093 - x * 0.031) + 0.22 * Math.cos((x + z) * 0.19) + 0.12 * Math.cos((x - z) * 0.33);
  M.chasmD = (x, z) => {
    let best = 99;
    for (const c of M.chasms) for (let i = 0; i + 1 < c.length; i++) {
      const [x0, z0] = c[i], [x1, z1] = c[i + 1], dx = x1 - x0, dz = z1 - z0;
      const t = clamp(((x - x0) * dx + (z - z0) * dz) / (dx * dx + dz * dz), 0, 1);
      const w = (i === c.length - 2) ? 5 - 3.2 * t : 5;      // tapers at the inner tip
      const d = hyp(x - x0 - dx * t, z - z0 - dz * t) + (5 - w) + 0.6 * Math.cos(x * 0.5) * Math.cos(z * 0.4);
      if (d < best) best = d;
    }
    return best;
  };
  M.height = (x, z) => {
    let g = M.dune(x, z);
    if (M.chasms.length) { const d = M.chasmD(x, z); if (d < 5) g -= 15 * clamp((5 - d) / 1.6, 0, 1); }
    for (const m of M.mesas) {
      const dx = x - m.x, dz = z - m.z, d = hyp(dx, dz);
      if (d > m.r + RL + 6) continue;
      const R = rim(m, Math.atan2(dz, dx));
      if (d <= R) return MESA_H;
      if (d < R + 1) g = Math.max(g, MESA_H + (g - MESA_H) * (d - R));
      for (const a of m.ramps) {
        const c = Math.cos(a), s = Math.sin(a), u = dx * c + dz * s, v = -dx * s + dz * c;
        if (u > 0 && Math.abs(v) < RW + 1.3) { const R0 = rim(m, a) - 0.8; if (u < R0 + RL) { const rh = MESA_H * (1 - clamp((u - R0) / RL, 0, 1)), e = clamp((Math.abs(v) - RW) / 1.3, 0, 1); g = Math.max(g, rh + (Math.min(g, rh) - rh) * e); } }
      }
    }
    return g;
  };
  // grids
  const H = M.H = new Float32Array(N * N), B = M.B = new Uint8Array(N * N), T = M.T = new Int16Array(N * N).fill(-1);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x = (i + 0.5) * CELL - HALF, z = (j + 0.5) * CELL - HALF, k = j * N + i;
    let lo = 99, hi = -99;
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const h = M.height(x + a * 0.95, z + b * 0.95); if (h < lo) lo = h; if (h > hi) hi = h; }
    H[k] = M.height(x, z);
    if (hi - lo > 1.8 || lo < -3 || i === 0 || j === 0 || i === N - 1 || j === N - 1) B[k] = 1;
    for (const m of M.mesas) if (hyp(x - m.x, z - m.z) < m.r + 2 && H[k] > MESA_H - 0.05) T[k] = m.i;
  }
  // bridge sites: any two mesas whose gap a bridge can span, plus the chasm crossings
  M.links = [];
  for (const a of M.mesas) for (const b of M.mesas) {
    if (b.i <= a.i) continue;
    const an = Math.atan2(b.z - a.z, b.x - a.x), D2 = hyp(b.x - a.x, b.z - a.z);
    const ra = rim(a, an) - 1, rb = rim(b, an + Math.PI) - 1;
    if (D2 - ra - rb > MAXSPAN + 3.5) continue;
    let ok = true;
    for (const c of M.mesas) if (c !== a && c !== b) {
      const t = ((c.x - a.x) * (b.x - a.x) + (c.z - a.z) * (b.z - a.z)) / (D2 * D2);
      if (t > 0 && t < 1 && hyp(a.x + (b.x - a.x) * t - c.x, a.z + (b.z - a.z) * t - c.z) < c.r + 3) ok = false;
    }
    if (!ok || name === 'arena') continue;
    const c = Math.cos(an), s = Math.sin(an);
    M.links.push({ i: M.links.length, a: a.i, b: b.i, x0: a.x + c * ra, z0: a.z + s * ra, x1: b.x - c * rb, z1: b.z - s * rb, y: MESA_H + 0.15 });
  }
  for (const l of D.chasmLinks) M.links.push({ i: M.links.length, a: -1, b: -1, x0: l[0], z0: l[1], x1: l[2], z1: l[3], y: 1.2 });
  for (const l of M.links) { l.len = hyp(l.x1 - l.x0, l.z1 - l.z0); l.an = Math.atan2(l.z1 - l.z0, l.x1 - l.x0); l.x = (l.x0 + l.x1) / 2; l.z = (l.z0 + l.z1) / 2; }
  // plots: centre for the Command Post, a few inside, some on the edge (farms must have an edge)
  for (const m of M.mesas) {
    m.plots = [{ i: 0, x: m.x, z: m.z, edge: false, c: true }];
    const busy = m.ramps.map(a => [a, 0.36 * 13 / m.r]);
    for (const l of M.links) { if (l.a === m.i) busy.push([l.an, 0.25 * 13 / m.r]); if (l.b === m.i) busy.push([l.an + Math.PI, 0.25 * 13 / m.r]); }
    const gap = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
    const want = m.r >= 17 ? 6 : m.r >= 15 ? 5 : 4, edge = [];
    const step = 4.5 / (m.r - 2.6);
    for (let k = 0; k < 72 && edge.length < want + 3; k++) {
      const a = m.mir + k * Math.PI / 36;
      if (busy.every(b => gap(a, b[0]) > b[1]) && edge.every(e => gap(a, e) > step)) edge.push(a);
    }
    edge.slice(0, want).forEach(a => { const R = rim(m, a) - 2.3; m.plots.push({ i: m.plots.length, x: m.x + Math.cos(a) * R, z: m.z + Math.sin(a) * R, edge: true, a }); });
    const inner = m.r >= 17 ? 4 : m.r >= 15 ? 3 : 1;
    for (let k = 0; k < inner; k++) {
      const a = m.mir + m.ph + k * 2 * Math.PI / inner, R = Math.max(m.r * 0.5, 6);
      const p = { i: m.plots.length, x: m.x + Math.cos(a) * R, z: m.z + Math.sin(a) * R, edge: false, a };
      if (m.plots.every(q => hyp(q.x - p.x, q.z - p.z) > 4)) m.plots.push(p);
    }
  }
  return mapCache[name] = M;
}
const cellOf = (x, z) => clamp((z + HALF) / CELL | 0, 0, N - 1) * N + clamp((x + HALF) / CELL | 0, 0, N - 1);
const cx = k => (k % N + 0.5) * CELL - HALF, cz = k => ((k / N | 0) + 0.5) * CELL - HALF;

/* ---------- A* over the grid; bridges are extra edges ---------- */
const gS = new Float32Array(N * N), stamp = new Int32Array(N * N), closed = new Int32Array(N * N), from = new Int32Array(N * N), viaB = new Int32Array(N * N);
let stampN = 0;
const heapK = new Int32Array(N * N * 9), heapF = new Float32Array(N * N * 9); let heapN = 0;
function hpush(k, f) { let i = heapN++; while (i > 0) { const p = (i - 1) >> 1; if (heapF[p] <= f) break; heapF[i] = heapF[p]; heapK[i] = heapK[p]; i = p; } heapF[i] = f; heapK[i] = k; }
function hpop() {
  const r = heapK[0], f = heapF[--heapN], k = heapK[heapN]; let i = 0;
  for (;;) { let c = 2 * i + 1; if (c >= heapN) break; if (c + 1 < heapN && heapF[c + 1] < heapF[c]) c++; if (heapF[c] >= f) break; heapF[i] = heapF[c]; heapK[i] = heapK[c]; i = c; }
  heapF[i] = f; heapK[i] = k; return r;
}
const DHMAX = 1.6;
const NB = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, 1.414], [1, -1, 1.414], [-1, 1, 1.414], [-1, -1, 1.414]];

class Game {
  constructor(o = {}) {
    this.o = o; this.map = buildMap(o.map || 'skirmish');
    this.t = 0; this.tick = 0; this.rs = (o.seed || 1) >>> 0; this.id = 1; this.over = -1;
    this.units = []; this.blds = []; this.ore = []; this.shots = []; this.gas = []; this.mets = [];
    this.storm = null; this.nextStorm = 170; this.nextMet = 75; this.weather = o.weather !== false && this.map.name === 'skirmish';
    this.teams = [0, 1].map(() => ({ ore: 420, reserve: 0, pop: 0, cap: 0, lost: 0, kills: 0, mined: 0, trained: 0 }));
    this.ai = [null, null]; this.fx = [];
    this.init();
    if (this.map.name === 'skirmish') this.setup();
    (o.ai || []).forEach((lv, i) => { if (lv) this.ai[i] = { lv, phase: 'build', wave: 0, next: 0, army: [], t0: 0 }; });
    this.refresh();
  }
  init() {
    this.byId = new Map(); this.vis = [new Uint8Array(N * N), new Uint8Array(N * N)];
    this.bub = []; this.nets = [[], []]; this.linkB = []; this.budget = 0;
  }
  /* ---- saving: the whole state is plain data ---- */
  serialize() {
    const s = {}; for (const k of ['t', 'tick', 'rs', 'id', 'over', 'units', 'blds', 'ore', 'shots', 'gas', 'mets', 'storm', 'nextStorm', 'nextMet', 'weather', 'teams', 'ai']) s[k] = this[k];
    s.o = { map: this.map.name, seed: this.o.seed, ai: this.o.ai }; return s;
  }
  static load(s) {
    const g = new Game({ ...s.o, ai: [] }); for (const k in s) if (k !== 'o') g[k] = s[k];
    g.o = s.o; g.init(); for (const u of g.units) g.byId.set(u.id, u); for (const b of g.blds) g.byId.set(b.id, b); g.refresh(); return g;
  }
  rnd() { let t = this.rs = (this.rs + 0x6D2B79F5) >>> 0; t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296; }
  emit(t, d) { if (this.fx.length < 600) this.fx.push(Object.assign({ t }, d)); }

  setup() {
    for (const o of this.map.ore0) this.addOre(o[0], o[1], o[2] * 2);
    for (const t of [0, 1]) {
      const m = this.map.mesas[this.map.homes[t]], s = t ? -1 : 1;
      this.addBld(t, 'cp', m.i, 0, true);
      const e = m.plots.filter(p => p.edge), n = m.plots.filter(p => !p.edge && !p.c);
      this.addBld(t, 'farm', m.i, e[0].i, true); this.addBld(t, 'pylon', m.i, n[0].i, true); this.addBld(t, 'pylon', m.i, n[1].i, true);
      for (let i = 0; i < 3; i++) this.addUnit(t, 'inf', m.x + s * (4.4 + i * 0.2), m.z - s * (i - 1) * 1.8);
      this.addUnit(t, 'rid', m.x + s * 7.5, m.z - s * 3); this.addUnit(t, 'rid', m.x + s * 7.5, m.z + s * 0.4);
    }
    // [filled] a few wild kelids, so that a Skimmer's "something is moving" isn't always the enemy
    for (const [x, z] of [[-6, 40], [6, -40], [84, 34], [-84, -34]]) for (let i = 0; i < 3; i++) this.addUnit(2, 'wild', x + i * 2.4, z + (i % 2) * 2.2);
  }
  addOre(x, z, n) { const o = { id: this.id++, x, z, n, max: n }; this.ore.push(o); return o; }
  addUnit(team, k, x, z, o = {}) {
    const S = SPEC[k];
    const u = Object.assign({ id: this.id++, team, k, x, z, y: 0, dir: team === 1 ? Math.PI : 0, hp: S.hp, max: S.hp, cd: this.rnd() * 0.4, dep: 0, tgt: 0, conf: 0, br: 0, vx: 0, vz: 0,
      cmd: { t: 'idle', x, z }, path: null, pi: 0, px: 0, pz: 0, pt: -9, loose: true, carry: 0, burn: 0, armed: true, vs: [0, 0], hit: 0, mv: 0 }, o);
    u.y = k === 'air' ? LOW : k === 'ski' ? this.map.height(x, z) + 4 : this.map.height(x, z);
    if (k === 'air') { u.alt = 'low'; u.legs = null; }
    this.units.push(u); this.byId.set(u.id, u); return u;
  }
  addBld(team, k, mesa, plot, done, x, z, link) {
    const S = BSPEC[k], p = mesa >= 0 ? this.map.mesas[mesa].plots[plot] : null;
    const b = { id: this.id++, team, k, mesa, plot, link: link === undefined ? -1 : link, on: 0, x: p ? p.x : x, z: p ? p.z : z, y: MESA_H, prog: done ? 1 : 0, hp: done ? S.hp : S.hp * 0.1, max: S.hp, e: done ? S.store * 0.7 : 0, pw: 1, q: [], cd: 0, sh: k === 'cp' && done ? BUBBLE : 0, down: 0, known: [team === 0, team === 1], ski: 0, rally: null, tgt: 0, hit: 0 };
    if (k === 'bridge') b.y = this.map.links[b.link].y;
    this.blds.push(b); this.byId.set(b.id, b); return b;
  }
  get(id) { const e = this.byId.get(id); return e && !e.dead ? e : null; }

  /* ---------- derived state: bubbles, energy networks, population ---------- */
  refresh() {
    this.bub.length = 0; this.linkB.length = 0;
    for (const b of this.blds) { if (b.k === 'cp' && b.prog >= 1 && b.sh > 0) this.bub[b.mesa] = b; if (b.k === 'bridge') this.linkB[b.link] = b; }
    this.owner = this.map.mesas.map(() => -1); for (const b of this.blds) if (b.mesa >= 0) this.owner[b.mesa] = b.team;
    for (const t of [0, 1]) {
      const T = this.teams[t], par = this.map.mesas.map((m, i) => i), f = i => par[i] === i ? i : (par[i] = f(par[i]));
      for (const b of this.blds) if (b.k === 'bridge' && b.team === t && b.prog >= 1) { const l = this.map.links[b.link]; if (l.a >= 0) par[f(l.a)] = f(l.b); }
      const nets = {}, list = [];
      T.cap = 0;
      for (const b of this.blds) {
        if (b.team !== t || b.prog < 1) continue;
        T.cap += BSPEC[b.k].pop;
        let m = b.mesa; if (b.on) { const br = this.get(b.on); m = br ? this.map.links[br.link].a : -1; } if (m < 0) continue;
        const r = f(m), n = nets[r] || (nets[r] = (list.push({ prod: 0, draw: 0, e: 0, cap: 0, blds: [], mesas: [], cp: 0, power: 0 }), list[list.length - 1]));
        n.blds.push(b); if (b.mesa >= 0 && !n.mesas.includes(b.mesa)) n.mesas.push(b.mesa);
        n.prod += BSPEC[b.k].prod; n.draw += BSPEC[b.k].draw; n.e += b.e; n.cap += BSPEC[b.k].store; if (b.k === 'cp') n.cp++;
      }
      for (const n of list) {
        n.root = f(n.mesas.length ? n.mesas[0] : 0);
        // below about a third of its store a city's supply sags, and turrets and bubbles weaken with it
        const full = n.cap ? Math.min(1, n.e / (n.cap * 0.3)) : 0, run = n.draw ? Math.min(1, n.prod / n.draw) : 1;
        n.power = clamp(full + (1 - full) * 0.5 * run, 0, 1);
        for (const b of n.blds) { b.pw = n.power; }
      }
      this.nets[t] = list;
      let p = T.reserve; for (const u of this.units) if (u.team === t) p += SPEC[u.k].pop; for (const b of this.blds) if (b.team === t) for (const q of b.q) p += SPEC[q.k].pop; T.pop = p;
    }
  }
  netOf(b) { for (const n of this.nets[b.team] || []) if (n.blds.includes(b)) return n; return null; }
  netAtMesa(t, m) { for (const n of this.nets[t]) if (n.mesas.includes(m)) return n; return null; }
  inCity(t, m) { // a mesa is part of a city if it has a Command Post or is bridged to one that has
    const seen = {}, go = [m]; while (go.length) { const k = go.pop(); if (seen[k]) continue; seen[k] = 1; if (this.blds.some(b => b.team === t && b.k === 'cp' && b.prog >= 1 && b.mesa === k)) return true;
      for (const b of this.blds) if (b.k === 'bridge' && b.team === t && b.prog >= 1) { const l = this.map.links[b.link]; if (l.a === k) go.push(l.b); if (l.b === k && l.b >= 0) go.push(l.a); } } return false;
  }
  drain(n, amt) { const e = Math.max(n.e, 0.0001), k = clamp(1 - amt / e, 0, 1); for (const b of n.blds) b.e *= k; n.e *= k; }
  power(dt) {
    for (const t of [0, 1]) for (const n of this.nets[t]) {
      const d = (n.prod - n.draw) * dt;
      if (d >= 0) { const room = n.cap - n.e; if (room > 0) { const f = Math.min(1, d / room); for (const b of n.blds) b.e += (BSPEC[b.k].store - b.e) * f; } } else this.drain(n, -d);
    }
  }

  /* ---------- sight ---------- */
  look(team) {
    const g = this.vis[team], H = this.map.H; g.fill(0);
    const air = [];
    const cast = (x, z, y, R, val, fly) => {
      if (this.inStorm(x, z)) R *= 0.6; // [outline] storms hamper anyone who needs to see
      const i0 = (x + HALF) / CELL | 0, j0 = (z + HALF) / CELL | 0, r = R / CELL, r2 = r * r, ri = Math.ceil(r);
      for (let j = Math.max(0, j0 - ri); j <= Math.min(N - 1, j0 + ri); j++) for (let i = Math.max(0, i0 - ri); i <= Math.min(N - 1, i0 + ri); i++) {
        const di = i - i0, dj = j - j0, k = j * N + i; if (g[k] >= val || di * di + dj * dj > r2) continue;
        if (!fly) {
          const n = Math.max(Math.abs(di), Math.abs(dj)), th = H[k] + 1.2; let ok = true;
          for (let s = 1; s < n; s++) { const f = s / n; if (H[Math.round(j0 + dj * f) * N + Math.round(i0 + di * f)] > y + (th - y) * f) { ok = false; break; } }
          if (!ok) continue;
        }
        g[k] = val;
      }
      air.push(x, z, R * 1.15, val);
    };
    for (const u of this.units) if (u.team === team && !u.burn) cast(u.x, u.z, u.y + 1.6, SPEC[u.k].vision, u.k === 'ski' ? 1 : 2, u.k === 'ski' || u.k === 'air');
    for (const b of this.blds) if (b.team === team && b.prog >= 1) cast(b.x, b.z, b.y + 3, BSPEC[b.k].vision, 2, false);
    for (const u of this.units) {
      if (u.team === team) { u.vs[team] = 2; continue; }
      const old = u.vs[team]; let v = this.o.fullVision ? 2 : g[cellOf(u.x, u.z)];
      if (u.k === 'air' || u.k === 'ski') { v = this.o.fullVision ? 2 : 0; for (let i = 0; i < air.length && v < 2; i += 4) if (hyp(u.x - air[i], u.z - air[i + 1]) < air[i + 2]) v = Math.max(v, air[i + 3]); }
      u.vs[team] = v;
      if (v && !old && u.k !== 'ski') this.emit('contact', { team, x: u.x, z: u.z, v, foe: u.team !== 2 });
    }
    for (const b of this.blds) if (!b.known[team] && (this.o.fullVision || g[cellOf(b.x, b.z)] === 2)) b.known[team] = true;
  }
  inStorm(x, z) { const s = this.storm; return s ? hyp(x - s.x, z - s.z) < s.r : false; }

  /* ---------- movement ---------- */
  topAt(x, z) { return this.map.T[cellOf(x, z)]; }
  blockedFor(k, team, myTop) { if (this.map.B[k]) return true; const t = this.map.T[k]; if (t >= 0 && t !== myTop) { const b = this.bub[t]; if (b && b.team !== team) return true; } return false; }
  lineOk(x0, z0, x1, z1, team) {
    const H = this.map.H, d = hyp(x1 - x0, z1 - z0), n = Math.ceil(d / 0.9), top = this.topAt(x0, z0); let pk = cellOf(x0, z0);
    for (let i = 1; i <= n; i++) { const k = cellOf(x0 + (x1 - x0) * i / n, z0 + (z1 - z0) * i / n); if (k === pk) continue; if (this.blockedFor(k, team, top) || Math.abs(H[k] - H[pk]) > DHMAX) return false; pk = k; }
    return true;
  }
  nearFree(x, z, team, top, wantTop) {
    const k0 = cellOf(x, z); const ok = k => !this.blockedFor(k, team, top) && (wantTop === undefined || this.map.T[k] === wantTop);
    if (ok(k0)) return k0; const i0 = k0 % N, j0 = k0 / N | 0; let best = -1, bd = 1e9;
    for (let r = 1; r < 12 && best < 0; r++) for (let j = j0 - r; j <= j0 + r; j++) for (let i = i0 - r; i <= i0 + r; i++) { if (i < 0 || j < 0 || i >= N || j >= N) continue; const k = j * N + i; if (!ok(k)) continue; const d = hyp(cx(k) - x, cz(k) - z); if (d < bd) { bd = d; best = k; } }
    return best < 0 ? k0 : best;
  }
  /* returns waypoints [{x,z,b}] ; b = id of the bridge that leads to that point */
  findPath(x0, z0, x1, z1, team) {
    const M = this.map, top = this.topAt(x0, z0);
    const gt = this.topAt(x1, z1); if (gt >= 0 && gt !== top) { const b = this.bub[gt]; if (b && b.team !== team) { const m = M.mesas[gt]; let bd = 1e9, bx = x1, bz = z1; for (const a of m.ramps) { const R = M.rim(m, a) + M.rampLen + 3, x = m.x + Math.cos(a) * R, z = m.z + Math.sin(a) * R, d = hyp(x - x0, z - z0); if (d < bd) { bd = d; bx = x; bz = z; } } x1 = bx; z1 = bz; } }
    if (this.lineOk(x0, z0, x1, z1, team)) return [{ x: x1, z: z1, b: 0 }];
    const s = this.nearFree(x0, z0, team, top), g = this.nearFree(x1, z1, team, top); if (g !== cellOf(x1, z1)) { x1 = cx(g); z1 = cz(g); }
    const ex = {}; // bridge edges
    for (const b of this.blds) if (b.k === 'bridge' && b.prog >= 1 && !b.dead) { const l = M.links[b.link], A = this.nearFree(l.x0, l.z0, team, top), B = this.nearFree(l.x1, l.z1, team, top); (ex[A] = ex[A] || []).push([B, l.len + 2, b.id]); (ex[B] = ex[B] || []).push([A, l.len + 2, b.id]); }
    stampN++; heapN = 0; gS[s] = 0; stamp[s] = stampN; from[s] = -1; viaB[s] = 0; hpush(s, 0);
    const gi = g % N, gj = g / N | 0, H = M.H; let found = false, best = s, bh = 1e9;
    while (heapN) {
      const k = hpop(); if (closed[k] === stampN) continue; closed[k] = stampN; if (k === g) { found = true; break; }
      const i = k % N, j = k / N | 0;
      const relax = (n, c, b) => { const ng = gS[k] + c; if (stamp[n] !== stampN || ng < gS[n]) { stamp[n] = stampN; gS[n] = ng; from[n] = k; viaB[n] = b; const dx = Math.abs(n % N - gi), dz = Math.abs((n / N | 0) - gj), h = CELL * (Math.max(dx, dz) + 0.414 * Math.min(dx, dz)); if (h < bh) { bh = h; best = n; } hpush(n, ng + h); } };
      for (const nb of NB) {
        const a = i + nb[0], c = j + nb[1]; if (a < 0 || c < 0 || a >= N || c >= N) continue; const n = c * N + a;
        if (closed[n] === stampN || this.blockedFor(n, team, top) || Math.abs(H[n] - H[k]) > DHMAX) continue;
        if (nb[2] > 1 && (this.map.B[j * N + a] || this.map.B[c * N + i])) continue;
        relax(n, nb[2] * CELL, 0);
      }
      if (ex[k]) for (const e of ex[k]) if (!this.blockedFor(e[0], team, top)) relax(e[0], e[1], e[2]);
    }
    const raw = []; for (let k = found ? g : best; k >= 0; k = from[k]) raw.push([k, viaB[k]]); raw.reverse();
    const out = []; let ax = x0, az = z0, i = 0;
    while (i < raw.length - 1) {
      if (raw[i + 1][1]) { // step onto a bridge at its real ends
        const b = this.get(raw[i + 1][1]), l = M.links[b.link], fwd = hyp(cx(raw[i][0]) - l.x0, cz(raw[i][0]) - l.z0) < hyp(cx(raw[i][0]) - l.x1, cz(raw[i][0]) - l.z1);
        const p = fwd ? [l.x0, l.z0, l.x1, l.z1] : [l.x1, l.z1, l.x0, l.z0]; out.push({ x: p[0], z: p[1], b: 0 }, { x: p[2], z: p[3], b: b.id }); ax = p[2]; az = p[3]; i++; continue;
      }
      let j = i + 1, lim = raw.length - 1; for (let q = i + 1; q < raw.length; q++) if (raw[q][1]) { lim = q - 1; break; }
      for (let q = Math.min(lim, i + 40); q > i + 1; q--) if (this.lineOk(ax, az, cx(raw[q][0]), cz(raw[q][0]), team)) { j = q; break; }
      ax = cx(raw[j][0]); az = cz(raw[j][0]); out.push({ x: ax, z: az, b: 0 }); i = j;
    }
    if (found && out.length && !out[out.length - 1].b) { out[out.length - 1] = { x: x1, z: z1, b: 0 }; } else if (found) out.push({ x: x1, z: z1, b: 0 });
    return out;
  }
  speed(u) { let s = TABLE[u.k === 'wild' ? 'rid' : u.k].m * SS; if (u.carry) s *= 0.6; if (u.cmd.t === 'rout') s *= 1.25; return s; }
  go(u, x, z, dt, near = 0.5) { // walk towards a point; true on arrival
    if (u.br) { // on a bridge: straight along the deck
      const b = this.get(u.br); if (!b) { this.fall(u); return false; }
      const w = u.path && u.path[u.pi]; if (!w || w.b !== u.br) { const l = this.map.links[b.link], e = hyp(l.x0 - x, l.z0 - z) < hyp(l.x1 - x, l.z1 - z) ? [l.x0, l.z0] : [l.x1, l.z1]; u.path = [{ x: e[0], z: e[1], b: u.br }]; u.pi = 0; u.px = x; u.pz = z; u.stale = true; }
    } else if (!u.path || u.stale || hyp(u.px - x, u.pz - z) > 1.2) {
      if (hyp(u.x - x, u.z - z) <= near) { u.path = null; return true; }
      if (this.t - u.pt > 0.45 || !u.path) {
        if (this.budget > 0) { this.budget--; u.path = this.findPath(u.x, u.z, x, z, u.team); u.pi = 0; u.px = x; u.pz = z; u.pt = this.t; u.stale = false; } else if (!u.path) return false;
      }
    }
    const w = u.path[u.pi]; if (!w) { u.path = null; return true; }
    if (w.b && !u.br) { const b = this.get(w.b); if (!b || b.prog < 1) { u.path = null; return false; } u.br = w.b; }
    const last = u.pi === u.path.length - 1, dx = w.x - u.x, dz = w.z - u.z, d = hyp(dx, dz), lim = last ? near : w.b ? 0.5 : 1.1;
    if (d <= lim) { u.br = 0; u.pi++; if (u.pi >= u.path.length) { u.path = null; return hyp(u.x - x, u.z - z) <= near + 3; } return false; }
    const s = this.speed(u); u.vx = dx / d * s; u.vz = dz / d * s; if (d < s * dt) { u.vx = dx / dt; u.vz = dz / dt; } u.face = Math.atan2(dz, dx); return false;
  }
  fall(u) { u.br = 0; u.path = null; const k = cellOf(u.x, u.z); if (this.map.H[k] < -3) { this.hurt(u, 999, null, 'fall'); return; } const n = this.nearFree(u.x, u.z, u.team, -1); u.x = cx(n) * 0.5 + u.x * 0.5; u.z = cz(n) * 0.5 + u.z * 0.5; if (this.map.B[cellOf(u.x, u.z)]) { u.x = cx(n); u.z = cz(n); } this.hurt(u, 8, null, 'fall'); }
  canStand(u, x, z) {
    const h0 = this.map.height(u.x, u.z), h1 = this.map.height(x, z), st = hyp(x - u.x, z - u.z) * 1.7 + 0.04; if (st < 0.9 && (h1 - h0 > st || (h0 - h1 > st && h0 > 5.9))) return false; // no scrambling up or down cliffs
    const k0 = cellOf(u.x, u.z), k = cellOf(x, z); if (k === k0) return true; return !this.blockedFor(k, u.team, this.map.T[k0]) && Math.abs(this.map.H[k] - this.map.H[k0]) <= DHMAX; }

  /* ---------- combat ---------- */
  prot(t) { // the enemy bubble over a target, if any
    if (t.k === 'air' || t.k === 'ski' || t.br || t.on || t.k === 'bridge') return null;
    const m = t.mesa !== undefined ? t.mesa : (t.y > MESA_H - 0.6 ? this.topAt(t.x, t.z) : -1); if (m < 0) return null; const b = this.bub[m]; return b && b.team === t.team ? b : null;
  }
  dist(u, t) {
    const isB = t.mesa !== undefined; let x = t.x, z = t.z, y = t.y + (t.k === 'air' ? 0 : 1), r = isB ? BSPEC[t.k].rad : t.k === 'air' ? 2 : 0;
    if (t.k === 'bridge') { const l = this.map.links[t.link], dx = l.x1 - l.x0, dz = l.z1 - l.z0, f = clamp(((u.x - l.x0) * dx + (u.z - l.z0) * dz) / (l.len * l.len), 0.04, 0.96); x = l.x0 + dx * f; z = l.z0 + dz * f; r = 1; }
    if (u.k === 'rid' && u.y > t.y + 2) return Math.max(0, hyp(x - u.x, z - u.z) - r - (u.y - t.y) * 0.35); // harpoons carry further downhill
    return Math.max(0, hyp(x - u.x, z - u.z, y - u.y - 1) - r);
  }
  shellDist(u, bub) { const m = this.map.mesas[bub.mesa]; return Math.max(0, hyp(u.x - m.x, u.z - m.z) - m.r * 0.92); }
  clearShot(u, t) { // flat trajectories need a line of sight
    if (t.k === 'air') return true; const H = this.map.H, x0 = u.x, z0 = u.z, y0 = u.y + 1.5, y1 = t.y + 1.3, d = hyp(t.x - x0, t.z - z0), n = Math.ceil(d / 1.4);
    for (let i = 1; i < n; i++) { const f = i / n; if (H[cellOf(x0 + (t.x - x0) * f, z0 + (t.z - z0) * f)] > y0 + (y1 - y0) * f + 0.5) return false; } return true;
  }
  acquire(u, R) {
    const k = u.k || 'turret', tm = u.team, mine = u.mesa !== undefined ? u.mesa : (u.y > MESA_H - 0.6 ? this.topAt(u.x, u.z) : -1); let best = null, bs = 1e9;
    for (const t of this.units) {
      if (t.team === tm || t.team === 2 || t.dead || t.burn || t.vs[tm] < 2) continue;
      if (t.k === 'air' && k === 'inf') continue; if (t.k === 'ski' && k !== 'rid' && k !== 'turret') continue;
      const d = this.dist(u, t); if (d > R) continue; let s = d;
      const p = this.prot(t); if (p && p.mesa !== mine) { if (k !== 'art') continue; s += 30; }
      if (k === 'inf') { if (Math.abs(t.y - u.y) > 2.4 || (t.br && t.br !== u.br)) continue; }
      if (k === 'art') { if (d < MINR) s += 40; if (t.k === 'air') s -= 14; if (t.k === 'rid') s -= 1; }
      if ((k === 'rid' || k === 'turret') && !this.clearShot(u, t)) continue;
      if (t.k === 'ski') s += 14; if (!t.armed) s += 10; if (t.id === u.tgt) s -= 2.5;
      if (s < bs) { bs = s; best = t; }
    }
    if (k !== 'turret' && u.cmd.t !== 'hold') for (const b of this.blds) {
      if (b.team === tm || !b.known[tm]) continue; const p = this.prot(b); let d = this.dist(u, b);
      if (p && p.mesa !== mine) { if (k !== 'art') continue; d = this.shellDist(u, p); }
      if (d > R) continue; if (k === 'inf' && Math.abs(b.y - u.y) > 2.4) continue; if (k === 'rid' && !b.on && b.k !== 'bridge' && !this.clearShot(u, b)) continue;
      if (k === 'art' && d < MINR) continue;
      const s = d + 18 - (b.k === 'turret' ? 9 : 0); if (s < bs) { bs = s; best = b; }
    }
    return best;
  }
  hurt(t, amt, src, how) {
    if (t.dead || amt <= 0) return; t.hp -= amt; t.hit = this.t; if (src) t.by = src.id;
    if (t.hp > 0) return;
    if (t.mesa !== undefined) { this.raze(t); return; }
    if (t.k === 'rid' && how === 'plasma' && !t.burn) { t.burn = 2.6; t.hp = 1; t.bd = this.rnd() * 6.28; t.cmd = { t: 'idle', x: t.x, z: t.z }; this.emit('burn', { x: t.x, y: t.y, z: t.z, id: t.id }); this.count(t, src); return; } // [outline] a direct hit sends the insect scuttling, burning, through the ranks
    if (!t.burn) this.count(t, src); t.dead = true; this.emit('die', { x: t.x, y: t.y, z: t.z, k: t.k, team: t.team, how, dir: t.dir });
    if (t.carry) this.addOre(t.x, t.z, t.carry);
  }
  count(t, src) { if (t.team < 2 && t.k !== 'ski') { this.teams[t.team].lost++; this.teams[1 - t.team].kills++; } }
  raze(b) {
    b.dead = true; this.emit('raze', { x: b.x, y: b.y, z: b.z, k: b.k, team: b.team, id: b.id });
    if (b.k === 'bridge') { for (const u of this.units) if (u.br === b.id && !u.dead) this.fall(u); for (const o of this.blds) if (o.on === b.id && !o.dead) this.raze(o); }
    if (b.k === 'cp') for (const t of [b.team]) if (b.q.length) this.teams[t].ore += 0;
    this.dirty = true;
  }
  stormF(u, t, f) { return this.inStorm(u.x, u.z) || this.inStorm(t.x, t.z) ? f : 1; }
  fire(u, t) {
    const T = TABLE[u.k || 'tur'], isB = t.mesa !== undefined, p = this.prot(t), a = isB ? BARM : TABLE[t.k === 'wild' ? 'rid' : t.k].a;
    u.face = Math.atan2(t.z - u.z, t.x - u.x);
    if (u.k === 'inf') { this.emit('arc', { x: u.x, y: u.y, z: u.z, tx: t.x, ty: t.y, tz: t.z }); this.hurt(t, dmgOf(T.w, a), u, 'arc'); return; }
    if (u.k === 'rid') { // [outline] height helps shooting down and hurts shooting up; storms hit riders hardest
      const f = clamp(1 + (u.y - t.y) * HILL, 0.08, 2) * this.stormF(u, t, 0.35);
      this.shots.push({ k: 'h', x: u.x, y: u.y + 1.6, z: u.z, tx: t.x, ty: t.y + 1, tz: t.z, v: 55, team: u.team, tid: t.id, d: dmgOf(T.w, a) * f, src: u.id }); this.emit('twang', { x: u.x, y: u.y, z: u.z }); return;
    }
    if (u.k === 'art') {
      let tx = t.x, tz = t.z, ty = t.y + (t.k === 'air' ? 0 : 0.4); const dome = p && p.mesa !== (u.y > MESA_H - 0.6 ? this.topAt(u.x, u.z) : -1);
      if (dome) { const m = this.map.mesas[p.mesa], an = Math.atan2(u.z - m.z, u.x - m.x) + (this.rnd() - 0.5) * 0.5; tx = m.x + Math.cos(an) * m.r * 0.93; tz = m.z + Math.sin(an) * m.r * 0.93; ty = MESA_H + 3; }
      else if (t.k === 'bridge') { const l = this.map.links[t.link]; tx = l.x; tz = l.z; }
      else if (!isB && t.k !== 'air') { const tt = hyp(tx - u.x, tz - u.z) / 26; tx += (t.vx || 0) * tt * 0.75 + (this.rnd() - 0.5) * 1.2; tz += (t.vz || 0) * tt * 0.75 + (this.rnd() - 0.5) * 1.2; }
      this.shots.push({ k: 'p', x: u.x, y: u.y + 1.7, z: u.z, x0: u.x, y0: u.y + 1.7, z0: u.z, tx, ty, tz, v: 26, team: u.team, tid: t.k === 'air' || isB ? t.id : 0, w: T.w * 1, sf: this.stormF(u, t, 0.7), dome: dome ? p.id : 0, src: u.id, arc: dome || t.k === 'air' ? 0 : 1 });
      this.emit('plasma', { x: u.x, y: u.y + 1.7, z: u.z }); return;
    }
    // turret: [outline] weapon strength 8 at full power, weaker if the city is short of Energy
    this.emit('bolt', { x: u.x, y: u.y + 3.6, z: u.z, tx: t.x, ty: t.y + 1, tz: t.z, p: u.pw }); this.hurt(t, dmgOf(T.w * Math.max(0.25, u.pw), a) * this.stormF(u, t, 0.7), u, 'bolt');
  }
  stepShots(dt) {
    for (const s of this.shots) {
      const t = s.tid && this.get(s.tid); if (t && s.k === 'h') { s.tx = t.x; s.ty = t.y + 1; s.tz = t.z; } else if (t && t.k === 'air') { s.tx = t.x; s.ty = t.y; s.tz = t.z; }
      const dx = s.tx - s.x, dy = s.ty - s.y, dz = s.tz - s.z, d = hyp(dx, dy, dz), m = s.v * dt;
      if (d > m) { s.x += dx / d * m; s.y += dy / d * m; s.z += dz / d * m; continue; }
      s.dead = true;
      if (s.k === 'h') { if (t) this.hurt(t, s.d, this.get(s.src), 'harpoon'); this.emit('spark', { x: s.tx, y: s.ty, z: s.tz }); continue; }
      this.emit('blast', { x: s.tx, y: s.ty, z: s.tz, dome: s.dome });
      const src = this.get(s.src);
      if (s.dome) { const b = this.get(s.dome); if (b && b.sh > 0) { b.sh -= dmgOf(s.w, 0) * s.sf; b.hit = this.t; this.emit('dome', { id: b.id, x: s.tx, y: s.ty, z: s.tz }); if (b.sh <= 0) { b.sh = 0; b.down = 35; this.bub[b.mesa] = undefined; this.emit('domedown', { id: b.id, x: b.x, y: b.y, z: b.z, team: b.team }); } } continue; }
      if (t) { this.hurt(t, dmgOf(s.w, t.mesa !== undefined ? BARM : TABLE[t.k].a) * s.sf, src, 'plasma'); if (t.k === 'air') continue; }
      for (const u of this.units) {
        if (u.team === s.team || u.dead || u.k === 'air' || u.id === s.tid) continue; const q = hyp(u.x - s.tx, u.z - s.tz); if (q > BLAST || Math.abs(u.y - s.ty) > 2.6) continue; const p = this.prot(u); if (p) continue;
        this.hurt(u, dmgOf(s.w, TABLE[u.k === 'wild' ? 'rid' : u.k].a) * (q < 0.9 ? 1 : 1 - 0.65 * (q - 0.9) / (BLAST - 0.9)) * s.sf, src, 'plasma');
      }
    }
    this.shots = this.shots.filter(s => !s.dead);
    for (const g of this.gas) {
      if (g.fall > 0) { g.fall -= dt; if (g.fall <= 0) { const b = this.prot({ x: g.x, z: g.z, y: g.y, team: 1 - g.team, k: 'g' }); if (b) { g.life = 0; this.emit('dome', { id: b.id, x: g.x, y: MESA_H + 6, z: g.z, gas: 1 }); } else this.emit('gas', { x: g.x, y: g.y, z: g.z }); } continue; }
      g.life -= dt; const w = TABLE.air.w;
      for (const u of this.units) { if (u.dead || u.k === 'air' || u.k === 'ski' || hyp(u.x - g.x, u.z - g.z) > GASR || Math.abs(u.y - g.y) > 3) continue; const p = this.prot(u); if (p && p.mesa === this.topAt(g.x, g.z) && g.y < MESA_H - 1) continue; this.hurt(u, dmgOf(w, TABLE[u.k === 'wild' ? 'rid' : u.k].a) * GASK * dt, null, 'gas'); }
      for (const b of this.blds) { if (b.dead) continue; const d = this.dist({ x: g.x, y: g.y - 1, z: g.z }, b); if (d < GASR - 1.5 && Math.abs(b.y - g.y) < 3 && !(this.prot(b) && b.team !== g.team)) this.hurt(b, dmgOf(w, BARM) * GASK * 0.9 * dt, null, 'gas'); }
    }
    this.gas = this.gas.filter(g => g.life > 0);
  }

  /* ---------- one unit, one step ---------- */
  stepGround(u, dt) {
    u.vx = u.vz = 0; u.face = undefined; u.cd -= dt; if (u.conf > 0) u.conf -= dt;
    if (u.br && !this.get(u.br)) { this.fall(u); if (u.dead) return; }
    if (u.burn) {
      u.burn -= dt; if (u.burn <= 0) { this.hurt(u, 99, null, 'burnt'); return; }
      if (this.rnd() < 0.1) u.bd += (this.rnd() - 0.5) * 2.4; const s = this.speed(u) * 1.25; u.vx = Math.cos(u.bd) * s; u.vz = Math.sin(u.bd) * s; u.face = u.bd;
      for (const o of this.units) if (o !== u && !o.dead && o.k !== 'air' && o.k !== 'ski' && o.team === u.team && hyp(o.x - u.x, o.z - u.z) < 3) o.conf = Math.max(o.conf, 0.7);
      this.moveBy(u, dt); return;
    }
    // everyone runs from acid
    let gx = 0, gz = 0, ing = false; for (const g of this.gas) if (g.fall <= 0 && Math.abs(g.y - u.y) < 3) { const dx = u.x - g.x, dz = u.z - g.z, d = hyp(dx, dz); if (d < GASR + 0.4) { gx += dx / (d + 0.01) + 0.01; gz += dz / (d + 0.01); ing = true; } }
    if (ing && !u.br) { const d = hyp(gx, gz) || 1, s = this.speed(u); u.dep = 0; u.path = null; for (const a of [0, 0.7, -0.7, 1.4, -1.4]) { const ax = (gx * Math.cos(a) - gz * Math.sin(a)) / d, az = (gx * Math.sin(a) + gz * Math.cos(a)) / d; if (this.canStand(u, u.x + ax * 1.5, u.z + az * 1.5)) { u.vx = ax * s; u.vz = az * s; break; } } u.face = Math.atan2(u.vz, u.vx); this.moveBy(u, dt); return; }
    const c = u.cmd;
    if (u.k === 'wild') { if (!c.w || this.t > c.w) { c.w = this.t + 6 + this.rnd() * 14; const k = this.nearFree(clamp(c.x + (this.rnd() - 0.5) * 36, -90, 90), clamp(c.z + (this.rnd() - 0.5) * 36, -90, 90), 2, -1, -1); c.gx = cx(k); c.gz = cz(k); } this.go(u, c.gx, c.gz, dt, 1); u.vx *= 0.35; u.vz *= 0.35; if (this.t - u.hit < 4 && u.hit) { u.vx *= 3; u.vz *= 3; } this.moveBy(u, dt); return; }
    const hold = c.t === 'hold';
    switch (c.t) {
      case 'rout': { // [outline] units drop their weapons and flee to the nearest friendly base
        let best = null, bd = 1e9; for (const b of this.blds) if (b.team === u.team && b.k === 'cp' && b.prog >= 1) { const d = hyp(b.x - u.x, b.z - u.z); if (d < bd) { bd = d; best = b; } }
        if (!best) { u.cmd = { t: 'idle', x: u.x, z: u.z }; break; }
        if (bd < 4.6) { u.dead = true; u.gone = true; this.teams[u.team].reserve++; this.emit('home', { team: u.team, x: u.x, y: u.y, z: u.z }); return; } this.go(u, best.x, best.z, dt, 3); break;
      }
      case 'move': if (this.go(u, c.x, c.z, dt)) u.cmd = { t: 'idle', x: u.x, z: u.z }; u.dep = 0; if (u.k === 'rid') this.snipe(u); break;
      case 'build': {
        const b = this.get(c.id); if (!b || b.prog >= 1) { this.nextJob(u); break; }
        let px = b.x, pz = b.z, near = BSPEC[b.k].rad + 1.5; if (b.k === 'bridge') { const l = this.map.links[b.link]; const e0 = hyp(u.x - l.x0, u.z - l.z0), e1 = hyp(u.x - l.x1, u.z - l.z1); if (c.e === undefined) c.e = this.reachEnd(u, l); px = c.e ? l.x1 : l.x0; pz = c.e ? l.z1 : l.z0; near = 2.6; } else if (b.on) near = 2.6;
        if (hyp(px - u.x, pz - u.z) > near) this.go(u, px, pz, dt, near * 0.9); else { u.path = null; u.face = Math.atan2(b.z - u.z, b.x - u.x); u.work = this.t; b.prog = Math.min(1, b.prog + dt / BSPEC[b.k].time); b.hp = Math.min(b.max, b.hp + b.max * 0.9 * dt / BSPEC[b.k].time); if (this.rnd() < dt * 7) this.emit('weld', { x: b.k === 'bridge' ? px : (u.x + b.x) / 2, y: u.y + 0.6 + this.rnd(), z: b.k === 'bridge' ? pz : (u.z + b.z) / 2 }); if (b.prog >= 1) { b.known[u.team] = true; this.dirty = true; this.emit('built', { team: b.team, k: b.k, x: b.x, y: b.y, z: b.z }); } }
        break;
      }
      case 'gather': { // [outline] infantry can break down ore with their lances, but are slow while carrying it
        const o = this.ore.find(o => o.id === c.id && o.n > 0);
        if (u.carry) { let best = null, bd = 1e9; for (const b of this.blds) if (b.team === u.team && b.k === 'cp' && b.prog >= 1) { const d = hyp(b.x - u.x, b.z - u.z); if (d < bd) { bd = d; best = b; } } if (!best) break; if (bd < 4.6) { this.teams[u.team].ore += u.carry; this.teams[u.team].mined += u.carry; this.emit('ore', { team: u.team, x: u.x, y: u.y, z: u.z }); u.carry = 0; u.path = null; if (!o) u.cmd = { t: 'idle', x: u.x, z: u.z }; } else this.go(u, best.x, best.z, dt, 4); break; }
        if (!o) { u.cmd = { t: 'idle', x: u.x, z: u.z }; break; }
        if (hyp(o.x - u.x, o.z - u.z) > 2.6) { this.go(u, o.x, o.z, dt, 2.2); c.p = 0; } else { u.path = null; u.face = Math.atan2(o.z - u.z, o.x - u.x); u.work = this.t; c.p = (c.p || 0) + dt; if (this.rnd() < dt * 6) this.emit('weld', { x: (u.x + o.x) / 2, y: u.y + 0.5, z: (u.z + o.z) / 2 }); if (c.p > 4) { c.p = 0; const n = Math.min(14, o.n); o.n -= n; u.carry = n; } }
        break;
      }
      case 'attack': {
        const t = this.get(c.id); if (!t || (t.team !== undefined && t.mesa === undefined && t.vs[u.team] < 1)) { this.nextJob(u); break; }
        const p = this.prot(t), m = p && p.mesa !== (u.y > MESA_H - 0.6 ? this.topAt(u.x, u.z) : -1) ? p : null;
        if (m && u.k !== 'art') { const o = this.think(u, 13); if (o) { this.engage(u, o, dt); break; } if (this.shellDist(u, m) > 25) this.go(u, t.x, t.z, dt, 2); else u.path = null; break; } // wait for the guns to break the bubble
        if (u.k === 'inf' && t.k === 'air') { u.cmd = { t: 'idle', x: u.x, z: u.z }; break; }
        this.engage(u, t, dt); break;
      }
      case 'amove': { const t = this.think(u, u.k === 'inf' ? 15 : TABLE[u.k].r * RS); if (t) { this.engage(u, t, dt); break; } u.dep = Math.max(0, u.dep - dt * 2); if (u.dep > 0) break; if (this.go(u, c.x, c.z, dt)) u.cmd = { t: 'idle', x: u.x, z: u.z }; break; }
      default: { // idle or hold
        let R = u.k === 'inf' ? (hold ? TABLE.inf.r * RS + 0.6 : 14) : TABLE[u.k].r * RS; let t = this.think(u, R);
        if (!t && !hold && u.k === 'inf' && this.t - u.hit < 3 && u.by) { const o = this.get(u.by); if (o && o.mesa === undefined && o.k !== 'air' && !o.br && hyp(o.x - u.x, o.z - u.z) < 26) t = o; }
        if (t) { this.engage(u, t, dt, hold); break; }
        if (!hold && hyp(c.x - u.x, c.z - u.z) > 3 && this.t - u.hit > 4) { if (u.dep > 0) u.dep = Math.max(0, u.dep - dt * 2); else this.go(u, c.x, c.z, dt, 1.5); } else u.path = null;
      }
    }
    this.moveBy(u, dt);
  }
  reachEnd(u, l) { // which end of a bridge site this man can walk to more easily
    const cost = (x, z) => { const p = this.findPath(u.x, u.z, x, z, u.team); let d = 0, a = u.x, b = u.z; for (const w of p) { d += hyp(w.x - a, w.z - b); a = w.x; b = w.z; } return d + hyp(a - x, b - z) * 20; };
    return cost(l.x1, l.z1) < cost(l.x0, l.z0) ? 1 : 0;
  }
  nextJob(u) { // finished: carry on with the nearest unfinished site, else stand here
    let best = null, bd = 40; if (u.k === 'inf' && u.cmd.t === 'build') for (const b of this.blds) if (b.team === u.team && b.prog < 1 && !b.dead) { const d = hyp(b.x - u.x, b.z - u.z); if (d < bd) { bd = d; best = b; } }
    const back = u.cmd.back; u.path = null; u.cmd = best ? { t: 'build', id: best.id, back } : back && this.ore.some(o => o.id === back) ? { t: 'gather', id: back } : { t: 'idle', x: u.x, z: u.z }; // a miner called away to build goes back to his seam
  }
  think(u, R) { // pick a target a few times a second, not every step
    if (!u.armed) return null; if (((this.tick + u.id) % 8) === 0 || (u.tgt && !this.get(u.tgt))) { const t = this.acquire(u, R + (u.tgt ? 1.5 : 0)); u.tgt = t ? t.id : 0; }
    return u.tgt ? this.get(u.tgt) : null;
  }
  snipe(u) { const t = this.think(u, TABLE.rid.r * RS); if (t && u.cd <= 0 && u.conf <= 0) { u.cd = SPEC.rid.rof; this.fire(u, t); } }
  engage(u, t, dt, hold) {
    const R = TABLE[u.k].r * RS, p = this.prot(t), dome = p && p.mesa !== (u.y > MESA_H - 0.6 ? this.topAt(u.x, u.z) : -1), d = dome ? this.shellDist(u, p) : this.dist(u, t);
    if (u.k === 'inf') {
      if (d > R) { if (!hold) { if (t.br && !u.br) { const b = this.get(t.br); if (b) { const l = this.map.links[b.link], e = hyp(u.x - l.x0, u.z - l.z0) < hyp(u.x - l.x1, u.z - l.z1) ? [l.x0, l.z0] : [l.x1, l.z1]; this.go(u, e[0], e[1], dt, 1); } } else this.go(u, t.x, t.z, dt, 0.6); } } else { u.path = u.br ? u.path : null; u.face = Math.atan2(t.z - u.z, t.x - u.x); if (u.cd <= 0 && u.conf <= 0) { u.cd = SPEC.inf.rof; this.fire(u, t); } } return;
    }
    if (u.k === 'art') {
      if (d > R) { if (hold) return; u.dep = Math.max(0, u.dep - dt * 2); if (u.dep <= 0) this.go(u, t.x, t.z, dt, 2); return; }
      if (d < MINR && t.mesa === undefined) { // [outline] useless at point-blank: pack up and back off, or be cut down
        if (hold) return; u.dep = Math.max(0, u.dep - dt * 1.2); if (u.dep > 0) return; const a = Math.atan2(u.z - t.z, u.x - t.x), s = this.speed(u); for (const q of [0, 0.6, -0.6, 1.2, -1.2]) if (this.canStand(u, u.x + Math.cos(a + q) * 2, u.z + Math.sin(a + q) * 2)) { u.vx = Math.cos(a + q) * s; u.vz = Math.sin(a + q) * s; u.face = a + q; break; } u.path = null; return;
      }
      if (this.pressed(u)) { u.path = null; return; }
      u.path = null; u.face = Math.atan2(t.z - u.z, t.x - u.x); if (u.dep < DEPLOY) { u.dep += dt; if (u.dep >= DEPLOY) u.cd = Math.max(u.cd, 0.1); return; }
      if (u.cd <= 0 && u.conf <= 0) { u.cd = SPEC.art.rof * (0.94 + this.rnd() * 0.12); this.fire(u, t); } return;
    }
    // riders: [outline] the insects go equally fast in all directions, so they back away while firing
    if (u.cd <= 0 && u.conf <= 0 && d <= R && (t.mesa !== undefined || this.clearShot(u, t))) { u.cd = SPEC.rid.rof * (0.94 + this.rnd() * 0.12); this.fire(u, t); }
    if (hold) return; let ax = 0, az = 0, close = 99;
    for (const o of this.units) if (o.team !== u.team && o.k === 'inf' && !o.dead && o.armed && Math.abs(o.y - u.y) < 3 && o.vs[u.team] === 2) { const q = hyp(o.x - u.x, o.z - u.z); if (q < 10.5) { ax += (u.x - o.x) / (q * q + 0.1); az += (u.z - o.z) / (q * q + 0.1); close = Math.min(close, q); } }
    if (close < 10.5 && !u.br) {
      const b = Math.atan2(az, ax), s = this.speed(u); let ok = false;
      for (const q of [0, 0.5, -0.5, 1, -1, 1.5, -1.5]) { const c = Math.cos(b + q), e = Math.sin(b + q); if (this.lineOk(u.x, u.z, u.x + c * 5, u.z + e * 5, u.team) && Math.abs(u.x + c * 5) < 97 && Math.abs(u.z + e * 5) < 97 && !this.manned(u, c, e)) { u.vx = c * s; u.vz = e * s; ok = true; break; } }
      u.path = null; u.face = Math.atan2(t.z - u.z, t.x - u.x); u.back = ok ? 1 : 0; if (ok || close < 4) return;
    }
    u.back = 0;
    if (d > R * 0.96 && u.y > t.y + 3) { const q = hyp(t.x - u.x, t.z - u.z) || 1, ex = (t.x - u.x) / q, ez = (t.z - u.z) / q; if (d < R + 14) { if (this.canStand(u, u.x + ex * 1.6, u.z + ez * 1.6)) { const s = this.speed(u); u.vx = ex * s; u.vz = ez * s; } u.path = null; u.face = Math.atan2(ez, ex); if (d < R + 6 || u.vx) return; } }
    if (t.k === 'art' && d < 11 && Math.abs(u.y - t.y) < 3) { if (d > 2.6) this.go(u, t.x, t.z, dt, 2.2); else u.path = null; return; } // near enough to get in under the guns: press the ambush home
    if (d > R * 0.96 || (t.mesa === undefined && !this.clearShot(u, t))) this.go(u, t.x, t.z, dt, 2); else { u.path = null; u.face = Math.atan2(t.z - u.z, t.x - u.x); }
  }
  manned(u, c, e) { for (const o of this.units) if (o.team === 1 - u.team && o.k === 'inf' && !o.dead && Math.abs(o.y - u.y) < 3) { const dx = o.x - u.x, dz = o.z - u.z, f = dx * c + dz * e; if (f > 0 && f < 8 && Math.abs(dx * e - dz * c) < 2.1) return true; } return false; }
  pressed(u) { // an enemy at point-blank range silences the gun: that is what makes an ambush work
    if ((this.tick + u.id) % 4 === 0) { u.prs = false; for (const o of this.units) if (o.team === 1 - u.team && !o.dead && !o.burn && o.armed && (o.k === 'inf' || o.k === 'rid') && Math.abs(o.y - u.y) < 3 && hyp(o.x - u.x, o.z - u.z) < MINR * 0.8) { u.prs = true; break; } }
    return u.prs;
  }
  moveBy(u, dt) {
    let vx = u.vx, vz = u.vz; u.mv = hyp(vx, vz);
    if (u.conf > 0 && !u.burn) { vx *= 0.3; vz *= 0.3; }
    if (!u.br) { // shoulder room
      const r = SPEC[u.k].rad, want = u.loose && (u.cmd.t === 'move' || u.cmd.t === 'amove') ? 0.7 : 0.15; let px = 0, pz = 0;
      for (const o of this.units) { if (o === u || o.dead || o.k === 'air' || o.k === 'ski' || o.br) continue; const dx = u.x - o.x, dz = u.z - o.z, m = r + SPEC[o.k].rad + (o.team === u.team ? want : 0); if (dx > m || dx < -m || dz > m || dz < -m) continue; const d = hyp(dx, dz); if (d < m && Math.abs(o.y - u.y) < 2) { const f = (m - d) / m * (d < m - want ? 3.4 : 1.6), n = d || 1; px += (dx || (u.id % 2 - 0.5) * 0.1) / n * f; pz += (dz || (u.id % 3 - 1) * 0.1) / n * f; } }
      const dug = u.dep > 0.2 || (u.work && this.t - u.work < 0.2) ? 0.35 : 1; vx += px * dug * 1.6; vz += pz * dug * 1.6;
      if (u.y > MESA_H - 1.2) for (const b of this.blds) { if (b.mesa < 0) continue; const dx = u.x - b.x, dz = u.z - b.z, m = BSPEC[b.k].rad + r * 0.8, d = hyp(dx, dz); if (d < m && d > 0.01) { const f = (m - d) * 7; vx += (dx - dz * 0.5) / d * f; vz += (dz + dx * 0.5) / d * f; } }
    }
    if (u.k === 'rid' && !u.br) for (const o of this.units) if (o.team === 1 - u.team && o.k === 'inf' && !o.dead) { const dx = o.x - u.x, dz = o.z - u.z, d = hyp(dx, dz); if (d < 1.9 && d > 0.01) { const f = (vx * dx + vz * dz) / d; if (f > 0) { vx -= dx / d * f; vz -= dz / d * f; } } } // a line of men stops an insect
    const nx = clamp(u.x + vx * dt, -98, 98), nz = clamp(u.z + vz * dt, -98, 98);
    if (u.br) { u.x = nx; u.z = nz; const b = this.get(u.br); u.y = b ? b.y + 0.1 : u.y; } else {
      if (this.canStand(u, nx, nz)) { u.x = nx; u.z = nz; } else if (this.canStand(u, nx, u.z)) u.x = nx; else if (this.canStand(u, u.x, nz)) u.z = nz;
      const y = this.map.height(u.x, u.z); u.y += (y - u.y) * Math.min(1, dt * 12);
      if (u.mv > 0.5 && u.path) { u.sx = u.sx === undefined ? u.x : u.sx; u.sz = u.sz === undefined ? u.z : u.sz; if ((this.tick + u.id) % 40 === 0) { if (hyp(u.x - u.sx, u.z - u.sz) < 0.7) { u.stale = true; u.pt = -9; u.stuck = (u.stuck || 0) + 1; if (u.stuck > 3) { const k = this.nearFree(u.x + (this.rnd() - 0.5) * 3, u.z + (this.rnd() - 0.5) * 3, u.team, this.topAt(u.x, u.z)); u.x += (cx(k) - u.x) * 0.5; u.z += (cz(k) - u.z) * 0.5; u.stuck = 0; } } else u.stuck = 0; u.sx = u.x; u.sz = u.z; } }
    }
    if (u.face !== undefined) { let d = u.face - u.dir; d = Math.atan2(Math.sin(d), Math.cos(d)); u.dir += clamp(d, -dt * 7, dt * 7); }
  }

  /* ---------- airships ---------- */
  jet() { return (7 + Math.sin(this.t * 2 * Math.PI / 260)) * SS; } // [outline] 6-8, drifting with the seasons
  planAir(u, x, z) { // go low all the way, or ride a jet stream part of the way if that is quicker
    const v = TABLE.air.m * SS, j = this.jet(); let best = hyp(x - u.x, z - u.z) / v, legs = [{ k: 'low', x, z }];
    this.map.streams.forEach((s, i) => {
      const a0 = Math.atan2(u.z, u.x), a1 = Math.atan2(z, x); let da = (a1 - a0) * s.dir; da = ((da % 6.2832) + 6.2832) % 6.2832; if (da > 5.9 || da < 0.4) return;
      const cut = Math.min(da * 0.25, 9 / s.r), end = a1 - s.dir * cut, len = (da - cut) * s.r, ex = Math.cos(end) * s.r, ez = Math.sin(end) * s.r, bx = Math.cos(a0) * s.r, bz = Math.sin(a0) * s.r;
      const tt = hyp(bx - u.x, bz - u.z) / v + 4 + len / j + 4 + hyp(x - ex, z - ez) / v; if (tt < best) { best = tt; legs = [{ k: 'low', x: bx, z: bz }, { k: 'up' }, { k: 'ride', s: i, end, left: len }, { k: 'down' }, { k: 'low', x, z }]; }
    });
    return legs;
  }
  streamNear(x, z) { let b = null, bd = 99; this.map.streams.forEach((s, i) => { const d = Math.abs(hyp(x, z) - s.r); if (d < bd) { bd = d; b = i; } }); return b === null ? null : { i: b, d: bd }; }
  stepAir(u, dt) {
    u.cd -= dt; const c = u.cmd, v = TABLE.air.m * SS; u.vx = u.vz = 0; let goal = null, hunting = false;
    if (c.t === 'attack') { const t = this.get(c.id); if (!t || (t.mesa === undefined && t.vs[u.team] < 1)) u.cmd = { t: 'idle', x: u.x, z: u.z }; else goal = [t.x, t.z]; }
    else if (c.t === 'move' || c.t === 'amove') goal = [c.x, c.z];
    else if (c.t === 'rout') { let bd = 1e9; for (const b of this.blds) if (b.team === u.team && b.k === 'cp') { const d = hyp(b.x - u.x, b.z - u.z); if (d < bd) { bd = d; goal = [b.x, b.z]; } } if (bd < 6) u.cmd = { t: 'idle', x: u.x, z: u.z }; }
    if ((c.t === 'amove' || c.t === 'idle') && u.alt === 'low' && !(u.legs && u.legs.length > 1)) { const pick = this.airPrey(u, c.t === 'amove' ? 24 : 9); if (pick) { hunting = true; goal = [pick.x + (pick.vx || 0) * 1.4, pick.z + (pick.vz || 0) * 1.4]; } }
    if (c.t === 'cruise') { // manual climb: find the stream, rise into it, and ride until told otherwise
      const s = this.map.streams[c.s], a = Math.atan2(u.z, u.x);
      if (u.alt === 'low' && Math.abs(hyp(u.x, u.z) - s.r) > 5) this.airTo(u, Math.cos(a) * s.r, Math.sin(a) * s.r, v, dt); else if (u.y < HIGH - 0.2) { u.alt = 'mid'; u.y = Math.min(HIGH, u.y + dt * 2.1); } else { u.alt = 'high'; this.ride(u, s, dt); }
    } else if (goal) {
      const far = !u.legs || hyp(u.gx - goal[0], u.gz - goal[1]) > 6; if (far && u.alt === 'low') { u.legs = this.planAir(u, goal[0], goal[1]); u.gx = goal[0]; u.gz = goal[1]; } else if (far) { u.legs = [{ k: 'down' }, { k: 'low', x: goal[0], z: goal[1] }]; u.gx = goal[0]; u.gz = goal[1]; }
      const L = u.legs[0]; if (!L) { u.legs = null; if (hunting) { /* over the prey: hover and bomb */ } else if (c.t === 'move' || c.t === 'amove') u.cmd = { t: 'idle', x: u.x, z: u.z }; } else if (L.k === 'low') {
        if (u.y > LOW + 0.1) { u.y = Math.max(LOW, u.y - dt * 2.1); u.alt = u.y > LOW + 0.2 ? 'mid' : 'low'; } else { u.alt = 'low'; if (u.legs.length === 1) { L.x = goal[0]; L.z = goal[1]; u.gx = L.x; u.gz = L.z; } if (this.airTo(u, L.x, L.z, v, dt)) u.legs.shift(); }
      } else if (L.k === 'up') { u.alt = 'mid'; u.y += dt * 2.1; if (u.y >= HIGH) { u.y = HIGH; u.alt = 'high'; u.legs.shift(); } }
      else if (L.k === 'ride') { const m = this.ride(u, this.map.streams[L.s], dt); L.left -= m; if (L.left <= 0) u.legs.shift(); } else { u.alt = 'mid'; u.y -= dt * 2.1; if (u.y <= LOW) { u.y = LOW; u.alt = 'low'; u.legs.shift(); } }
    } else { u.legs = null; if (u.y > LOW) { u.y = Math.max(LOW, u.y - dt * 2.1); u.alt = u.y > LOW + 0.2 ? 'mid' : 'low'; } }
    u.x = clamp(u.x + u.vx * dt, -98, 98); u.z = clamp(u.z + u.vz * dt, -98, 98); u.mv = hyp(u.vx, u.vz);
    for (const o of this.units) if (o !== u && o.k === 'air' && !o.dead) { const dx = u.x - o.x, dz = u.z - o.z, d = hyp(dx, dz); if (d < 7 && d > 0.01) { u.x += dx / d * dt * 1.2; u.z += dz / d * dt * 1.2; } }
    if (u.face !== undefined) { let d = u.face - u.dir; d = Math.atan2(Math.sin(d), Math.cos(d)); u.dir += clamp(d, -dt * 0.9, dt * 0.9); }
    if (u.alt === 'low' && u.cd <= 0) { // bombs away
      const fall = 1.5; let ok = false; const want = c.t === 'attack' && this.get(c.id);
      if (want && want.mesa !== undefined && !this.prot(want) && hyp(want.x - u.x, want.z - u.z) < (want.k === 'bridge' ? 4 : 2.4)) ok = true;
      else for (const t of this.units) { if (t.team === u.team || t.team === 2 || t.dead || t.k === 'air' || t.k === 'ski' || t.vs[u.team] < 1 || this.prot(t)) continue; if (hyp(t.x + t.vx * fall - u.x, t.z + t.vz * fall - u.z) < 2.6) { ok = true; break; } }
      if (!ok) for (const b of this.blds) if (b.team !== u.team && !b.dead && b.known[u.team] && !this.prot(b) && this.dist({ x: u.x, y: b.y, z: u.z }, b) < 1.4) { ok = true; break; }
      if (ok && !want) for (const t of this.units) if (t.team === u.team && t.k !== 'air' && t.k !== 'ski' && !t.dead && hyp(t.x - u.x, t.z - u.z) < GASR + 0.5) { ok = false; break; }
      if (ok) { u.cd = SPEC.air.rof; const br = this.bridgeUnder(u.x, u.z); this.gas.push({ x: u.x, z: u.z, y: br ? br.y : this.map.height(u.x, u.z), y0: u.y - 2, fall, fall0: fall, life: GASLIFE, team: u.team, seed: this.rnd() }); this.emit('drop', { x: u.x, y: u.y - 2, z: u.z }); }
    }
  }
  airPrey(u, R) { if ((this.tick + u.id) % 10 === 0 || (u.prey && !this.get(u.prey))) { let b = null, bs = 1e9; for (const t of this.units) { if (t.team === u.team || t.team === 2 || t.dead || t.k === 'air' || t.k === 'ski' || t.vs[u.team] < 2 || this.prot(t)) continue; const d = hyp(t.x - u.x, t.z - u.z) - (t.dep > 0 ? 3 : 0) + (t.k === 'rid' ? 4 : 0); if (d < R && d < bs) { bs = d; b = t; } } for (const t of this.blds) { if (t.team === u.team || !t.known[u.team] || this.prot(t)) continue; const d = hyp(t.x - u.x, t.z - u.z) + 8; if (d < R && d < bs) { bs = d; b = t; } } u.prey = b ? b.id : 0; } return u.prey ? this.get(u.prey) : null; }
  bridgeUnder(x, z) { for (const b of this.blds) if (b.k === 'bridge' && !b.dead && this.dist({ x, y: b.y, z }, b) < 1.6) return b; return null; }
  airTo(u, x, z, v, dt) { const dx = x - u.x, dz = z - u.z, d = hyp(dx, dz); if (d < 0.8) return true; const s = Math.min(v, d / dt); u.vx = dx / d * s; u.vz = dz / d * s; if (d > 2) u.face = Math.atan2(dz, dx); return false; }
  ride(u, s, dt) { const a = Math.atan2(u.z, u.x), r = hyp(u.x, u.z), v = this.jet(), t = a + s.dir * Math.PI / 2, pull = clamp((s.r - r) * 0.4, -1.5, 1.5); u.vx = Math.cos(t) * v + Math.cos(a) * pull; u.vz = Math.sin(t) * v + Math.sin(a) * pull; u.face = Math.atan2(u.vz, u.vx); return v * dt; }

  /* ---------- skimmers: [outline] collect ore, drop it at the nearest Command Post ---------- */
  stepSki(u, dt) {
    const v = TABLE.ski.m * SS, cp = this.get(u.home); let best = cp; if (!cp) { let bd = 1e9; best = null; for (const b of this.blds) if (b.team === u.team && b.k === 'cp' && b.prog >= 1) { const d = hyp(b.x - u.x, b.z - u.z); if (d < bd) { bd = d; best = b; } } if (!best) { this.hurt(u, 99); return; } u.home = best.id; }
    let gx, gz, o = this.ore.find(o => o.id === u.oid && o.n > 0);
    if (u.carry) { let b = best; for (const q of this.blds) if (q.team === u.team && q.k === 'cp' && q.prog >= 1 && hyp(q.x - u.x, q.z - u.z) < hyp(b.x - u.x, b.z - u.z) - 6) b = q; gx = b.x; gz = b.z; if (hyp(gx - u.x, gz - u.z) < 2.2) { this.teams[u.team].ore += u.carry; this.teams[u.team].mined += u.carry; u.carry = 0; } }
    else { if (!o) { let bd = 1e9; for (const q of this.ore) { if (q.n <= 0) continue; const d = hyp(q.x - best.x, q.z - best.z) + this.units.reduce((n, s) => n + (s.k === 'ski' && s.team === u.team && s.oid === q.id ? 4 : 0), 0); if (d < bd && d < 75) { bd = d; o = q; } } u.oid = o ? o.id : 0; u.dig = 0; }
      if (o) { gx = o.x + Math.cos(u.id * 2.4) * 1.3; gz = o.z + Math.sin(u.id * 2.4) * 1.3; if (hyp(gx - u.x, gz - u.z) < 0.7) { u.dig = (u.dig || 0) + dt; if (u.dig > 2) { u.dig = 0; const n = Math.min(10, o.n); o.n -= n; u.carry = n; } } } else { const a = this.t * 0.5 + u.id; gx = best.x + Math.cos(a) * 9; gz = best.z + Math.sin(a) * 9; } }
    const dx = gx - u.x, dz = gz - u.z, d = hyp(dx, dz), s = Math.min(v, d * 2.5); if (d > 0.05) { u.vx = dx / d * s; u.vz = dz / d * s; u.dir = Math.atan2(dz, dx); } else u.vx = u.vz = 0;
    u.x += u.vx * dt; u.z += u.vz * dt; u.mv = s; const h = Math.max(this.map.height(u.x, u.z), this.map.height(clamp(u.x + u.vx * 0.7, -99, 99), clamp(u.z + u.vz * 0.7, -99, 99)), -0.5) + (d < 2 && o && !u.carry ? 1.3 : 3.4); u.y += (h - u.y) * Math.min(1, dt * 3);
  }

  /* ---------- buildings ---------- */
  stepBld(b, dt) {
    if (b.prog < 1) return;
    if (b.k === 'cp') {
      if (b.down > 0) { if (this.tick % 20 === 0) b.storm = this.units.some(u => u.team === 1 - b.team && u.armed && u.k !== 'ski' && u.k !== 'air' && this.topAt(u.x, u.z) === b.mesa); if (!b.storm) b.down -= dt * Math.max(0.2, b.pw); /* it cannot close over enemy troops */ if (b.down <= 0) { b.sh = BUBBLE * 0.25; this.bub[b.mesa] = b; this.emit('domeup', { id: b.id, team: b.team, x: b.x, y: b.y, z: b.z }); } } else { const max = BUBBLE * b.pw; if (b.sh < max) b.sh = Math.min(max, b.sh + 7 * b.pw * dt); else if (b.sh > max) b.sh = Math.max(max, 1, b.sh - 25 * dt); }
      // the hive in the caves below: five skimmers, regrown slowly
      b.hive = (b.hive || 0) + dt; const n = this.units.reduce((s, u) => s + (u.k === 'ski' && u.home === b.id && !u.dead ? 1 : 0), 0); if (n < 5 && b.hive > (this.t < 6 ? 0.5 : 14)) { b.hive = 0; const m = this.map.mesas[b.mesa]; this.addUnit(b.team, 'ski', m.x + m.r * 0.9, m.z, { home: b.id }); }
    }
    if (b.k === 'turret') { b.cd -= dt; const R = TABLE.tur.r * RS; if ((this.tick + b.id) % 8 === 0 || (b.tgt && !this.get(b.tgt))) { const p = { k: undefined, team: b.team, x: b.x, z: b.z, y: b.y + 2, mesa: b.mesa, tgt: b.tgt, cmd: b }; const t = this.acquire(p, R); b.tgt = t ? t.id : 0; } const t = b.tgt && this.get(b.tgt); if (t && b.cd <= 0 && b.pw > 0.05) { if (this.dist({ x: b.x, y: b.y + 2, z: b.z }, t) <= R + 1) { b.cd = 1.5; this.fire({ k: undefined, x: b.x, y: b.y, z: b.z, team: b.team, pw: b.pw, id: b.id }, t); } } }
    if (b.q.length) {
      const q = b.q[0], S = SPEC[q.k]; if (!q.on) { const n = this.netOf(b); const en = S.en * (q.re ? 0.5 : 1); if (n && n.e >= Math.min(en, n.cap * 0.9)) { this.drain(n, en); q.on = true; } else { b.wait = true; return; } }
      b.wait = false; q.t += dt / (S.time * (q.re ? 0.4 : 1)); if (q.t >= 1) { b.q.shift(); this.teams[b.team].trained++; let u; if (q.k === 'air') u = this.addUnit(b.team, 'air', b.x, b.z); else { const a = (this.id * 2.4) % 6.28, k = this.nearFree(b.x + Math.cos(a) * 4.4, b.z + Math.sin(a) * 4.4, b.team, b.mesa, b.mesa); u = this.addUnit(b.team, q.k, cx(k), cz(k)); } if (b.rally) u.cmd = { t: 'move', x: b.rally.x + (this.rnd() - 0.5) * 5, z: b.rally.z + (this.rnd() - 0.5) * 5 }; this.emit('trained', { team: b.team, k: q.k, x: u.x, y: u.y, z: u.z, id: u.id }); }
    }
  }

  /* ---------- weather and meteorites ---------- */
  stepWorld(dt) {
    if (!this.weather) { if (this.storm && this.storm.vx) { this.storm.x += this.storm.vx * dt; } return; }
    if (this.storm) { const s = this.storm; s.x += s.vx * dt; s.z += s.vz * dt; s.left -= dt; if (s.left <= 0) { this.storm = null; this.nextStorm = this.t + 130 + this.rnd() * 110; this.emit('stormend', {}); } }
    else if (this.t > this.nextStorm) { const a = this.rnd() * 6.28, off = (this.rnd() - 0.5) * 70, v = 3.4, r = 40; this.storm = { x: Math.cos(a) * 138 - Math.sin(a) * off, z: Math.sin(a) * 138 + Math.cos(a) * off, vx: -Math.cos(a) * v, vz: -Math.sin(a) * v, r, left: 276 / v }; this.emit('storm', { x: this.storm.x, z: this.storm.z }); }
    if (this.t > this.nextMet) { this.nextMet = this.t + 70 + this.rnd() * 80; for (let i = 0; i < 40; i++) { const x = (this.rnd() - 0.5) * 170, z = (this.rnd() - 0.5) * 170, k = cellOf(x, z); if (this.map.B[k] || this.map.H[k] > 2) continue; if (this.ore.some(o => o.n > 0 && hyp(o.x - x, o.z - z) < 9)) continue; this.mets.push({ x, z, t: 7 }); this.emit('meteor', { x, z }); break; } }
    for (const m of this.mets) { m.t -= dt; if (m.t <= 0) { this.addOre(m.x, m.z, 700); this.emit('impact', { x: m.x, y: this.map.height(m.x, m.z), z: m.z }); for (const u of this.units) if (u.k !== 'air' && !u.dead) { const d = hyp(u.x - m.x, u.z - m.z); if (d < 6) this.hurt(u, 30 * (1 - d / 7), null, 'impact'); } } }
    this.mets = this.mets.filter(m => m.t > 0); this.ore = this.ore.filter(o => o.n > 0);
  }

  /* ---------- the clock ---------- */
  step(dt = 0.05) {
    if (this.over >= 0) { this.t += dt; this.tick++; this.stepShots(dt); for (const u of this.units) if (u.k === 'ski') this.stepSki(u, dt); return; }
    this.t += dt; this.tick++; this.budget = 7;
    if (this.tick % 5 === 0) { this.refresh(); this.power(dt * 5); }
    if (this.tick % 10 === 0) this.look(0); if (this.tick % 10 === 5 || this.tick === 1) this.look(1); if (this.tick === 1) this.look(0);
    const us = this.units, n = us.length, off = this.tick % (n || 1);
    for (let i = 0; i < n; i++) { const u = us[(i + off) % n]; if (u.dead) continue; if (u.k === 'air') this.stepAir(u, dt); else if (u.k === 'ski') this.stepSki(u, dt); else this.stepGround(u, dt); }
    for (const b of this.blds) if (!b.dead) this.stepBld(b, dt);
    this.stepShots(dt); this.stepWorld(dt);
    if (us.some(u => u.dead)) { for (const u of us) if (u.dead) this.byId.delete(u.id); this.units = this.units.filter(u => !u.dead); }
    if (this.blds.some(b => b.dead)) { for (const b of this.blds) if (b.dead) this.byId.delete(b.id); this.blds = this.blds.filter(b => !b.dead); this.dirty = true; }
    if (this.dirty) { this.dirty = false; this.refresh(); }
    for (const t of [0, 1]) if (this.ai[t] && this.tick % 20 === t * 10) root.ThirstAI.tick(this, t);
    if (this.map.name === 'skirmish') for (const t of [0, 1]) if (!this.blds.some(b => b.team === t && b.k === 'cp' && b.prog >= 1)) { this.over = 1 - t; this.emit('over', { win: 1 - t }); }
  }

  /* ---------- orders and purchases, shared by the player and the AI ---------- */
  price(t, k) { const S = SPEC[k], re = k !== 'air' && this.teams[t].reserve > 0; return { ore: re ? Math.round(S.cost / 2) : S.cost, en: re ? S.en / 2 : S.en, re }; }
  train(bid, k) {
    const b = this.get(bid); if (!b || b.prog < 1 || b.k !== (k === 'air' ? 'hangar' : 'cp')) return 'No such building'; const T = this.teams[b.team], p = this.price(b.team, k); if (b.q.length >= 8) return 'That queue is full';
    if (T.ore < p.ore) return 'Not enough ore'; if (T.pop + SPEC[k].pop - (p.re ? 1 : 0) > T.cap) return 'Not enough water: build a Hydroponic Farm'; if (T.pop + SPEC[k].pop > 90) return 'Your army is as large as it can be';
    T.ore -= p.ore; if (p.re) T.reserve--; b.q.push({ k, t: 0, re: p.re, paid: p.ore }); this.refresh(); return '';
  }
  untrain(bid) { const b = this.get(bid); if (!b || !b.q.length) return; const q = b.q.pop(); this.teams[b.team].ore += q.paid; if (q.re) this.teams[b.team].reserve++; }
  canPlace(t, k, s) { // s: {mesa,plot} | {link} | {on}
    if (k === 'bridge') { if (s.link === undefined) return false; const l = this.map.links[s.link]; if (this.blds.some(b => b.link === l.i)) return false; if (l.a < 0) return true; const oa = this.owner[l.a], ob = this.owner[l.b]; if (oa === 1 - t || ob === 1 - t) return false; return this.inCity(t, l.a) || this.inCity(t, l.b); }
    if (s.on) { const b = this.get(s.on); return k === 'turret' && b && b.team === t && b.prog >= 1 && this.map.links[b.link].a >= 0 && !this.blds.some(o => o.on === s.on); }
    if (s.mesa === undefined) return false; const p = this.map.mesas[s.mesa].plots[s.plot]; if (!p || this.owner[s.mesa] === 1 - t || this.blds.some(b => b.mesa === s.mesa && b.plot === s.plot)) return false;
    if (k === 'cp') return !!p.c; if (p.c) return false; if (k === 'farm' && !p.edge) return false; return this.inCity(t, s.mesa);
  }
  place(t, k, s, ids) {
    if (!this.canPlace(t, k, s)) return 'It cannot go there'; const T = this.teams[t]; if (T.ore < BSPEC[k].cost) return 'Not enough ore';
    let men = (ids || []).map(i => this.get(i)).filter(u => u && u.k === 'inf' && u.team === t && u.armed); if (!men.length) { let bx, bz; if (s.link !== undefined) { bx = this.map.links[s.link].x; bz = this.map.links[s.link].z; } else if (s.on) { bx = this.get(s.on).x; bz = this.get(s.on).z; } else { const p = this.map.mesas[s.mesa].plots[s.plot]; bx = p.x; bz = p.z; } let bd = 1e9, b = null; for (const u of this.units) if (u.team === t && u.k === 'inf' && u.cmd.t !== 'rout' && !u.dead) { const d = hyp(u.x - bx, u.z - bz) + (u.cmd.t === 'idle' ? 0 : u.cmd.t === 'gather' ? 25 : 60); if (d < bd) { bd = d; b = u; } } if (b) men = [b]; }
    if (!men.length) return 'You need Infantry to build it'; T.ore -= BSPEC[k].cost; let b;
    if (s.link !== undefined) { const l = this.map.links[s.link]; b = this.addBld(t, k, -1, -1, false, l.x, l.z, s.link); } else if (s.on) { const o = this.get(s.on); b = this.addBld(t, k, -1, -1, false, o.x, o.z); b.on = s.on; b.y = o.y + 0.1; } else b = this.addBld(t, k, s.mesa, s.plot, false);
    for (const u of men) { const back = u.cmd.t === 'gather' ? u.cmd.id : u.cmd.back; if (u.carry) { this.addOre(u.x, u.z, u.carry); u.carry = 0; } u.cmd = { t: 'build', id: b.id, back }; u.path = null; } this.refresh(); return '';
  }
  scrap(id) { const b = this.get(id); if (!b) return; this.teams[b.team].ore += Math.round(BSPEC[b.k].cost * (b.prog < 1 ? 1 : 0.4)); this.raze(b); }
  order(ids, c) { // c: {t:'move'|'amove'|'attack'|'gather'|'build'|'hold'|'stop'|'rout', x, z, id, close}
    const us = ids.map(i => this.get(i)).filter(u => u && u.mesa === undefined && u.k !== 'ski' && !u.burn && u.cmd.t !== 'rout'); if (!us.length) return;
    const set = (u, cmd) => { if (u.carry && cmd.t !== 'gather') { this.addOre(u.x + 0.5, u.z, u.carry); u.carry = 0; } u.cmd = cmd; u.path = null; u.tgt = 0; u.legs = null; };
    if (c.t === 'rout') { for (const u of us) if (u.k !== 'air') { set(u, { t: 'rout' }); u.armed = false; u.dep = 0; this.emit('rout', { x: u.x, y: u.y, z: u.z, team: u.team }); } else set(u, { t: 'rout' }); return; }
    if (c.t === 'stop' || c.t === 'hold') { for (const u of us) set(u, { t: c.t === 'stop' ? 'idle' : 'hold', x: u.x, z: u.z }); return; }
    if (c.t === 'attack' || c.t === 'gather' || c.t === 'build') { for (const u of us) if (c.t === 'attack' || u.k === 'inf') set(u, { t: c.t, id: c.id }); return; }
    const air = us.filter(u => u.k === 'air'), gr = us.filter(u => u.k !== 'air'); air.forEach((u, i) => set(u, { t: c.t, x: clamp(c.x + (i % 3) * 8 * (i ? 1 : 0), -97, 97), z: clamp(c.z + (i / 3 | 0) * 8, -97, 97) }));
    if (!gr.length) return; let mx = 0, mz = 0; for (const u of gr) { mx += u.x; mz += u.z; } mx /= gr.length; mz /= gr.length; const a = Math.atan2(c.z - mz, c.x - mx), co = Math.cos(a), si = Math.sin(a);
    const rank = { inf: 0, rid: 1, art: 2 }; const lat = u => -(u.x - mx) * si + (u.z - mz) * co; gr.sort((p, q) => rank[p.k] - rank[q.k] || lat(p) - lat(q));
    const loose = gr[0].loose, gap = loose ? 3.3 : 1.6, cols = Math.max(1, Math.ceil(Math.sqrt(gr.length * 2.2))), y0 = this.map.H[cellOf(c.x, c.z)];
    for (let r = 0; r * cols < gr.length; r++) { const row = gr.slice(r * cols, r * cols + cols).sort((p, q) => lat(p) - lat(q)); row.forEach((u, i) => { const l = (i - (row.length - 1) / 2) * gap, d = -r * gap; let x = c.x + co * d - si * l, z = c.z + si * d + co * l; const k = cellOf(x, z); if (Math.abs(x) > 96 || Math.abs(z) > 96 || this.map.B[k] || Math.abs(this.map.H[k] - y0) > 2) { x = c.x + (this.rnd() - 0.5) * 3; z = c.z + (this.rnd() - 0.5) * 3; } set(u, { t: c.t, x, z }); }); }
  }
  cruise(ids) { for (const i of ids) { const u = this.get(i); if (!u || u.k !== 'air') continue; if (u.cmd.t === 'cruise') { u.cmd = { t: 'idle', x: u.x, z: u.z }; u.legs = null; } else { const s = this.streamNear(u.x, u.z); if (s) { u.cmd = { t: 'cruise', s: s.i }; u.legs = null; } } } }
}

root.Thirst = { Game, TABLE, TABLE0, SPEC, BSPEC, RS, SS, MESA_H, LOW, HIGH, BUBBLE, BLAST, GASR, GASLIFE, HALF, N, CELL, buildMap, cellOf, dmgOf, clamp };
if (typeof module !== 'undefined') module.exports = root.Thirst;
})(typeof globalThis !== 'undefined' ? globalThis : this);
