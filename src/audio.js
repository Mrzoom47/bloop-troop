/* Bloop Troop: WebAudio, everything synthesised */
(function () {
'use strict';
const FS = (globalThis.FS ||= {});

let ac = null, master = null, bus = null, noiseBuf = null, chaseGain = null;
let volume = 0.8, muted = false;
let creakT = 3, groanT = 8, heartT = 0, crankT = 0, bellT = 0, lastTick = -1;

const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const level = () => muted ? 0 : volume * 0.8;

/* disconnect a finished voice */
function cleanup(src, nodes) {
  src.onended = () => {
    try { src.disconnect(); } catch (e) { /* already gone */ }
    for (const n of nodes) { try { n.disconnect(); } catch (e) { /* already gone */ } }
  };
}
/* left and right placement */
function route(g, pan, nodes) {
  if (!pan || !ac.createStereoPanner) { g.connect(bus); return; }
  const p = ac.createStereoPanner(); p.pan.value = clamp(pan, -0.9, 0.9);
  g.connect(p); p.connect(bus); nodes.push(p);
}
/* the diver whose ears these are: your own, or the teammate you are watching */
const own = (run) => run?.world?.crew?.find((d) => d.isPlayer && d.slot === run.localSlot) || run?.world?.crew?.[0];
const ear = (run) => run?.viewing || own(run);

/* where a world point sits relative to the camera: -1 left, 1 right */
function panOf(run, x, y) {
  const p = ear(run);
  if (!p || typeof x !== 'number' || Math.hypot(x - p.x, y - p.y) < 30) return 0;
  return Math.sin(Math.atan2(y - p.y, x - p.x) - (FS.render?.yaw?.() ?? 0)) * 0.85;
}
/* one enveloped oscillator voice */
function tone(freq, dur, o) {
  if (!ac) return;
  const t = ac.currentTime + (o?.at || 0), v = Math.max(0.0002, o?.vol ?? 0.12), a = o?.attack ?? 0.012;
  const osc = ac.createOscillator(), g = ac.createGain();
  osc.type = o?.type || 'sine';
  osc.frequency.setValueAtTime(freq, t);
  if (o?.to) osc.frequency.exponentialRampToValueAtTime(Math.max(20, o.to), t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(v, t + a);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  const nodes = [g];
  if (o?.lp) {
    const f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = o.lp; f.Q.value = o.q || 0.7;
    osc.connect(f); f.connect(g); nodes.push(f);
  } else osc.connect(g);
  route(g, o?.pan, nodes);
  cleanup(osc, nodes);
  osc.start(t); osc.stop(t + dur + 0.05);
}
/* one filtered noise burst */
function hiss(dur, freq, o) {
  if (!ac) return;
  const t = ac.currentTime + (o?.at || 0), v = Math.max(0.0002, o?.vol ?? 0.1);
  const src = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
  src.buffer = noiseBuf; src.loop = true;
  f.type = o?.type || 'lowpass'; f.Q.value = o?.q || 0.8;
  f.frequency.setValueAtTime(freq, t);
  if (o?.to) f.frequency.exponentialRampToValueAtTime(o.to, t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(v, t + (o?.attack ?? 0.008));
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(f); f.connect(g);
  const nodes = [f, g];
  route(g, o?.pan, nodes);
  cleanup(src, nodes);
  src.start(t, Math.random()); src.stop(t + dur + 0.05);
}
function loopOsc(type, freq, gain, dest) {
  const o = ac.createOscillator(), g = ac.createGain();
  o.type = type; o.frequency.value = freq; g.gain.value = gain;
  o.connect(g); g.connect(dest); o.start();
  return g;
}
function lfo(freq, depth, param) {
  const o = ac.createOscillator(), g = ac.createGain();
  o.frequency.value = freq; g.gain.value = depth;
  o.connect(g); g.connect(param); o.start();
}

function init() {
  if (ac) { if (ac.state === 'suspended') ac.resume?.()?.catch?.(() => {}); return; }
  const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
  if (!AC) return;
  try {
    ac = new AC();
    master = ac.createGain(); master.gain.value = level();
    const comp = ac.createDynamicsCompressor();
    comp.threshold.value = -20; comp.knee.value = 24; comp.ratio.value = 5; comp.attack.value = 0.006; comp.release.value = 0.25;
    master.connect(comp); comp.connect(ac.destination);
    bus = ac.createGain(); bus.connect(master);

    noiseBuf = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
    const d = noiseBuf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < d.length; i++) { last = last * 0.6 + (Math.random() * 2 - 1) * 0.4; d[i] = last * 1.6; }

    /* station drone: two beating sines, a soft fifth and slow water wash */
    const drone = ac.createGain(); drone.gain.value = 0.0001; drone.connect(bus);
    drone.gain.setTargetAtTime(1, ac.currentTime, 1.5);
    loopOsc('sine', 49, 0.11, drone);
    loopOsc('sine', 49.6, 0.09, drone);
    lfo(0.07, 0.02, loopOsc('triangle', 73.5, 0.035, drone).gain);
    const wash = ac.createBufferSource(), lp = ac.createBiquadFilter(), wg = ac.createGain();
    wash.buffer = noiseBuf; wash.loop = true; lp.type = 'lowpass'; lp.frequency.value = 260; wg.gain.value = 0.07;
    wash.connect(lp); lp.connect(wg); wg.connect(drone); wash.start();
    lfo(0.09, 110, lp.frequency);

    /* chase layer: low pulsing strings, silent until needed */
    chaseGain = ac.createGain(); chaseGain.gain.value = 0; chaseGain.connect(bus);
    const slp = ac.createBiquadFilter(); slp.type = 'lowpass'; slp.frequency.value = 520; slp.Q.value = 1.2; slp.connect(chaseGain);
    const pulse = ac.createGain(); pulse.gain.value = 0.55; pulse.connect(slp);
    loopOsc('sawtooth', 73.4, 0.1, pulse);
    loopOsc('sawtooth', 74.1, 0.1, pulse);
    loopOsc('sawtooth', 110.3, 0.07, pulse);
    loopOsc('sawtooth', 155.6, 0.035, pulse);
    lfo(4.4, 0.45, pulse.gain);
  } catch (e) { ac = null; }
}

function setGain() { if (ac && master) master.gain.setTargetAtTime(level(), ac.currentTime, 0.05); }
function setVolume(v) { volume = clamp(Number(v) || 0, 0, 1); setGain(); }
function setMuted(b) { muted = !!b; setGain(); }

/* sounds */
function bellStrike(vol) {
  tone(392, 1.4, { vol });
  tone(392 * 2.76, 0.7, { vol: vol * 0.3 });
  tone(196, 1.6, { vol: vol * 0.7 });
  tone(392 * 5.4, 0.18, { vol: vol * 0.1 });
}
/* the Bloop Troop motif: D A G D-up when cleared; it sinks when the shift is lost */
function shiftTune(lost) {
  const notes = lost ? [293.66, 220, 196, 146.83] : [293.66, 440, 392, 587.33];
  const times = lost ? [0, 0.42, 0.84, 1.3] : [0, 0.17, 0.34, 0.62];
  for (let i = 0; i < 4; i++) {
    const d = i === 3 ? (lost ? 2.2 : 1.5) : (lost ? 0.7 : 0.45);
    tone(notes[i], d, { at: times[i], vol: 0.13, type: 'triangle', attack: 0.02, lp: lost ? 900 : 2200 });
    tone(notes[i] / 2, d, { at: times[i], vol: 0.07, attack: 0.04 });
  }
}
/* A short motif per diver: notes, when they start, how long they ring, and a voice. */
const MOTIFS = {
  skerry: { notes: [587.33, 739.99, 880, 1174.7, 987.77], at: [0, 0.09, 0.18, 0.3, 0.46], len: 0.22, type: 'triangle', lp: 3200 },
  brack: { notes: [146.83, 196, 174.61, 130.81], at: [0, 0.3, 0.5, 0.82], len: 0.55, type: 'triangle', lp: 900 },
  fenwick: { notes: [329.63, 493.88, 440, 369.99, 392], at: [0, 0.26, 0.44, 0.62, 0.95], len: 0.45, type: 'sine', lp: 2000 },
  wick: { notes: [1046.5, 1396.9, 1244.5, 1568], at: [0, 0.17, 0.42, 0.55], len: 0.2, type: 'sine', lp: 4000 },
  bubs: { notes: [261.63, 392, 261.63, 440, 523.25], at: [0, 0.14, 0.36, 0.5, 0.68], len: 0.2, type: 'sine', lp: 1800 },
  tilly: { notes: [440, 554.37, 659.25, 554.37, 830.61], at: [0, 0.15, 0.3, 0.52, 0.67], len: 0.3, type: 'triangle', lp: 2600 }
};
/* The Brined version is the same tune, slow, low, out of tune with itself and hollow. */
function motif(id, o) {
  const m = MOTIFS[id];
  if (!ac || !m) return;
  const hollow = !!o?.brined, slow = hollow ? 2.3 : 1, v = (o?.vol ?? 1) * (hollow ? 0.075 : 0.085);
  m.notes.forEach((f, i) => {
    const at = m.at[i] * slow, len = m.len * slow, pan = o?.pan;
    if (!hollow) {
      tone(f, len, { at, vol: v, type: m.type, lp: m.lp, attack: 0.012, pan });
      tone(f / 2, len, { at, vol: v * 0.35, attack: 0.03, pan });
      return;
    }
    const low = f / (f > 500 ? 4 : 2);
    tone(low, len * 1.4, { at, vol: v, type: 'sine', attack: 0.12, pan, to: low * 0.96 });
    tone(low * 1.035, len * 1.4, { at: at + 0.03, vol: v * 0.7, type: 'sine', attack: 0.14, pan, to: low * 0.985 });
    hiss(len * 1.2, low * 3, { at, type: 'bandpass', q: 14, vol: v * 1.4, attack: 0.15, pan });
  });
}
function bloops(n, at) {
  for (let i = 0; i < n; i++) {
    const f = 240 + Math.random() * 520;
    tone(f, 0.08, { at: at + i * 0.06 + Math.random() * 0.04, to: f * 1.8, vol: 0.035 });
  }
}

function onEvent(ev, run) {
  if (!ac || !ev) return;
  /* events far from the player are quieter */
  const p = ear(run);
  /* a teammate's gauge is theirs to hear */
  if (String(ev.type).startsWith('check') && ev.slot !== undefined && ev.slot !== (run?.localSlot ?? 0)) return;
  let near = 1;
  if (p && typeof ev.x === 'number') near = clamp(1 - (Math.hypot(ev.x - p.x, ev.y - p.y) - 80) / 620, 0.12, 1);
  const pan = panOf(run, ev.x, ev.y);
  switch (ev.type) {
    case 'brined': heard = {}; brinedCall(run, ev, pan); break;
    case 'sonar': tone(784, 1.3, { to: 740, vol: 0.14 * near, pan }); tone(784, 0.9, { at: 0.28, vol: 0.05 * near, pan }); break;
    case 'burst': tone(70, 0.5, { to: 32, vol: 0.28 * near, pan }); hiss(0.45, 1500, { to: 180, vol: 0.18 * near, pan }); break;
    case 'slam': tone(62, 0.6, { to: 30, vol: 0.32 * near, pan }); hiss(0.5, 420, { to: 70, vol: 0.2 * near, pan }); tone(233, 0.7, { vol: 0.04 * near, type: 'triangle', lp: 700, pan }); break;
    case 'step': hiss(0.11, 240, { vol: 0.11 * near }); break;
    case 'sprintstep': hiss(0.14, 420, { vol: 0.17 * near }); tone(80, 0.09, { vol: 0.07 * near, to: 52 }); break;
    case 'crank': if (crankT <= 0) ratchet(near); break;
    case 'checkstart': tone(660, 0.1, { vol: 0.09 }); tone(660, 0.1, { at: 0.11, vol: 0.09 }); lastTick = -1; break;
    case 'checkgood': tone(523.25, 0.25, { vol: 0.12 }); tone(783.99, 0.35, { at: 0.08, vol: 0.1 }); break;
    case 'checkperfect':
      tone(523.25, 0.4, { vol: 0.1 }); tone(783.99, 0.4, { at: 0.07, vol: 0.1 }); tone(1046.5, 0.4, { at: 0.14, vol: 0.1 }); break;
    case 'checkfail': tone(174, 0.5, { type: 'triangle', to: 87, vol: 0.2, lp: 600 }); hiss(0.4, 700, { vol: 0.16, to: 120 }); break;
    case 'pumpdone':
      tone(55, 1.6, { type: 'sawtooth', to: 165, vol: 0.14 * near, lp: 480, attack: 0.25 });
      hiss(1.4, 180, { type: 'bandpass', to: 900, vol: 0.09 * near, attack: 0.3 });
      bloops(9, 0.5); break;
    case 'brass': tone(1174.7, 0.16, { vol: 0.07 * near, type: 'triangle' }); tone(1568, 0.22, { at: 0.06, vol: 0.05 * near }); break;
    case 'spotted':
      if (String(ev.creature).startsWith('brined-')) { brinedCall(run, ev, pan); break; }
      tone(207, 0.5, { type: 'triangle', vol: 0.14, lp: 900, pan }); tone(220, 0.5, { type: 'triangle', vol: 0.12, lp: 900, pan }); break;
    case 'windup':
      if (ev.creature === 'brined-fenwick') tone(196, 0.9, { to: 392, vol: 0.11 * near, attack: 0.6, pan });
      tone(90, 0.6, { type: 'sawtooth', to: 240, vol: 0.12 * near, lp: 700, attack: 0.3, pan }); break;
    case 'lunge': hiss(0.35, 1400, { to: 200, vol: 0.2 * near, pan }); tone(150, 0.3, { to: 60, vol: 0.16 * near, pan }); break;
    case 'hit': tone(110, 0.45, { to: 40, vol: 0.3 * near }); hiss(0.6, 900, { to: 150, vol: 0.2 * near }); bloops(6, 0.08); break;
    case 'crewdown': tone(330, 0.9, { to: 110, vol: 0.12, type: 'triangle', lp: 700 }); bloops(8, 0.2); break;
    case 'alarm': bellStrike(0.15); bellT = 0.45; break;
    case 'bellopen': hiss(0.9, 1100, { type: 'bandpass', to: 260, vol: 0.12, attack: 0.1 }); tone(98, 0.5, { to: 65, vol: 0.18 }); break;
    case 'aboard': tone(130.8, 0.3, { vol: 0.18 * near }); hiss(0.2, 500, { vol: 0.1 * near }); break;
    case 'cleared': shiftTune(false); break;
    case 'lost': shiftTune(true); break;
    case 'ability': {
      const id = ev.id || ev.ability;
      if (id === 'jet') { hiss(0.45, 300, { type: 'bandpass', to: 1300, vol: 0.2 }); bloops(5, 0); }
      else if (id === 'patch') { hiss(0.5, 2200, { type: 'bandpass', q: 3, vol: 0.07 }); tone(392, 0.5, { at: 0.2, vol: 0.09 }); tone(587.33, 0.5, { at: 0.3, vol: 0.08 }); }
      else if (id === 'ping') { tone(880, 1.1, { vol: 0.13, to: 860 }); tone(880, 0.8, { at: 0.36, vol: 0.05 }); tone(880, 0.6, { at: 0.72, vol: 0.02 }); }
      else if (id === 'puff') { tone(110, 0.35, { to: 240, vol: 0.16 }); hiss(0.5, 500, { type: 'bandpass', to: 1500, vol: 0.14 }); bloops(8, 0.1); }
      else if (id === 'tune') { tone(440, 1.2, { vol: 0.09 }); tone(442.5, 1.2, { vol: 0.07 }); tone(660, 1, { at: 0.18, vol: 0.06 }); }
      else { hiss(1.2, 1600, { type: 'bandpass', q: 1.5, to: 900, vol: 0.12 }); tone(140, 0.25, { to: 70, vol: 0.15 }); }
      motif(run?.world?.crew?.find((d) => Math.hypot(d.x - ev.x, d.y - ev.y) < 4)?.id || own(run)?.id, { vol: 0.5 * near });
      break;
    }
    case 'item':
      if (ev.id === 'depthcharge') { tone(95, 0.9, { to: 30, vol: 0.34 }); hiss(1.1, 800, { to: 80, vol: 0.24 }); bloops(10, 0.2); }
      else if (ev.id === 'noisemaker') { for (let i = 0; i < 5; i++) tone(i % 2 ? 415 : 554, 0.14, { at: i * 0.11, type: 'triangle', vol: 0.12 * near, lp: 1800 }); }
      else if (ev.id === 'airflask') { hiss(0.8, 1800, { type: 'bandpass', to: 500, vol: 0.08, attack: 0.05 }); bloops(5, 0.1); }
      else { tone(440, 0.2, { vol: 0.09 }); tone(659, 0.3, { at: 0.09, vol: 0.08 }); }
      break;
    case 'stun': tone(520, 0.45, { to: 260, vol: 0.09 * near, pan }); tone(533, 0.45, { to: 250, vol: 0.07 * near, pan }); break;
  }
}

/* The Brined version of a diver's tune, at most once every eight seconds each. */
let heard = {};
function brinedCall(run, ev, pan) {
  const id = String(ev.creature?.id || ev.creature || '').replace(/^brined-/, '');
  const now = ac.currentTime;
  if (now - (heard[id] ?? -99) < 8) return;
  heard[id] = now;
  motif(id, { brined: true, pan });
}

/* Creatures nearby make small wet noises now and then, so ears can place them. */
let callT = 1.5;
function creatureCalls(w, p, dt) {
  callT -= dt;
  if (callT > 0) return;
  callT = 0.7 + Math.random() * 1.3;
  const near = (w.creatures || []).filter((c) => c.id !== 'lampwife' && c.state !== 'stunned' && c.state !== 'frozen' && Math.hypot(c.x - p.x, c.y - p.y) < 620);
  if (!near.length) return;
  const c = near[Math.floor(Math.random() * near.length)];
  const k = clamp(1 - Math.hypot(c.x - p.x, c.y - p.y) / 620, 0.15, 1), pan = panOf({ world: w, viewing: p }, c.x, c.y);
  const base = 90 + (c.id.length * 37 + c.id.charCodeAt(c.id.length - 1) * 11) % 160;
  tone(base, 0.22, { to: base * 0.62, vol: 0.075 * k, type: 'triangle', lp: 800, pan });
  tone(base * 1.5, 0.12, { at: 0.2, to: base * 2.1, vol: 0.035 * k, pan });
  hiss(0.18, 900, { at: 0.05, type: 'bandpass', q: 6, vol: 0.06 * k, pan });
}

function ratchet(near) {
  crankT = 0.19;
  hiss(0.04, 1500, { type: 'bandpass', q: 4, vol: 0.14 * near, attack: 0.002 });
  tone(132, 0.07, { vol: 0.09 * near, type: 'triangle' });
}

function chasingPlayer(c, p) {
  if (c.state !== 'chase' && c.state !== 'windup' && c.state !== 'lunge') return false;
  const g = c.target;
  if (g === undefined || g === null) return true;
  if (typeof g === 'number') return g === 0 || g === p.id;
  if (typeof g === 'string') return g === p.id || g === 'player';
  if (g === p || g.isPlayer || (g.id !== undefined && g.id === p.id)) return true;
  if (g.isPlayer === false) return false;
  return typeof g.x === 'number' && Math.hypot(g.x - p.x, g.y - p.y) < 40;
}

function update(run, dt) {
  if (!ac || ac.state !== 'running') return;
  dt = clamp(Number(dt) || 0, 0, 0.05);
  const w = run?.world, p = ear(run);
  const live = !!p && (run.phase === 'dive' || run.phase === 'alarm');

  creakT -= dt; groanT -= dt; crankT -= dt;
  if (creakT <= 0) {
    creakT = 4 + Math.random() * 9;
    const f = 160 + Math.random() * 220;
    for (let i = 0; i < 4; i++) tone(f * (1 + i * 0.02), 0.09, { at: i * 0.075 + Math.random() * 0.03, type: 'sawtooth', to: f * 0.86, vol: 0.022, lp: f * 2.4, q: 4 });
  }
  if (groanT <= 0) {
    groanT = 12 + Math.random() * 18;
    const f = 62 + Math.random() * 40;
    tone(f, 3.2, { type: 'sawtooth', to: f * (Math.random() < 0.5 ? 0.72 : 1.18), vol: 0.06, lp: 230, q: 5, attack: 1.1 });
    tone(f * 1.51, 2.6, { at: 0.3, vol: 0.02, to: f * 1.4, attack: 0.9 });
  }

  let chased = false, near = Infinity;
  if (live) {
    const cs = w.creatures || [];
    for (let i = 0; i < cs.length; i++) {
      const c = cs[i];
      if (c.state === 'stunned') continue;
      /* a still Lampwife gives nothing away */
      if ((c.id === 'lampwife' || c.type === 'lampwife') && c.state !== 'lunge') continue;
      const d = Math.hypot(c.x - p.x, c.y - p.y);
      if (d < near) near = d;
      if (chasingPlayer(c, p)) chased = true;
    }
  }

  /* chase layer: rises while called, and fades by itself if updates stop (pause) */
  const g = chaseGain.gain, now = ac.currentTime;
  g.cancelScheduledValues(now);
  g.setTargetAtTime(chased ? 0.55 : 0, now, chased ? 0.3 : 0.8);
  if (chased) g.setTargetAtTime(0, now + 0.4, 0.3);

  if (!live) return;

  if (near < 460) {
    heartT -= dt;
    if (heartT <= 0) {
      const k = clamp(1 - (near - 80) / 380, 0, 1);
      heartT = 1.15 - k * 0.72;
      const v = 0.08 + k * 0.17;
      tone(64, 0.16, { to: 42, vol: v });
      tone(58, 0.14, { at: 0.17, to: 38, vol: v * 0.7 });
    }
  } else heartT = 0;

  creatureCalls(w, p, dt);
  if (p.cranking && crankT <= 0) ratchet(0.75);

  /* gauge ticks follow the needle */
  let chk = null;
  const pumps = w.pumps || [];
  const slot = run.localSlot ?? 0;
  for (let i = 0; i < pumps.length; i++) {
    const c = pumps[i].checks ? pumps[i].checks[slot] : pumps[i].check;
    if (c) { chk = c; break; }
  }
  if (chk) {
    const step = Math.floor((chk.pos || 0) * 10);
    if (step !== lastTick) { lastTick = step; tone(1320 + step * 40, 0.03, { vol: 0.05, type: 'triangle', attack: 0.002 }); }
  } else lastTick = -1;

  if (run.phase === 'alarm') {
    bellT -= dt;
    if (bellT <= 0) {
      const left = w.alarmT ?? 30;
      bellT = left < 15 ? 0.75 : 1.7;
      bellStrike(left < 15 ? 0.12 : 0.085);
    }
  }
}

FS.audio = { init, setVolume, setMuted, onEvent, update, motif };
})();
