/* The outline's "combat paradigms" and "ploys", each set up as a small battle that can be watched or run in bulk. */
(function (root) {
'use strict';
const T = root.Thirst || require('./sim.js');
const line = (n, x, z, gap, along) => Array.from({ length: n }, (_, i) => { const w = Math.min(n, 10), r = Math.floor(i / w), c = i % w - (Math.min(w, n - r * w) - 1) / 2; return along === 'x' ? [x + c * gap, z + r * gap] : [x + r * gap, z + c * gap]; });
// a: left force (white suits), b: right force (black suits)
const S = [
  { id: 'inf-art', g: 'Paradigms', name: 'Infantry v Artillery', n: 10, a: 'inf', b: 'art', d: 36, says: 'Infantry take some damage, catch the Artillery and win easily in close combat.', want: r => r.win === 0 && r.a > 0.35 && r.a < 0.95 },
  { id: 'inf-art-close', g: 'Paradigms', name: 'Infantry in close order v Artillery', n: 10, a: 'inf', b: 'art', d: 36, close: true, says: 'Advancing in close formation costs the Infantry more, because of the blast radius.', base: 'inf-art', want: (r, B) => B && r.a < B.a - 0.04 },
  { id: 'inf-rid', g: 'Paradigms', name: 'Infantry v Riders', n: 10, a: 'inf', b: 'rid', d: 34, says: 'Riders back away while firing, whittle the Infantry down and take no damage.', want: r => r.win === 1 && r.b > 0.97 },
  { id: 'art-rid', g: 'Paradigms', name: 'Artillery v Riders', n: 10, a: 'art', b: 'rid', d: 40, says: 'Artillery win, but take about 50% damage.', want: r => r.win === 0 && r.a > 0.35 && r.a < 0.65 },
  { id: 'inf-air', g: 'Paradigms', name: 'Infantry v Airship', n: 6, m: 1, a: 'inf', b: 'air', d: 30, says: 'The Infantry can do nothing.', want: r => r.b === 1 && r.win === 1 },
  { id: 'art-air', g: 'Paradigms', name: 'Artillery v Airship', n: 6, m: 1, a: 'art', b: 'air', d: 40, says: 'Enough Artillery (six cost the same as one Airship) destroy it before it can bomb.', want: r => r.win === 0 && r.a > 0.9 },
  { id: 'rid-air', g: 'Paradigms', name: 'Riders v Airship', n: 6, m: 1, a: 'rid', b: 'air', d: 36, hold: true, says: 'Minimal damage to the Airship, which bombs any Riders who stay in position.', want: r => r.win === 1 && r.b > 0.5 },
  { id: 'storm', g: 'Ploys', name: 'Sandstorm: Artillery v Riders', n: 10, a: 'art', b: 'rid', d: 40, storm: true, says: 'Storms cut the effect of ranged units, Riders especially.', base: 'art-rid', want: (r, B) => B && r.a > B.a + 0.1 },
  { id: 'downhill', g: 'Ploys', name: 'Riders on a mesa v Artillery', n: 10, a: 'art', b: 'rid', mesaB: true, says: 'Shooting downhill gives Riders a bonus that can turn the tables on Artillery.', want: r => r.win === 1 },
  { id: 'ambush', g: 'Ploys', name: 'Riders ambush Artillery', n: 10, a: 'art', b: 'rid', d: 5.5, says: 'Riders who start close enough win, because Artillery cannot fire at point-blank range.', want: r => r.win === 1 },
  { id: 'pass', g: 'Ploys', name: 'Infantry trap Riders in a pass', n: 12, a: 'inf', b: 'rid', pass: true, says: 'Riders who cannot retreat while shooting are slaughtered.', want: r => r.win === 0 },
  { id: 'mesa-air', g: 'Ploys', name: 'Riders on a mesa v Airship', n: 6, m: 1, a: 'rid', b: 'air', mesaA: true, hold: true, says: 'Riders on a mesa do more damage to Airships than Riders on the ground.', base: 'rid-air', want: (r, B) => B && (1 - r.b) > (1 - B.b) * 1.25 }
];
function build(sc, seed, n) {
  const g = new T.Game({ map: 'arena', seed, fullVision: true, weather: false }), N = n || sc.n, M = sc.m || N, cx = -28, cz = 26, d = sc.d || 36, gap = sc.close ? 1.45 : 3.2;
  g.teams[0].cap = g.teams[1].cap = 99; let A, B; const add = (t, k, ps, o) => ps.map(p => g.addUnit(t, k, p[0], p[1], Object.assign({ loose: !sc.close, dir: t ? Math.PI : 0 }, o)).id);
  if (sc.pass) { // two mesas five or six metres apart; riders inside, infantry at both ends
    const h = Math.ceil(N / 2); const col = (n, x, s) => Array.from({ length: n }, (_, i) => [x + s * Math.floor(i / 2) * 1.5, 11.5 + (i % 2 - 0.5) * 1.7]); A = add(0, 'inf', col(h, 52, -1)).concat(add(0, 'inf', col(N - h, 73, 1))); B = add(1, 'rid', line(N, 0, 0, 1).map((p, i) => [57 + i * 11 / (N - 1), 11.5 + (i % 2 - 0.5) * 1.6]));
    g.order(A.slice(0, h), { t: 'amove', x: 62, z: 11.5 }); g.order(A.slice(h), { t: 'amove', x: 63, z: 11.5 }); return g;
  }
  if (sc.mesaA || sc.mesaB) {
    const on = line(sc.mesaB ? N : N, 0, -48, 2.4, 'x'), low = line(sc.mesaB ? N : M, 0, -13, 3.2, 'x');
    if (sc.mesaB) { // Artillery on the march pass below a mesa with Riders along its lip
      const m = g.map.mesas[0]; B = add(1, sc.b, Array.from({ length: N }, (_, i) => { const an = 1.57 + (i - (N - 1) / 2) * 0.2 + (i < N / 2 ? -0.22 : 0.22); return [m.x + Math.cos(an) * (m.r - 2.2), m.z + Math.sin(an) * (m.r - 2.2)]; }));
      A = add(0, sc.a, line(N, -30, -26, 2.6)); g.order(A, { t: 'amove', x: 0, z: -35 }); g.order(B, { t: 'stop' }); }
    else { A = add(0, sc.a, on.map(p => [p[0], p[1] - 3])); B = add(1, sc.b, [[0, -14]]); g.order(A, { t: 'hold' }); g.order(B, { t: 'amove', x: 0, z: -51 }); }
    return g;
  }
  A = add(0, sc.a, line(N, cx - d / 2, cz, gap)); B = add(1, sc.b, line(M, cx + d / 2, cz, 3.2));
  if (sc.storm) g.storm = { x: cx, z: cz, r: 70, vx: 0, vz: 0, left: 999 };
  if (sc.hold) g.order(A, { t: 'hold' }); else if (sc.a === 'art') g.order(A, { t: 'hold' }); else g.order(A, { t: 'amove', x: cx + d / 2, z: cz });
  if (sc.id === 'inf-art' || sc.id === 'inf-art-close') g.order(B, { t: 'stop' }); else g.order(B, { t: 'amove', x: cx - d / 2, z: cz });
  if (sc.id === 'art-rid' || sc.id === 'storm' || sc.id === 'ambush') g.order(A, { t: 'stop' });
  return g;
}
function tally(g, sc, n) {
  const N = n || sc.n, M = sc.m || N, sum = t => g.units.filter(u => u.team === t && !u.burn).reduce((s, u) => s + u.hp / u.max, 0), cnt = t => g.units.filter(u => u.team === t && !u.burn).length;
  const a = sum(0) / N, b = sum(1) / M; return { a, b, na: cnt(0), nb: cnt(1), N, M, t: g.t };
}
function done(g, sc) { const a = g.units.some(u => u.team === 0 && !u.burn), b = g.units.some(u => u.team === 1 && !u.burn); return !a || !b || g.t > 90; }
function run(sc, seed, n) { const g = build(sc, seed, n); while (!done(g, sc)) g.step(); for (let i = 0; i < 40; i++) g.step(); const r = tally(g, sc, n); r.win = r.a > r.b * 3 ? 0 : r.b > r.a * 3 ? 1 : -1; return r; }
function many(sc, k, n) { const R = []; for (let i = 0; i < k; i++) R.push(run(sc, 101 + i * 37, n)); const av = f => R.reduce((s, r) => s + f(r), 0) / k; const w0 = R.filter(r => r.win === 0).length, w1 = R.filter(r => r.win === 1).length; return { a: av(r => r.a), b: av(r => r.b), na: av(r => r.na), nb: av(r => r.nb), t: av(r => r.t), w0, w1, k, N: R[0].N, M: R[0].M, win: w0 > k * 0.7 ? 0 : w1 > k * 0.7 ? 1 : -1 }; }
root.ThirstScenarios = { list: S, build, tally, done, run, many };
if (typeof module !== 'undefined') module.exports = root.ThirstScenarios;
})(typeof globalThis !== 'undefined' ? globalThis : this);
