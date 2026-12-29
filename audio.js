/* THIRST: all sound is synthesised here; there are no recordings. */
(function (root) {
'use strict';
let A = null, master, noise, wind, windF, hum, humG, on = true; const last = {};
function start() {
  if (A) { if (A.state === 'suspended') A.resume(); return; }
  try { A = new (root.AudioContext || root.webkitAudioContext)(); } catch (e) { return; }
  const c = A.createDynamicsCompressor(); master = A.createGain(); master.gain.value = on ? 0.55 : 0; master.connect(c); c.connect(A.destination);
  noise = A.createBuffer(1, A.sampleRate * 2, A.sampleRate); const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const w = A.createBufferSource(); w.buffer = noise; w.loop = true; windF = A.createBiquadFilter(); windF.type = 'bandpass'; windF.frequency.value = 320; windF.Q.value = 0.7; wind = A.createGain(); wind.gain.value = 0.05; w.connect(windF); windF.connect(wind); wind.connect(master); w.start();
  hum = A.createOscillator(); hum.type = 'sawtooth'; hum.frequency.value = 46; const hf = A.createBiquadFilter(); hf.type = 'lowpass'; hf.frequency.value = 210; const trem = A.createGain(), lfo = A.createOscillator(), lg = A.createGain(); trem.gain.value = 0.6; lfo.frequency.value = 5.2; lg.gain.value = 0.4; lfo.connect(lg); lg.connect(trem.gain); humG = A.createGain(); humG.gain.value = 0; hum.connect(hf); hf.connect(trem); trem.connect(humG); humG.connect(master); hum.start(); lfo.start();
}
function out(v, pan) { const g = A.createGain(); g.gain.value = v; const p = A.createStereoPanner ? A.createStereoPanner() : null; if (p) { p.pan.value = Math.max(-0.8, Math.min(0.8, pan)); g.connect(p); p.connect(master); } else g.connect(master); return g; }
function nz(o, type, f0, f1, q, t, v, at = 0.004) { const s = A.createBufferSource(); s.buffer = noise; const f = A.createBiquadFilter(); f.type = type; f.Q.value = q; const n = A.currentTime; f.frequency.setValueAtTime(f0, n); f.frequency.exponentialRampToValueAtTime(Math.max(30, f1), n + t); const g = A.createGain(); g.gain.setValueAtTime(0.0001, n); g.gain.linearRampToValueAtTime(v, n + at); g.gain.exponentialRampToValueAtTime(0.0001, n + t); s.connect(f); f.connect(g); g.connect(o); s.start(n, Math.random()); s.stop(n + t + 0.05); }
function tn(o, type, f0, f1, t, v, at = 0.004, dl = 0) { const s = A.createOscillator(); s.type = type; const n = A.currentTime + dl; s.frequency.setValueAtTime(f0, n); s.frequency.exponentialRampToValueAtTime(Math.max(20, f1), n + t); const g = A.createGain(); g.gain.setValueAtTime(0.0001, n); g.gain.linearRampToValueAtTime(v, n + at); g.gain.exponentialRampToValueAtTime(0.0001, n + t); s.connect(g); g.connect(o); s.start(n); s.stop(n + t + 0.05); }
const FX = {
  arc: [90, o => { nz(o, 'highpass', 2600, 1200, 1, 0.13, 0.3); tn(o, 'square', 130, 70, 0.1, 0.12); }],
  weld: [120, o => nz(o, 'bandpass', 4200, 3000, 2, 0.09, 0.1)],
  plasma: [70, o => { tn(o, 'sawtooth', 420, 60, 0.32, 0.3); nz(o, 'lowpass', 1800, 200, 1, 0.3, 0.4); }],
  blast: [60, o => { nz(o, 'lowpass', 1100, 70, 1, 0.7, 0.9); tn(o, 'sine', 95, 32, 0.5, 0.7); }],
  twang: [60, o => { tn(o, 'triangle', 1250, 330, 0.11, 0.2); nz(o, 'highpass', 3500, 6000, 1, 0.05, 0.12); }],
  bolt: [80, o => { nz(o, 'highpass', 900, 5200, 1, 0.24, 0.6); tn(o, 'sawtooth', 70, 48, 0.25, 0.4); }],
  drop: [200, o => tn(o, 'sine', 820, 240, 1.3, 0.16, 0.1)],
  gas: [150, o => nz(o, 'highpass', 3200, 1500, 0.6, 2.2, 0.32, 0.05)],
  dome: [120, o => { tn(o, 'sine', 620, 540, 0.5, 0.2); tn(o, 'sine', 934, 800, 0.35, 0.1); }],
  domedown: [400, o => { tn(o, 'sawtooth', 900, 40, 1.5, 0.4); nz(o, 'bandpass', 3000, 200, 1, 1.4, 0.6); }],
  domeup: [400, o => { tn(o, 'sine', 180, 620, 1.1, 0.25, 0.2); }],
  die: [90, o => nz(o, 'bandpass', 700, 220, 2, 0.18, 0.3)],
  raze: [120, o => { nz(o, 'lowpass', 1500, 60, 1, 1.7, 1); tn(o, 'sine', 70, 26, 1.2, 0.8); }],
  impact: [200, o => { nz(o, 'lowpass', 2400, 40, 1, 2.6, 1.2); tn(o, 'sine', 80, 22, 2, 1); }],
  burn: [200, o => { tn(o, 'sawtooth', 1500, 500, 0.7, 0.12, 0.03); }]
};
const UI = { click: o => tn(o, 'triangle', 620, 480, 0.06, 0.16), order: o => { tn(o, 'triangle', 330, 440, 0.09, 0.16); }, no: o => tn(o, 'square', 170, 120, 0.16, 0.1), alarm: o => { tn(o, 'sine', 940, 700, 0.17, 0.2); tn(o, 'sine', 940, 700, 0.17, 0.2, 0.004, 0.22); }, attack: o => { tn(o, 'sawtooth', 240, 200, 0.3, 0.2); tn(o, 'sawtooth', 240, 200, 0.35, 0.2, 0.01, 0.38); }, built: o => { tn(o, 'sine', 440, 440, 0.16, 0.16); tn(o, 'sine', 660, 660, 0.3, 0.16, 0.004, 0.13); }, trained: o => tn(o, 'sine', 520, 560, 0.14, 0.13), win: o => [262, 330, 392, 523].forEach((f, i) => tn(o, 'triangle', f, f, 0.9, 0.2, 0.02, i * 0.2)), lose: o => [294, 262, 220, 147].forEach((f, i) => tn(o, 'triangle', f, f, 1, 0.2, 0.02, i * 0.28)) };
function play(k, dist, pan, d) { if (!A || !on || A.state !== 'running') return; const f = FX[k]; if (!f) return; const n = performance.now(); if (n - (last[k] || 0) < f[0]) return; const v = Math.pow(Math.max(0, 1 - dist / 95), 1.7) * (d < 32 ? 1 : 32 / d); if (v < 0.03) return; last[k] = n; f[1](out(v * 0.6, pan)); }
function ui(k) { if (!A || !on || A.state !== 'running') return; const n = performance.now(); if (n - (last['u' + k] || 0) < 60) return; last['u' + k] = n; UI[k](out(0.5, 0)); }
function mood(storm, ship, quiet) { if (!A) return; const n = A.currentTime; wind.gain.setTargetAtTime(quiet ? 0.02 : 0.045 + storm * 0.34, n, 0.6); windF.frequency.setTargetAtTime(280 + storm * 420 + Math.sin(n * 0.31) * 90, n, 0.8); humG.gain.setTargetAtTime(quiet ? 0 : ship * 0.2, n, 0.4); }
function mute(b) { on = !b; if (A) master.gain.setTargetAtTime(on ? 0.55 : 0, A.currentTime, 0.05); }
root.ThirstAudio = { start, play, ui, mood, mute, get on() { return on; } };
})(window);
