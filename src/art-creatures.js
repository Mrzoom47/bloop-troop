// The things living in Undertow Station, plus the pickup and flare. Forward is +X, right is +Z.
(function () {
  'use strict';
  const FS = globalThis.FS, T = globalThis.THREE, K = FS.artkit, C = K.C;
  const { X, sph, box, cyl, tor, cone, lathe, tube, ext, clamp, lerp, damp, smooth, TAU } = K;
  const HP = Math.PI / 2, cache = {};
  const once = (k, f) => (cache[k] ||= f());
  const V = (x, y, z) => new T.Vector3(x, y, z);

  // Weights that spread a shape over a straight chain of bones laid along -X.
  const chain = (name, x0, step, n) => (x) => { const f = clamp((x0 - x) / step, 0, n - 1), i = Math.min(n - 2, Math.floor(f)); return [[name + i, 1 - (f - i)], [name + (i + 1), f - i]]; };
  // Smoothed state weights shared by every creature.
  function mixer(list) {
    const w = {}; for (const k of list) w[k] = 0; let first = true;
    return { w, step(state, dt, rates = {}) { for (const k of list) { const on = state === k ? 1 : 0; w[k] = first ? on : damp(w[k], on, rates[k] || 7, dt); } first = false; } };
  }
  const STATES = ['idle', 'patrol', 'alert', 'chase', 'windup', 'lunge', 'rest', 'stunned'];
  // A ragged fin membrane between a spine line and a list of ray heights, in the XY plane.
  function ragFin(pts, depth = 0.012) { return ext(pts, depth, 0.008, false); }
  const wrap = (root, I, glow, update, extra = {}) => ({ root, update, glow, mesh: I.mesh, bones: I.b, dispose() { root.removeFromParent(); glow.dispose(); I.dispose(); }, ...extra });

  // ------------------------------------------------------------------ Hagmaw: a scoop of jaw with a small skull riding on it
  function hagmawRig() {
    const R = new K.Rig(0.022), skin = '#26383d', back = '#121f24', belly = '#5b4a55', pink = C.pink, tooth = '#e9e2c4';
    R.bone('body', null, 0, 1.0, 0).bone('head', 'body', 0.42, 0.02, 0).bone('jaw', 'head', -0.18, -0.12, 0);
    R.bone('s0', 'body', 0.2, 0, 0); for (let i = 1; i < 8; i++) R.bone('s' + i, 's' + (i - 1), -0.36, 0, 0);
    const W = chain('s', 0.2, 0.36, 8);
    // eel-like trunk: deep at the shoulder, whip-thin at the tail
    const trunk = tube([[0.52, 1.03, 0, 0.17], [0.2, 1.03, 0, 0.3], [-0.2, 1.02, 0, 0.32], [-0.7, 0.99, 0, 0.23], [-1.2, 0.97, 0, 0.15], [-1.75, 0.97, 0, 0.085], [-2.4, 0.98, 0, 0.02]], 16, 40, 0.74);
    R.soft(trunk, back, W, { grad: [skin, 1, 1.12, 0.84] });
    // torn dorsal sail and a long tail fin
    const sail = []; const N = 13;
    for (let i = 0; i <= N; i++) { const k = i / N, x = 0.12 - k * 1.7, h = (0.2 + 0.36 * Math.sin(k * 2.7) * (i % 2 ? 1 : 0.62)) * (i % 5 === 3 ? 0.6 : 1); sail.push([x - 0.1 * (i % 2), 1.2 - k * 0.14 + h]); }
    for (let i = 6; i >= 0; i--) { const k = i / 6; sail.push([0.12 - k * 1.7, 1.16 - k * 0.16]); }
    R.soft(ragFin(sail), '#33292f', W, { grad: [pink, 1, 1.38, 1.95], line: 0.014 });
    for (let i = 1; i < 12; i += 2) { const k = i / N, x = 0.12 - k * 1.7, h = 0.2 + 0.36 * Math.sin(k * 2.7); R.soft(tube([[x + 0.05, 1.15 - k * 0.15, 0, 0.022], [x - 0.1, 1.2 - k * 0.14 + h * 0.97, 0, 0.008]], 5, 5), skin, W, { line: 0.007 }); }
    R.soft(ragFin([[-1.75, 1.02], [-2.05, 1.34], [-2.18, 1.16], [-2.52, 1.42], [-2.55, 1.12], [-2.95, 1.05], [-2.6, 0.93], [-2.62, 0.68], [-2.3, 0.82], [-2.1, 0.62], [-1.75, 0.92]]), '#33292f', W, { grad: [pink, 0, -2.1, -3.0], line: 0.014 });
    // gill slits and flank lights
    for (const k of [-1, 1]) {
      for (let i = 0; i < 4; i++) R.soft(X(tube([[0, 0.12, 0, 0.008], [-0.045, 0, 0.03 * k, 0.02], [0, -0.13, 0, 0.006]], 6, 8), [0.24 - i * 0.1, 1.0, k * (0.225 - i * 0.002)]), pink, W, { glow: 0.9, line: 0.006 });
      for (let i = 0; i < 9; i++) { const x = -0.32 - i * 0.2, r = lerp(0.032, 0.012, i / 8); R.soft(X(sph(r, 8, 6), [x, 0.97, k * lerp(0.222, 0.045, i / 8)]), pink, W, { glow: 1.1, line: 0.005 }); }
      // ragged pectoral paddles
      R.bone('pec' + (k < 0 ? 'L' : 'R'), 'body', 0.02, -0.1, 0.2 * k);
      R.add('pec' + (k < 0 ? 'L' : 'R'), X(ragFin([[0.1, 0], [0.12, 0.2], [0.02, 0.42], [-0.08, 0.36], [-0.17, 0.56], [-0.24, 0.42], [-0.36, 0.46], [-0.28, 0.22], [-0.12, 0]]), [0, 0, 0], [k * HP * 0.8 + (k < 0 ? 0 : 0), 0, 0], [1, 1, 1]), '#33292f', { grad: [pink, 0, -0.1, -0.55], line: 0.014 });
    }
    // small bony skull
    R.add('head', X(K.deform(sph(1, 20, 14), (v) => { v.y *= v.y > 0 ? 1 - 0.35 * smooth(0.1, 1, v.x) : 0.55; v.z *= 1 - 0.3 * smooth(0, 1, v.x); }), [0.1, 0.1, 0], [0, 0, 0], [0.42, 0.25, 0.3]), skin, { grad: [back, 1, 1.1, 1.25] });
    for (const k of [-1, 1]) {
      R.add('head', X(sph(1, 12, 8), [0.14, 0.23, k * 0.19], [0, 0, -0.35], [0.16, 0.055, 0.085]), back, { line: 0.014 }); // heavy brow
      R.add('head', X(sph(0.085, 14, 10), [0.2, 0.175, k * 0.205]), '#1c0a12', { line: 0.01 });
      R.add('head', X(sph(0.058, 12, 9), [0.235, 0.18, k * 0.236]), '#ff6fa8', { glow: 1.7, line: 0 });
      R.add('head', X(cone(0.03, 0.17, 7), [-0.14, 0.27, k * 0.13], [k * 0.4, 0, 0.9]), tooth, { line: 0.01 });
    }
    // upper teeth: few, long and uneven
    const up = [0.19, 0.12, 0.23, 0.1, 0.26, 0.12, 0.2, 0.15, 0.22];
    up.forEach((h, i) => { const a = lerp(-1.35, 1.35, i / 8); R.add('head', X(cone(0.026, h, 6), [0.08 + Math.cos(a) * 0.37, 0.0 - h * 0.42, Math.sin(a) * 0.235], [Math.PI, 0, 0.14]), tooth, { line: 0.009 }); });
    // the scoop: far wider than the skull, lit from inside its throat
    const scoop = K.deform(new T.SphereGeometry(1, 30, 12, 0, TAU, HP, HP), (v) => { const f = Math.max(0, v.x); v.x *= 0.66; v.z *= 0.74 * (1 + 0.12 * f); v.y *= 0.42 * (1 - 0.35 * f); });
    R.add('jaw', X(scoop.clone(), [0.32, 0.02, 0]), skin, { grad: [belly, 1, 0.86, 0.55] });
    const inner = X(scoop.clone(), [0.32, 0.035, 0], [0, 0, 0], [0.93, 0.9, 0.93]); { const ix = inner.index.array; for (let i = 0; i < ix.length; i += 3) { const q = ix[i]; ix[i] = ix[i + 1]; ix[i + 1] = q; } const n = inner.attributes.normal; for (let i = 0; i < n.array.length; i++) n.array[i] *= -1; }
    R.add('jaw', inner, '#7a1238', { line: 0, glow: 0.55, grad: ['#ff3d8b', 1, 0.75, 0.55] });
    const lip = []; for (let i = 0; i <= 28; i++) { const a = lerp(-2.6, 2.6, i / 28); lip.push([0.32 + Math.cos(a) * 0.66, 0.03 + 0.06 * Math.max(0, Math.cos(a)), Math.sin(a) * 0.76, 0.038 + 0.014 * Math.abs(Math.sin(a))]); }
    R.add('jaw', tube(lip, 8, 50), back, { line: 0.018 });
    const low = [0.1, 0.3, 0.15, 0.24, 0.12, 0.36, 0.14, 0.2, 0.3, 0.13, 0.33, 0.12, 0.22, 0.16, 0.28, 0.11];
    low.forEach((h, i) => { const a = lerp(-1.9, 1.9, i / 15), lean = 0.32; R.add('jaw', X(X(cone(0.034, h, 6), [0, h * 0.45, 0], [0, 0, -lean]), [0.32 + Math.cos(a) * 0.66, 0.06 + 0.06 * Math.max(0, Math.cos(a)), Math.sin(a) * 0.76], [0, -a, 0]), tooth, { line: 0.01, grad: ['#a8886a', 1, 1.1, 0.92] }); });
    // barbels under the chin
    for (const k of [-1, 0, 1]) R.add('jaw', tube([[0.66, -0.18, 0.22 * k, 0.03], [0.76, -0.36, 0.26 * k, 0.02], [0.7, -0.52, 0.3 * k, 0.008]], 6, 8), belly, { line: 0.01, grad: [pink, 1, 0.55, 0.35] });
    return R.build(3.4, 0.9);
  }
  function hagmaw() {
    const I = once('hagmaw', hagmawRig).spawn({ rim: 0.55, rimC: '#8a3f6a', paint: 0.6, scale: 0.9 }), P = new K.Poser(I.b), M = mixer(STATES);
    const glow = K.glow(C.pink, 4.2, 0.8); glow.position.set(0.5, 0.05, 0); I.b.head.add(glow);
    let ph = Math.random() * 9, t = Math.random() * 9;
    function update(dt, st = {}) {
      dt = Math.min(dt || 0, 0.1); M.step(st.state || 'patrol', dt, { lunge: 16, windup: 9 }); const w = M.w; t += dt;
      const hunt = w.chase + w.lunge; ph += dt * (2.6 + (st.speed || 0) * 3.4 + hunt * 5) * (1 - 0.8 * w.stunned) * (1 - 0.6 * w.rest);
      P.zero();
      for (let i = 0; i < 8; i++) { const a = lerp(0.06, 0.3, i / 7) * (1 + 0.3 * hunt) * (1 - 0.7 * w.rest); P.r('s' + i, 0, a * Math.sin(ph - i * 0.72), i > 2 ? -0.05 * w.windup : 0); }
      P.r('body', 0.05 * Math.sin(ph * 0.5), -0.07 * Math.sin(ph), 0.02 * Math.sin(t * 1.3)); P.p('body', 0, 0.06 * Math.sin(t * 1.5), 0);
      P.r('head', 0, 0.12 * Math.sin(ph - 0.4), 0); const chew = Math.sin(t * 1.7);
      P.r('head', 0, 0.35 * Math.sin(t * 0.8), 0, w.patrol + w.idle); P.r('jaw', 0, 0, -0.12 - 0.07 * chew);
      P.r('body', 0, 0, 0.2, w.alert); P.p('body', 0, 0.12, 0, w.alert); P.r('head', 0.35 * Math.sin(t * 1.1), 0, 0.14, w.alert); P.r('jaw', 0.05 * Math.sin(t * 24), 0, -0.1, w.alert);
      P.r('jaw', 0, 0, -0.42 - 0.2 * Math.sin(t * 9), hunt); P.r('head', 0, 0, 0.24, hunt); P.p('body', 0, -0.1, 0, hunt);
      P.r('head', 0, 0, 0.5, w.windup); P.r('jaw', 0, 0, -0.72, w.windup); P.r('body', 0, 0, 0.26, w.windup); P.p('body', -0.3, 0.1, 0, w.windup);
      P.r('jaw', 0, 0, 0.24 + 0.14 * Math.sin(t * 11), w.rest); P.p('body', 0, -0.22, 0, w.rest); P.r('head', 0, 0, -0.18, w.rest);
      P.r('body', 0.75, 0, 0.12, w.stunned); P.p('body', 0, -0.12, 0, w.stunned); P.r('jaw', 0, 0, -0.5 + 0.06 * Math.sin(t * 13), w.stunned);
      for (const [s, k] of [['L', -1], ['R', 1]]) P.r('pec' + s, k * (0.2 + 0.35 * Math.sin(ph * 0.8 + 1)), k * 0.5 * hunt, 0);
      P.commit(14, dt);
      const g = 1 + 0.6 * hunt + 0.5 * w.windup - 0.7 * w.stunned - 0.25 * w.rest + 0.1 * Math.sin(t * 5);
      I.u.uGlow.value = g; I.u.uFlash.value = 0.12 * w.windup; glow.intensity = 0.8 * g;
    }
    update(0, {}); return wrap(I.root, I, glow, update);
  }

  // ------------------------------------------------------------------ The Hark: a blind pale ribbon behind two listening fans
  function harkRig() {
    const R = new K.Rig(0.018), pale = '#b9cfca', dark = '#3f6a72', cy = C.cyan;
    R.bone('body', null, 0, 1.15, 0); R.bone('s0', 'body', 0, 0, 0); for (let i = 1; i < 12; i++) R.bone('s' + i, 's' + (i - 1), -0.3, 0, 0); R.bone('head', 'body', 0.04, 0, 0).bone('jaw', 'head', 0.12, -0.07, 0);
    const W = chain('s', 0, 0.3, 12), Y = 1.15;
    // tall, thin ribbon body
    const rib = tube([[0.1, Y, 0, 0.13], [-0.2, Y - 0.02, 0, 0.17], [-0.9, Y - 0.03, 0, 0.19], [-1.8, Y - 0.03, 0, 0.15], [-2.7, Y - 0.02, 0, 0.09], [-3.5, Y, 0, 0.012]], 14, 60, 0.34);
    R.soft(rib, pale, W, { grad: [dark, 1, Y - 0.02, Y - 0.2] });
    // rippled edge fins, top and bottom
    for (const k of [1, -1]) {
      const p = [], n = 34;
      for (let i = 0; i <= n; i++) { const f = i / n, x = -0.12 - f * 3.3, base = lerp(0.12, 0.02, f), h = 0.16 * Math.sin(Math.min(1, f * 5 + 0.15) * HP) * (1 - f * 0.6); p.push([x, Y - 0.02 + k * (base + h * (i % 2 ? 1 : 0.72))]); }
      for (let i = 10; i >= 0; i--) { const f = i / 10; p.push([-0.12 - f * 3.3, Y - 0.02 + k * lerp(0.07, 0.0, f)]); }
      R.soft(ragFin(p, 0.006), dark, W, { grad: [cy, 1, Y + k * 0.17, Y + k * 0.31], glow: 0.28, line: 0.009 });
    }
    for (let i = 0; i < 15; i++) for (const k of [-1, 1]) R.soft(X(sph(1, 7, 5), [-0.3 - i * 0.2, Y - 0.02, k * lerp(0.062, 0.02, i / 14)], [0, 0, 0], [0.034, 0.011, 0.012]), cy, W, { glow: 1.2, line: 0 });
    // smooth blind head: a long porcelain wedge with nothing where the eyes should be
    R.add('head', X(K.deform(sph(1, 22, 16), (v) => { const f = smooth(-0.2, 1, v.x); v.y *= 1 - 0.55 * f; v.z *= 1 - 0.5 * f; if (v.y < 0) v.y *= 0.6; }), [0.2, 0.03, 0], [0, 0, 0], [0.42, 0.185, 0.165]), '#dfe9e2', { grad: [pale, 0, 0.3, -0.05] });
    for (const k of [-1, 1]) R.add('head', X(tube([[0, 0, 0, 0.012], [0.07, -0.022, 0, 0.018], [0.14, 0, 0, 0.01]], 6, 8), [0.2, 0.065, k * 0.135], [0, k * -0.22, -0.1]), '#8fa8a6', { line: 0.006 }); // sealed seams, not eyes
    R.add('jaw', X(K.deform(sph(1, 18, 10), (v) => { const f = smooth(-0.2, 1, v.x); v.z *= 1 - 0.5 * f; if (v.y > 0) v.y *= 0.2; }), [0.1, 0, 0], [0, 0, 0], [0.35, 0.075, 0.13]), pale);
    for (let i = 0; i < 9; i++) { const f = i / 8, a = lerp(-1.2, 1.2, f); R.add('jaw', X(cone(0.011, 0.075, 5), [0.1 + Math.cos(a) * 0.29, 0.03, Math.sin(a) * 0.072]), '#f4fbf5', { line: 0.004, glow: 0.2 }); }
    // ear fans: seven rays with scalloped web, folding at the root
    for (const [s, k] of [['L', -1], ['R', 1]]) {
      R.bone('fan' + s, 'head', -0.02, 0.05, 0.12 * k);
      for (let i = 0; i < 7; i++) {
        const b = 'ray' + s + i; R.bone(b, 'fan' + s, 0, 0, 0);
        const L = [0.52, 0.66, 0.76, 0.8, 0.74, 0.62, 0.46][i];
        // each petal lies in the YZ plane pointing +Y; update() spreads them round X
        const petal = ext([[0, 0], [0.05, L * 0.45], [0.125, L * 0.86], [0.06, L * 0.93], [0, L * 1.06], [-0.06, L * 0.93], [-0.125, L * 0.86], [-0.05, L * 0.45]], 0.008, 0.007);
        R.add(b, X(petal, [0, 0, 0], [0, HP, 0]), '#2f7d8a', { grad: [cy, 1, Y + L * 0.45, Y + L * 1.05], glow: 0.5, line: 0.011 });
        R.add(b, tube([[0.008, 0, 0, 0.02], [0.03, L * 0.5, 0, 0.014], [0.012, L * 1.04, 0, 0.006]], 6, 8), '#dfe9e2', { line: 0.006 });
        R.add(b, X(sph(0.024, 8, 6), [0.012, L * 1.06, 0]), cy, { glow: 1.6, line: 0.005 });
      }
      R.add('fan' + s, X(sph(1, 14, 10), [0.0, 0, 0.0], [0, 0, 0], [0.05, 0.11, 0.075]), pale, { line: 0.014 });
      R.add('fan' + s, X(sph(1, 10, 8), [0.045, 0, 0], [0, 0, 0], [0.02, 0.07, 0.045]), '#0b2a30', { line: 0 });
    }
    return R.build(3.9, 1);
  }
  function hark() {
    const I = once('hark', harkRig).spawn({ rim: 0.5, paint: 0.4 }), P = new K.Poser(I.b), M = mixer(STATES);
    const glow = K.glow(C.cyan, 3.8, 0.7); I.b.head.add(glow);
    let ph = Math.random() * 9, t = Math.random() * 9, ear = 0.3;
    function update(dt, st = {}) {
      dt = Math.min(dt || 0, 0.1); M.step(st.state || 'patrol', dt); const w = M.w; t += dt;
      const hunt = w.chase + w.lunge, noise = clamp(st.noise || 0); ph += dt * (2 + (st.speed || 0) * 3 + hunt * 6) * (1 - 0.85 * w.stunned);
      const want = clamp(0.28 + noise * 0.9 + w.alert * 0.72 + 0.06 * Math.sin(t * 2.3) - hunt * 0.35 - w.stunned * 0.4 - w.rest * 0.2, 0.05, 1.05);
      ear = damp(ear, want, want > ear ? 16 : 4, dt || 0.016);
      P.zero();
      for (let i = 0; i < 12; i++) {
        const a = lerp(0.05, 0.3, Math.min(1, i / 5)) * (1 - 0.35 * hunt) * (1 - 0.8 * w.stunned);
        // alert: the neck lifts into a tall question mark, tail coiling on the floor
        const rear = i === 0 ? 0.0 : i < 4 ? 0.34 : i < 7 ? -0.34 : 0;
        P.r('s' + i, 0.05 * Math.sin(t - i * 0.4), a * Math.sin(ph - i * 0.62) + (i > 6 ? 0.36 : 0) * w.alert, rear * (w.alert + 0.35 * (w.patrol + w.idle)) + 0.04 * Math.sin(t * 1.1 - i * 0.5));
      }
      P.p('body', 0, 0.09 * Math.sin(t * 1.2), 0); P.p('body', 0, 0.42, 0, w.alert); P.p('body', 0, -0.12, 0, hunt); P.p('body', 0, -0.85, 0, w.stunned); P.p('body', 0, -0.3, 0, w.rest);
      P.r('head', 0, -0.1 * Math.sin(ph), 0); P.r('head', 0.5 * Math.sin(t * 0.9), 0.6 * Math.sin(t * 0.63), -0.12, w.patrol + w.idle);
      P.r('head', 0.62 * Math.sign(Math.sin(t * 1.4)), 0.45 * Math.sign(Math.sin(t * 0.8)), -0.1, w.alert); // bird-like snaps of the head
      P.r('head', 0.9, 0, -0.5, w.stunned); P.r('jaw', 0, 0, -0.06 - 0.05 * Math.sin(t * 2)); P.r('jaw', 0, 0, -0.55 - 0.16 * Math.sin(t * 14), hunt); P.r('jaw', 0, 0, -0.3, w.stunned);
      const q = ear * 0.05 * Math.sin(t * 31) * (w.alert + noise);
      for (const [s, k] of [['L', -1], ['R', 1]]) {
        P.r('fan' + s, 0, k * lerp(1.25, 0.12, smooth(0.1, 0.9, ear)), lerp(0.35, 0, ear)); // swept back when folded, square on when flared
        for (let i = 0; i < 7; i++) P.r('ray' + s + i, k * (HP + (i - 3) * -lerp(0.09, 0.44, ear) + q * (i % 2 ? 1 : -1) + 0.03 * Math.sin(t * 3 + i)), 0, 0);
      }
      P.commit(w.alert > 0.5 ? 20 : 13, dt);
      const e = lerp(0.8, 1.2, ear); for (const s of ['L', 'R']) I.b['fan' + s].scale.setScalar(e);
      const g = 0.75 + 0.8 * ear + 0.4 * hunt - 0.7 * w.stunned; I.u.uGlow.value = g; glow.intensity = 0.55 * g;
    }
    update(0, {}); return wrap(I.root, I, glow, update);
  }

  // ------------------------------------------------------------------ brass pickup, and the Lampwife who copies it
  function pickupGeo() {
    const A = new K.Acc(0.012), br = '#e0a63f', dk = '#8f5d20';
    // a little valve handwheel tied to two spare hex nuts
    A.add(X(tor(0.13, 0.03, 26, 9), [0, 0, 0]), br); A.add(X(cyl(0.05, 0.05, 0.085, 6), [0, 0, 0], [HP, 0, 0]), dk);
    for (let i = 0; i < 4; i++) A.add(X(box(0.032, 0.15, 0.03, 0.01), [0.058 * Math.cos(i * HP), 0.058 * Math.sin(i * HP), 0], [0, 0, i * HP - HP]), br, { line: 0.007 });
    for (let i = 0; i < 8; i++) A.add(X(sph(0.032, 8, 6), [Math.cos(i * TAU / 8 + 0.39) * 0.142, Math.sin(i * TAU / 8 + 0.39) * 0.142, 0]), br, { line: 0.007 });
    A.add(X(ext([0, 1, 2, 3, 4, 5].map((i) => [Math.cos(i * TAU / 6) * 0.075, Math.sin(i * TAU / 6) * 0.075]), 0.05, 0.008, false, [[...Array(10)].map((_, i) => [Math.cos(-i * TAU / 10) * 0.036, Math.sin(-i * TAU / 10) * 0.036])]), [0.1, -0.15, 0.04], [0.5, 0.5, 0.2]), '#f0c266');
    A.add(X(ext([0, 1, 2, 3, 4, 5].map((i) => [Math.cos(i * TAU / 6) * 0.055, Math.sin(i * TAU / 6) * 0.055]), 0.045, 0.007, false, [[...Array(10)].map((_, i) => [Math.cos(-i * TAU / 10) * 0.026, Math.sin(-i * TAU / 10) * 0.026])]), [-0.08, -0.16, -0.03], [-0.4, 0.7, 0]), dk);
    A.add(X(sph(0.022, 6, 5), [0, 0, 0.05]), '#fff2c4', { glow: 1, line: 0 });
    return A.geometry();
  }
  function pickup() {
    const geo = once('pickup', pickupGeo), root = new T.Group(), spin = new T.Group(), mat = K.inkMat({ rim: 0.6, rimC: '#ffcf78', paint: 0.35, scale: 3 });
    const m = new T.Mesh(geo, mat); m.castShadow = true; spin.add(m); root.add(spin);
    const h = K.halo('#ffc765', 0.85, 0.34); spin.add(h);
    const star = new T.Mesh(once('glint', () => { const s = new T.Shape(); for (let i = 0; i < 8; i++) { const a = i * TAU / 8, r = i % 2 ? 0.014 : 0.12; s[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r); } return new T.ShapeGeometry(s); }), once('glintM', () => new T.MeshBasicMaterial({ color: '#fff4cf', transparent: true, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide })));
    star.renderOrder = 6; star.onBeforeRender = (r, s, cam) => { star.quaternion.copy(cam.quaternion); star.updateMatrixWorld(true); star.modelViewMatrix.multiplyMatrices(cam.matrixWorldInverse, star.matrixWorld); }; root.add(star);
    const glow = K.glow('#ffb84d', 1.7, 0.55); spin.add(glow);
    let t = Math.random() * 6;
    const update = (dt, st) => {
      t += Math.min(dt || 0, 0.1);
      spin.position.y = 0.42 + 0.05 * Math.sin(t * 2.1); spin.rotation.set(0.12 * Math.sin(t * 1.4), t * 1.5, 0.22);
      const k = Math.max(0, 1 - Math.abs(((t * 0.55) % 1) - 0.5) * 7); star.position.set(0.09, spin.position.y + 0.1, 0.06); star.scale.setScalar(Math.max(0.001, k)); h.material.opacity = 0.3 + 0.07 * Math.sin(t * 3.1);
    };
    update(0); return { root, update, glow, spin, dispose() { root.removeFromParent(); glow.dispose(); mat.dispose(); h.material.dispose(); } };
  }

  function lampwifeRig() {
    const R = new K.Rig(0.02), skin = '#1f3f40', dk = '#10282b', gum = '#6b2f4c', tooth = '#f0ecd0', ac = C.acid;
    R.bone('body', null, 0, 0.1, 0).bone('up', 'body', -0.25, 0.05, 0).bone('maw', 'up', 0.35, 0.04, 0);
    // flat ray-like mantle with a tattered lace hem
    const mant = K.deform(new T.SphereGeometry(1, 48, 14), (v) => { const a = Math.atan2(v.z, v.x), r = Math.hypot(v.x, v.z), hem = 1 + 0.09 * Math.sin(a * 11) * smooth(0.6, 1, r) + 0.05 * Math.sin(a * 23); v.x *= 0.98 * hem; v.z *= 0.92 * hem; v.y *= 0.2 * (1 - 0.55 * smooth(0.3, 1, r)); });
    R.add('up', X(mant, [0.22, 0, 0]), skin, { grad: [dk, 1, 0.2, 0.06] });
    for (let i = 0; i < 22; i++) { const a = 0.7 + (i / 21) * (TAU - 1.4), r = 0.93, l = 0.2 + 0.16 * ((i * 7) % 5) / 4; R.add('up', X(tube([[0, 0, 0, 0.03], [l * 0.6, -0.025, 0.03, 0.02], [l, 0.0, -0.03, 0.006]], 6, 6), [0.22 + Math.cos(a) * r, -0.01, Math.sin(a) * r * 0.93], [0, -a, 0]), dk, { line: 0.008, grad: [ac, 0, 9, 10] }); }
    // seven-ribbed trap mouth: a ring of petals, each tipped with a long tooth
    R.add('maw', X(sph(1, 24, 10), [0, 0.06, 0], [0, 0, 0], [0.42, 0.09, 0.42]), gum, { glow: 0.12 });
    R.add('maw', X(sph(1, 20, 8), [0, 0.13, 0], [0, 0, 0], [0.27, 0.045, 0.27]), '#1a0710', { line: 0 });
    for (let i = 0; i < 9; i++) {
      const b = 'p' + i, a = (i / 9) * TAU + 0.35; R.bone(b, 'maw', Math.cos(a) * 0.36, 0.08, Math.sin(a) * 0.36);
      const m = K.mat([0, 0, 0], [0, -a, 0]), G = (g, c, o) => { g.applyMatrix4(m); R.add(b, g, c, o); };
      G(X(sph(1, 12, 8), [0.13, 0, 0], [0, 0, 0], [0.24, 0.062, 0.145]), skin, {}); G(X(sph(1, 10, 6), [0.12, 0.035, 0], [0, 0, 0], [0.2, 0.05, 0.105]), gum, { line: 0, glow: 0.14 });
      const L = i % 2 ? 0.42 : 0.62;
      G(tube([[0.27, 0.0, 0, 0.042], [0.27 + L * 0.5, 0.05, 0, 0.032], [0.27 + L, 0.2, 0, 0.004]], 7, 10), tooth, { line: 0.012 });
      for (const k of [-1, 1]) G(X(cone(0.022, 0.16, 6), [0.17, 0.09, k * 0.085], [0, 0, 0.2]), tooth, { line: 0.007 });
    }
    // two bulging, mismatched eyes set behind the mouth
    for (const [k, r] of [[-1, 0.105], [1, 0.08]]) {
      R.bone(k < 0 ? 'eL' : 'eR', 'up', -0.16, 0.13, k * 0.3); const b = k < 0 ? 'eL' : 'eR';
      R.add(b, X(sph(r * 1.25, 14, 10), [0, 0, 0], [0, 0, 0], [1, 0.8, 1]), dk); R.add(b, X(sph(r, 14, 10), [r * 0.38, r * 0.45, 0]), ac, { glow: 1.1, line: 0 }); R.add(b, X(sph(1, 8, 6), [r * 1.12, r * 0.92, 0], [0, 0, 0.7], [r * 0.3, r * 0.62, r * 0.14]), '#0a1410', { line: 0 });
    }
    // a bridal train of thin fins
    for (let i = -2; i <= 2; i++) { R.bone('tr' + (i + 2), 'up', -0.68, 0, i * 0.2); R.add('tr' + (i + 2), X(ext([[0, 0.05], [-0.35, 0.1], [-0.72, 0.05], [-0.95, 0.09], [-0.8, -0.02], [-0.96, -0.09], [-0.6, -0.08], [-0.3, -0.1], [0, -0.05]], 0.01, 0.008), [0, 0, 0], [HP, i * 0.22, 0]), skin, { grad: [ac, 0, -1.4, -2.2], line: 0.01 }); }
    return R.build(2.6, 0.6);
  }
  function lampwife() {
    const I = once('lampwife', lampwifeRig).spawn({ rim: 0.5, rimC: '#9fae4a', paint: 0.7, transparent: true }), P = new K.Poser(I.b), M = mixer(STATES);
    const lure = pickup(); I.root.add(lure.root);
    const stalk = new T.Mesh(new T.CylinderGeometry(0.012, 0.02, 1, 6), new T.MeshBasicMaterial({ color: '#1f3f40', transparent: true, opacity: 0 })); I.root.add(stalk);
    let t = Math.random() * 9, vis = 0; const p0 = V(), p1 = V(), d = V();
    function update(dt, st = {}) {
      dt = Math.min(dt || 0, 0.1); const s = st.state || 'idle'; M.step(s, dt, { lunge: 22, windup: 12, rest: 5 }); const w = M.w; t += dt;
      const bare = s === 'windup' ? 0.75 : s === 'lunge' ? 1 : s === 'rest' ? 0.55 : s === 'stunned' ? 0.9 : s === 'chase' || s === 'alert' ? 0.4 : 0;
      vis = damp(vis, bare, bare > vis ? 16 : 1.8, dt || 0.016); if (vis < 0.004) vis = 0;
      P.zero(); const snap = Math.sin(t * 26), hid = clamp(1 - w.windup - w.lunge - w.rest - w.stunned);
      for (let i = 0; i < 9; i++) {
        const a = (i / 9) * TAU + 0.35, lift = -0.02 * hid + 0.75 * w.windup + (1.12 + 0.5 * snap) * w.lunge + (0.35 + 0.12 * Math.sin(t * 5 + i)) * w.rest + 0.2 * w.stunned;
        P.r('p' + i, -Math.sin(a) * lift, 0, Math.cos(a) * lift); // hinge about the ring tangent, teeth closing inward
      }
      P.r('up', 0, 0, 0.04 * Math.sin(t * 1.3)); P.r('up', 0, 0, 0.42, w.windup); P.p('body', -0.1, 0.32, 0, w.windup);
      P.r('up', 0, 0, -0.35, w.lunge); P.p('body', 0.1, 0.85, 0, w.lunge); P.r('maw', 0, 0, -0.95, w.lunge); P.r('maw', 0, 0, -0.1, w.windup);
      P.r('up', 0, 0, 0.05 * Math.sin(t * 6), w.rest); P.r('body', 0.25 * Math.sin(t * 9), 0, 0, w.stunned);
      for (let i = 0; i < 5; i++) P.r('tr' + i, 0, 0.14 * Math.sin(t * (2 + 9 * w.lunge) + i), 0.1 * Math.sin(t * 1.7 + i) + 0.25 * w.lunge);
      P.commit(20, dt);
      const a = vis; I.mat.opacity = a; I.mesh.visible = a > 0; I.mesh.castShadow = a > 0.5; I.mat.depthWrite = a > 0.5; I.u.uGlow.value = 1 + 0.8 * w.lunge;
      lure.update(dt, st);
      // the lure drops its act only when she strikes
      const str = w.lunge + w.windup * 0.25 + w.stunned; lure.root.position.set(1.15 * w.lunge, 0.9 * w.lunge, 0); lure.root.rotation.z = 0.6 * snap * w.lunge;
      stalk.visible = a > 0.02; stalk.material.opacity = a;
      p0.set(-0.25, 0.25 + 0.75 * w.lunge, 0); p1.copy(lure.root.position); p1.y += 0.36; d.subVectors(p1, p0); stalk.position.copy(p0).addScaledVector(d, 0.5); stalk.scale.y = d.length(); stalk.quaternion.setFromUnitVectors(V(0, 1, 0), d.normalize());
      const g = lure.glow; g.color.set(str > 0.5 ? C.acid : '#ffb84d'); g.radius = 1.7 + 2.6 * clamp(str); g.intensity = 0.55 + 0.7 * clamp(str);
    }
    update(0, {}); return { root: I.root, update, glow: lure.glow, mesh: I.mesh, bones: I.b, dispose() { I.root.removeFromParent(); lure.dispose(); I.dispose(); stalk.geometry.dispose(); stalk.material.dispose(); } };
  }

  // ------------------------------------------------------------------ Veil: a drowned lantern of glassy skin
  const VEIL_V = `uniform float t, beat, sag; varying vec3 n; varying vec3 v; varying vec3 o; varying float fd;
    void main(){ vec3 p = position; float low = smoothstep(.62, 0., p.y); float a = atan(p.z,p.x);
      float sq = 1. - beat*.2*low + .06*low*sin(a*8.+t*1.3) + .035*sin(a*3.-t*.9); p.xz *= sq; p.y += beat*.1*(1.-low) - low*.07*sin(a*8.+t*1.3) - sag*(1.-low)*.3;
      vec4 m = modelViewMatrix*vec4(p,1.); n = normalize(normalMatrix*normal); v = normalize(-m.xyz); o = position; fd = -m.z; gl_Position = projectionMatrix*m; }`;
  const VEIL_F = `uniform float t, k; uniform vec3 fogColor; varying vec3 n; varying vec3 v; varying vec3 o; varying float fd;
    void main(){ float f = 1.-abs(dot(n,v)); float a = atan(o.z,o.x); float rib = smoothstep(.86,1.,cos(a*12.)); float ring = smoothstep(.08,.0,abs(o.y-.12))+smoothstep(.03,.0,abs(o.y-.3));
      float spots = smoothstep(.75,.95, sin(a*24.)*sin(o.y*34.+a*2.));
      float al = .1 + .55*smoothstep(.45,.95,f) + .3*rib*(1.-smoothstep(.5,.75,o.y)) + .3*ring + .18*spots;
      vec3 c = mix(vec3(.05,.32,.36), vec3(.55,.98,1.), smoothstep(.35,.95,f)*.75 + rib*.4 + ring*.6 + spots*.4); c *= .8+.2*sin(t*2.-o.y*7.);
      float fg = exp(-fd*fd*.0011); gl_FragColor = vec4(c*k, al*fg*min(k,1.)); }`;
  function veilRig() {
    const R = new K.Rig(0.012), cy = C.cyan, col = '#8fd6dc';
    R.bone('body', null, 0, 1.75, 0);
    // knotted heart hanging in the bell
    R.add('body', X(K.deform(sph(1, 18, 14), (v) => { const a = Math.atan2(v.z, v.x); const f = 1 + 0.22 * Math.sin(a * 5 + v.y * 3); v.x *= f; v.z *= f; }), [0, 0.2, 0], [0, 0, 0], [0.2, 0.26, 0.2]), '#1c7f8c', { glow: 0.9, grad: [cy, 1, 1.8, 2.15] });
    for (let i = 0; i < 4; i++) { const a = i * HP + 0.4; R.add('body', X(tor(0.12, 0.022, 14, 6, 4.4), [Math.cos(a) * 0.22, 0.4, Math.sin(a) * 0.22], [HP - 0.4, 0, a]), '#e6ffff', { glow: 1, line: 0 }); }
    const N = 9;
    for (let i = 0; i < N; i++) {
      const a = (i / N) * TAU, inner = i % 3 === 0, r = inner ? 0.16 : 0.5, len = inner ? 0.24 : 0.3 + 0.05 * ((i * 5) % 3);
      R.bone('t' + i + '_0', 'body', Math.cos(a) * r, inner ? 0 : 0.03, Math.sin(a) * r); for (let j = 1; j < 5; j++) R.bone('t' + i + '_' + j, 't' + i + '_' + (j - 1), 0, -len, 0);
      const [x, y, z] = R.wpos[R.idx['t' + i + '_0']];
      const th = inner ? 0.062 : 0.018, pts = []; for (let j = 0; j <= 12; j++) pts.push([x + (inner ? 0.035 * Math.sin(j * 2.2) : 0), y - len * 4 * j / 12, z + (inner ? 0.035 * Math.cos(j * 2.2) : 0), lerp(th, 0.006, j / 12)]);
      const w = (_, yy) => { const f = clamp((y - yy) / len, 0, 4), q = Math.min(3, Math.floor(f)); return [['t' + i + '_' + q, 1 - (f - q)], ['t' + i + '_' + (q + 1), f - q]]; };
      R.soft(tube(pts, inner ? 7 : 5, 26, inner ? 0.35 : 1), inner ? col : '#4fb8c4', w, { glow: inner ? 0.35 : 0.5, line: inner ? 0.01 : 0, grad: [cy, 1, 1, 0.2] });
      if (!inner) for (let j = 2; j < 12; j += 2) R.soft(X(sph(0.021, 6, 5), [pts[j][0], pts[j][1], pts[j][2]]), '#d9ffff', w, { glow: 1.1, line: 0 });
    }
    return R.build(2.4, 1.2);
  }
  function veil() {
    const I = once('veil', veilRig).spawn({ rim: 0.2, paint: 0.2 }), P = new K.Poser(I.b), M = mixer(STATES); I.mesh.castShadow = false;
    const geo = once('veilBell', () => lathe([[0, 0.78], [0.3, 0.74], [0.52, 0.6], [0.66, 0.38], [0.7, 0.16], [0.74, 0.02], [0.8, -0.07]], 72, 26));
    const mat = new T.ShaderMaterial({ vertexShader: VEIL_V, fragmentShader: VEIL_F, transparent: true, depthWrite: false, side: T.DoubleSide, uniforms: { t: { value: 0 }, beat: { value: 0 }, sag: { value: 0 }, k: { value: 1 }, fogColor: { value: new T.Color() } } });
    const bell = new T.Mesh(geo, mat); bell.renderOrder = 4; I.b.body.add(bell);
    const glow = K.glow(C.cyan, 4.6, 0.85); I.b.body.add(glow);
    let t = Math.random() * 9;
    function update(dt, st = {}) {
      dt = Math.min(dt || 0, 0.1); M.step(st.state || 'patrol', dt); const w = M.w, near = w.chase + w.lunge; t += dt * (1 - 0.6 * w.stunned) * (1 + 0.6 * near);
      const c = (t * 0.42) % 1, beat = Math.pow(Math.max(0, Math.sin(Math.min(1, c * 2.2) * Math.PI)), 1.5) * (1 - 0.8 * w.stunned);
      P.zero(); P.p('body', 0, 0.16 * beat + 0.08 * Math.sin(t * 0.9), 0); P.r('body', 0.09 * Math.sin(t * 0.7), 0, -0.1 - 0.08 * Math.sin(t * 0.53)); P.p('body', 0, -0.75, 0, w.stunned); P.r('body', 0.6, 0, 0, w.stunned);
      for (let i = 0; i < 9; i++) for (let j = 0; j < 5; j++) { const a = (i / 9) * TAU, out = j === 0 ? 0.22 * beat : 0; P.r('t' + i + '_' + j, 0.13 * Math.sin(t * 1.3 - j * 0.8 + i * 1.7) - Math.sin(a) * out, 0, 0.13 * Math.cos(t * 1.1 - j * 0.75 + i) + Math.cos(a) * out - 0.07 * (st.speed || 0.5) + (j > 0 ? 0.16 * near : 0)); }
      P.commit(8, dt); const g = 0.85 + 0.45 * beat + 0.4 * near - 0.6 * w.stunned;
      I.mesh.castShadow = bell.castShadow = false; mat.uniforms.t.value = t; mat.uniforms.beat.value = beat; mat.uniforms.sag.value = w.stunned; mat.uniforms.k.value = g; I.u.uGlow.value = g; glow.intensity = 0.8 * g;
    }
    update(0, {}); return wrap(I.root, I, glow, update, { dispose() { I.root.removeFromParent(); glow.dispose(); I.dispose(); mat.dispose(); } });
  }

  // ------------------------------------------------------------------ Tallyman: a hermit of a crab that keeps the helmets
  function tallymanRig() {
    const R = new K.Rig(0.022), sh = '#4f5a3c', dk = '#2b3426', leg = '#6d6a45', ac = C.acid, bone = C.bone, brass = '#b98132';
    R.bone('body', null, 0, 0.62, 0);
    R.add('body', X(K.deform(sph(1, 30, 18), (v) => { const a = Math.atan2(v.z, v.x), r = Math.hypot(v.x, v.z), f = 1 + 0.045 * Math.sin(a * 13) * smooth(0.7, 1, r); v.x *= f; v.z *= f; if (v.y < 0) v.y *= 0.6; v.y += 0.06 * Math.sin(v.x * 5) * Math.cos(v.z * 6); }), [0, 0, 0], [0, 0, 0], [0.62, 0.3, 0.78]), sh, { grad: [dk, 1, 0.62, 0.45] });
    for (let i = 0; i < 9; i++) { const a = lerp(-2.0, 2.0, i / 8); R.add('body', X(cone(0.05, 0.16, 6), [Math.cos(a) * 0.62, 0.03, Math.sin(a) * 0.78], [0, -a, -HP]), leg, { line: 0.012 }); }
    // mouth palps, always working
    for (const k of [-1, 1]) { R.bone('pal' + (k < 0 ? 'L' : 'R'), 'body', 0.55, -0.07, 0.09 * k); R.add('pal' + (k < 0 ? 'L' : 'R'), tube([[0, 0, 0, 0.045], [0.12, -0.06, 0.05 * k, 0.04], [0.14, -0.2, 0.0, 0.014]], 7, 8), leg, { line: 0.012 }); }
    // helmets: three different makes, each cracked, each with something looking out
    const helm = (nm, x, y, z, s, color, ry, tilt, kind) => {
      R.bone(nm, 'body', x, y, z); const m = K.mat([0, 0, 0], [tilt, ry, 0], s), G = (g, c, o = {}) => { g.applyMatrix4(m); R.add(nm, g, c, o); };
      if (kind === 'round') { G(X(K.deform(sph(0.3, 24, 18), (v) => { v.x = Math.min(v.x, 0.21); }), [0, 0.26, 0]), color); G(X(tor(0.3, 0.03, 24, 6, Math.PI), [0, 0.26, 0], [0, HP, 0]), dk, { line: 0.01 }); }
      else if (kind === 'tall') G(lathe([[0, 0.56], [0.12, 0.55], [0.22, 0.47], [0.26, 0.34], [0.26, 0.02], [0.3, -0.02]], 22), color);
      else { G(lathe([[0, 0.45], [0.18, 0.43], [0.32, 0.32], [0.34, 0.2], [0.27, 0.06], [0.3, 0.0]], 8), color); }
      G(X(tor(0.27, 0.042, 22, 7), [0, 0.02, 0], [HP, 0, 0]), brass);
      const px = kind === 'round' ? 0.21 : kind === 'tall' ? 0.245 : 0.3;
      G(X(tor(0.14, 0.032, 20, 7), [px, 0.27, 0], [0, HP, 0]), brass); G(X(sph(1, 16, 10), [px - 0.01, 0.27, 0], [0, 0, 0], [0.03, 0.135, 0.135]), '#141a0c', { line: 0 });
      for (const k of [-1, 1]) G(X(sph(1, 9, 7), [px + 0.018, 0.285 + 0.012 * k, 0.05 * k], [k * 0.3, 0, 0], [0.016, 0.022, 0.034]), ac, { line: 0, glow: 2 });
      for (const [q0, q1] of [[0.15, 0.4], [-0.1, 0.3]]) G(tube([[px + 0.028, 0.27 + 0.02, 0, 0.004], [px + 0.03, 0.27 + q0 * 0.3, q1 * 0.16, 0.007], [px + 0.02, 0.27 + q0 * 0.8, q1 * 0.32, 0.003]], 4, 4), '#dfe8c0', { line: 0, glow: 0.4 });
      G(tube([[-0.06, 0.47, 0.14, 0.014], [0.02, 0.4, 0.21, 0.022], [-0.05, 0.31, 0.25, 0.018], [0.03, 0.2, 0.27, 0.01]].map((p) => (kind === 'tall' ? [p[0], p[1], p[2] * 0.95, p[3]] : p)), 5, 10), '#0c120d', { line: 0 });
      for (let i = 0; i < 4; i++) G(X(lathe([[0.045, 0], [0.03, 0.045], [0.016, 0.05], [0.012, 0.02]], 8), [-0.12 - i * 0.045, 0.42 - i * 0.09, -0.12 - 0.035 * i], [-0.9, 0, 0.9]), bone, { line: 0.007 });
    };
    helm('h0', -0.02, 0.2, 0.0, 1.12, '#c05a35', 0.05, 0, 'round'); helm('h1', -0.24, 0.12, 0.47, 0.9, '#3f7a78', -0.5, 0.42, 'tall'); helm('h2', -0.22, 0.13, -0.47, 0.88, '#c9bd98', 0.55, -0.4, 'pot');
    R.add('body', tube([[-0.42, 0.2, -0.62, 0.03], [-0.2, 0.36, -0.3, 0.032], [0.12, 0.26, 0.06, 0.03], [-0.12, 0.34, 0.36, 0.032], [-0.42, 0.16, 0.66, 0.03]], 7, 30), '#8a7a4e', { line: 0.01 }); // lashing rope
    // six walking legs: flat bones, solved with IK
    for (let i = 0; i < 6; i++) {
      R.bone('lu' + i, null, 0, 0, 0).bone('ll' + i, null, 0, 0, 0);
      R.add('lu' + i, tube([[0, 0.03, 0, 0.075], [0, -0.22, 0, 0.095], [0, -0.5, 0, 0.062]], 9, 10), leg, { grad: [dk, 1, 0, -0.4] });
      R.add('ll' + i, tube([[0, 0.04, 0, 0.07], [0, -0.3, 0, 0.06], [0, -0.62, 0, 0.028], [0, -0.76, 0, 0.006]], 8, 14), leg, { grad: [bone, 1, -0.4, -0.7] });
      R.add('ll' + i, X(cone(0.03, 0.1, 5), [0.06, -0.2, 0], [0, 0, -2]), dk, { line: 0.008 });
    }
    // unequal claws: a counting pincer and a great gavel
    for (const [s, k, q] of [['R', 1, 1.3], ['L', -1, 0.8]]) {
      R.bone('c' + s + 0, 'body', 0.42, 0, 0.5 * k).bone('c' + s + 1, 'c' + s + 0, 0.34 * q, 0, 0.1 * k).bone('c' + s + 2, 'c' + s + 1, 0.22 * q, 0.04 * q, 0);
      R.add('c' + s + 0, tube([[0, 0, 0, 0.09], [0.2 * q, 0.03, 0.09 * k, 0.1 * q], [0.36 * q, 0, 0.1 * k, 0.075 * q]], 9, 10), leg);
      R.add('c' + s + 1, X(K.deform(sph(1, 18, 12), (v) => { v.y += 0.12 * v.x * v.x; }), [0.17 * q, 0.02, 0], [0, 0, 0], [0.3 * q, 0.2 * q, 0.15 * q]), sh, { grad: [leg, 1, 0.75, 0.5] });
      R.add('c' + s + 1, tube([[0.3 * q, -0.06 * q, 0, 0.1 * q], [0.5 * q, -0.1 * q, 0, 0.075 * q], [0.68 * q, 0.0, 0, 0.012]], 8, 10), leg, { grad: [bone, 0, 0.9, 1.35] });
      R.add('c' + s + 2, tube([[0, 0.05 * q, 0, 0.08 * q], [0.2 * q, 0.13 * q, 0, 0.075 * q], [0.4 * q, 0.02 * q, 0, 0.012]], 8, 10), leg, { grad: [bone, 0, 0.9, 1.35] });
      for (let i = 0; i < 3; i++) R.add('c' + s + 1, X(cone(0.028 * q, 0.07 * q, 5), [(0.38 + i * 0.09) * q, 0.0, 0]), bone, { line: 0.007 });
      // his tally, scratched in fives
      if (k > 0) for (let i = 0; i < 5; i++) R.add('c' + s + 1, i < 4 ? X(box(0.014, 0.12, 0.01, 0.004), [0.12 + i * 0.045, 0.05, 0.196], [0, 0, 0.08]) : X(box(0.24, 0.014, 0.01, 0.004), [0.19, 0.05, 0.2], [0, 0, 0.35]), ac, { line: 0, glow: 0.7 });
    }
    return R.build(2.4, 0.8);
  }
  function tallyman() {
    const I = once('tallyman', tallymanRig).spawn({ rim: 0.5, rimC: '#7f8a3c', paint: 0.65, scale: 0.9 }), b = I.b, M = mixer(STATES);
    const legs = {}; for (const k in b) if (/^l[ul]\d/.test(k)) legs[k] = b[k]; const rest = {}; for (const k in b) if (!legs[k]) rest[k] = b[k];
    const P = new K.Poser(rest), glow = K.glow(C.acid, 4, 0.7); glow.position.set(0.5, 0.45, 0); b.body.add(glow);
    let t = Math.random() * 9, ph = 0; const hip = V(), foot = V(), pole = V(), m = new T.Matrix4();
    function update(dt, st = {}) {
      dt = Math.min(dt || 0, 0.1); M.step(st.state || 'patrol', dt, { windup: 10, lunge: 20 }); const w = M.w; t += dt;
      const sp = st.speed || 0, go = clamp(sp / 0.3); ph += dt * (3 + sp * 5 + 14 * w.lunge) * go;
      P.zero(); const calm = w.patrol + w.idle + w.alert;
      P.p('body', 0, 0.035 * Math.sin(ph * 2) * go, 0); P.r('body', 0.05 * Math.sin(ph) * go, 0, 0.02 * Math.sin(t * 1.4));
      P.p('body', -0.28, 0.34, 0, w.windup); P.r('body', 0.04 * Math.sin(t * 44), 0, 0.62, w.windup);
      P.p('body', 0.12, -0.12, 0, w.lunge); P.r('body', 0, 0, -0.16, w.lunge);
      P.p('body', 0, -0.22, 0, w.stunned); P.r('body', 0.22 + 0.05 * Math.sin(t * 7), 0, -0.12, w.stunned); P.p('body', 0, -0.12, 0, w.rest);
      for (const [n, k] of [['h0', 0], ['h1', 2], ['h2', 4]]) { P.r(n, 0.05 * Math.sin(ph * 2 + k) * go + 0.2 * Math.sin(t * 9 + k) * w.stunned, 0.24 * Math.sin(t * 0.7 + k) * calm, 0.05 * Math.sin(ph * 2 + k + 1) * go + 0.09 * Math.sin(t * 40 + k) * w.windup); }
      // the small claw counts; the great one rises to strike
      const cnt = Math.max(0, Math.sin(t * 5)) * calm;
      P.r('cL0', 0, 0.35, 0.35 + 0.1 * Math.sin(t * 2.5)); P.r('cL1', 0, 0.75, 0.2 + 0.2 * cnt); P.r('cL2', 0, 0, 0.1 + 0.3 * cnt);
      P.r('cR0', 0, -0.3, 0.24 + 0.05 * Math.sin(t * 1.4)); P.r('cR1', 0, -0.35, -0.15); P.r('cR2', 0, 0, 0.12 + 0.05 * Math.sin(t));
      P.r('cR0', 0, 0.1, 0.95, w.windup); P.r('cR1', 0, 0.3, 0.6, w.windup); P.r('cR2', 0, 0, 0.75, w.windup); P.r('cL0', 0, -0.2, 0.7, w.windup); P.r('cL2', 0, 0, 0.6, w.windup);
      P.r('cR0', 0, 0.35, -0.02, w.lunge); P.r('cR1', 0, 0.35, 0.18, w.lunge); P.r('cR2', 0, 0, 0.6 + 0.3 * Math.sin(t * 25), w.lunge); P.r('cL1', 0, -0.4, 0, w.lunge);
      P.r('cR0', 0, 0, -0.12, w.stunned); P.r('cL0', 0, 0, -0.45, w.stunned);
      P.r('palL', 0, 0.3 * Math.sin(t * 8), 0.3 * Math.sin(t * 6)); P.r('palR', 0, -0.3 * Math.sin(t * 7), 0.3 * Math.sin(t * 6 + 1)); P.commit(15, dt);
      b.body.updateMatrix(); m.copy(b.body.matrix);
      for (let i = 0; i < 6; i++) {
        const k = i < 3 ? -1 : 1, j = i % 3, f = ph + (j % 2 ? Math.PI : 0) + (k > 0 ? Math.PI : 0), x = 0.36 - j * 0.42;
        hip.set(x * 0.75, -0.06, k * 0.6).applyMatrix4(m);
        const sx = Math.sin(f) * 0.26 * go, up = Math.max(0, Math.cos(f)) * 0.2 * go + 0.05 * Math.max(0, Math.sin(t * 11 + i * 2)) * w.stunned;
        foot.set(x * 1.5 + sx + (j === 0 ? 0.2 * w.windup : 0), 0.02 + up + (j === 0 ? 0.45 * w.windup : 0), k * (1.22 - 0.12 * Math.abs(j - 1) + 0.12 * w.stunned));
        pole.set((x - 0.05) * 0.4, 1, k * 0.35); K.ik(b['lu' + i], b['ll' + i], hip, foot, 0.5, 0.78, pole);
      }
      const g = 1 + 0.9 * w.windup + 0.6 * w.lunge - 0.75 * w.stunned + 0.08 * Math.sin(t * 6); I.u.uGlow.value = g; I.u.uFlashC.value.set(C.acid); I.u.uFlash.value = 0.14 * w.windup * (0.6 + 0.4 * Math.sin(t * 30)); glow.intensity = 0.7 * g;
    }
    update(0, {}); return wrap(I.root, I, glow, update);
  }

  // ------------------------------------------------------------------ Stiltmother: four storeys of leg and a small, patient body
  const SM = { y: 6.9, l1: 4.6, l2: 8.6, n: 5 };
  function stiltRig() {
    const R = new K.Rig(0.045), pale = '#8f8d7c', dk = '#23292a', pink = C.pink;
    R.bone('body', null, 0, SM.y, 0).bone('neck', 'body', 0.45, -0.2, 0).bone('face', 'neck', 0.35, -0.62, 0);
    R.add('body', X(K.deform(sph(1, 24, 18), (v) => { const a = Math.atan2(v.z, v.x); v.x *= 1 + 0.06 * Math.sin(v.y * 9); v.z *= 1 + 0.06 * Math.sin(v.y * 9) + 0.02 * Math.sin(a * 6); }), [0, 0, 0], [0, 0, 0.25], [0.78, 0.5, 0.55]), dk, { grad: [pale, 1, SM.y, SM.y + 0.5] });
    for (let i = 0; i < 6; i++) R.add('body', X(cone(0.07, 0.38 - Math.abs(i - 2) * 0.05, 6), [0.5 - i * 0.22, 0.5 - Math.abs(i - 2) * 0.05, 0], [0, 0, 0.35]), pale, { line: 0.03 });
    R.add('neck', tube([[-0.1, 0.1, 0, 0.2], [0.2, -0.1, 0, 0.15], [0.35, -0.6, 0, 0.12]], 10, 12), dk);
    // long smooth mask, one column of lights
    R.add('face', X(K.deform(sph(1, 22, 18), (v) => { if (v.y < 0) { v.z *= 1 + v.y * 0.6; v.x *= 1 + v.y * 0.35; } if (v.x < 0) v.x *= 0.6; }), [0.04, -0.25, 0], [0, 0, 0.12], [0.24, 0.66, 0.34]), '#cfc9b2', { grad: [pale, 1, SM.y - 0.9, SM.y - 1.7] });
    for (let i = 0; i < 5; i++) R.add('face', X(sph(1, 10, 8), [0.262 - i * 0.006 - Math.abs(i - 1.4) * 0.018, 0.13 - i * 0.19, 0], [0, 0, 0.12], [0.03, 0.075 - i * 0.008, 0.055 - i * 0.006]), pink, { glow: 2, line: 0.02 });
    for (const k of [-1, 1]) for (let i = 0; i < 3; i++) R.add('face', tube([[0.02, -0.65, 0.12 * k, 0.05], [0.16, -0.98 - i * 0.1, (0.18 + i * 0.12) * k, 0.03], [0.1, -1.35 - i * 0.16, (0.12 + i * 0.12) * k, 0.008]], 6, 10), dk, { line: 0.02 });
    // the clutch she carries: lit sacs on threads
    const sac = [[-0.35, 0.75, 0.2, 0.24], [-0.05, 1.05, -0.22, 0.2], [-0.6, 0.55, -0.18, 0.18], [0.05, 0.62, 0.3, 0.16], [-0.3, 1.35, 0.02, 0.27], [-0.62, 1.05, 0.25, 0.15]];
    sac.forEach(([x, l, z, r], i) => {
      R.bone('sac' + i, 'body', x, -0.3, z); R.add('sac' + i, tube([[0, 0, 0, 0.028], [0.02, -l * 0.5, 0, 0.016], [0, -l, 0, 0.02]], 5, 6), dk, { line: 0.012 });
      R.add('sac' + i, X(sph(1, 16, 12), [0, -l - r * 0.9, 0], [0, 0, 0], [r * 0.86, r * 1.15, r * 0.86]), '#c2286a', { glow: 0.75, line: 0.024, grad: ['#ff8fbb', 1, SM.y - 0.3 - l, SM.y - 0.3 - l - r * 2] });
      R.add('sac' + i, X(tube([[-0.06, 0.05, 0, 0.02], [0, -0.05, 0, 0.034], [0.07, 0.03, 0, 0.012]], 6, 8), [0, -l - r * 0.95, r * 0.5]), '#2a0a18', { line: 0 });
    });
    for (let i = 0; i < SM.n; i++) {
      R.bone('lu' + i, null, 0, 0, 0).bone('ll' + i, null, 0, 0, 0);
      R.add('lu' + i, tube([[0, 0.1, 0, 0.11], [0, -1.2, 0, 0.14], [0, -SM.l1 + 0.2, 0, 0.075], [0, -SM.l1, 0, 0.09]], 8, 18), dk, { grad: [pale, 1, -2, -5.4] });
      R.add('ll' + i, X(sph(0.17, 10, 8), [0, 0, 0]), dk);
      R.add('ll' + i, tube([[0, 0.1, 0, 0.1], [0, -2.5, 0, 0.115], [0, -SM.l2 + 0.6, 0, 0.055], [0, -SM.l2 + 0.05, 0, 0.012]], 8, 24), pale, { grad: [dk, 1, -4.5, -7.2] });
      for (let j = 1; j < 6; j++) R.add('ll' + i, X(cone(0.035, 0.3, 5), [0.12, -j * 1.05, 0], [0, 0, -2.2]), dk, { line: 0.016 });
      for (let j = 1; j < 4; j++) R.add('ll' + i, X(tor(0.1, 0.02, 10, 5), [0, -SM.l2 + 0.75 + j * 0.42, 0], [HP, 0, 0]), pink, { glow: 1.1, line: 0 });
    }
    return R.build(12, 5);
  }
  function stiltmother() {
    const I = once('stiltmother', stiltRig).spawn({ rim: 0.55, rimC: '#5f8f90', paint: 0.6, scale: 0.35 }), b = I.b, M = mixer(STATES); I.mesh.receiveShadow = false;
    const rest = {}; for (const k in b) if (!/^l[ul]\d/.test(k)) rest[k] = b[k]; const P = new K.Poser(rest);
    const glow = K.glow(C.pink, 9.5, 0.9); glow.position.set(0, -1.6, 0); b.body.add(glow);
    // feet hold their spot in the world and take turns stepping
    const feet = Array.from({ length: SM.n }, () => ({ at: V(), from: V(), to: V(), k: 1, set: false }));
    const hip = V(), foot = V(), pole = V(), home = V(), last = V(), vel = V(), inv = new T.Matrix4(), m = new T.Matrix4(); let t = Math.random() * 9, turn = 0, wait = 0, init = false;
    function update(dt, st = {}) {
      dt = Math.min(dt || 0, 0.1); M.step(st.state || 'chase', dt); const w = M.w; t += dt; const root = I.root; root.updateWorldMatrix(true, false); inv.copy(root.matrixWorld).invert();
      home.setFromMatrixPosition(root.matrixWorld); if (init && dt) { vel.lerp(foot.subVectors(home, last).divideScalar(dt), 0.15); if (vel.length() > 12) vel.setScalar(0); } last.copy(home); init = true;
      wait -= dt;
      for (let i = 0; i < SM.n; i++) {
        const f = feet[i], a = (i / SM.n) * TAU + 0.3, r = 2.7 + 0.5 * (i % 2); home.set(Math.cos(a) * r, 0, Math.sin(a) * r).applyMatrix4(root.matrixWorld).addScaledVector(vel, 0.55);
        if (!f.set || f.at.distanceTo(home) > 9) { f.at.copy(home); f.k = 1; f.set = true; }
        if (f.k >= 1 && wait <= 0 && f.at.distanceTo(home) > 0.7 && (turn % SM.n === i || f.at.distanceTo(home) > 2.6)) { f.from.copy(f.at); f.to.copy(home); f.k = 0; wait = 0.2; turn += 2; }
        else if (turn % SM.n === i && f.at.distanceTo(home) <= 0.7) turn++;
        if (f.k < 1) { f.k = Math.min(1, f.k + dt / 0.55); const q = smooth(0, 1, f.k); f.at.lerpVectors(f.from, f.to, q); f.at.y = f.to.y + Math.sin(q * Math.PI) * 1.7; }
      }
      P.zero(); P.p('body', 0, 0.22 * Math.sin(t * 1.1) - 1.6 * w.stunned, 0.18 * Math.sin(t * 0.7)); P.r('body', 0.07 * Math.sin(t * 0.7), 0, 0.05 * Math.sin(t * 0.9));
      P.r('neck', 0.1 * Math.sin(t * 0.6), 0.45 * Math.sin(t * 0.45), 0.12 * Math.sin(t * 0.8)); P.r('face', 0.24 * Math.sin(t * 0.5 + 1), 0.25 * Math.sin(t * 0.38), -0.28 + 0.1 * Math.sin(t * 0.7));
      for (let i = 0; i < 6; i++) P.r('sac' + i, 0.16 * Math.sin(t * 1.3 + i), 0, 0.16 * Math.cos(t * 1.1 + i * 2)); P.commit(5, dt); b.body.updateMatrix(); m.copy(b.body.matrix);
      for (let i = 0; i < SM.n; i++) { const a = (i / SM.n) * TAU + 0.3; hip.set(Math.cos(a) * 0.5, 0.1, Math.sin(a) * 0.4).applyMatrix4(m); foot.copy(feet[i].at).applyMatrix4(inv); pole.set(Math.cos(a) * 0.5, 1.6, Math.sin(a) * 0.5); K.ik(b['lu' + i], b['ll' + i], hip, foot, SM.l1, SM.l2, pole); }
      const g = 0.9 + 0.25 * Math.sin(t * 1.8) - 0.5 * w.stunned; I.u.uGlow.value = g; glow.intensity = 0.9 * g;
    }
    update(0, {}); return wrap(I.root, I, glow, update);
  }

  // ------------------------------------------------------------------ flare
  function flare() {
    const geo = once('flare', () => {
      const A = new K.Acc(0.012); A.add(X(cyl(0.045, 0.045, 0.36, 12), [0, 0.045, 0], [0, 0, HP - 0.1]), C.coral); A.add(X(cyl(0.052, 0.052, 0.06, 12), [-0.15, 0.03, 0], [0, 0, HP - 0.1]), C.bone); A.add(X(cyl(0.05, 0.05, 0.03, 12), [0.02, 0.047, 0], [0, 0, HP - 0.1]), C.bone, { line: 0.006 });
      A.add(X(sph(0.05, 10, 8), [0.2, 0.066, 0]), '#fff1c9', { glow: 3, line: 0 }); return A.geometry();
    });
    const root = new T.Group(), mat = K.inkMat({}), m = new T.Mesh(geo, mat); root.add(m);
    const n = 26, sg = new T.BufferGeometry(), pos = new Float32Array(n * 3), seed = Array.from({ length: n }, () => [Math.random(), Math.random() * TAU, 0.5 + Math.random()]); sg.setAttribute('position', new T.BufferAttribute(pos, 3)); sg.boundingSphere = new T.Sphere(V(0.2, 0.6, 0), 1.6);
    const sm = new T.PointsMaterial({ map: K.textures().halo, color: '#ffa270', size: 0.17, transparent: true, depthWrite: false, blending: T.AdditiveBlending }); const s = new T.Points(sg, sm); root.add(s);
    const h = K.halo('#ff7a45', 2.6, 0.7), h2 = K.halo('#fff0c4', 0.75, 0.95); h.position.set(0.22, 0.15, 0); h2.position.copy(h.position); root.add(h, h2);
    const glow = K.glow('#ff7440', 9, 1.7); glow.position.set(0.2, 0.55, 0); root.add(glow); let t = 0;
    const update = (dt) => { t += Math.min(dt || 0, 0.1); const f = 0.86 + 0.1 * Math.sin(t * 31) + 0.08 * Math.sin(t * 47 + 1); glow.intensity = 1.7 * f; h.scale.setScalar(2.6 * f); h2.scale.setScalar(0.75 * (1.7 - f));
      for (let i = 0; i < n; i++) { const [a, b, c] = seed[i], k = (t * c * 0.75 + a) % 1; pos[i * 3] = 0.21 + Math.cos(b + k * 3) * (0.04 + 0.24 * k); pos[i * 3 + 1] = 0.1 + k * 1.3 * c; pos[i * 3 + 2] = Math.sin(b + k * 3) * (0.04 + 0.24 * k); } sg.attributes.position.needsUpdate = true; };
    update(0); return { root, update, glow, dispose() { root.removeFromParent(); glow.dispose(); mat.dispose(); sg.dispose(); sm.dispose(); h.material.dispose(); h2.material.dispose(); } };
  }

  const MAKE = { hagmaw, hark, lampwife, veil, tallyman, stiltmother };
  FS.artCreatures = { creature: (id) => { if (!MAKE[id]) throw new Error('art: unknown creature ' + id); return MAKE[id](); }, pickup, flare };
})();

// The Brined: each of the troop after too long below. Same bones of an idea as its cute twin, wrong in scale, posture or motion.
(function () {
  'use strict';
  const FS = globalThis.FS, T = globalThis.THREE, K = FS.artkit, C = K.C;
  const { X, sph, box, cyl, tor, cone, lathe, tube, ext, clamp, lerp, damp, smooth, rng, TAU } = K, { fan, glass, domeMesh, IRON } = FS.artDivers.kit;
  const HP = Math.PI / 2, cache = {}, once = (k, f) => (cache[k] ||= f()), V = (x, y, z) => new T.Vector3(x, y, z);
  const SALT = '#eaf6e4', BNE = '#b9b196', BRU = '#4b4a56', BAR = '#d8d2bb', ROCK = '#6d756c', DARK = '#0a1416';

  // Growth: barnacles, coral twigs, salt crystals. n is the outward direction.
  const orient = (g, p, n, s = 1) => { g.scale(s, s, s); g.applyQuaternion(new T.Quaternion().setFromUnitVectors(V(0, 1, 0), V(...n).normalize())); return g.translate(...p); };
  const barn = (R, b, p, n, s = 1) => { R.add(b, orient(lathe([[0.075, -0.02], [0.05, 0.055], [0.032, 0.065], [0.024, 0.02]], 7), p, n, s), BAR, { line: 0.009 }); R.add(b, orient(X(sph(0.024, 6, 4), [0, 0.03, 0]), p, n, s), DARK, { line: 0 }); };
  const coral = (R, b, p, n, s = 1, c = '#a8584a', seed = 1, glow = 0) => { const r = rng(seed); const tw = (o, d, l, w, k) => { const e = [o[0] + d[0] * l, o[1] + d[1] * l, o[2] + d[2] * l]; R.add(b, orient(tube([[...o, w], [(o[0] + e[0]) / 2 + (r() - 0.5) * 0.03, (o[1] + e[1]) / 2, (o[2] + e[2]) / 2 + (r() - 0.5) * 0.03, w * 0.85], [...e, w * (k ? 0.7 : 0.45)]], 6, 4), p, n, s), c, { line: 0.008, glow }); if (k) for (let i = 0; i < 2 + (r() > 0.5); i++) tw(e, [d[0] * 0.6 + (r() - 0.5) * 1.3, d[1] * 0.8 + 0.2, d[2] * 0.6 + (r() - 0.5) * 1.3], l * 0.72, w * 0.7, k - 1); }; tw([0, -0.02, 0], [0, 1, 0], 0.13, 0.032, 2); };
  const spikeRow = (R, b, list, c, o) => list.forEach(([x, y, z, rx, rz, h, r]) => R.add(b, X(cone(r, h, 6), [x, y, z], [rx, 0, rz]), c, { line: 0.01, ...o }));
  // Small steady lights where the eyes used to be.
  const pinEye = (R, b, p, r, c = SALT, sock = 2.1) => { R.add(b, X(sph(1, 12, 9), p, [0, 0, 0], [r * 0.7, r * sock, r * sock]), DARK, { line: 0 }); R.add(b, X(sph(r, 10, 8), [p[0] + r * 0.75, p[1], p[2]]), c, { glow: 1.9, line: 0 }); };
  const STATES = ['idle', 'patrol', 'alert', 'chase', 'windup', 'lunge', 'rest', 'stunned', 'frozen', 'ping', 'flee'];
  function mixer() { const w = {}; for (const k of STATES) w[k] = 0; let first = true; return { w, step(s, dt, rate = {}) { for (const k of STATES) { const on = s === k ? 1 : 0; w[k] = first ? on : damp(w[k], on, rate[k] || 7, dt); } first = false; } }; }
  function shell(I, glow, domes, update) { return { root: I.root, update, glow, mesh: I.mesh, bones: I.b, dispose() { I.root.removeFromParent(); glow.dispose(); I.dispose(); for (const d of domes) d.geometry.dispose(); } }; }
  let cracked = null; const crackGlass = () => (cracked ||= glass(1));
  // Limb bones laid down -Y, used with K.ik.
  const flatLimb = (R, n, l1, l2, r1, r2, c, c2) => { R.bone(n + 'u', null, 0, 0, 0).bone(n + 'l', null, 0, 0, 0); R.add(n + 'u', tube([[0, 0.02, 0, r1 * 0.9], [0, -l1 * 0.35, 0, r1 * 1.1], [0, -l1, 0, r2]], 10, 10), c); R.add(n + 'l', X(sph(r2 * 1.15, 9, 7)), c2, { line: 0.014 }); R.add(n + 'l', tube([[0, 0, 0, r2], [0, -l2 * 0.5, 0, r2 * 0.95], [0, -l2, 0, r2 * 0.55]], 10, 10), c); };
  const splitBones = (b, re) => { const flat = {}, rest = {}; for (const k in b) (re.test(k) ? flat : rest)[k] = b[k]; return [flat, rest]; };

  // ------------------------------------------------------------------ Brined Skerry: the runner, on four blades
  function skerryRig() {
    const R = new K.Rig(0.02), red = '#6b4744', dk = '#352a30', sk = '#8b9c98', co = '#ff6a45';
    R.bone('body', null, 0, 0.86, 0).bone('ch', 'body', 0.42, 0.04, 0).bone('neck', 'ch', 0.3, 0.06, 0).bone('head', 'neck', 0.24, 0.08, 0).bone('jaw', 'head', 0.0, -0.1, 0).bone('pel', 'body', -0.38, -0.02, 0);
    // starved ribcage under a torn suit
    R.soft(tube([[-0.62, 0.8, 0, 0.1], [-0.38, 0.86, 0, 0.15], [0, 0.92, 0, 0.125], [0.36, 0.92, 0, 0.215], [0.62, 0.94, 0, 0.17], [0.78, 0.98, 0, 0.1], [0.98, 1.04, 0, 0.09]], 14, 34), red, (x) => (x < 0 ? (x < -0.38 ? [['pel', 1]] : [['body', 1 + x / 0.38], ['pel', -x / 0.38]]) : x < 0.42 ? [['body', 1 - x / 0.42], ['ch', x / 0.42]] : x < 0.75 ? [['ch', 1]] : [['neck', 1]]), { grad: [dk, 1, 0.95, 0.72] });
    for (let i = 0; i < 5; i++) R.add('ch', X(tor(0.215 - Math.abs(i - 2) * 0.012, 0.017, 20, 5, Math.PI * 1.25), [-0.2 + i * 0.088, 0.02, 0], [0, HP, 0.4 + Math.PI * 0.95]), BNE, { line: 0.008 });
    for (let i = 0; i < 9; i++) R.add(i < 4 ? 'pel' : i < 6 ? 'body' : 'ch', X(cone(0.034, 0.13 + (i % 3) * 0.05, 5), [i < 4 ? -0.18 + i * 0.12 : i < 6 ? (i - 4) * 0.14 : (i - 6) * 0.13 - 0.14, i < 6 ? 0.17 : 0.24, 0], [0, 0, 0.5]), BNE, { line: 0.01 });
    // teardrop head, helmet split into a coral grin
    R.add('head', X(K.deform(sph(1, 26, 18), (v) => { const b = smooth(0.1, -1, v.x); v.x *= 1 + b * 0.5; v.y *= 1 - b * 0.4; v.z *= 1 - b * 0.45; v.y += b * 0.25; if (v.y < -0.15) v.y = -0.15 + (v.y + 0.15) * 0.3; }), [0.08, 0.07, 0], [0, 0, 0], [0.32, 0.27, 0.29]), sk, { grad: ['#c4cdb8', 1, 1.03, 0.95] });
    R.add('jaw', X(K.deform(sph(1, 24, 14), (v) => { if (v.y > 0) v.y *= 0.15; }), [0.1, 0, 0], [0, 0, 0], [0.31, 0.15, 0.275]), sk, { grad: ['#c4cdb8', 1, 1, 0.9] }); R.add('jaw', X(sph(1, 18, 8), [0.1, 0.015, 0], [0, 0, 0], [0.27, 0.05, 0.235]), '#b8341f', { glow: 0.9, line: 0 });
    for (let i = 0; i < 13; i++) { const a = lerp(-1.75, 1.75, i / 12), x = 0.1 + Math.cos(a) * 0.29, z = Math.sin(a) * 0.255, h = 0.07 + ((i * 5) % 4) * 0.028; R.add('jaw', X(tube([[0, 0, 0, 0.02], [0.01, h * 0.6, 0.012, 0.016], [0.0, h, -0.01, 0.005]], 6, 4), [x, 0.01, z]), co, { glow: 0.55, line: 0.007 }); if (i % 2 === 0) R.add('head', X(tube([[0, 0, 0, 0.02], [0.012, -h * 0.6, 0, 0.015], [0, -h, 0.01, 0.005]], 6, 4), [x + 0.01, 0.035, z]), co, { glow: 0.55, line: 0.007 }); }
    R.add('head', X(tube([[0, 0.02, 0, 0.034], [0.03, -0.11, 0.01, 0.026], [0.0, -0.25, 0.04, 0.005]], 7, 7), [0.37, 0.03, 0.075]), '#fffbe6', { line: 0.01, glow: 0.25 }); // the crooked tooth, still growing
    pinEye(R, 'head', [0.29, 0.155, -0.15], 0.026); pinEye(R, 'head', [0.29, 0.155, 0.15], 0.026); for (const k of [-1, 1]) coral(R, 'head', [0.05, 0.27, 0.13 * k], [-0.3, 1, 0.5 * k], 0.8, co, 5 + k, 0.2);
    R.add('neck', X(tor(0.2, 0.045, 24, 8), [0.12, 0.05, 0], [0, HP, 0.5]), BNE); barn(R, 'neck', [0.1, 0.25, 0.05], [0, 1, 0.2], 0.9); barn(R, 'neck', [0.06, 0.2, 0.15], [0, 0.6, 1], 0.7);
    // crest, torn to a rack
    R.add('head', X(ext([[0.12, 0.3], [0.05, 0.52], [-0.02, 0.44], [-0.12, 0.74], [-0.2, 0.52], [-0.36, 0.78], [-0.36, 0.52], [-0.62, 0.66], [-0.5, 0.4], [-0.66, 0.36], [-0.36, 0.22], [-0.1, 0.28]], 0.02, 0.012, false), [0, 0.0, 0]), red, { grad: [BNE, 1, 1.45, 1.75], line: 0.014 });
    // forelimbs: the sleeves have grown into blades
    for (const [s, k] of [['L', -1], ['R', 1]]) {
      flatLimb(R, 'f' + s, 0.56, 0.82, 0.085, 0.052, red, BNE); flatLimb(R, 'h' + s, 0.5, 0.5, 0.1, 0.055, red, BNE);
      R.add('f' + s + 'l', X(ext([[0.05, 0.16], [-0.12, 0.34], [-0.2, 0.12], [-0.42, 0.18], [-0.34, -0.06], [-0.56, -0.1], [-0.38, -0.26], [-0.5, -0.42], [-0.26, -0.46], [-0.24, -0.68], [-0.08, -0.66], [0.05, -1.0], [0.08, -0.5]], 0.016, 0.012, false), [0, 0, 0]), red, { grad: [BNE, 0, -0.1, -0.45], line: 0.016 });
      for (const [x, y] of [[-0.38, 0.15], [-0.5, -0.1], [-0.44, -0.4], [-0.2, -0.62]]) R.add('f' + s + 'l', X(tube([[0, y * 0.5, 0, 0.02], [x, y, 0, 0.007]], 5, 3), [0, 0, 0], [0, 0, 0], [1, 1, 2]), co, { line: 0.006, glow: 0.22 });
      R.add('f' + s + 'l', X(cone(0.04, 0.3, 6), [0.02, -0.88, 0], [Math.PI, 0, 0]), BNE, { line: 0.012 }); R.add('h' + s + 'l', X(ext([[0.02, 0.04], [-0.04, -0.03], [0.34, -0.1], [0.24, 0.0], [0.36, 0.08], [0.1, 0.07]], 0.03, 0.012, false), [0, -0.48, 0], [HP, 0, 0]), IRON, { line: 0.014 }); barn(R, 'f' + s + 'u', [0, -0.12, 0.08 * k], [0, 0.2, k], 0.9); barn(R, 'h' + s + 'u', [0.05, -0.2, 0.09 * k], [0.2, 0, k], 0.8);
    }
    return R.build(2.6, 0.9);
  }
  function bSkerry() {
    const I = once('skerry', skerryRig).spawn({ rim: 0.45, rimC: '#7f8f84', paint: 0.75 }), b = I.b, [, rest] = splitBones(b, /^[fh][LR][ul]$/), P = new K.Poser(rest), M = mixer(), glow = K.glow('#ff6a45', 3.6, 0.7); glow.position.set(0.2, 0, 0); b.head.add(glow);
    const d = domeMesh([0.06, 0.1, 0, 0.42, 0.37, 0.38], crackGlass()); b.head.add(d); const hip = V(), foot = V(), pole = V(), m = new T.Matrix4(), m2 = new T.Matrix4(); let t = Math.random() * 9, ph = 0, tw = 0;
    function update(dt, st = {}) {
      dt = Math.min(dt || 0, 0.1); t += dt; M.step(st.state || 'patrol', dt, { windup: 11, lunge: 26 }); const w = M.w, sp = st.speed || 0, go = clamp(sp / 0.3), coil = w.windup, fly = w.lunge, pant = w.rest; ph += dt * (3.4 + sp * 6.5 + 12 * fly) * go; tw = damp(tw, Math.sin(t * 0.7) * Math.sin(t * 2.3) > 0.72 ? 1 : 0, 30, dt); P.zero();
      P.p('body', 0, 0.05 * Math.sin(ph * 2) * go, 0); P.r('body', 0, 0.12 * Math.sin(ph) * go, 0.06 * Math.cos(ph * 2) * go); P.r('ch', 0, 0, 0.02 * Math.sin(t * 1.6)); P.r('pel', 0, -0.2 * Math.sin(ph) * go, 0);
      P.r('head', 0.55 * tw, 0.25 * Math.sin(t * 0.8) * (1 - w.chase), 0.1, 1 - coil); P.r('jaw', 0, 0, -0.1 - 0.05 * Math.sin(t * 2)); P.r('jaw', 0, 0, -0.4 - 0.12 * Math.sin(ph * 2), w.chase); P.r('neck', 0.4, 0, 0.5, w.alert); P.r('head', 0.6, 0, -0.3, w.alert);
      // coil: haunches up, chest to the floor, everything drawn back like a spring and shaking
      P.p('body', -0.42, -0.24, 0, coil); P.r('body', 0.015 * Math.sin(t * 52), 0, -0.34, coil); P.r('ch', 0, 0, 0.12, coil); P.r('neck', 0, 0, 0.62, coil); P.r('head', 0, 0, 0.1, coil); P.r('jaw', 0, 0, -0.75, coil);
      P.p('body', 0.3, -0.12, 0, fly); P.r('neck', 0, 0, -0.2, fly); P.r('jaw', 0, 0, -0.85, fly); const pn = Math.sin(t * 13); P.p('body', 0, -0.2 + 0.035 * pn, 0, pant); P.r('neck', 0, 0, -0.55 + 0.08 * pn, pant); P.r('jaw', 0, 0, -0.55 + 0.15 * pn, pant); P.r('body', 0.85, 0, 0, w.stunned); P.p('body', 0, -0.42, 0, w.stunned); P.commit(coil > 0.4 ? 20 : 14, dt);
      b.ch.scale.setScalar(1 + 0.045 * pn * pant); b.body.updateMatrix(); b.ch.updateMatrix(); b.pel.updateMatrix(); m.multiplyMatrices(b.body.matrix, b.ch.matrix); m2.multiplyMatrices(b.body.matrix, b.pel.matrix);
      for (const [s, k] of [['L', -1], ['R', 1]]) for (const f of ['f', 'h']) {
        const fr = f === 'f', a = ph + (k > 0 ? Math.PI : 0) + (fr ? 0 : Math.PI * 0.9), sx = Math.sin(a) * 0.36 * go, up = Math.max(0, Math.cos(a)) * 0.26 * go; hip.set(fr ? 0.04 : -0.06, fr ? 0.03 : 0, k * (fr ? 0.17 : 0.13)).applyMatrix4(fr ? m : m2);
        foot.set((fr ? 0.78 : -0.42) + sx * (1 - fly) + fly * (fr ? -1.35 : -0.75) + coil * (fr ? 0.24 : -0.12), up + 0.02 + fly * (fr ? 0.62 : 0.4), k * ((fr ? 0.42 : 0.27) + fly * (fr ? 0.7 : 0) + coil * (fr ? 0.2 : 0.12))); pole.set(fr ? -0.35 : 0.5, 1, k * (fr ? 0.9 : 0.35)); K.ik(b[f + s + 'u'], b[f + s + 'l'], hip, foot, fr ? 0.56 : 0.5, fr ? 1.0 : 0.5, pole);
      }
      const g = 0.9 + 0.9 * coil + 0.5 * fly - 0.45 * pant - 0.7 * w.stunned + 0.12 * Math.sin(t * 7); I.u.uGlow.value = g; glow.intensity = 0.65 * g; I.u.uFlash.value = 0.12 * coil;
    }
    update(0, {}); return shell(I, glow, [d], update);
  }

  // ------------------------------------------------------------------ Brined Brack: a doorway that walks
  function brackRig() {
    const R = new K.Rig(0.026), och = '#7d6a3e', dk = '#3a2f22', ox = '#3a231e', sk = '#8d918a', am = '#ffa238';
    R.bone('body', null, 0, 0.72, 0).bone('ch', 'body', 0, 0.35, 0).bone('head', 'ch', 0.34, 0.42, 0).bone('uL', 'ch', 0.02, 0.62, -0.86).bone('lL', 'uL', 0, -0.62, 0).bone('uR', 'ch', 0.02, 0.62, 0.86).bone('lR', 'uR', 0, -0.56, 0); for (const [s, k] of [['L', -1], ['R', 1]]) R.bone('t' + s, 'body', 0, -0.06, 0.36 * k).bone('s' + s, 't' + s, 0, -0.33, 0);
    // the bean has swollen and set: shoulders wider than any door
    R.add('ch', X(K.deform(sph(1, 34, 24), (v) => { const u = smooth(-0.6, 0.6, v.y); v.z *= 0.7 + 0.42 * u; v.x *= 0.9 + 0.16 * u; if (v.y > 0.55) v.y = 0.55 + (v.y - 0.55) * 0.4; }), [-0.08, 0.2, 0], [0, 0, 0], [0.62, 0.9, 0.86]), och, { grad: [dk, 1, 1.35, 0.6] });
    // suit burst open; heat behind the plates
    for (const [y, z, l, a] of [[-0.12, 0.2, 0.42, 0.5], [-0.2, -0.24, 0.38, -0.4], [0.06, 0.48, 0.3, 1.1], [-0.36, 0.02, 0.34, 0.1]]) R.add('ch', X(tube([[0, -l / 2, 0, 0.012], [0.02, -l * 0.15, 0.05, 0.04], [0.0, l * 0.15, -0.04, 0.045], [0, l / 2, 0.02, 0.01]], 7, 10), [0.52 - Math.abs(z) * 0.35, y, z], [a, 0, 0.1]), am, { glow: 1.25, line: 0.014 });
    // barnacle plate in overlapping slabs
    const r = rng(6); for (let i = 0; i < 17; i++) { const a = -2.9 + i * 0.36, up = 0.5 + 0.25 * Math.sin(i * 2.1), x = -0.1 + Math.cos(a) * 0.5, z = Math.sin(a) * 0.92; if (x > 0.2 && Math.abs(z) < 0.5) continue; R.add('ch', orient(K.deform(sph(1, 9, 6), (v) => { v.y *= 0.45; }), [x, up, z], [Math.cos(a), 0.7, Math.sin(a) * 1.3], 0.2 + r() * 0.12), i % 3 ? ROCK : BAR, { line: 0.016 }); for (let j = 0; j < 2; j++) barn(R, 'ch', [x * 1.1 + (r() - 0.5) * 0.2, up + 0.12 + r() * 0.1, z * 1.06 + (r() - 0.5) * 0.2], [Math.cos(a) * 0.6, 1, Math.sin(a)], 1 + r() * 0.9); }
    for (let i = 0; i < 9; i++) barn(R, 'ch', [-0.6 + r() * 0.12, -0.1 + r() * 0.8, (r() - 0.5) * 1.1], [-1, 0.3, 0], 1.2 + r());
    // helmet sunk into the chest: flat lid like a shut hatch, a letterbox of dark, two patient lights
    R.add('head', X(cyl(0.45, 0.45, 0.09, 30), [-0.06, 0.24, 0], [0, 0, -0.12]), IRON); R.add('head', X(cyl(0.34, 0.37, 0.06, 30), [-0.06, 0.3, 0], [0, 0, -0.12]), och); R.add('head', X(tor(0.42, 0.06, 30, 8), [-0.03, -0.18, 0], [HP, 0, 0]), IRON); R.add('head', X(sph(1, 24, 16), [-0.05, 0.02, 0], [0, 0, 0], [0.37, 0.22, 0.38]), DARK, { line: 0 });
    R.add('head', X(K.deform(sph(1, 22, 14), (v) => { v.y -= 0.18 * v.z * v.z; }), [0.2, -0.08, 0], [0, 0, 0], [0.2, 0.12, 0.23]), sk, { line: 0.012 }); for (const k of [-1, 1]) { R.add('head', X(sph(1, 8, 6), [0.385, -0.05, k * 0.07], [0, 0, 0], [0.02, 0.028, 0.035]), DARK, { line: 0 }); pinEye(R, 'head', [0.3, 0.07, k * 0.16], 0.024); R.add('head', X(cyl(0.028, 0.028, 0.44, 8), [0.3, 0.02, k * 0.27]), IRON, { line: 0.012 }); R.add('head', X(cone(0.034, 0.17, 6), [0.34, -0.2, k * 0.09], [0, 0, 0.1]), BNE, { line: 0.01 }); }
    coral(R, 'head', [-0.2, 0.32, -0.24], [-0.2, 1, -0.4], 1.5, '#8d4a3e', 3); coral(R, 'head', [0.1, 0.32, 0.28], [0.2, 1, 0.5], 1.1, '#8d4a3e', 8);
    // burst welding tank
    R.add('ch', X(lathe([[0.1, 0.36], [0.17, 0.25], [0.175, -0.3], [0.1, -0.42], [0, -0.43]], 16), [-0.72, 0.36, 0.24], [0.2, 0, 0.3]), '#6e3027'); for (let i = 0; i < 5; i++) R.add('ch', X(ext([[-0.05, 0], [0.05, 0], [0.02, 0.2], [-0.03, 0.15]], 0.016, 0.006, false), [-0.83 + Math.cos(i * 1.25) * 0.12, 0.7, 0.17 + Math.sin(i * 1.25) * 0.12], [0, -i * 1.25 + HP, 0.4]), '#6e3027', { line: 0.012 });
    // left: one huge mitt that drags. right: the anchor
    R.add('uL', tube([[0, 0.1, 0, 0.23], [0, -0.3, 0, 0.21], [0, -0.64, 0, 0.17]], 14, 12), och, { grad: [dk, 1, 1.6, 1.1] }); R.add('lL', tube([[0, 0.02, 0, 0.17], [0, -0.35, 0, 0.21], [0, -0.55, 0, 0.19]], 14, 12), ox); R.add('lL', X(sph(1, 18, 14), [0.04, -0.72, 0], [0, 0, 0], [0.27, 0.25, 0.23]), ox); for (let i = 0; i < 3; i++) { R.add('lL', X(sph(1, 10, 8), [0.2, -0.84, (i - 1) * 0.14], [0, 0, 0], [0.12, 0.1, 0.075]), ox, { line: 0.018 }); barn(R, 'lL', [0.02 - i * 0.05, -0.55 - i * 0.08, -0.22], [0, 0.2, -1], 1.2); }
    R.add('uR', tube([[0, 0.1, 0, 0.26], [0, -0.3, 0, 0.22], [0, -0.58, 0, 0.16]], 14, 12), och, { grad: [dk, 1, 1.6, 1.1] }); R.add('lR', tube([[0, 0.05, 0, 0.15], [0, -0.3, 0, 0.12], [0, -1.0, 0, 0.1]], 12, 14), '#4d5c5c'); R.add('lR', X(box(0.09, 0.1, 0.72, 0.03), [0, -0.24, 0]), '#5f4632'); R.add('lR', tube([[0.0, -0.62, -0.5, 0.012], [0, -0.86, -0.48, 0.09], [0, -1.1, -0.24, 0.12], [0, -1.18, 0, 0.13], [0, -1.1, 0.24, 0.12], [0, -0.86, 0.48, 0.09], [0, -0.62, 0.5, 0.012]], 10, 34), '#5d6d6b'); for (const k of [-1, 1]) R.add('lR', X(ext([[0, 0.2], [0.13, -0.05], [0, -0.03], [-0.13, -0.05]], 0.05, 0.015, false), [0, -0.74, k * 0.5], [k * 0.35, HP, 0]), '#5d6d6b', { line: 0.018 });
    for (let i = 0; i < 6; i++) barn(R, 'lR', [0.09, -0.3 - i * 0.14, (i % 2 ? 0.05 : -0.05)], [1, 0.2, 0], 1 + (i % 3) * 0.3); for (let i = 0; i < 5; i++) R.add('uR', X(tor(0.09, 0.03, 12, 6), [0.17, -0.1 - i * 0.13, 0.04 * (i % 2)], [0, i % 2 ? HP : 0.3, 0], [0.8, 1.25, 1]), '#78877f', { line: 0.014 });
    for (const s of ['L', 'R']) { R.add('t' + s, tube([[0, 0.12, 0, 0.24], [0, -0.33, 0, 0.19]], 12, 6), och, { grad: [dk, 1, 0.8, 0.4] }); R.add('s' + s, tube([[0, 0.04, 0, 0.19], [0, -0.22, 0, 0.2]], 12, 6), ox); R.add('s' + s, X(K.deform(sph(1, 16, 10), (v) => { if (v.y < -0.4) v.y = -0.4; }), [0.09, -0.25, 0], [0, 0, 0], [0.34, 0.2, 0.25]), IRON); barn(R, 's' + s, [0.25, -0.1, 0.05], [0.4, 1, 0], 1.3); }
    return R.build(3, 1.2);
  }
  function bBrack() {
    const I = once('brack', brackRig).spawn({ rim: 0.42, rimC: '#8a8f7c', paint: 0.85, scale: 0.8 }), b = I.b, P = new K.Poser(b), M = mixer(), glow = K.glow('#ffa238', 4.2, 0.75); glow.position.set(0.85, 0, 0); b.ch.add(glow); let t = Math.random() * 9, ph = 0;
    function update(dt, st = {}) {
      dt = Math.min(dt || 0, 0.1); t += dt; M.step(st.state || 'patrol', dt, { windup: 5.5, lunge: 30, rest: 4 }); const w = M.w, sp = st.speed || 0, go = clamp(sp / 0.25); ph += dt * (2.6 + 3.2 * sp) * go; const s = Math.sin(ph), c = Math.cos(ph); P.zero();
      // a rolling, dragging walk; every step lands like a dropped crate
      const land = Math.pow(Math.abs(c), 6); P.p('body', 0, -0.07 * land * go, s * 0.13 * go); P.r('body', s * 0.13 * go, s * 0.12 * go, -0.08); P.r('ch', 0, -s * 0.1 * go, -0.1 + 0.018 * Math.sin(t * 1.1)); P.r('tL', 0, 0, s * 0.5 * go + 0.1); P.r('tR', 0, 0, -s * 0.5 * go + 0.1); P.r('sL', 0, 0, -Math.max(0, c) * 0.6 * go); P.r('sR', 0, 0, -Math.max(0, -c) * 0.6 * go);
      P.r('uL', 0.34, 0, 0.16 - 0.22 * s * go); P.r('lL', -0.1, 0, 0.3); P.r('uR', -0.3, 0, -0.42 + 0.12 * s * go); P.r('lR', 0.1, 0, 0.15); P.r('head', 0.05 * Math.sin(t * 0.5), 0.16 * Math.sin(t * 0.43), 0.02 * Math.sin(t * 1.1)); P.r('uL', 0, 0, 0.55, w.chase); P.r('lL', 0, 0, 0.4, w.chase); P.r('ch', 0, 0, -0.1, w.chase);
      // windup: the anchor goes up, slowly, all the way
      const up = w.windup; P.r('uR', 0.12, 0, 3.25, up); P.r('lR', 0, 0, -0.3, up); P.r('ch', 0.02 * Math.sin(t * 40), 0.22, 0.36, up); P.p('body', -0.12, 0.08, 0, up); P.r('uL', 0.2, 0, 0.8, up);
      const hit = w.lunge; P.r('uR', 0.3, 0, 1.3, hit); P.r('lR', 0, 0, -0.55, hit); P.r('ch', 0, -0.1, -0.5, hit); P.p('body', 0.16, -0.14, 0, hit); P.r('ch', 0, 0, -0.22 + 0.05 * Math.sin(t * 4), w.rest + w.stunned); P.p('body', 0, -0.12, 0, w.stunned); P.commit(hit > 0.3 ? 26 : 10, dt);
      const br = 0.5 + 0.5 * Math.sin(t * 1.7), g = 0.65 + 0.45 * br + 0.9 * up + 0.5 * hit + 0.2 * w.chase - 0.5 * w.stunned; I.u.uGlow.value = g; glow.intensity = 0.6 * g;
    }
    update(0, {}); return shell(I, glow, [], update);
  }

  // ------------------------------------------------------------------ Brined Fenwick: carried by his own beard
  function fenwickRig() {
    const R = new K.Rig(0.02), bn = '#a39c86', dk = '#4a4a44', teal = '#2c4f50', sk = '#9a8f82', wt = '#c9c8b4', ac = '#5ff0d8'; const Y = 2.0;
    R.bone('body', null, 0, Y, 0).bone('head', 'body', 0, 0.0, 0).bone('hang', 'body', -0.2, -0.12, 0).bone('h1', 'hang', -0.02, -0.45, 0).bone('h2', 'h1', -0.02, -0.45, 0);
    // stretched bell head, stripes slipped, the frill in ribbons
    R.add('head', X(lathe([[0, 0.62], [0.13, 0.56], [0.25, 0.36], [0.33, 0.1], [0.35, -0.1], [0.28, -0.26], [0, -0.32]], 30, 28), [-0.06, 0.05, 0], [0, 0, 0.26]), sk, { grad: ['#d2ccb6', 1, Y + 0.1, Y + 0.65] }); for (let i = 0; i < 6; i++) { const y = 0.45 - i * 0.1, r = [0.19, 0.25, 0.29, 0.325, 0.345, 0.35][i]; R.add('head', X(K.deform(tor(r, 0.016, 34, 5), (v) => { v.z += 0.035 * Math.sin(Math.atan2(v.y, v.x) * 5 + i * 1.7); }), [-0.07 - y * 0.27, 0.05 + y, 0], [HP, -0.26, 0]), '#40302e', { line: 0 }); }
    for (const k of [-1, 1]) R.add('head', X(ext([[-0.3, 0], [-0.32, 0.16], [-0.2, 0.09], [-0.14, 0.24], [-0.02, 0.1], [0.06, 0.28], [0.14, 0.1], [0.28, 0.2], [0.3, 0]], 0.012, 0.008, false).applyMatrix4(new T.Matrix4().set(0, -0.35, k, 0, 1, 0, 0, 0, 0, k, 0, 0, 0, 0, 0, 1)), [-0.12, 0.14, k * 0.27], [0, 0, 0.26]), wt, { line: 0.012 });
    // one vast eye pressed to the glass; the other is only a seam
    R.bone('eye', 'head', 0.23, 0.08, 0.0); R.add('eye', X(sph(1, 30, 22), [0, 0, 0], [0, 0, 0], [0.16, 0.27, 0.29]), '#e9efda', { glow: 0.5, line: 0.012 }); for (let i = 0; i < 9; i++) { const a = i / 9 * TAU + 0.3; R.add('eye', X(tube([[0.07, Math.cos(a) * 0.24, Math.sin(a) * 0.255, 0.006], [0.115, Math.cos(a + 0.12) * 0.19, Math.sin(a + 0.12) * 0.2, 0.005], [0.14, Math.cos(a) * 0.14, Math.sin(a) * 0.15, 0.002]], 4, 5)), '#a8574e', { line: 0 }); }
    R.bone('pup', 'eye', 0, 0, 0); R.add('pup', X(sph(1, 24, 16), [0.05, 0, 0], [0, 0, 0], [0.122, 0.17, 0.18]), ac, { glow: 0.85, line: 0 }); R.add('pup', X(tube([[0, 0.05, -0.135, 0.018], [0, -0.06, -0.066, 0.042], [0, 0.03, 0, 0.034], [0, -0.06, 0.066, 0.042], [0, 0.05, 0.135, 0.018]], 8, 18), [0.158, 0, 0], [0, 0, 0], [0.6, 1.15, 1]), DARK, { line: 0 }); R.add('eye', X(tube([[0, 0.05, -0.27, 0.03], [0.06, 0.15, -0.1, 0.075], [0.05, 0.14, 0.12, 0.07], [0, 0.03, 0.29, 0.025]], 8, 12), [0.05, 0.13, 0]), wt, { line: 0.012 }); // the brow
    R.add('head', X(tor(0.39, 0.055, 32, 9), [0, -0.2, 0], [HP, 0, 0]), teal); for (let i = 0; i < 9; i++) barn(R, 'head', [Math.cos(i * 0.7) * 0.42, -0.17, Math.sin(i * 0.7) * 0.42], [Math.cos(i * 0.7), 0.7, Math.sin(i * 0.7)], 0.8 + (i % 3) * 0.3); coral(R, 'head', [-0.22, 0.42, 0.2], [-0.4, 1, 0.6], 1.2, '#7c5a4e', 12);
    // the coat still hangs from him, small boots turning in the current
    const wH = (x, y) => { const f = clamp((Y - 0.12 - y) / 0.45, 0, 2), i = Math.min(1, Math.floor(f)); return [[['hang', 'h1', 'h2'][i], 1 - (f - i)], [['hang', 'h1', 'h2'][i + 1], f - i]]; }; R.soft(X(K.deform(lathe([[0.1, 0.05], [0.16, -0.15], [0.17, -0.4], [0.24, -0.72], [0.33, -1.02], [0.3, -1.03], [0.14, -0.5]], 30), (v) => { const a = Math.atan2(v.z, v.x), l = smooth(-0.3, -1, v.y); const f = 1 + 0.12 * l * Math.sin(a * 7); v.x *= f; v.z *= f; if (v.y < -0.95) v.y += 0.09 * Math.sin(a * 9); }), [-0.21, Y - 0.12, 0]), bn, wH, { grad: [dk, 1, Y - 0.6, Y - 1.2] }); for (const k of [-1, 1]) { R.add('h2', tube([[0, 0.0, 0.07 * k, 0.045], [0.01, -0.2, 0.08 * k, 0.04]], 7, 4), dk); R.add('h2', X(sph(1, 12, 8), [0.05, -0.25, 0.08 * k], [0, 0, -0.55], [0.12, 0.06, 0.07]), '#4c3024'); R.soft(tube([[-0.21, Y - 0.2, 0.13 * k, 0.05], [-0.2, Y - 0.5, 0.25 * k, 0.045], [-0.18, Y - 0.85, 0.24 * k, 0.05]], 8, 8), bn, wH); R.add('h1', X(sph(1, 9, 7), [0.03, -0.36, 0.24 * k], [0, 0, 0], [0.045, 0.075, 0.045]), '#4c3024'); }
    // eight beard-legs, five joints each, planted wide
    for (let i = 0; i < 8; i++) { R.bone('u' + i + 'u', null, 0, 0, 0).bone('u' + i + 'l', null, 0, 0, 0); const c = i % 2 ? wt : '#a89a86'; R.add('u' + i + 'u', tube([[0, 0.05, 0, 0.06], [0.03, -0.35, 0, 0.082], [0, -0.95, 0, 0.066]], 10, 14), c, { grad: ['#77705f', 1, -0.4, -0.95] }); R.add('u' + i + 'l', X(sph(0.068, 9, 7)), '#77705f', { line: 0 }); R.add('u' + i + 'l', tube([[0, 0.02, 0, 0.066], [-0.05, -0.5, 0, 0.055], [0, -1.05, 0, 0.036], [0.08, -1.3, 0, 0.026], [0.2, -1.33, 0, 0.007]], 9, 20), c, { grad: ['#5a5348', 1, -0.5, -1.2] }); for (let j = 0; j < 6; j++) R.add('u' + i + 'l', X(tor(0.026 - j * 0.002, 0.009, 9, 5), [0.045 - j * 0.004, -0.25 - j * 0.16, 0], [0, HP, 0]), ac, { line: 0, glow: 0.3 }); }
    return R.build(3, 1.4);
  }
  function bFenwick() {
    const I = once('fenwick', fenwickRig).spawn({ rim: 0.45, rimC: '#7f9a90', paint: 0.75 }), b = I.b, [, rest] = splitBones(b, /^u\d[ul]$/), P = new K.Poser(rest), M = mixer(), glow = K.glow('#5ff0d8', 4.6, 0.7); glow.position.set(0.75, 0, 0); b.head.add(glow); const d = domeMesh([-0.02, 0.18, 0, 0.5, 0.56, 0.47], crackGlass()); b.head.add(d);
    const hip = V(), foot = V(), pole = V(); let t = Math.random() * 9, ph = 0, sw = 0, lk = 0, lkT = 0;
    function update(dt, st = {}) {
      dt = Math.min(dt || 0, 0.1); t += dt; M.step(st.state || 'patrol', dt, { ping: 3.4 }); const w = M.w, sp = st.speed || 0, go = clamp(sp / 0.25); ph += dt * (1.7 + 3.2 * sp) * go; sw = damp(sw, w.ping, w.ping > sw ? 4 : 12, dt || 0.016); lkT -= dt; if (lkT < 0) { lkT = 0.5 + Math.random() * 1.8; lk = (Math.random() - 0.5) * 2; } P.zero();
      P.p('body', 0, 0.05 * Math.sin(ph * 2) * go + 0.03 * Math.sin(t * 0.9) + 0.1 * sw, 0.05 * Math.sin(ph) * go); P.p('body', 0, -0.3, 0, w.chase); P.p('body', 0, -0.85, 0, w.stunned); P.p('body', 0, -0.25, 0, w.rest); P.r('body', 0, 0, -0.06); P.r('head', 0.22 * Math.sin(t * 0.37), 0.3 * Math.sin(t * 0.5) * (1 - sw), -0.1 * w.chase); P.r('head', 0, 0, -0.22, sw); P.r('head', 0.5, 0, 0.2, w.alert); P.r('head', 0.7, 0, -0.3, w.stunned);
      for (const [n, k] of [['hang', 0], ['h1', 1], ['h2', 2]]) P.r(n, 0.12 * Math.sin(t * 0.8 - k * 0.8), 0.1 * Math.sin(t * 0.5), 0.1 * Math.sin(t * 0.7 - k * 0.7) - 0.16 * go * (k ? 0.6 : 1)); P.p('pup', 0, 0.03 * Math.sin(t * 0.9) * (1 - sw), -0.05 * lk * (1 - sw)); P.commit(11, dt);
      // the eye fills the glass before the call goes out
      b.eye.scale.set(1 + 0.55 * sw, 1 + 0.4 * sw, 1 + 0.42 * sw); const pp = 1 - 0.55 * sw + 0.35 * w.chase + 0.05 * sw * Math.sin(t * 38); b.pup.scale.set(1, pp, pp);
      const by = b.body.position; for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU + 0.39, f = ph + i * 2.36, r0 = 0.98 + 0.16 * (i % 2) + 0.3 * w.stunned + 0.22 * w.chase, sx = Math.sin(f) * 0.32 * go, up = Math.max(0, Math.cos(f)) * 0.3 * go; hip.set(by.x + Math.cos(a) * 0.24 + 0.05, by.y - 0.22, by.z + Math.sin(a) * 0.26); foot.set(Math.cos(a) * r0 + sx + 0.05 * Math.sin(t + i), 0.03 + up, Math.sin(a) * r0); pole.set(Math.cos(a), 1.35, Math.sin(a)); K.ik(b['u' + i + 'u'], b['u' + i + 'l'], hip, foot, 0.95, 1.32, pole); }
      const g = 0.8 + 1.1 * sw + 0.35 * w.chase - 0.55 * w.stunned; I.u.uGlow.value = g; glow.intensity = 0.55 * g + 0.5 * sw * Math.max(0, Math.sin(t * 20)); glow.radius = 4.6 + 2.4 * sw;
    }
    update(0, {}); return shell(I, glow, [d], update);
  }

  // ------------------------------------------------------------------ Brined Wick: a lure in the shape of a friend
  function wickRig() {
    const R = new K.Rig(0.018), lil = '#6a5572', dk = '#2c2433', pale = '#c9bfc6', ac = '#ffc9f2'; const Y = 1.62;
    R.bone('body', null, 0, Y, 0).bone('ch', 'body', 0, 0.36, 0).bone('neck', 'ch', 0.02, 0.32, 0).bone('head', 'neck', 0.04, 0.26, 0);
    R.soft(tube([[0, Y - 0.12, 0, 0.1], [0, Y + 0.05, 0, 0.115], [0, Y + 0.3, 0, 0.075], [0, Y + 0.55, 0, 0.13], [0.01, Y + 0.68, 0, 0.09], [0.03, Y + 0.8, 0, 0.045], [0.06, Y + 0.96, 0, 0.045]], 12, 34), lil, (x, y) => { const k = clamp((y - Y) / 0.36); return y < Y + 0.62 ? [['body', 1 - k], ['ch', k]] : [['neck', 1]]; }, { grad: [dk, 1, Y + 0.35, Y - 0.1] });
    // bandolier hanging loose, flares long dead
    const sash = []; for (let i = 0; i <= 14; i++) { const a = i / 14 * TAU, z = Math.cos(a), x = Math.sin(a); sash.push([x * 0.15, 0.02 + z * 0.2 - (x > 0 ? 0.1 * x : 0), z * 0.17, 0.018]); } R.add('ch', tube(sash, 6, 30), dk, { line: 0.009 }); for (let i = 1; i < 5; i++) { const a = 0.4 + i * 0.5, z = Math.cos(a), x = Math.sin(a); R.add('ch', X(cyl(0.02, 0.02, 0.13, 7), [x * 0.165, 0.02 + z * 0.2 - 0.1 * x, z * 0.18], [0.3 * i - 0.8, 0, 0]), i % 2 ? '#7a3d34' : '#8a7a4e', { line: 0.008 }); }
    R.add('body', K.deform(lathe([[0.1, 0.06], [0.14, -0.06], [0.17, -0.3], [0.15, -0.31], [0.08, -0.1]], 22), (v) => { const a = Math.atan2(v.z, v.x); if (v.y < -0.2) v.y += 0.09 * Math.sin(a * 6 + 1) + 0.05 * Math.sin(a * 11); }), lil, { grad: [dk, 1, Y, Y - 0.3] });
    // small helmet, and nothing in it
    R.add('head', X(tor(0.19, 0.04, 26, 8), [0, -0.02, 0], [HP, 0, 0]), pale); R.add('head', X(sph(1, 26, 20), [0, 0.2, 0], [0, 0, 0], [0.235, 0.24, 0.235]), '#050b0d', { line: 0.0 }); for (let i = 0; i < 8; i++) barn(R, 'head', [Math.cos(i * 0.8 + 2) * 0.2, 0.02, Math.sin(i * 0.8 + 2) * 0.2], [Math.cos(i * 0.8 + 2), 0.5, Math.sin(i * 0.8 + 2)], 0.6 + (i % 2) * 0.3); for (let i = 0; i < 9; i++) R.add('head', X(sph(0.009, 6, 4), [0.21 - (i % 3) * 0.01, 0.13 + (i % 3) * 0.03, (i % 2 ? 1 : -1) * (0.05 + (i % 4) * 0.02)]), '#8a5f86', { line: 0, glow: 0.35 }); // freckles float where a face was
    // ears drawn out into bent stalks strung with small lights
    for (const [s, k] of [['L', -1], ['R', 1]]) { const L = [0.38, 0.4, 0.42, 0.4]; for (let j = 0; j < 5; j++) R.bone('e' + s + j, j ? 'e' + s + (j - 1) : 'head', j ? 0 : -0.04, j ? L[j - 1] : 0.41, j ? 0 : 0.11 * k); const w0 = R.wpos[R.idx['e' + s + 0]]; const wf = (x, y) => { const f = clamp((y - w0[1]) / 0.4, 0, 4), i = Math.min(3, Math.floor(f)); return [['e' + s + i, 1 - (f - i)], ['e' + s + (i + 1), f - i]]; }; R.soft(X(tube([[0, -0.02, 0, 0.036], [0, 0.4, 0, 0.036], [0, 0.8, 0, 0.03], [0, 1.2, 0, 0.022], [0, 1.6, 0, 0.014]], 9, 30), w0), pale, wf, { grad: ['#8a5f86', 1, w0[1] + 0.3, w0[1] + 1.4] }); for (let j = 0; j < 13; j++) { const y = 0.34 + j * 0.1, a = j * 2.4; R.soft(X(tube([[0, 0, 0, 0.008], [Math.cos(a) * 0.07, 0.02, Math.sin(a) * 0.07, 0.006]], 4, 2), [w0[0], w0[1] + y, w0[2]]), pale, wf, { line: 0 }); R.soft(X(sph(0.021 + (j % 3) * 0.006, 8, 6), [w0[0] + Math.cos(a) * 0.085, w0[1] + y + 0.02, w0[2] + Math.sin(a) * 0.085]), j % 4 ? '#ffe2b8' : ac, wf, { glow: 1.5, line: 0.004 }); } }
    for (const [s, k] of [['L', -1], ['R', 1]]) { flatLimb(R, 'g' + s, 0.86, 0.86, 0.062, 0.04, lil, pale); flatLimb(R, 'a' + s, 0.78, 0.86, 0.048, 0.032, lil, pale); R.add('g' + s + 'l', X(sph(1, 12, 8), [0.06, -0.83, 0], [0, 0, 0], [0.16, 0.055, 0.075]), dk); for (let i = 0; i < 4; i++) R.add('a' + s + 'l', tube([[0, -0.82, 0, 0.02], [0.045 + (i === 3 ? 0.03 : 0), -0.98, (i - 1) * 0.045, 0.015], [0.03, -1.2 + Math.abs(i - 1) * 0.04, (i - 1) * 0.06, 0.004]], 5, 8), dk, { line: 0.009 }); barn(R, 'g' + s + 'u', [0, -0.3, 0.06 * k], [0, 0, k], 0.7); }
    return R.build(3.6, 1.9);
  }
  function bWick() {
    const I = once('wick', wickRig).spawn({ rim: 0.38, rimC: '#86799a', paint: 0.6 }), b = I.b, [, rest] = splitBones(b, /^[ga][LR][ul]$/), P = new K.Poser(rest), M = mixer(), glow = K.glow('#ffd9a0', 3.4, 0.75), halo = K.halo('#ffdcae', 1.5, 0.3); glow.position.set(0, 0.75, 0); halo.position.copy(glow.position); b.head.add(glow, halo); const d = domeMesh([0, 0.2, 0, 0.27, 0.275, 0.27], crackGlass()); b.head.add(d);
    const hip = V(), foot = V(), pole = V(), m = new T.Matrix4(); let t = Math.random() * 9, acc = 0, ph = 0, still = 0, tilt = 0;
    function pose(dt, st, w) {
      const go = clamp((st.speed || 0) / 0.2) * (1 - w.frozen), s = Math.sin(ph), wob = 1 - w.frozen; P.zero();
      P.p('body', 0, -0.13 - 0.05 * Math.abs(s) * go, 0.06 * s * go); P.r('body', 0.05 * s * go, 0.1 * s * go, -0.1); P.r('ch', 0, -0.1 * s, -0.22); P.r('neck', 0, 0, 0.16); P.r('head', 0.12 + tilt, 0, 0.1); P.r('ch', 0, 0, -0.42, w.chase); P.p('body', 0, -0.32, 0, w.chase); P.r('neck', 0, 0, 0.42, w.chase); P.r('ch', 0, 0, -0.55, w.lunge + w.windup); P.r('ch', 0.5, 0, -0.6, w.stunned); P.p('body', 0, -0.7, 0, w.stunned);
      for (const [q, k] of [['L', -1], ['R', 1]]) for (let j = 0; j < 5; j++) P.r('e' + q + j, k * [0.18, 0.14, -0.1, 0.3, 0.42][j] + 0.05 * Math.sin(t * 0.9 - j + k) * wob, 0, [0.1, -0.12, 0.75, -1.3, -0.6][j] * (k > 0 ? 1 : 0.72) + 0.05 * Math.sin(t * 0.7 - j) * wob); P.commit(60, 1 / 8);
      b.body.updateMatrix(); b.ch.updateMatrix(); m.multiplyMatrices(b.body.matrix, b.ch.matrix);
      for (const [q, k] of [['L', -1], ['R', 1]]) { const f = ph + (k > 0 ? Math.PI : 0); hip.set(0, -0.08, 0.075 * k).applyMatrix4(b.body.matrix); foot.set(Math.sin(f) * 0.4 * go + 0.05 * k, 0.06 + Math.max(0, Math.cos(f)) * 0.24 * go, 0.15 * k); pole.set(1, 0.25, 0.12 * k); K.ik(b['g' + q + 'u'], b['g' + q + 'l'], hip, foot, 0.86, 0.84, pole); const re = w.chase + w.lunge + w.windup; hip.set(0, 0.23, 0.14 * k).applyMatrix4(m); foot.set(0.12 + 0.6 * re + 0.12 * Math.sin(f + 2) * go, 0.98 + 0.75 * re, (0.3 - 0.05 * re) * k); pole.set(-0.6, 0.1, 0.9 * k); K.ik(b['a' + q + 'u'], b['a' + q + 'l'], hip, foot, 0.78, 0.86, pole); }
    }
    function update(dt, st = {}) {
      dt = Math.min(dt || 0, 0.1); const fz = st.state === 'frozen'; M.step(st.state || 'patrol', dt, { frozen: 40 }); still = fz ? still + dt : 0; t += fz ? 0 : dt; ph += fz ? 0 : dt * (3.2 + (st.speed || 0) * 3.4) * clamp((st.speed || 0) / 0.2);
      // It moves in held frames, like something seen between blinks. In your lamp it does not move at all, bar one slow tilt of the head.
      acc += dt; if (dt === 0 || (!fz && acc > 0.115) || (fz && still < 0.05)) { acc = 0; tilt = fz ? tilt : Math.sin(Math.floor(t * 1.4) * 2.7) * 0.3; pose(dt, st, M.w); } if (fz && still > 1.2) b.head.rotation.x = damp(b.head.rotation.x, 0.75, 0.5, dt);
      const g = fz ? 0.4 : 0.95 + 0.06 * Math.sin(t * 2.2); I.u.uGlow.value = damp(I.u.uGlow.value, g, fz ? 14 : 5, dt); glow.intensity = 0.75 * I.u.uGlow.value; halo.material.opacity = 0.3 * I.u.uGlow.value;
    }
    update(0, {}); const o = shell(I, glow, [d], update), dis = o.dispose; o.dispose = () => { dis(); halo.material.dispose(); }; return o;
  }

  // ------------------------------------------------------------------ Brined Bubs: held breath
  function bubsRig() {
    const R = new K.Rig(0.024), mint = '#5c7a68', dk = '#1f332c', sk = '#a39a68', be = '#cfc7a4', ac = '#c6ff5e'; const Y = 1.25; R.bone('body', null, 0, Y, 0);
    // stretched skin, lit thinly from within along the veins
    R.add('body', X(K.deform(sph(1, 44, 32), (v) => { const a = Math.atan2(v.z, v.x); const f = 1 + 0.025 * Math.sin(a * 7 + v.y * 5) + 0.02 * Math.sin(v.y * 13 + a * 3); v.multiplyScalar(f); }), [0, 0, 0], [0, 0, 0], [0.92, 0.88, 0.95]), sk, { grad: [be, 0, 0.35, 0.95] });
    const on = (u, y, k = 1) => { const r = Math.sqrt(Math.max(0, 1 - y * y)); return [Math.cos(u) * r * 0.92 * k, y * 0.88 * k, Math.sin(u) * r * 0.95 * k]; };
    for (let i = 0; i < 11; i++) { const a = 0.9 + i * 0.42, p = []; for (let j = 0; j <= 6; j++) { const q = on(a + 0.2 * Math.sin(j * 1.7 + i), lerp(0.75, -0.2, j / 6), 1.006); p.push([...q, lerp(0.016, 0.005, j / 6)]); } R.add('body', tube(p, 5, 14), ac, { line: 0, glow: 0.4 }); }
    // the suit gave up: rags of it, laces snapped, collar like a crown of splinters
    R.add('body', X(K.deform(new T.SphereGeometry(1, 48, 12, 0, TAU, 2.0, Math.PI - 2.0), (v) => { const a = Math.atan2(v.z, v.x), top = smooth(-0.62, -0.42, v.y); v.y += top * (0.13 * Math.sin(a * 9) + 0.07 * Math.sin(a * 17 + 1)); }), [0, 0, 0], [0, 0, 0], [0.985, 0.945, 1.015]), mint, { grad: [dk, 1, Y - 0.35, Y - 0.8] }); for (let i = 0; i < 4; i++) for (const k of [-1, 1]) { const q = on(k * (0.16 + i * 0.012), -0.52 - i * 0.1, 1.09); R.add('body', X(tor(0.034, 0.013, 10, 5), q, [0, HP, 0]), '#8a7a4e', { line: 0.007 }); R.add('body', tube([[...q, 0.014], [q[0] + 0.12, q[1] + 0.02, q[2] - k * 0.02, 0.013], [q[0] + 0.16, q[1] - 0.16, q[2] + k * 0.05, 0.005]], 5, 8), be, { line: 0.007 }); }
    // spines through skin and suit: base on the body, length on bones that push out as it swells
    for (let g = 0; g < 4; g++) R.bone('sp' + g, 'body', 0, 0, 0); let c = 0; for (let i = 0; i < 74; i++) { const u = i * 2.39996, y = 0.95 - (i / 73) * 1.85, [x, yy, z] = on(u, y); if (x > 0.5 && y > -0.42 && y < 0.62) continue; const n = [x, yy, z], L = 0.24 + (i % 4) * 0.07; R.add('sp' + (c++ % 4), orient(lathe([[0, L], [0.02, L * 0.6], [0.05, 0], [0.055, -0.05]], 7), n, n), i % 3 ? BNE : '#e4dcc0', { line: 0.011 }); if (i % 6 === 0) barn(R, 'body', on(u + 0.16, y, 1.0), n, 1.3); }
    // tiny round eyes, far too open; the smile goes most of the way round
    for (const [s, k] of [['L', -1], ['R', 1]]) { const p = on(k * 0.42, 0.42, 0.985); R.bone('ey' + s, 'body', ...p); const q = k < 0 ? 1.25 : 0.86; R.add('ey' + s, X(sph(1, 18, 14), [0, 0, 0], [0, -k * 0.42, 0.35], [0.045, 0.15 * q, 0.125 * q]), DARK, { line: 0 }); for (const [e, w] of [[1.12, 0.03], [1.42, 0.02]]) R.add('ey' + s, X(tor(0.125 * q * e, w, 22, 6), [-0.02 * e, 0, 0], [0, HP - k * 0.42, 0], [1, 1.15, 1]), BRU, { line: 0.004 }); R.add('ey' + s, X(sph(0.03 * q, 10, 8), [0.05, -0.01, k * 0.012]), SALT, { glow: 2, line: 0 }); }
    const sm = (o, y0) => { const p = []; for (let i = 0; i <= 22; i++) { const a = lerp(-1.5, 1.5, i / 22); p.push([...on(a, y0 + 0.34 * a * a * 0.42, 1.0 + o), 0.02 + 0.016 * Math.cos(a)]); } return p; }; R.add('body', tube(sm(0.0, -0.13), 8, 60), '#1a0f12', { line: 0.014 }); R.add('body', tube(sm(0.004, -0.075), 8, 60).scale(1.005, 1, 1.005), be, { line: 0.012 }); R.add('body', tube(sm(0.004, -0.2), 8, 60).scale(1.005, 1, 1.005), be, { line: 0.012 }); for (let i = 0; i < 25; i++) { const a = lerp(-1.42, 1.42, i / 24), q = on(a, -0.13 + 0.143 * a * a, 1.028); R.add('body', X(cone(0.034 + (i % 3) * 0.005, 0.15 + ((i * 7) % 5) * 0.022, 5), [q[0], q[1] + (i % 2 ? 0.02 : -0.02), q[2]], [i % 2 ? Math.PI : 0, -a, 0]), i % 5 === 2 ? '#a89a6a' : '#f0ead0', { line: 0.008, glow: 0.12 }); }
    // one cheek still pink
    R.add('body', X(sph(1, 14, 10), on(0.86, 0.2, 0.985), [0, -0.86, 0.2], [0.03, 0.08, 0.12]), '#b8605a', { line: 0, glow: 0.12 });
    // fins and boots have not grown at all
    for (const [s, k] of [['L', -1], ['R', 1]]) { R.bone('fn' + s, 'body', 0.05, -0.12, 0.94 * k); R.add('fn' + s, X(ext(fan(0.3, 0.62, 5, 0.7), 0.03, 0.014, false), [0, 0, 0], [k * 0.5, 0, -HP]), mint, { line: 0.014 }); R.bone('lg' + s, 'body', 0, -0.84, 0.26 * k); R.add('lg' + s, tube([[0, 0.06, 0, 0.09], [0, -0.13, 0, 0.075]], 9, 4), mint); R.add('lg' + s, X(sph(1, 12, 9), [0.05, -0.18, 0], [0, 0, -0.25], [0.15, 0.075, 0.09]), dk); }
    R.bone('tail', 'body', -0.9, 0.05, 0); R.add('tail', X(ext(fan(0.42, 0.75, 5, 0.66), 0.018, 0.012, false), [0, 0, 0], [0, Math.PI, 0]), sk, { grad: [dk, 0, -1.0, -1.35], line: 0.014 }); R.add('body', X(tor(0.26, 0.045, 22, 7), [-0.08, 0.86, 0], [HP, 0, 0]), dk); for (let i = 0; i < 6; i++) R.add('body', X(ext([[-0.05, 0], [0.05, 0], [0.0, 0.16 + (i % 2) * 0.1]], 0.01, 0.005, false), [-0.08 + Math.cos(i * 1.05) * 0.26, 0.88, Math.sin(i * 1.05) * 0.26], [0, -i * 1.05 + HP, 0]), '#a9cfc6', { line: 0.007, glow: 0.15 });
    return R.build(3.2, 1.2);
  }
  function bBubs() {
    const I = once('bubs', bubsRig).spawn({ rim: 0.42, rimC: '#8c9a78', paint: 0.6, scale: 0.8 }), b = I.b, P = new K.Poser(b), M = mixer(), glow = K.glow('#c6ff5e', 3.8, 0.55); b.body.add(glow); let t = Math.random() * 9, size = 1, vel = 0, spike = 0.5, yaw = 0;
    function update(dt, st = {}) {
      dt = Math.min(dt || 0, 0.1); t += dt; const s = st.state || 'patrol'; M.step(s, dt, { lunge: 24, flee: 9, windup: 5 }); const w = M.w;
      const want = s === 'windup' ? 1.42 : s === 'lunge' ? 1.75 : s === 'flee' || s === 'rest' ? 0.52 : s === 'stunned' ? 0.8 : 1; vel += ((want - size) * (s === 'lunge' ? 420 : s === 'windup' ? 14 : 90) - vel * (s === 'windup' ? 7 : 9)) * Math.min(dt, 0.03); size = clamp(size + vel * Math.min(dt, 0.03), 0.4, 2.1); if (!dt) size = want;
      spike = damp(spike, s === 'windup' ? 0.95 : s === 'lunge' ? 1.35 : s === 'flee' || s === 'rest' ? 0.02 : s === 'chase' ? 0.62 : 0.5, s === 'lunge' ? 40 : 6, dt || 9); P.zero(); const small = w.flee + w.rest, breath = Math.sin(t * 0.9);
      const y = lerp(-0.06, 0.1, 0.5 + 0.5 * Math.sin(t * 0.7)) + (size - 1) * 0.86 + 0.0; P.p('body', 0, y, 0); P.p('body', 0, 0.12 * Math.abs(Math.sin(t * 13)), 0, small); P.r('body', 0.09 * Math.sin(t * 0.5), 0.05 * Math.sin(t * 0.37), -0.1 - 0.05 * Math.sin(t * 0.61)); P.r('body', 0.014 * Math.sin(t * 47), 0, 0.26, w.windup); P.r('body', 0.3 * Math.sin(t * 17), 0.3 * Math.sin(t * 11), 0, small); P.r('body', 0.8, 0, 0.3, w.stunned); P.r('body', 0, 0, -0.16, w.chase);
      for (const [q, k] of [['L', -1], ['R', 1]]) { P.r('fn' + q, -k * (0.35 + 0.3 * Math.sin(t * (2 + 26 * small) + k)) - k * 0.7 * w.windup, 0, 0.15 * Math.sin(t * 2.1)); P.r('lg' + q, 0.16 * Math.sin(t * 0.9 + k), 0, 0.2 * Math.sin(t * 0.8 + k * 1.4)); } P.r('tail', 0, 0.35 * Math.sin(t * (1.4 + 18 * small)), 0); P.commit(small > 0.5 ? 18 : 7, dt);
      const br = 1 + 0.014 * breath * (1 - small); b.body.scale.set(size * br, size * (br + 0.02 * vel), size * br); for (let i = 0; i < 4; i++) b['sp' + i].scale.setScalar(lerp(0.72, 1.16, spike) + 0.008 * Math.sin(t * 31 + i) * w.windup); const ey = 1 + 0.35 * w.windup + 0.12 * w.chase - 0.35 * small; b.eyL.scale.setScalar(ey); b.eyR.scale.setScalar(ey * 0.86);
      const g = 0.7 + 1.5 * w.windup * (0.7 + 0.3 * Math.sin(t * (14 + 18 * w.windup))) + 1.2 * w.lunge - 0.5 * small + 0.25 * w.chase; I.u.uGlow.value = g; glow.intensity = 0.5 * g; glow.radius = 3.8 * Math.max(0.7, size); I.u.uFlashC.value.set('#c6ff5e'); I.u.uFlash.value = 0.16 * w.windup;
    }
    update(0, {}); return shell(I, glow, [], update);
  }

  // ------------------------------------------------------------------ Brined Tilly: a spring with its head on wrong
  function tillyRig() {
    const R = new K.Rig(0.02), blu = '#64809c', dk = '#33435a', yl = '#bfae72', sk = '#c2aa98', be = '#e2d8c0', ac = '#6fc4ff', N = 10;
    // coil: two turns under her, solved each frame from a height
    for (let i = 0; i < N * 2; i++) { R.bone('c' + i, null, 0, 0, 0); const r = lerp(0.045, 0.14, i / (N * 2 - 1)); R.add('c' + i, X(tube([[0, 0.07, 0, r * 0.92], [0, -0.07, 0, r * 0.96], [0, -0.2, 0, r * 0.9]], 10, 5)), blu, { line: 0.018, grad: [dk, 2, 0.02, -0.1] }); R.add('c' + i, X(tor(r * 1.0, 0.017, 14, 6), [0, 0, 0], [HP, 0, 0]), yl, { line: 0.008 }); if (i % 3 === 1) R.add('c' + i, X(cone(0.028, 0.12, 5), [-r * 1.2, 0, 0], [0, 0, HP]), BNE, { line: 0.009 }); }
    R.bone('body', null, 0, 1.15, 0); R.add('body', X(lathe([[0.08, -0.16], [0.15, -0.02], [0.17, 0.1], [0.14, 0.26], [0.1, 0.4], [0.07, 0.46]], 20, 20), [0, 0, 0], [0, 0, 0.1]), blu, { grad: [dk, 1, 1.25, 1.0] }); for (let i = 0; i < 4; i++) R.add('body', X(tor(0.155 - Math.abs(i - 1) * 0.012, 0.016, 18, 5), [-0.012 * i, -0.02 + i * 0.1, 0], [HP, 0, 0]), BNE, { line: 0.007 }); R.add('body', X(tor(0.17, 0.035, 22, 7), [0, -0.09, 0], [HP, 0, 0]), '#4a3022'); for (const [a, h] of [[0.8, 0.2], [-0.9, 0.24], [2.4, 0.18]]) R.add('body', X(cyl(0.012, 0.016, h, 6), [Math.cos(a) * 0.2, -0.13, Math.sin(a) * 0.2], [0.3, 0, 0.2]), '#6f6a58', { line: 0.008 });
    for (const [x, y, z] of [[-0.14, 0.2, 0.05], [-0.13, 0.08, -0.08], [0.1, 0.28, 0.1]]) barn(R, 'body', [x, y, z], [x, 0.2, z], 1); R.add('body', X(ext(fan(0.3, 0.9, 6, 0.55), 0.01, 0.007, false), [-0.13, 0.14, 0], [0, Math.PI, 0]), yl, { line: 0.011 });
    // neck: vertebra by vertebra, up and over
    const NK = 9; for (let i = 0; i < NK; i++) { R.bone('n' + i, i ? 'n' + (i - 1) : 'body', i ? 0 : -0.04, i ? 0.17 : 0.42, 0); R.add('n' + i, tube([[0, -0.04, 0, 0.066], [0, 0.09, 0, 0.056], [0, 0.2, 0, 0.066]], 10, 5), sk, { grad: [be, 0, 0.0, 0.06] }); R.add('n' + i, X(tor(0.066, 0.017, 14, 5), [0, 0.02, 0], [HP, 0, 0]), BNE, { line: 0.007 }); R.add('n' + i, X(cone(0.022, 0.1, 5), [-0.1, 0.04, 0], [0, 0, 1.2]), BNE, { line: 0.008 }); }
    // the head, built the right way up and then hung the wrong way
    R.bone('head', 'n8', 0, 0.2, 0); const H = (g, c, o) => { R.add('head', g, c, o); }; H(X(sph(1, 24, 18), [0, 0.2, 0], [0, 0, 0], [0.22, 0.24, 0.205]), sk, {}); H(tube([[0.1, 0.16, 0, 0.12], [0.26, 0.12, 0, 0.066], [0.46, 0.1, 0, 0.052], [0.56, 0.105, 0, 0.1], [0.6, 0.11, 0, 0.125]], 16, 24), sk, { grad: [be, 0, 0.2, 0.6] }); H(X(cyl(0.1, 0.1, 0.02, 18), [0.6, 0.11, 0], [0, 0, HP]), DARK, { line: 0 }); for (let i = 0; i < 9; i++) { const a = i / 9 * TAU; H(X(cone(0.012, 0.075, 5), [0.615, 0.11 + Math.cos(a) * 0.095, Math.sin(a) * 0.095], [a * 0, 0, -HP]), '#f0ead0', { line: 0.004 }); }
    for (const k of [-1, 1]) { H(X(sph(1, 18, 14), [0.1, 0.25, k * 0.15], [0, -k * 0.75, 0], [0.05, 0.12, 0.11]), '#0e1a22', { line: 0.014 }); H(X(sph(0.03, 10, 8), [0.145, 0.25, k * 0.19]), SALT, { glow: 1.9, line: 0 }); H(X(tor(0.09, 0.008, 18, 4), [0.135, 0.25, k * 0.178], [0, HP - k * 0.75, 0]), ac, { glow: 0.7, line: 0 }); } H(X(tor(0.24, 0.04, 26, 8), [0, -0.02, 0], [HP, 0, 0]), yl); H(X(lathe([[0.1, 0], [0.12, 0.03], [0.1, 0.06]], 16), [-0.02, 0.5, 0]), yl); for (let i = 0; i < 5; i++) { const a = i / 5 * TAU, br = i === 1 || i === 3; H(X(tube([[0, 0, 0, 0.028], [0.04, br ? 0.05 : 0.14, 0, 0.022], [0.06, br ? 0.07 : 0.3, 0, br ? 0.014 : 0.004]], 7, 6), [-0.02 + Math.cos(a) * 0.09, 0.54, Math.sin(a) * 0.09], [0, -a, 0]), yl, { line: 0.01 }); }
    coral(R, 'head', [-0.14, 0.38, 0.08], [-1, 0.6, 0.3], 0.9, '#5a7f9a', 21); barn(R, 'head', [-0.18, 0.2, -0.08], [-1, 0, -0.4], 1);
    for (const [s, k] of [['L', -1], ['R', 1]]) { R.bone('u' + s, 'body', 0, 0.26, 0.14 * k).bone('l' + s, 'u' + s, 0, -0.36, 0); R.add('u' + s, tube([[0, 0.03, 0, 0.05], [0, -0.36, 0, 0.036]], 8, 6), blu); R.add('l' + s, tube([[0, 0.02, 0, 0.04], [0, -0.36, 0, 0.03]], 8, 6), blu); for (let i = 0; i < 3; i++) R.add('l' + s, tube([[0, -0.34, 0, 0.02], [0.05, -0.44, (i - 1) * 0.04, 0.015], [0.03, -0.58, (i - 1) * 0.06, 0.004]], 5, 6), '#3a2820', { line: 0.008 }); }
    return R.build(3.6, 1.6);
  }
  function bTilly() {
    const I = once('tilly', tillyRig).spawn({ rim: 0.45, rimC: '#7d93a8', paint: 0.65 }), b = I.b, [coil, rest] = splitBones(b, /^c\d+$/), P = new K.Poser(rest), M = mixer(), glow = K.glow('#6fc4ff', 3.8, 0.65), NC = 20; glow.position.set(0.3, 0.2, 0); b.head.add(glow); const d = domeMesh([0.05, 0.23, 0, 0.32, 0.31, 0.29], crackGlass()); b.head.add(d);
    const p = V(), q = V(), U = V(0, 1, 0), dir = V(); let t = Math.random() * 9, sq = 0, lift = 0, own = 0, lis = 0;
    const at = (k, h, out) => { const a = k * TAU * 2.3 + 1.2, r = lerp(0.44, 0.1, Math.pow(k, 1.5)) * lerp(1.12, 0.72, clamp((h - 0.7) / 0.8)); return out.set(Math.cos(a) * r - 0.02, 0.06 + (h - 0.15) * Math.pow(k, lerp(1.55, 1.0, clamp((h - 0.7) / 0.8))), Math.sin(a) * r); };
    function update(dt, st = {}) {
      dt = Math.min(dt || 0, 0.1); t += dt; M.step(st.state || 'patrol', dt); const w = M.w, move = clamp((st.speed || 0) / 0.2) * (1 - w.stunned) * (1 - w.rest); own = (own + dt * (move > 0.05 ? 1 : 0)) % 0.45;
      // hop phase from the sim: airborne for the first 0.32 s of 0.45
      const has = typeof st.hop === 'number', hop = has ? st.hop : own, air = has && typeof st.air === 'boolean' ? st.air : hop < 0.32, k = clamp(hop / 0.32), on = move > 0.05 || (has && air) ? 1 : 0, arc = air && on ? Math.sin(k * Math.PI) : 0, squash = !air && on ? Math.sin(clamp((hop - 0.32) / 0.13) * Math.PI) : 0; lift = damp(lift, arc * 0.8, 34, dt || 9); sq = damp(sq, squash + 0.75 * w.windup, 30, dt || 9); lis = damp(lis, w.alert + w.idle * 0.6 + w.patrol * 0.4, 5, dt || 9);
      let h = 1.02 + 0.03 * Math.sin(t * 1.1) - 0.42 * sq + 0.36 * clamp(arc * 1.4) - 0.45 * w.stunned - 0.2 * w.rest; P.zero(); P.p('body', 0, h + lift - 1.15, 0); P.r('body', 0.05 * Math.sin(t * 0.8), 0, -0.05 - 0.2 * arc);
      // the neck climbs, turns over, and lets the head hang; lag makes it swing after each landing
      const lag = 0.22 * sq - 0.16 * arc; for (let i = 0; i < 9; i++) P.r('n' + i, 0.05 * Math.sin(t * 0.9 - i * 0.6), 0.03 * Math.sin(t * 0.6 + i), (i < 3 ? 0.12 : -0.52) + lag * (i > 3 ? -0.5 : 0.5) + 0.06 * w.chase * (i > 5 ? 1 : 0)); const snap = Math.sign(Math.sin(t * 1.3)) * lis; P.r('head', 0.7 * snap * Math.max(0, Math.sin(t * 0.7)), 0.5 * Math.sign(Math.sin(t * 0.9)) * lis, -0.22 + 0.15 * Math.sin(t * 0.8) * (1 - lis)); P.r('head', 0.5 * Math.sin(t * 23), 0, 0, w.stunned);
      for (const [s, kk] of [['L', -1], ['R', 1]]) { P.r('u' + s, -kk * (0.3 + 0.8 * arc), 0, 0.25 + 0.5 * w.chase - 0.6 * arc); P.r('l' + s, 0, 0, 0.7 + 0.5 * w.chase); } P.commit(16, dt); b.body.position.y = damp(b.body.position.y, h + lift, 40, dt || 9);
      const H = b.body.position.y - lift - 0.05; for (let i = 0; i < NC; i++) { at(i / (NC - 1), H, p); at((i + 1) / (NC - 1), H, q); dir.subVectors(q, p); const c = b['c' + i]; c.position.copy(p); c.position.y += lift * lerp(0.9, 1, i / NC); if (i === NC - 1) dir.set(0, 1, 0); const L = dir.length(); c.quaternion.setFromUnitVectors(U, dir.normalize().negate()); c.scale.set(1, clamp(L / 0.17, 0.4, 2.2), 1); }
      const g = 0.85 + 0.5 * w.chase + 0.8 * sq * on + 0.5 * w.alert - 0.5 * w.stunned; I.u.uGlow.value = g; glow.intensity = 0.5 * g;
    }
    update(0, {}); return shell(I, glow, [d], update);
  }

  const MAKE = { 'brined-skerry': bSkerry, 'brined-brack': bBrack, 'brined-fenwick': bFenwick, 'brined-wick': bWick, 'brined-bubs': bBubs, 'brined-tilly': bTilly };
  const deep = FS.artCreatures.creature; // Skins sit darker than the paint suggests, so a lamp at arm's length shows bone and bruise, not pastel; the self-lit accents stay bright.
  const DIMMED = { 'brined-bubs': 0.42, 'brined-fenwick': 0.44, 'brined-tilly': 0.6, 'brined-wick': 0.62, 'brined-skerry': 0.62 };
  FS.artCreatures.creature = (id) => { if (!MAKE[id]) return deep(id); const o = MAKE[id](); o.mesh.material.color.multiplyScalar(DIMMED[id] || 0.6); return o; };
})();
