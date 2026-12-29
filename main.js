/* THIRST: menus, controls and the clock that ties simulation, view and sound together. */
(function () {
'use strict';
const S = window.Thirst, L = window.ThirstScenarios, A = window.ThirstAudio, $ = i => document.getElementById(i), hyp = Math.hypot, clamp = S.clamp;
if (!window.THREE) { $('fail').hidden = false; $('fail').textContent = 'The 3D library did not load. Reload the page to try again.'; return; }
let view, title; try { view = new window.ThirstView.View($('cv'), $('ov')); title = new window.ThirstView.Title(view.r); } catch (e) { $('fail').hidden = false; $('fail').textContent = 'This browser could not start 3D graphics (WebGL), which the game needs.'; console.error(e); return; }
view.calm = matchMedia('(prefers-reduced-motion:reduce)').matches;
const KEY = 'thirst-save-1';
let mode = 'menu', game = null, level = 2, paused = false, speed = 1, acc = 0, sel = view.sel, placing = null, marching = false, groups = {}, lastNews = null, hints = {}, lab = null, orderClose = false;
const mine = () => [...sel].map(i => game.get(i)).filter(u => u && u.team === 0), men = () => mine().filter(u => u.mesa === undefined);

/* ---------- icons ---------- */
const I = (d, x = '') => `<svg viewBox="0 0 40 38" fill="currentColor" aria-hidden="true">${d}${x}</svg>`, st = 'fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"';
const ICON = {
  inf: I('<circle cx="17" cy="9" r="4.500"/><path d="M11 15h12l-2 11h-1v9h-4v-8h-1v8h-4v-9z"/>', `<path d="M29 35V8" ${st}/><path d="M26 8l3-7 3 7z" fill="#ffe9a8"/>`),
  art: I('<circle cx="11" cy="12" r="4.500"/><path d="M6 18h11l3 8h-6v9H6z"/><path d="M15 17l20-9 2 5-19 9z"/>', `<path d="M26 18l-4 17M26 18l8 17" ${st}/>`),
  rid: I('<ellipse cx="20" cy="20" rx="6" ry="8"/><circle cx="20" cy="11" r="4"/>', `<path d="M15 16L6 11M14 20H4M15 24l-8 5M25 16l9-5M26 20h10M25 24l8 5M20 27c0 5 1 8 7 8" ${st} stroke-width="2.400"/><path d="M16 9C8 9 8 2 14 1M24 9c8 0 8-7 2-8" ${st}/>`),
  air: I('<ellipse cx="20" cy="14" rx="18" ry="9"/><path d="M12 26h16l-3 6H15z"/>', `<path d="M15 22v5M25 22v5" ${st}/>`),
  cp: I('<path d="M6 33h28l-2-7H8z"/><path d="M10 24a10 10 0 0 1 20 0z"/>', `<path d="M20 14V4M3 26C3 4 37 4 37 26" ${st} stroke-width="2"/>`),
  pylon: I('', `<path d="M12 36L18 8h4l6 28M14 27h12M16 18h8" ${st} stroke-width="2.500"/><ellipse cx="20" cy="6" rx="8" ry="3" ${st} stroke-width="2"/>`),
  farm: I('<path d="M4 25a13 13 0 0 1 26 0z" opacity=".55"/><path d="M16 25c-6-3-6-8-5-11 4 1 6 4 5 11zM18 25c0-6 3-9 7-9 0 5-2 8-7 9z"/><path d="M3 25h29v4H3z"/>', `<path d="M35 25v11" ${st} stroke="#59c8ff"/>`),
  turret: I('<circle cx="20" cy="7" r="5.500"/><path d="M11 36h18l-4-8H15z"/>', `<path d="M20 12v16M14 17h12M13 23h14" ${st} stroke-width="2.500"/>`),
  hangar: I('<path d="M4 34V22a16 15 0 0 1 32 0v12h-6V23a10 9 0 0 0-20 0v11z"/><ellipse cx="20" cy="27" rx="7" ry="3.500"/>'),
  bridge: I('<path d="M2 24h36v4H2z"/>', `<path d="M8 35V8M32 35V8M8 9c6 14 18 14 24 0M14 18v6M20 20v4M26 18v6" ${st} stroke-width="2.300"/>`)
};
const INFO = {
  inf: 'Arc-lance in close combat. Builds everything and can mine ore. Helpless against Airships.', art: 'Long range, breaks force bubbles, shoots down Airships. Needs a moment to set up and cannot fire at anything close.', rid: 'Fast. Backs away while firing. Deadly to Infantry in the open, trapped in a narrow pass.', air: 'Drops clouds of acid gas. Rides the jet streams out of reach. Costs as much as six Artillery.',
  cp: 'Goes in the middle of an empty mesa. Raises a force bubble, recruits ground troops and houses a hive of five Skimmers.', pylon: 'Makes 3 Energy a second for its city.', farm: 'Must stand on the edge of a mesa. Water for six more troops.', turret: 'Hits anything within range, on a mesa or a bridge. Weak when the city is short of Energy.', hangar: 'Builds Airships.', bridge: 'Joins two mesas, or crosses a fissure. Carries power and troops. No bubble protects it.'
};
const RECRUIT = ['inf', 'art', 'rid', 'air'], BUILD = ['pylon', 'farm', 'turret', 'bridge', 'cp', 'hangar'];
$('shop').innerHTML = RECRUIT.concat(BUILD).map(k => `<button data-k="${k}" aria-label="${(S.SPEC[k] || S.BSPEC[k]).name}">${ICON[k]}<span></span><i></i></button>`).join('');

/* ---------- news ---------- */
function news(t, x, z, bad, snd) { const b = document.createElement('button'); b.textContent = t; if (bad) b.className = 'bad'; if (x !== undefined) { lastNews = { x, z }; b.onclick = () => { go(x, z); }; b.title = 'Go there'; } $('news').prepend(b); while ($('news').children.length > 5) $('news').lastChild.remove(); setTimeout(() => b.remove(), 11000); if (snd) A.ui(snd); }
const go = (x, z) => { view.look.tx = x; view.look.tz = z; };
const where = (x, z) => { const h = game.map.mesas[game.map.homes[0]], a = Math.atan2(z - h.z, x - h.x) * 180 / Math.PI; return ['east', 'south-east', 'south', 'south-west', 'west', 'north-west', 'north', 'north-east'][Math.round(((a + 360) % 360) / 45) % 8]; };
let quiet = {}; const once = (k, s) => { if (game.t < (quiet[k] || 0)) return false; quiet[k] = game.t + s; return true; };
function hear(e) {
  view.event(e); if (e.x !== undefined && view.sees(e.x, e.z)) { const l = view.look, dx = e.x - l.x, dz = e.z - l.z; A.play(e.t, hyp(dx, dz), (dx * Math.cos(l.yaw) - dz * Math.sin(l.yaw)) / 45, l.d); }
  if (mode !== 'war') return;
  switch (e.t) {
    case 'contact': if (e.team === 0) { if (e.v === 1 && once('v' + Math.round(e.x / 40) + Math.round(e.z / 40), 45) && once('v', 9)) news(`Skimmers see something moving to the ${where(e.x, e.z)}`, e.x, e.z, false, 'alarm'); else if (e.v === 2 && e.foe && once('f', 25)) news(`Enemy sighted to the ${where(e.x, e.z)}`, e.x, e.z, false, 'alarm'); } break;
    case 'storm': news('Sandstorm coming. Ranged fire will suffer, Riders most.'); break; case 'stormend': news('The sandstorm has blown out'); break;
    case 'meteor': news('Meteorite falling: a new source of ore', e.x, e.z); break;
    case 'built': if (e.team === 0) news(`${S.BSPEC[e.k].name} finished`, e.x, e.z, false, 'built'); hints[e.k] = 1; break;
    case 'trained': if (e.team === 0) { A.ui('trained'); hints[e.k] = 1; } break;
    case 'raze': if (e.team === 0) news(`${S.BSPEC[e.k].name} lost`, e.x, e.z, true, 'attack'); else if (game.vis[0][S.cellOf(e.x, e.z)]) news(`Enemy ${S.BSPEC[e.k].name} destroyed`, e.x, e.z); break;
    case 'domedown': if (e.team === 0) news('Our force bubble is down', e.x, e.z, true, 'attack'); else news('Their force bubble is down: storm the mesa', e.x, e.z); if (e.team) hints.dome = 1; break;
    case 'domeup': if (e.team === 0) news('Our force bubble is back up', e.x, e.z); break;
    case 'home': if (e.team === 0 && once('home', 6)) news('Routed men are home and can be re-equipped at half price'); break;
    case 'over': finish(e.win === 0); break;
  }
}

/* ---------- modes ---------- */
function show(m) { mode = m; $('title').hidden = m !== 'menu'; $('hud').hidden = m !== 'war'; $('lab').hidden = m !== 'lab'; $('ov').hidden = m === 'menu'; $('tip').hidden = true; $('banner').hidden = true; if (m === 'menu') $('cont').hidden = !saved(); }
function war(lv, g) {
  level = lv; game = g || new S.Game({ seed: (Math.random() * 1e9) | 0, ai: [0, lv] }); view.setGame(game, true); hints = {}; groups = {}; quiet = {}; placing = null; marching = false; paused = false; speed = 1; acc = 0; lastNews = null; $('news').innerHTML = ''; $('goals').hidden = false; $('bPause').textContent = 'Pause'; $('bSpeed').textContent = '1×';
  const h = game.blds.find(b => b.team === 0 && b.k === 'cp') || game.map.mesas[0], l = view.look; l.x = l.tx = h.x + 9; l.z = l.tz = h.z - 5; l.d = 90; l.td = 48; l.yaw = l.tyaw = 0; show('war'); drawMini(true);
}
const saved = () => { try { return localStorage.getItem(KEY); } catch (e) { return null; } };
function save() { if (mode !== 'war' || !game || game.over >= 0) return; try { localStorage.setItem(KEY, JSON.stringify({ level, g: game.serialize() })); } catch (e) { /* no storage here: nothing to do */ } }
function finish(win) { try { localStorage.removeItem(KEY); } catch (e) { /* fine */ } A.ui(win ? 'win' : 'lose'); const T = game.teams, b = $('banner'); b.innerHTML = `<h2>${win ? 'The water is yours' : 'The last city has fallen'}</h2><p>${Math.floor(game.t / 60)} minutes. You lost ${T[0].lost} and destroyed ${T[1].lost}. ${Math.round(T[0].mined)} ore mined.</p><button class="big" id="bnew">Back to the title</button>`; b.hidden = false; $('bnew').onclick = () => { A.ui('click'); show('menu'); }; }

/* ---------- selection and orders ---------- */
function select(ids, add) { if (!add) sel.clear(); for (const i of ids) sel.add(i); panel(true); }
function boxSel(b, add) { const x0 = Math.min(b.x0, b.x1), x1 = Math.max(b.x0, b.x1), y0 = Math.min(b.y0, b.y1), y1 = Math.max(b.y0, b.y1), r = []; for (const u of game.units) if (u.team === 0 && u.k !== 'ski' && !u.burn) { const p = view.project(u.x, u.y + (u.k === 'air' ? 0 : 1), u.z); if (p[2] && p[0] > x0 && p[0] < x1 && p[1] > y0 && p[1] < y1) r.push(u.id); } if (r.length || !add) select(r, add); }
function clickSel(x, y, add, dbl) { const o = view.pick(x, y); if (!o || o.ore || o.team !== 0) { if (!add) select([]); return; } if (dbl && o.mesa === undefined) { select(game.units.filter(u => u.team === 0 && u.k === o.k && !u.burn).filter(u => { const p = view.project(u.x, u.y, u.z); return p[2] && p[0] > 0 && p[0] < view.w && p[1] > 0 && p[1] < view.h; }).map(u => u.id), add); return; } A.ui('click'); if (add && sel.has(o.id)) { sel.delete(o.id); panel(true); } else select([o.id], add && o.mesa === undefined); }
function order(x, y, march) {
  const us = men(), g = view.ground(x, y); if (!us.length) { const b = mine().find(b => b.k === 'cp' || b.k === 'hangar'); if (b && g) { b.rally = { x: g.x, z: g.z }; view.mark(g.x, g.z, '#8fe0ff'); news('Recruits will gather there'); } return; }
  const ids = us.map(u => u.id), o = view.pick(x, y); A.ui('order');
  if (o && o.ore) { const w = us.filter(u => u.k === 'inf'), r = us.filter(u => u.k !== 'inf'); if (w.length) { game.order(w.map(u => u.id), { t: 'gather', id: o.id }); hints.mine = 1; } if (r.length) game.order(r.map(u => u.id), { t: 'amove', x: o.x, z: o.z }); view.mark(o.x, o.z, '#cfa8ff'); return; }
  if (o && o.team === 1) { game.order(ids, { t: 'attack', id: o.id }); view.mark(o.x, o.z, '#ff6a52'); return; }
  if (o && o.team === 0 && o.mesa !== undefined && o.prog < 1 && us.some(u => u.k === 'inf')) { game.order(us.filter(u => u.k === 'inf').map(u => u.id), { t: 'build', id: o.id }); view.mark(o.x, o.z, '#ffe2a0'); return; }
  if (g) { game.order(ids, { t: march ? 'move' : 'amove', x: g.x, z: g.z }); view.mark(g.x, g.z, march ? '#ffffff' : '#8fe0ff'); }
}
const CMD = {
  hold: () => game.order(men().map(u => u.id), { t: 'hold' }), stop: () => game.order(men().map(u => u.id), { t: 'stop' }), march: () => { marching = !marching; panel(true); },
  form: () => { const us = men(), v = !us.every(u => !u.loose); for (const u of us) u.loose = !v; panel(true); }, rout: () => { game.order(men().map(u => u.id), { t: 'rout' }); news('Rout! They drop their weapons and run for home.'); sel.clear(); panel(true); }, climb: () => { game.cruise(men().filter(u => u.k === 'air').map(u => u.id)); panel(true); },
  mine: () => { const w = men().filter(u => u.k === 'inf'); for (const u of w) { let b = null, bd = 1e9; for (const o of game.ore) { const d = hyp(o.x - u.x, o.z - u.z); if (d < bd) { bd = d; b = o; } } if (b) game.order([u.id], { t: 'gather', id: b.id }); } hints.mine = 1; }
};
function recruit(k, n) { let bs = mine().filter(b => b.k === (k === 'air' ? 'hangar' : 'cp') && b.prog >= 1); if (!bs.length) bs = game.blds.filter(b => b.team === 0 && b.prog >= 1 && b.k === (k === 'air' ? 'hangar' : 'cp')); if (!bs.length) { news(k === 'air' ? 'Airships need a Hangar' : 'You have no Command Post', undefined, undefined, true, 'no'); return; } for (let i = 0; i < n; i++) { bs.sort((a, b) => a.q.length - b.q.length || a.id - b.id); const e = game.train(bs[0].id, k); if (e) { if (!i) news(e, undefined, undefined, true, 'no'); break; } if (!i) A.ui('click'); } shop(); panel(true); }

/* ---------- placing buildings ---------- */
function slots(k) { const r = [], M = game.map; if (k === 'bridge') { for (const l of M.links) if (game.canPlace(0, k, { link: l.i })) r.push({ x: l.x, y: l.y, z: l.z, s: { link: l.i }, l }); return r; } for (const m of M.mesas) for (const p of m.plots) if (game.canPlace(0, k, { mesa: m.i, plot: p.i })) r.push({ x: p.x, y: S.MESA_H, z: p.z, s: { mesa: m.i, plot: p.i } }); if (k === 'turret') for (const b of game.blds) if (b.k === 'bridge' && game.canPlace(0, k, { on: b.id })) r.push({ x: b.x, y: b.y + 0.2, z: b.z, s: { on: b.id } }); return r; }
function startPlace(k) { if (placing === k) { endPlace(); return; } if (game.teams[0].ore < S.BSPEC[k].cost) { news(`A ${S.BSPEC[k].name} costs ${S.BSPEC[k].cost} ore`, undefined, undefined, true, 'no'); return; } const r = slots(k); if (!r.length) { news({ bridge: 'No bridge can start from your mesas', cp: 'No empty mesa left' }[k] || 'No room left on your mesas. Bridge to another one.', undefined, undefined, true, 'no'); return; } A.ui('click'); placing = k; marching = false; view.plots = r; if (k === 'cp' || k === 'bridge') view.look.td = Math.max(view.look.td, 78); shop(); panel(true); }
function endPlace() { placing = null; view.plots = []; shop(); panel(true); }
function hotPlot(x, y) { let b = null, bd = 60; for (const p of view.plots) { p.hot = false; const q = view.project(p.x, p.y, p.z); if (!q[2]) continue; const d = hyp(q[0] - x, q[1] - y); if (d < bd) { bd = d; b = p; } } if (b) b.hot = true; return b; }

/* ---------- pointer ---------- */
const ov = $('cv'); let drag = null, pan = null, lastUp = 0, px = 0, py = 0, touches = new Map(), pinch = 0;
const toWorld = (dx, dy) => { const l = view.look, k = l.d * 0.0016 * (900 / Math.max(500, view.h)) * 1.05, c = Math.cos(l.tyaw), s = Math.sin(l.tyaw), y = dy * 1.35; l.tx -= (dx * c + y * s) * k; l.tz -= (-dx * s + y * c) * k; };
ov.addEventListener('contextmenu', e => e.preventDefault());
ov.addEventListener('pointerdown', e => {
  A.start(); if (mode === 'menu') return; ov.setPointerCapture(e.pointerId); if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur(); px = e.offsetX; py = e.offsetY;
  if (e.pointerType === 'touch') { touches.set(e.pointerId, [px, py]); drag = touches.size === 1 ? { x: px, y: py, touch: true, moved: 0 } : null; pinch = 0; return; }
  if (e.button === 1) { pan = [px, py]; e.preventDefault(); return; } if (mode === 'lab') { pan = [px, py]; return; }
  if (e.button === 2) { if (placing) { endPlace(); return; } order(px, py, marching || e.altKey); marching = false; panel(true); return; }
  if (placing) { const p = hotPlot(px, py); if (p) { const err = game.place(0, placing, p.s, men().filter(u => u.k === 'inf').map(u => u.id)); if (err) news(err, undefined, undefined, true, 'no'); else { A.ui('order'); hints['p' + placing] = 1; if (e.shiftKey && slots(placing).length && game.teams[0].ore >= S.BSPEC[placing].cost) view.plots = slots(placing); else endPlace(); } } return; }
  if (marching) { order(px, py, true); marching = false; panel(true); return; } drag = { x: px, y: py, add: e.shiftKey };
});
ov.addEventListener('pointermove', e => {
  const x = e.offsetX, y = e.offsetY; if (e.pointerType === 'touch') { if (!touches.has(e.pointerId)) return; const o = touches.get(e.pointerId); touches.set(e.pointerId, [x, y]); if (touches.size === 2) { const p = [...touches.values()], d = hyp(p[0][0] - p[1][0], p[0][1] - p[1][1]); if (pinch) view.look.td = clamp(view.look.td * pinch / d, 18, 116); pinch = d; } else if (drag) { drag.moved += hyp(x - o[0], y - o[1]); if (drag.moved > 12) toWorld(x - o[0], y - o[1]); } return; }
  if (pan) { toWorld(x - pan[0], y - pan[1]); pan = [x, y]; } px = x; py = y; if (drag && hyp(x - drag.x, y - drag.y) > 6) view.box = { x0: drag.x, y0: drag.y, x1: x, y1: y };
});
const up = e => {
  if (e.pointerType === 'touch') { touches.delete(e.pointerId); if (drag && drag.touch && drag.moved <= 12 && mode === 'war') { if (placing) { const p = hotPlot(e.offsetX, e.offsetY); if (p) { const er = game.place(0, placing, p.s, []); if (er) news(er, undefined, undefined, true, 'no'); endPlace(); } } else { const o = view.pick(e.offsetX, e.offsetY); if (o && o.team === 0) clickSel(e.offsetX, e.offsetY, false, performance.now() - lastUp < 350); else if (men().length) order(e.offsetX, e.offsetY, marching); } lastUp = performance.now(); } drag = null; return; }
  pan = null; if (!drag) return; if (view.box) boxSel(view.box, drag.add); else { const n = performance.now(); clickSel(e.offsetX, e.offsetY, drag.add, n - lastUp < 330); lastUp = n; } drag = null; view.box = null;
};
ov.addEventListener('pointerup', up); ov.addEventListener('pointercancel', () => { drag = pan = null; view.box = null; touches.clear(); });
ov.addEventListener('wheel', e => { e.preventDefault(); if (mode !== 'menu') view.look.td = clamp(view.look.td * Math.exp(clamp(e.deltaY, -120, 120) * 0.0016), 18, 116); }, { passive: false });

/* ---------- keyboard ---------- */
const down = {};
addEventListener('keydown', e => {
  if (e.target.matches && e.target.matches('input') && e.target.type !== 'range') return; const k = e.key.toLowerCase(); if (mode === 'menu') return; down[k] = true; if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault(); if (mode !== 'war') { if (k === 'escape') $('labMenu').click(); return; }
  if (/^[1-9]$/.test(k)) { if (e.ctrlKey || e.metaKey) { e.preventDefault(); groups[k] = men().map(u => u.id); for (const u of men()) u.group = k; } else if (groups[k]) { const ids = groups[k].filter(i => game.get(i)); if (ids.length && ids.every(i => sel.has(i)) && sel.size === ids.length) { const u = game.get(ids[0]); go(u.x, u.z); } select(ids); } return; } if (e.ctrlKey || e.metaKey || e.altKey) return;
  const has = men().length; if (k === 'h' && has) CMD.hold(); else if (k === 'x' && has) CMD.stop(); else if (k === 'm' && has) CMD.march(); else if (k === 'f' && has) CMD.form(); else if (k === 'r' && has) CMD.rout(); else if (k === 'c' && has) CMD.climb(); else if (k === 'p') pause(); else if (k === ' ' && lastNews) go(lastNews.x, lastNews.z); else if (k === 'escape') { if (placing) endPlace(); else if (marching) CMD.march(); else select([]); }
});
addEventListener('keyup', e => { down[e.key.toLowerCase()] = false; }); addEventListener('blur', () => { for (const k in down) down[k] = false; });
function keysMove(dt) { const l = view.look, v = l.d * 0.95 * dt, x = (down.d || down.arrowright ? 1 : 0) - (down.a || down.arrowleft ? 1 : 0), y = (down.s || down.arrowdown ? 1 : 0) - (down.w || down.arrowup ? 1 : 0), c = Math.cos(l.tyaw), s = Math.sin(l.tyaw); l.tx += (x * c + y * s) * v; l.tz += (-x * s + y * c) * v; if (down.q) l.tyaw -= dt * 1.7; if (down.e) l.tyaw += dt * 1.7; }

/* ---------- panels ---------- */
let lastPanel = '';
function panel(force) {
  if (mode !== 'war') return; const us = men(), all = mine(), b = all.find(u => u.mesa !== undefined); let h = '';
  const btn = (c, t, k, on) => `<button data-c="${c}" class="${on ? 'on' : ''}">${t}${k ? `<kbd>${k}</kbd>` : ''}</button>`;
  if (placing) h = `<h2>${S.BSPEC[placing].name}</h2><p>${placing === 'bridge' ? 'Click a crossing.' : 'Click a marked plot.'} ${men().some(u => u.k === 'inf') ? 'The selected Infantry' : 'The nearest Infantry'} will build it. Right-click to cancel.</p>`;
  else if (us.length) {
    const n = {}; for (const u of us) n[u.k] = (n[u.k] || 0) + 1; const ks = Object.keys(n), air = us.filter(u => u.k === 'air'), jobs = us[0].cmd.t, close = us.every(u => !u.loose), up = air.length && air[0].cmd.t === 'cruise';
    const doing = us[0].k === 'air' && { move: 'Under way', amove: 'Hunting' }[jobs] || { idle: 'Standing by', hold: 'Holding ground', move: 'Marching', amove: 'Advancing', attack: 'Attacking', build: 'Building', gather: 'Mining ore', cruise: 'Riding the jet stream' }[jobs] || '';
    h = `<h2>${us.length === 1 ? S.SPEC[us[0].k].name : us.length + ' selected'}</h2><p>${us.length === 1 ? doing + (us[0].k === 'art' && us[0].dep >= 1.8 ? ', gun set up' : '') : ''}</p>` + (ks.length > 1 ? `<div class="chips">${ks.map(k => `<button data-only="${k}">${n[k]} ${{ inf: 'Infantry', art: 'Artillery', rid: n[k] > 1 ? 'Riders' : 'Rider', air: n[k] > 1 ? 'Airships' : 'Airship' }[k]}</button>`).join('')}</div>` : '') + `<div class="chips">${btn('march', 'March', 'M', marching)}${btn('hold', 'Hold', 'H')}${btn('stop', 'Stop', 'X')}${ks.some(k => k !== 'air') ? btn('form', close ? 'Close order' : 'Open order', 'F') : ''}${n.inf ? btn('mine', 'Mine ore', '') : ''}${air.length ? btn('climb', up ? 'Descend' : 'Climb to jet stream', 'C') : ''}${ks.some(k => k !== 'air') ? btn('rout', 'Rout', 'R') : ''}</div>`;
  } else if (b) {
    const sp = S.BSPEC[b.k], net = game.netOf(b); h = `<h2>${sp.name}</h2><p>${b.prog < 1 ? `Being built: ${Math.floor(b.prog * 100)}%` : b.k === 'cp' ? `Force bubble ${b.sh > 0 ? Math.round(b.sh / S.BUBBLE * 100) + '%' : 'down'}. ` : ''}${b.prog >= 1 && net && (b.k === 'cp' || b.k === 'turret') ? `Power ${Math.round(b.pw * 100)}%.` : ''}</p>`;
    if (b.q.length) h += `<div class="chips">${b.q.map((q, i) => `<span style="padding:4px 9px;background:#42190f;border-radius:3px;font-size:14px">${S.SPEC[q.k].name}${i ? '' : b.wait ? ': waiting for Energy' : ' ' + Math.floor(q.t * 100) + '%'}</span>`).join('')}<button data-c="unq">Cancel last</button></div>`; h += `<div class="chips"><button data-c="scrap">${b.prog < 1 ? 'Cancel for a full refund' : 'Scrap for ' + Math.round(sp.cost * 0.4) + ' ore'}</button></div>`;
  } else h = `<h2>Nothing selected</h2><p>Drag a box over troops, then right-click where they should go.</p>`;
  if (h !== lastPanel || force) { lastPanel = h; $('selp').innerHTML = h; }
}
$('selp').addEventListener('pointerdown', e => { const b = e.target.closest('button'); if (!b) return; A.start(); if (b.dataset.only) { select(men().filter(u => u.k === b.dataset.only).map(u => u.id)); return; } const c = b.dataset.c, q = mine().find(u => u.mesa !== undefined); if (c === 'unq') { game.untrain(q.id); panel(true); } else if (c === 'scrap') { game.scrap(q.id); sel.clear(); panel(true); } else if (CMD[c]) { A.ui('click'); CMD[c](); } });
$('selp').addEventListener('click', e => { if (e.detail === 0) { const b = e.target.closest('button'); if (b) b.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); } });
const sb = [...$('shop').children];
function shop() { const T = game.teams[0]; for (const b of sb) { const k = b.dataset.k, u = S.SPEC[k], p = u ? game.price(0, k).ore : S.BSPEC[k].cost, no = T.ore < p || (k === 'air' && !game.blds.some(q => q.team === 0 && q.k === 'hangar' && q.prog >= 1)) || (u && T.pop + u.pop > T.cap && !(k !== 'air' && T.reserve)); b.classList.toggle('no', !!no); b.classList.toggle('on', placing === k); b.children[1].textContent = p; let n = 0; if (u) for (const q of game.blds) if (q.team === 0) for (const z of q.q) if (z.k === k) n++; b.children[2].textContent = n || ''; } }
$('shop').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; A.start(); const k = b.dataset.k; if (S.SPEC[k]) recruit(k, e.shiftKey ? 5 : 1); else startPlace(k); b.blur(); });
$('shop').addEventListener('pointerover', e => { const b = e.target.closest('button'); if (!b || e.pointerType === 'touch') return; const k = b.dataset.k, u = S.SPEC[k], p = u ? game.price(0, k) : { ore: S.BSPEC[k].cost }, t = $('tip'), r = b.getBoundingClientRect(); t.innerHTML = `<b>${(u || S.BSPEC[k]).name}</b>${p.ore} ore${u ? `, ${p.en} Energy${u.pop > 1 ? ', water for ' + u.pop : ''}` : ''}${p.re ? ' (re-equipping a routed man)' : ''}<br><span>${INFO[k]}</span>`; t.hidden = false; t.style.left = clamp(r.left + r.width / 2 - 132, 8, innerWidth - 272) + 'px'; t.style.top = ''; t.style.bottom = innerHeight - $('shop').getBoundingClientRect().top + 8 + 'px'; if (k === 'air' || k === 'hangar') view.showJets = true; });
$('shop').addEventListener('pointerout', () => { $('tip').hidden = true; });
function bars() {
  const T = game.teams[0]; $('rOre').lastChild.textContent = Math.floor(T.ore); $('rPop').lastChild.textContent = `${T.pop}/${T.cap}`; $('rPop').style.color = T.pop >= T.cap ? 'var(--blood)' : ''; $('rRes').hidden = !T.reserve; $('rRes').innerHTML = `<em>${T.reserve} unarmed</em>`;
  const h = game.nets[0].slice().sort((a, b) => b.cp - a.cp || b.prod - a.prod).slice(0, 4).map((n, i, a) => { const d = n.prod - n.draw; return `<div class="city ${n.power < 0.7 ? 'low' : ''}" title="Energy: ${Math.round(n.e)} of ${n.cap} stored. Pylons make ${n.prod} a second, bubbles and turrets use ${n.draw}."><span style="display:block">${a.length > 1 ? 'City ' + (i + 1) : 'Energy'} ${Math.round(n.e)} <em>${d >= 0 ? '+' : ''}${d}/s</em></span><b><i style="width:${n.cap ? n.e / n.cap * 100 : 0}%"></i></b></div>`; }).join(''); if ($('cities').innerHTML !== h) $('cities').innerHTML = h;
}
const GOALS = [['mine', 'Select a man and right-click the lilac ore'], ['pfarm', 'Build a Hydroponic Farm for more water'], ['art', 'Recruit Artillery, to break bubbles and stop Airships'], ['cp2', 'Bridge to the next mesa and put a Command Post on it'], ['dome', 'Shell an enemy bubble until it falls, then send in Infantry']];
function goals() { const cp2 = game.blds.filter(b => b.team === 0 && b.k === 'cp' && b.prog >= 1).length > 1; if (cp2) hints.cp2 = 1; const h = GOALS.map(g => `<li class="${hints[g[0]] ? 'ok' : ''}">${g[1]}</li>`).join(''), o = $('goals').querySelector('ol'); if (o.innerHTML !== h) o.innerHTML = h; }
function alarm() { // is anything of ours being hurt right now, out of view?
  for (const u of game.units) if (u.team === 0 && u.k !== 'ski' && u.hit && game.t - u.hit < 0.5) { if (once('hit', 22)) news('Under attack', u.x, u.z, true, 'attack'); return; } for (const b of game.blds) if (b.team === 0 && b.hit && game.t - b.hit < 0.5) { if (once('hit', 22)) news(`${S.BSPEC[b.k].name} under attack`, b.x, b.z, true, 'attack'); return; }
}

/* ---------- minimap ---------- */
const mini = $('mini'), mc = mini.getContext('2d'); let mback = null; const mp = v => (v + 100) / 200 * 392;
function drawMini(re) {
  if (re || !mback) { mback = document.createElement('canvas'); mback.width = mback.height = 98; const g = mback.getContext('2d'), im = g.createImageData(98, 98), M = game.map; for (let j = 0; j < 98; j++) for (let i = 0; i < 98; i++) { const x = (i + 0.5) / 98 * 200 - 100, z = (j + 0.5) / 98 * 200 - 100, h = M.height(x, z), c = h > 6.2 ? [196, 138, 88] : h > 1.8 ? [150, 96, 60] : h < -4 ? [22, 92, 140] : [104, 52, 32], k = (j * 98 + i) * 4; im.data[k] = c[0]; im.data[k + 1] = c[1]; im.data[k + 2] = c[2]; im.data[k + 3] = 255; } g.putImageData(im, 0, 0); }
  const g = mc; g.imageSmoothingEnabled = true; g.drawImage(mback, 0, 0, 392, 392); g.globalAlpha = 0.42; g.fillStyle = '#1a0806'; const v = game.vis[0]; for (let j = 0; j < 50; j++) for (let i = 0; i < 50; i++) if (!v[(j * 2) * 100 + i * 2]) g.fillRect(i * 7.84, j * 7.84, 8, 8); g.globalAlpha = 1;
  if (game.storm) { g.fillStyle = 'rgba(224,170,110,.35)'; g.beginPath(); g.arc(mp(game.storm.x), mp(game.storm.z), game.storm.r * 1.96, 0, 7); g.fill(); }
  g.fillStyle = '#cfa8ff'; for (const o of game.ore) { g.beginPath(); g.arc(mp(o.x), mp(o.z), 4, 0, 7); g.fill(); } for (const m of game.mets) { g.strokeStyle = '#ffb060'; g.lineWidth = 3; g.beginPath(); g.arc(mp(m.x), mp(m.z), 9, 0, 7); g.stroke(); }
  for (const b of game.blds) { if (!b.known[0]) continue; g.strokeStyle = g.fillStyle = b.team ? '#ff5b40' : '#59c8ff'; if (b.k === 'bridge') { const l = game.map.links[b.link]; g.lineWidth = 5; g.beginPath(); g.moveTo(mp(l.x0), mp(l.z0)); g.lineTo(mp(l.x1), mp(l.z1)); g.stroke(); } else { const r = b.k === 'cp' ? 8 : 4; g.fillRect(mp(b.x) - r, mp(b.z) - r, r * 2, r * 2); } }
  for (const u of game.units) { if (u.k === 'ski') continue; const s = u.team === 0 ? 2 : u.vs[0]; if (!s) continue; g.fillStyle = s === 1 ? '#e9e2d8' : u.team === 1 ? '#ff8a72' : u.team ? '#c8b078' : sel.has(u.id) ? '#fff' : '#b7ebff'; const r = u.k === 'air' ? 7 : 3.4; g.beginPath(); g.arc(mp(u.x), mp(u.z), r, 0, 7); g.fill(); }
  g.strokeStyle = '#fff'; g.lineWidth = 2.5; g.beginPath(); let ok = 0; for (const c of [[0, 0.08], [1, 0.08], [1, 1], [0, 1]]) { const p = view.w ? view.ground(c[0] * view.w, c[1] * view.h) : null; if (!p) continue; ok++ ? g.lineTo(mp(p.x), mp(p.z)) : g.moveTo(mp(p.x), mp(p.z)); } g.closePath(); g.stroke();
}
let md = false; const mgo = e => { const r = mini.getBoundingClientRect(); return [(e.clientX - r.left) / r.width * 200 - 100, (e.clientY - r.top) / r.height * 200 - 100]; };
mini.addEventListener('contextmenu', e => e.preventDefault()); mini.addEventListener('pointerdown', e => { const [x, z] = mgo(e); if (e.button === 2) { const ids = men().map(u => u.id); if (ids.length) { game.order(ids, { t: marching ? 'move' : 'amove', x, z }); marching = false; A.ui('order'); } return; } md = true; mini.setPointerCapture(e.pointerId); go(x, z); }); mini.addEventListener('pointermove', e => { if (md) go(...mgo(e)); }); mini.addEventListener('pointerup', () => { md = false; });

/* ---------- system buttons ---------- */
function pause() { paused = !paused; $('bPause').textContent = paused ? 'Resume' : 'Pause'; $('bPause').classList.toggle('on', paused); if (paused) save(); }
$('bPause').onclick = e => { pause(); e.target.blur(); }; $('bSpeed').onclick = e => { speed = speed === 1 ? 2 : speed === 2 ? 3 : 1; e.target.textContent = speed + '×'; e.target.blur(); }; $('bSnd').onclick = e => { A.start(); A.mute(A.on); e.target.textContent = A.on ? 'Sound' : 'Muted'; e.target.blur(); }; $('bMenu').onclick = () => { save(); show('menu'); }; $('gx').onclick = () => { $('goals').hidden = true; };
document.querySelectorAll('[data-war]').forEach(b => b.onclick = () => { A.start(); A.ui('click'); war(+b.dataset.war); }); $('cont').onclick = () => { A.start(); try { const s = JSON.parse(saved()); war(s.level, S.Game.load(s.g)); } catch (e) { console.error(e); $('cont').hidden = true; } }; $('toKeys').onclick = e => { const k = $('keys'); k.hidden = !k.hidden; e.target.setAttribute('aria-expanded', !k.hidden); if (!k.hidden) k.scrollIntoView({ block: 'nearest' }); };

/* ---------- the proving ground ---------- */
const plural = k => ({ inf: 'Infantry', art: 'Artillery', rid: 'Riders', air: 'Airship' }[k]);
function enterLab() { show('lab'); let g = ''; $('slist').innerHTML = L.list.map((s, i) => (s.g !== g ? `<h3>${g = s.g}</h3>` : '') + `<button class="s" data-i="${i}">${s.name}</button>`).join(''); table(); $('ltd').open = innerWidth >= 1180; lab = lab || { i: 0, n: null }; pickLab(lab.i); }
function pickLab(i) { const s = L.list[i]; lab.i = i; lab.n = s.n; $('ln').value = s.n; document.querySelectorAll('#slist .s').forEach(b => b.classList.toggle('on', +b.dataset.i === i)); $('lname').textContent = s.name; $('lsays').textContent = 'The outline: ' + s.says; $('lres').textContent = ''; restart(); const l = view.look, c = s.pass ? [70, 16, 46, 1.35] : s.mesaA || s.mesaB ? [-7, -24, 62, 0] : [-34, 37, 56, 0]; l.x = l.tx = c[0]; l.z = l.tz = c[1]; l.d = l.td = c[2] * clamp(1180 / innerWidth, 1, 1.75); l.yaw = l.tyaw = c[3]; if (innerWidth < 1000) l.x = l.tx = c[0] - (s.pass ? 0 : 7); }
function restart() { const s = L.list[lab.i]; $('lnv').textContent = lab.n; game = L.build(s, (Math.random() * 1e6) | 0, lab.n); if (!view.game || view.game.map.name !== 'arena' || !view.sc) view.setGame(game, false); else { for (const [, g] of view.un) view.sc.remove(g); view.un.clear(); view.sel.clear(); view.game = game; view.fow = false; view.U.fowOn.value = 0; } acc = 0; lab.over = 0; tug(); }
function tug() { const s = L.list[lab.i], r = L.tally(game, s, lab.n), T = window.ThirstView.TEAM, f = (t, k, n, N, v) => `<div>${t ? 'Black' : 'White'} ${plural(k)}: ${n} of ${N} standing<b><i style="width:${v * 100}%;background:${t ? '#ff5b40' : '#59c8ff'}"></i></b></div>`; const h = f(0, s.a, r.na, r.N, r.a) + f(1, s.b, r.nb, r.M, r.b); if ($('ltug').innerHTML !== h) $('ltug').innerHTML = h; }
$('slist').onclick = e => { const b = e.target.closest('.s'); if (b) { A.start(); A.ui('click'); pickLab(+b.dataset.i); } }; $('lagain').onclick = restart; $('ln').oninput = e => { lab.n = +e.target.value; $('lres').textContent = ''; restart(); }; $('lspeed').onclick = e => { speed = speed === 1 ? 3 : 1; e.target.textContent = `Speed ${speed}×`; }; $('labMenu').onclick = () => { speed = 1; show('menu'); }; $('toLab').onclick = () => { A.start(); A.ui('click'); speed = 1; $('lspeed').textContent = 'Speed 1×'; enterLab(); };
$('lmany').onclick = async () => {
  const s = L.list[lab.i], n = lab.n, tok = lab.tok = {}, K = 30, bat = async (q, lab0) => { const R = []; for (let i = 0; i < K; i++) { R.push(L.run(q, 101 + i * 37, n)); if (i % 3 === 2) { $('lres').textContent = `${lab0} ${i + 1} of ${K}`; await new Promise(r => setTimeout(r)); if (lab.tok !== tok) return null; } } const av = f => R.reduce((x, r) => x + f(r), 0) / K, w0 = R.filter(r => r.win === 0).length, w1 = R.filter(r => r.win === 1).length; return { a: av(r => r.a), b: av(r => r.b), w0, w1, win: w0 > K * 0.7 ? 0 : w1 > K * 0.7 ? 1 : -1 }; };
  const r = await bat(s, 'Fighting'); if (!r) return; let B = null; if (s.base) { B = await bat(L.list.find(q => q.id === s.base), 'Fighting the comparison'); if (!B) return; } const pc = v => Math.round(v * 100) + '%', ok = s.want(r, B);
  $('lres').innerHTML = `<b style="color:${ok ? 'var(--poison)' : 'var(--blood)'}">${ok ? 'As the outline says.' : 'Not what the outline says.'}</b> ${plural(s.a)} won ${r.w0} and ${plural(s.b)} ${r.w1} of ${K}. Strength left on average: ${plural(s.a)} ${pc(r.a)}, ${plural(s.b)} ${pc(r.b)}${B ? `. In "${L.list.find(q => q.id === s.base).name}" it was ${pc(B.a)} and ${pc(B.b)}` : ''}.`;
};
const ROWS = [['inf', 'Infantry'], ['art', 'Artillery'], ['rid', 'Rider'], ['air', 'Airship'], ['tur', 'Turret']], COLS = [['a', 'Armour'], ['w', 'Weapon'], ['r', 'Range'], ['m', 'Move'], ['hp', 'Hit points'], ['rof', 'Seconds a shot']], ORIG = JSON.parse(JSON.stringify(S.SPEC));
function table() { $('labtab').innerHTML = `<table><tr><th></th>${COLS.map(c => `<th>${c[1]}</th>`).join('')}</tr>${ROWS.map(([k, n]) => `<tr><td>${n}</td>${COLS.map(([c]) => { const sp = c === 'hp' || c === 'rof'; if ((k === 'tur' && (sp || c === 'm')) || (k === 'air' && c === 'r')) return '<td></td>'; const v = sp ? S.SPEC[k][c] : S.TABLE[k][c], o = sp ? ORIG[k][c] : S.TABLE0[k][c]; return `<td><input id="t-${k}-${c}" type="number" min="0" max="200" step="${c === 'rof' ? 0.1 : 1}" value="${v}" class="${v !== o ? 'ch' : ''}" aria-label="${n} ${c}"></td>`; }).join('')}</tr>`).join('')}</table>`; }
$('labtab').addEventListener('change', e => { const [, k, c] = e.target.id.split('-'), v = Math.max(c === 'hp' ? 1 : c === 'rof' ? 0.2 : 0, +e.target.value || 0); if (c === 'hp' || c === 'rof') S.SPEC[k][c] = v; else S.TABLE[k][c] = v; e.target.value = v; e.target.classList.toggle('ch', v !== (c === 'hp' || c === 'rof' ? ORIG[k][c] : S.TABLE0[k][c])); $('lres').textContent = ''; restart(); });
$('lreset').onclick = () => { for (const k in S.TABLE0) Object.assign(S.TABLE[k], S.TABLE0[k]); for (const k in ORIG) { S.SPEC[k].hp = ORIG[k].hp; S.SPEC[k].rof = ORIG[k].rof; } table(); restart(); };

/* ---------- the clock ---------- */
let t0 = performance.now(), slow = 0, ui = 0, sv = 0;
function advance(dt) { acc = Math.min(acc + dt * speed, 0.4); while (acc >= 0.05) { acc -= 0.05; game.step(0.05); if (game.fx.length) { const f = game.fx; game.fx = []; for (const e of f) hear(e); } } }
function frame(now) {
  if (!window.__still) requestAnimationFrame(frame); tickFrame(Math.min(0.1, Math.max(0, (now - t0) / 1000))); t0 = now;
}
function tickFrame(dt) {
  if (mode === 'menu') { view.size(); view.r.setClearColor(0x0c0403); title.frame(dt, view.w || 1, view.h || 1); A.mood(0, 0, true); return; }
  const live = mode === 'lab' || !paused; keysMove(dt); if (live) advance(dt);
  if (mode === 'lab') { if (L.done(game, L.list[lab.i])) { lab.over = (lab.over || 0) + dt; } }
  view.showJets = mode === 'war' && (men().some(u => u.k === 'air') || placing === 'hangar' || (!$('tip').hidden && /Airship|Hangar/.test($('tip').textContent.slice(0, 8))));
  if (placing) hotPlot(px, py); view.hover = null; if (mode === 'war' && !placing && !drag && !pan) { const o = view.pick(px, py); if (o) view.hover = { id: o.id, x: o.x, z: o.z, r: o.ore ? 2.2 : o.mesa !== undefined ? S.BSPEC[o.k].rad + 0.8 : o.k === 'air' ? 3.4 : o.k === 'rid' ? 1.7 : 0.9, c: o.ore ? '#cfa8ff' : o.team === 1 ? '#ff6a52' : o.team === 2 ? '#d8c8a0' : '#ffffff' }; ov.style.cursor = o && men().length && (o.team === 1 || o.ore) ? 'crosshair' : marching ? 'crosshair' : 'default'; } else ov.style.cursor = placing ? 'crosshair' : 'default';
  view.frame(dt, live); ui += dt; if (ui > 0.2) { ui = 0; if (mode === 'war') { bars(); shop(); panel(); goals(); drawMini(); alarm(); } else tug(); const l = view.look; let near = 99; for (const u of game.units) if (u.k === 'air' && (mode === 'lab' || u.team === 0 || u.vs[0] === 2)) near = Math.min(near, hyp(u.x - l.x, u.z - l.z)); const s = game.storm; A.mood(s ? clamp(1.5 - hyp(l.x - s.x, l.z - s.z) / s.r, 0, 1) : 0, clamp(1 - near / 45, 0, 1), !live); }
  sv += dt; if (sv > 20) { sv = 0; save(); }
  if (dt > 0.045) slow += dt; else slow = Math.max(0, slow - dt * 0.5); if (slow > 5 && view.quality > 0.55) { view.quality -= 0.2; slow = 0; if (view.quality < 0.7) { view.sun.shadow.mapSize.set(1024, 1024); if (view.sun.shadow.map) { view.sun.shadow.map.dispose(); view.sun.shadow.map = null; } } }
}
document.addEventListener('visibilitychange', () => { if (document.hidden) save(); t0 = performance.now(); });
window.thirst = { get game() { return game; }, view, tickFrame, war, enterLab, pickLab, select, startPlace, show, lab: () => lab };
const hot = window.claude && window.claude.hot; if (hot && hot.snapshot) hot.snapshot(() => ({ mode, level, g: mode === 'war' && game && game.over < 0 ? JSON.parse(JSON.stringify(game.serialize())) : null, lab: lab ? lab.i : 0 }));
let began = false; function boot(d) { if (began) return; began = true; d = d || {}; show('menu'); if (d.mode === 'war' && d.g) try { war(d.level, S.Game.load(d.g)); pause(); } catch (e) { show('menu'); } else if (d.mode === 'lab') { lab = { i: d.lab || 0 }; enterLab(); } if (!window.__still) requestAnimationFrame(frame); }
if (hot && hot.ready) hot.ready(boot); else boot(hot && hot.data);
})();
