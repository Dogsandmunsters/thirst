/* The opponent. It uses the same orders, prices and sight as the player; it does not cheat except for
   a small ore allowance on the hardest setting. */
(function (root) {
'use strict';
const T = root.Thirst || require('./sim.js'), hyp = Math.hypot;
const LV = { 1: { wave: 7, grow: 3, gap: 150, think: 3, ore: 0, air: 720, first: 420 }, 2: { wave: 11, grow: 4, gap: 95, think: 1, ore: 0, air: 420, first: 240 }, 3: { wave: 13, grow: 6, gap: 60, think: 1, ore: 1.2, air: 330, first: 130 } };
function tick(g, t) {
  const A = g.ai[t], L = LV[A.lv], me = g.teams[t], foe = 1 - t; if (!A || g.over >= 0) return;
  me.ore += L.ore; A.n = (A.n || 0) + 1; if (A.n % L.think) return;
  const mine = g.units.filter(u => u.team === t && !u.burn), inf = mine.filter(u => u.k === 'inf' && u.armed), army = mine.filter(u => (u.k === 'inf' || u.k === 'art' || u.k === 'rid') && u.armed && u.cmd.t !== 'rout');
  const B = g.blds.filter(b => b.team === t), has = k => B.filter(b => b.k === k).length, sites = B.filter(b => b.prog < 1), cps = B.filter(b => b.k === 'cp' && b.prog >= 1); if (!cps.length) return;
  const home = cps[0], M = g.map;
  const seen = g.units.filter(u => u.team === foe && u.k !== 'ski' && u.vs[t] === 2);
  A.know = A.know || { inf: 1, art: 1, rid: 1, air: 0 }; for (const k in A.know) A.know[k] *= 0.985; for (const u of seen) A.know[u.k] = Math.min(12, (A.know[u.k] || 0) + 0.04);
  /* builders: three men who are not in the army */
  A.men = (A.men || []).filter(i => { const u = g.get(i); return u && u.cmd.t !== 'rout'; }); for (const u of inf) if (A.men.length < 3 && !A.men.includes(u.id) && !(A.army || []).includes(u.id)) A.men.push(u.id);
  const men = A.men.map(i => g.get(i)), free = men.filter(u => u.cmd.t !== 'build');
  for (const s of sites) if (!men.some(u => u.cmd.t === 'build' && u.cmd.id === s.id) && free.length) { const u = free.shift(); g.order([u.id], { t: 'build', id: s.id }); }
  for (const u of free) if (u.cmd.t === 'idle' && g.t > 8) { let o = null, bd = 46; for (const q of g.ore) { const d = hyp(q.x - u.x, q.z - u.z); if (d < bd) { bd = d; o = q; } } if (o) g.order([u.id], { t: 'gather', id: o.id }); }
  /* what does the city need next? */
  const nets = g.nets[t], prod = nets.reduce((s, n) => s + n.prod, 0) + sites.filter(s => s.k === 'pylon').length * 3, draw = nets.reduce((s, n) => s + n.draw, 0) + sites.filter(s => s.k === 'turret').length + sites.filter(s => s.k === 'cp').length * 2;
  const cap = me.cap + sites.filter(s => s.k === 'farm').length * 6 + sites.filter(s => s.k === 'cp').length * 4, own = [...new Set(B.filter(b => b.mesa >= 0).map(b => b.mesa))];
  let want = null; const threat = seen.length;
  if (sites.length < 3) {
    if (prod < draw + 3) want = 'pylon'; else if (me.pop > cap - 4 && cap < 88) want = 'farm'; else if (has('turret') < Math.min(own.length * 1.4, 1 + g.t / 230)) want = 'turret'; else if (prod < draw + 2 + own.length * 1.6) want = 'pylon'; else if (!has('hangar') && g.t > L.air * 0.7 && prod > 11) want = 'hangar'; else if (g.t > 100 + own.length * 65 && own.length < 6) want = 'spread'; else if (cap < 60 && g.t > 200) want = 'farm';
  }
  const fighters = army.length - A.men.length; if (fighters < Math.min(4 + g.t / 60, 12) && want && want !== 'farm' && prod >= draw + 2) want = null; // an army before luxuries
  if (want && want !== 'spread') { let s = spot(g, t, want, home); if (!s) want = own.length < 7 ? 'spread' : null; else if (me.ore >= T.BSPEC[want].cost) { g.place(t, want, s, builder(g, men, s)); want = null; } }
  if (want === 'spread') {
    let s = null; // a mesa already bridged but without a Command Post, else a new bridge
    for (const m of M.mesas.slice().sort((p, q) => hyp(p.x - home.x, p.z - home.z) - hyp(q.x - home.x, q.z - home.z))) if (!s && g.owner[m.i] === -1 && g.canPlace(t, 'cp', { mesa: m.i, plot: 0 }) && B.some(b => b.k === 'bridge' && b.prog >= 1 && (M.links[b.link].a === m.i || M.links[b.link].b === m.i))) s = { k: 'cp', at: { mesa: m.i, plot: 0 } };
    if (!s) { let bd = 1e9; for (const l of M.links) if (l.a >= 0 && g.canPlace(t, 'bridge', { link: l.i })) { const both = g.owner[l.a] === t && g.owner[l.b] === t; const d = hyp(l.x - home.x, l.z - home.z) + l.len + (both ? 60 : 0); if (d < bd) { bd = d; s = { k: 'bridge', at: { link: l.i } }; } } }
    if (s && me.ore >= T.BSPEC[s.k].cost) { g.place(t, s.k, s.at, builder(g, men, s.at)); want = null; }
  }
  /* recruit: keep back what the next building costs, and answer what has been seen */
  const keep = fighters < 7 ? 0 : want === 'spread' ? 200 : want ? T.BSPEC[want].cost : 0, k = A.know;
  const air = has('hangar') && g.t > L.air ? mine.filter(u => u.k === 'air').length : 9, saving = air < 1 + g.t / 700 && has('hangar') ? 1 : 0;
  if (saving && me.ore > T.SPEC.air.cost + 40 && me.pop + 4 <= me.cap) { const h = B.find(b => b.k === 'hangar' && b.prog >= 1 && !b.q.length); if (h) g.train(h.id, 'air'); }
  for (const c of cps) if (c.q.length < 2 && me.ore > keep + (saving && A.n % 3 ? 260 : 60)) {
    const n = { inf: army.filter(u => u.k === 'inf').length + 1, art: army.filter(u => u.k === 'art').length + 1, rid: army.filter(u => u.k === 'rid').length + 1 };
    const w = { inf: 1 + k.art * 0.18, art: 1.15 + (k.rid + k.air * 3) * 0.18, rid: 0.8 + k.inf * 0.18 }; let best = 'inf', bs = 1e9; for (const q in w) { const s = n[q] / w[q]; if (s < bs) { bs = s; best = q; } }
    if (inf.length < 3) best = 'inf'; g.train(c.id, best);
  }
  /* the army */
  const grp = army.filter(u => !A.men.includes(u.id)), near = seen.filter(e => own.some(m => hyp(e.x - M.mesas[m].x, e.z - M.mesas[m].z) < M.mesas[m].r + 24)), foes = g.blds.filter(b => b.team === foe && b.k === 'cp' && b.prog >= 1);
  const ids = grp.map(u => u.id), away = grp.filter(u => u.cmd.t === 'idle' || u.cmd.t === 'move');
  if (near.length && A.phase !== 'siege' && A.phase !== 'march') { const e = near[0]; const go = grp.filter(u => u.cmd.t === 'idle' && hyp(u.x - e.x, u.z - e.z) > 14); if (go.length) g.order(go.map(u => u.id), { t: 'amove', x: e.x, z: e.z }); }
  else if (A.phase === 'build') {
    const a = Math.atan2(-home.z, -home.x), r = M.mesas[home.mesa], ra = r.ramps[0], R = r.r + 22, px = r.x + Math.cos(ra) * R, pz = r.z + Math.sin(ra) * R; const out = away.filter(u => hyp(u.x - px, u.z - pz) > 11 && u.cmd.t === 'idle'); if (out.length) g.order(out.map(u => u.id), { t: 'amove', x: px, z: pz });
    if (grp.length >= Math.min(46, L.wave + A.wave * L.grow) && g.t > Math.max(A.next, L.first)) { let bd = 1e9, tg = null; for (const f of foes) { const d = hyp(f.x - home.x, f.z - home.z) + (f.id === A.last ? 12 : 0); if (d < bd) { bd = d; tg = f; } } if (tg) { A.target = tg.id; A.last = tg.id; A.army = ids; A.size = ids.length; A.phase = 'march'; A.t0 = g.t; const m = M.mesas[tg.mesa]; const s = stage(g, m, r); A.sx = s[0]; A.sz = s[1]; g.order(ids, { t: 'amove', x: s[0], z: s[1] }); g.emit('aiwave', { team: t }); } }
  } else {
    const W = grp.filter(u => A.army.includes(u.id)), tg = g.get(A.target), wid = W.map(u => u.id);
    if (!tg) { let bd = 1e9, n = null; for (const f of foes) { const d = hyp(f.x - (W[0] ? W[0].x : 0), f.z - (W[0] ? W[0].z : 0)); if (d < bd) { bd = d; n = f; } } if (n && W.length > 7) { A.target = n.id; A.phase = 'march'; A.t0 = g.t; const m = M.mesas[n.mesa], s = stage(g, m, W[0]); A.sx = s[0]; A.sz = s[1]; g.order(wid, { t: 'amove', x: s[0], z: s[1] }); } else end(g, A, L, wid, home, M); return; }
    if (W.length < Math.max(3, A.size * 0.28)) { g.order(wid, { t: W.length < A.size * 0.16 ? 'rout' : 'move', x: home.x, z: home.z }); end(g, A, L, [], home, M); return; }
    const m = M.mesas[tg.mesa];
    if (A.phase === 'march') { const at = W.filter(u => hyp(u.x - A.sx, u.z - A.sz) < 17).length; if (at > W.length * 0.72 || g.t - A.t0 > 130) { A.phase = 'siege'; A.t0 = g.t; } else if (A.n % 6 === 0) { const l = W.filter(u => u.cmd.t === 'idle' && hyp(u.x - A.sx, u.z - A.sz) > 15); if (l.length) g.order(l.map(u => u.id), { t: 'amove', x: A.sx, z: A.sz }); } }
    if (A.phase === 'siege') {
      const guns = W.filter(u => u.k === 'art'), rest = W.filter(u => u.k !== 'art'), up = tg.sh > 0;
      const idleG = guns.filter(u => u.cmd.t !== 'attack' || u.cmd.id !== tg.id); if (idleG.length && A.n % 3 === 0) g.order(idleG.map(u => u.id), { t: 'attack', id: tg.id });
      if (up) { const l = rest.filter(u => u.cmd.t === 'idle' && hyp(u.x - A.sx, u.z - A.sz) > 14); if (l.length) g.order(l.map(u => u.id), { t: 'amove', x: A.sx, z: A.sz }); } else { const l = rest.filter(u => u.cmd.t !== 'attack' || !g.get(u.cmd.id)); const tur = g.blds.find(b => b.team === foe && b.mesa === tg.mesa && b.k === 'turret'); if (l.length) g.order(l.map(u => u.id), { t: 'attack', id: (tur || tg).id }); }
      if (up && (!guns.length || g.t - A.t0 > 200)) { g.order(wid, { t: 'move', x: home.x, z: home.z }); end(g, A, L, [], home, M); }
    }
  }
  /* airships cut bridges first, then hunt men in the open */
  for (const u of mine) if (u.k === 'air' && (u.cmd.t === 'idle') && A.n % 5 === 0) {
    const br = g.blds.filter(b => b.team === foe && b.known[t] && !g.prot(b)); let b = null, bd = 1e9; for (const q of br) { const guns = g.blds.filter(o => o.team === foe && o.k === 'turret' && o.known[t] && hyp(o.x - q.x, o.z - q.z) < 16).length; const d = hyp(q.x - u.x, q.z - u.z) + guns * 60 - (q.k === 'bridge' ? 40 : 0); if (d < bd) { bd = d; b = q; } }
    const crowd = seen.filter(e => e.k === 'art' || e.k === 'inf'); if (u.hp < u.max * 0.45) { if (hyp(u.x - home.x, u.z - home.z) > 14) g.order([u.id], { t: 'move', x: home.x, z: home.z }); } else if (b && A.lv > 1) g.order([u.id], { t: 'attack', id: b.id }); else if (crowd.length > 2) g.order([u.id], { t: 'amove', x: crowd[0].x, z: crowd[0].z }); else if (foes.length && g.t > 500) g.order([u.id], { t: 'amove', x: foes[0].x * 0.8, z: foes[0].z * 0.8 });
  }
}
function stage(g, m, from) { // stand off at the foot of the ramp on our side of the mesa
  let best = null, bd = 1e9; for (const a of m.ramps) { const R = m.r + 23, x = Math.max(-90, Math.min(90, m.x + Math.cos(a) * R)), z = Math.max(-90, Math.min(90, m.z + Math.sin(a) * R)), k = g.nearFree(x, z, -1, -1, -1), px = (k % T.N + 0.5) * T.CELL - T.HALF, pz = ((k / T.N | 0) + 0.5) * T.CELL - T.HALF, d = hyp(px - from.x, pz - from.z); if (d < bd) { bd = d; best = [px, pz]; } } return best;
}
function end(g, A, L, ids, home) { if (ids.length) g.order(ids, { t: 'move', x: home.x, z: home.z }); A.phase = 'build'; A.army = []; A.wave++; A.next = g.t + L.gap; }
function builder(g, men, s) { const M = g.map; let x, z; if (s.link !== undefined) { x = M.links[s.link].x; z = M.links[s.link].z; } else { const p = M.mesas[s.mesa].plots[s.plot]; x = p.x; z = p.z; } let b = null, bd = 1e9; for (const u of men) { const d = hyp(u.x - x, u.z - z) + (u.cmd.t === 'build' ? 80 : 0); if (d < bd) { bd = d; b = u; } } return b ? [b.id] : []; }
function spot(g, t, k, home) {
  let best = null, bs = 1e9; for (const m of g.map.mesas) if (g.owner[m.i] === t) for (const p of m.plots) if (g.canPlace(t, k, { mesa: m.i, plot: p.i })) {
    let s = hyp(m.x - home.x, m.z - home.z) * 0.3; if (k === 'turret') s += hyp(p.x, p.z) * 0.6 + g.blds.filter(b => b.mesa === m.i && b.k === 'turret').length * 25; else if (k !== 'farm') s += p.edge ? 12 : 0; if (s < bs) { bs = s; best = { mesa: m.i, plot: p.i }; } }
  return best;
}
root.ThirstAI = { tick };
if (typeof module !== 'undefined') module.exports = root.ThirstAI;
})(typeof globalThis !== 'undefined' ? globalThis : this);
