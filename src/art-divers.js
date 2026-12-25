// The troop: six sea critters in dive gear. One skinned mesh each plus a glass dome. Forward is +X, right is +Z.
(function () {
  'use strict';
  const FS = globalThis.FS, T = globalThis.THREE, K = FS.artkit, C = K.C;
  const { X, sph, box, cyl, tor, cone, lathe, tube, ext, clamp, lerp, damp, smooth, TAU } = K;
  const HP = Math.PI / 2, IRON = '#2c4347', LINE = '#0c1a1c';

  // hip height, hip half-width, thigh, shin, torso height, shoulder half-width, upper arm, forearm, limb radii
  const DIM = {
    skerry: { hip: 0.42, hw: 0.1, th: 0.18, sh: 0.17, chest: 0.3, sw: 0.2, ua: 0.19, fa: 0.19, legR: 0.075, armR: 0.06, stance: 0.02 },
    brack: { hip: 0.36, hw: 0.2, th: 0.15, sh: 0.14, chest: 0.46, sw: 0.4, ua: 0.22, fa: 0.2, legR: 0.13, armR: 0.105, stance: 0.08 },
    fenwick: { hip: 0.44, hw: 0.11, th: 0.19, sh: 0.18, chest: 0.34, sw: 0.2, ua: 0.2, fa: 0.2, legR: 0.075, armR: 0.066, stance: 0.02 },
    wick: { hip: 0.26, hw: 0.1, th: 0.1, sh: 0.1, chest: 0.24, sw: 0.18, ua: 0.13, fa: 0.13, legR: 0.078, armR: 0.056, stance: 0.02 },
    bubs: { hip: 0.3, hw: 0.17, th: 0.12, sh: 0.12, chest: 0.3, sw: 0.44, ua: 0.12, fa: 0.1, legR: 0.095, armR: 0.07, stance: 0.06 },
    tilly: { hip: 0.62, hw: 0.08, th: 0.1, sh: 0.1, chest: 0.36, sw: 0.17, ua: 0.19, fa: 0.19, legR: 0.05, armR: 0.052, stance: 0 },
  };

  function skeleton(R, D, legs = true) {
    R.bone('body', null, 0, D.hip, 0).bone('torso', 'body', 0, 0.04, 0).bone('chest', 'torso', 0, D.chest * 0.55, 0).bone('head', 'chest', 0.01, D.chest * 0.45, 0);
    for (const [s, k] of [['L', -1], ['R', 1]]) {
      if (legs) R.bone('th' + s, 'body', 0, 0, D.hw * k).bone('sh' + s, 'th' + s, 0, -D.th, 0).bone('ft' + s, 'sh' + s, 0, -D.sh, 0);
      R.bone('ua' + s, 'chest', 0, D.chest * 0.26, D.sw * k).bone('fa' + s, 'ua' + s, 0, -D.ua, 0).bone('ha' + s, 'fa' + s, 0, -D.fa, 0);
    }
    for (let i = 0; i < 4; i++) R.bone('bub' + i, null, 0, 1, 0);
  }

  // ------------------------------------------------------------------ faces
  // A big glossy eye on its own bone, with a moving pupil and two drawn lids: shut (blink) and joy (happy squeeze).
  function eye(R, s, at, r, yaw, o = {}) {
    const k = s === 'L' ? -1 : 1, rot = [0, -yaw * k, o.tilt || 0], d = o.depth || 0.42;
    R.bone('eye' + s, 'head', ...at); const G = (b, g, c, q) => { g.applyMatrix4(K.mat([0, 0, 0], rot)); R.add(b, g, c, q); };
    G('eye' + s, X(sph(1, 20, 14), [0, 0, 0], [0, 0, 0], [r * d, r * (o.tall || 1.16), r]), '#fffaf0', { glow: 0.6, line: 0.008 });
    R.bone('pup' + s, 'eye' + s, 0, 0, 0); const p = r * d;
    G('pup' + s, X(sph(1, 18, 12), [p * 0.4, 0, 0], [0, 0, 0], [p * 0.72, r * 0.8, r * 0.68]), o.iris || '#2f7f86', { glow: 0.45, line: 0 });
    if (o.wavy) for (const q of [0, 1]) G('pup' + s, X(tube([[0, 0.1, -0.52, 0.09], [0, -0.22, -0.24, 0.17], [0, 0.12, 0, 0.13], [0, -0.22, 0.24, 0.17], [0, 0.1, 0.52, 0.09]], 7, 14), [p * (1.06 + q * 0.02), 0, 0], [0, 0, 0], [p * 0.5, r * 1.1, r]), LINE, { line: 0 });
    else G('pup' + s, X(sph(1, 14, 10), [p * 0.62, -r * 0.02, 0], [0, 0, 0], [p * 0.62, r * 0.55, r * 0.44]), LINE, { line: 0 });
    G('pup' + s, X(sph(1, 8, 6), [p * 1.16, r * 0.36, r * 0.24], [0, 0, 0], [p * 0.16, r * 0.23, r * 0.2]), '#ffffff', { glow: 1, line: 0 }); G('pup' + s, X(sph(1, 7, 5), [p * 1.16, -r * 0.32, -r * 0.22], [0, 0, 0], [p * 0.12, r * 0.11, r * 0.1]), '#ffffff', { glow: 0.8, line: 0 });
    for (const [n, y, flip] of [['shut', -r * 0.05, Math.PI], ['joy', -r * 0.3, 0]]) { R.bone(n + s, 'head', ...at); const a = tor(r * 0.8, r * 0.11, 14, 6, Math.PI); X(a, [0, 0, 0], [0, HP, 0]); X(a, [p * 0.75, y + (flip ? r * 0.35 : 0), 0], [flip, 0, 0], [1, 0.62, 1]); G(n + s, a, LINE, { line: 0 }); }
    if (o.brow) { R.bone('brow' + s, 'head', at[0], at[1] + r * (o.browY || 1.45), at[2]); G('brow' + s, X(tube([[0, -r * 0.1, -k * r * 0.75, r * 0.1 * o.browW], [r * 0.1, r * 0.12, 0, r * 0.2 * o.browW], [0, -r * 0.05, k * r * 0.8, r * 0.07 * o.browW]], 7, 10), [p * 0.8, 0, 0]), o.brow, { line: 0.004, glow: 0.2 }); }
  }
  // Three mouths on three bones; update() cross-fades them.
  function mouth(R, at, w, o = {}) {
    R.bone('mSmile', 'head', ...at).bone('mOpen', 'head', ...at).bone('mWorry', 'head', ...at); const t = o.t || 0.014;
    const sm = []; for (let i = 0; i <= 10; i++) { const a = lerp(-1, 1, i / 10); sm.push([-(a * a) * w * (o.curve || 0.35), a * a * w * 0.42 - w * 0.1, a * w, t * (Math.abs(a) > 0.95 ? 1.3 : 1)]); } R.add('mSmile', tube(sm, 6, 18), LINE, { line: 0 });
    R.add('mOpen', X(K.deform(sph(1, 18, 12), (v) => { if (v.y > 0.2) v.y = 0.2; }), [-w * 0.12, 0, 0], [0, 0, 0], [w * 0.28, w * 0.75, w * 0.78]), '#5a1a26', { line: 0.008, glow: 0.12 }); R.add('mOpen', X(sph(1, 12, 8), [w * 0.02, -w * 0.42, 0], [0, 0, 0], [w * 0.2, w * 0.25, w * 0.44]), '#ff8a86', { line: 0, glow: 0.35 });
    const wo = []; for (let i = 0; i <= 10; i++) { const a = lerp(-1, 1, i / 10); wo.push([-(a * a) * w * 0.25, Math.sin(a * 7) * w * 0.12 - a * a * w * 0.18, a * w * 0.72, t]); } R.add('mWorry', tube(wo, 6, 18), LINE, { line: 0 });
  }
  const blush = (R, at, r, c = '#ff8f86') => { for (const k of [-1, 1]) R.add('head', X(sph(1, 12, 8), [at[0], at[1], at[2] * k], [0, -k * (at[3] || 0.6), 0], [r * 0.2, r * 0.62, r]), c, { line: 0, glow: 0.4 }); };

  // ------------------------------------------------------------------ suit parts
  function limb(R, up, lo, r, len1, len2, color, dark, cuff) {
    R.add(up, lathe([[0, 0.05], [r * 0.95, 0.03], [r * 1.14, -len1 * 0.35], [r * 0.9, -len1 * 0.9], [0, -len1 - 0.02]], 12, 12), color);
    R.add(lo, X(sph(r * 0.92, 10, 8)), dark); R.add(lo, lathe([[0, -0.01], [r * 0.92, -len2 * 0.12], [r * 1.12, -len2 * 0.5], [r * 0.95, -len2 * 0.86], [0, -len2]], 12, 12), color);
    if (cuff) R.add(lo, X(tor(r * 0.98, r * 0.26, 14, 6), [0, -len2 * 0.82, 0], [HP, 0, 0]), cuff, { line: 0.01 });
  }
  function boot(R, s, r, color, sole, len = 0.24, h = 0.12) {
    const b = 'ft' + s; R.add(b, X(K.deform(sph(1, 14, 10), (v) => { if (v.y < -0.35) v.y = -0.35; v.y *= 1 - 0.25 * smooth(0, 1, v.x); }), [len * 0.2, 0.012, 0], [0, 0, 0], [len * 0.62, h, r * 1.25]), color);
    R.add(b, X(box(len * 1.18, 0.05, r * 2.4, 0.022), [len * 0.2, -0.045, 0]), sole, { line: 0.012 }); R.add(b, X(tor(r * 0.95, 0.024, 12, 6), [0, 0.07, 0], [HP, 0, 0]), sole, { line: 0.008 });
  }
  function glove(R, s, r, color, dark) {
    const b = 'ha' + s, k = s === 'L' ? -1 : 1; R.add(b, X(sph(1, 14, 10), [0, -r * 0.62, 0], [0, 0, 0], [r * 1.02, r * 1.12, r * 0.88]), color);
    R.add(b, X(sph(1, 8, 6), [r * 0.75, -r * 0.35, -k * r * 0.35], [0, 0, -0.7], [r * 0.36, r * 0.68, r * 0.36]), color, { line: 0.01 }); R.add(b, X(tor(r * 0.85, r * 0.24, 12, 6), [0, r * 0.12, 0], [HP, 0, 0]), dark, { line: 0.01 });
  }
  const hose = (R, pts, color, a = 'chest', b = 'head') => { const x0 = pts[0], x1 = pts[pts.length - 1]; R.soft(tube(pts, 7, 14), color, (x, y, z) => { const d0 = Math.hypot(x - x0[0], y - x0[1], z - x0[2]), d1 = Math.hypot(x - x1[0], y - x1[1], z - x1[2]), k = d0 / (d0 + d1 + 1e-6); return [[a, 1 - k], [b, k]]; }, { line: 0.01 }); };
  const collar = (R, r, color, stud, y = 0.02) => { R.add('head', X(tor(r, r * 0.15, 30, 9), [0, y, 0], [HP, 0, 0]), color); R.add('head', X(sph(1, 22, 10), [0, y + 0.01, 0], [0, 0, 0], [r * 0.95, 0.07, r * 0.95]), stud, { line: 0.006, grad: [color, 1, 9, 10] }); for (let i = 0; i < 10; i++) { const a = (i + 0.5) / 10 * TAU; R.add('head', X(sph(0.018, 7, 5), [Math.cos(a) * r * 1.13, y + 0.012, Math.sin(a) * r * 1.13]), stud, { line: 0.005 }); } };
  // Flat fin made of rays and a scalloped web, lying in XY from the origin along +X.
  function fan(len, spread, n, notch = 0.8) { const p = [[-0.02, 0.03]]; for (let i = 0; i < n; i++) { const a = lerp(spread, -spread, i / (n - 1)), l = len * (1 - 0.25 * Math.abs(i / (n - 1) - 0.4)); p.push([Math.cos(a) * l, Math.sin(a) * l]); if (i < n - 1) { const b = lerp(spread, -spread, (i + 0.5) / (n - 1)); p.push([Math.cos(b) * l * notch, Math.sin(b) * l * notch]); } } p.push([-0.02, -0.03]); return p; }

  // ------------------------------------------------------------------ Juno Skerry, flying fish
  function skerry(R, D) {
    skeleton(R, D); const red = '#ff5a3c', dk = '#b8372a', bn = C.bone, sk = '#4aa9bd', pale = '#e6f4e4', cy = 0.34;
    R.add('torso', lathe([[0.02, -0.12], [0.15, -0.1], [0.185, 0], [0.17, 0.14], [0.13, 0.26], [0, 0.3]], 20, 22), red, { grad: [dk, 1, 0.48, 0.36] }); R.add('torso', X(tor(0.183, 0.03, 22, 7), [0, 0.0, 0], [HP, 0, 0]), IRON); R.add('torso', X(box(0.05, 0.07, 0.09, 0.015), [0.19, 0, 0]), bn, { line: 0.01 });
    for (const k of [-1, 1]) R.add('chest', X(box(0.03, 0.04, 0.14, 0.012), [0.158, 0.02, k * 0.055], [k * 0.62, 0, 0.12]), bn, { line: 0.007 });
    // teardrop head: blunt cheerful nose, tapering to the back
    R.add('head', X(K.deform(sph(1, 30, 22), (v) => { const b = smooth(0.1, -1, v.x); v.x *= 1 + b * 0.32; v.y *= 1 - b * 0.42; v.z *= 1 - b * 0.5; v.y += b * 0.2; }), [0, cy, 0], [0, 0, 0], [0.31, 0.29, 0.3]), sk, { glow: 0.3, line: 0.012, grad: [pale, 1, D.hip + 0.34 + cy - 0.03, D.hip + 0.34 + cy - 0.14] });
    eye(R, 'L', [0.225, cy + 0.045, -0.15], 0.108, 0.42, { iris: '#e8702f', brow: '#1d5566', browW: 0.8 }); eye(R, 'R', [0.225, cy + 0.045, 0.15], 0.108, 0.42, { iris: '#e8702f', brow: '#1d5566', browW: 0.8 });
    mouth(R, [0.303, cy - 0.1, 0], 0.085); R.add('head', X(cone(0.024, 0.07, 6), [0.305, cy - 0.128, 0.04], [Math.PI, 0, 0.2]), '#fffef4', { line: 0.005, glow: 0.5 }); blush(R, [0.232, cy - 0.055, 0.19, 0.75], 0.044);
    for (const k of [-1, 1]) R.add('head', X(ext(fan(0.17, 0.75, 4), 0.01, 0.007), [-0.08, cy - 0.02, k * 0.25], [k * 0.5, k * 2.5, 0]), '#7fd0d8', { line: 0.007, glow: 0.2 });
    collar(R, 0.31, bn, red, 0.03);
    // raked crest standing on the dome's keel
    R.add('head', X(tor(0.44, 0.022, 26, 7, 2.0), [0.02, cy, 0], [0, 0, 0.95]), bn, { line: 0.009 }); const cr = [[0.16, 0.42], [0.08, 0.6], [-0.08, 0.72], [-0.34, 0.76], [-0.27, 0.64], [-0.4, 0.58], [-0.32, 0.47], [-0.42, 0.37], [-0.33, 0.27], [-0.15, 0.4]]; R.add('head', X(ext(cr, 0.024, 0.013), [0, cy - 0.01, 0]), red, { grad: [bn, 1, 1.45, 1.75] });
    for (const [a, l] of [[1.75, 0.68], [2.1, 0.72], [2.5, 0.62]]) R.add('head', X(tube([[Math.cos(a) * 0.45, Math.sin(a) * 0.45, 0, 0.012], [Math.cos(a) * l, Math.sin(a) * l, 0, 0.008]], 6, 4), [0, cy, 0], [0, 0, 0], [1, 1, 2.4]), bn, { line: 0.004 });
    // jet bottle on the back
    const J = (g, c, o) => { g.applyMatrix4(K.mat([-0.21, -0.02, 0], [0.35, 0, 0.1])); R.add('chest', g, c, o); }; J(lathe([[0, 0.17], [0.05, 0.16], [0.08, 0.1], [0.08, -0.1], [0.05, -0.16], [0, -0.17]], 14, 16), bn); J(X(tor(0.082, 0.016, 16, 6), [0, 0.03, 0], [HP, 0, 0]), red, { line: 0.007 }); J(lathe([[0.03, -0.15], [0.065, -0.23], [0.04, -0.2]], 12), IRON); J(X(sph(0.036, 8, 6), [0, -0.2, 0]), C.cyan, { glow: 0.8, line: 0 });
    for (const s of ['L', 'R']) {
      const k = s === 'L' ? -1 : 1; limb(R, 'th' + s, 'sh' + s, D.legR, D.th, D.sh, red, dk, bn); boot(R, s, 0.082, IRON, bn, 0.25, 0.1); limb(R, 'ua' + s, 'fa' + s, D.armR, D.ua, D.fa, red, dk, null); glove(R, s, 0.066, IRON, bn);
      // long fin sleeves: two panels, so the elbow folds them; the web trails behind the arm (-X)
      R.bone('wa' + s, 'ua' + s, -0.03, -0.05, 0).bone('wb' + s, 'fa' + s, -0.03, 0, 0);
      R.add('wa' + s, X(ext([[0.02, 0.08], [-0.2, 0.07], [-0.33, 0.0], [-0.3, -0.12], [-0.4, -0.2], [0.02, -0.18]], 0.012, 0.009, false), [0, 0, 0]), red, { grad: [bn, 0, -0.12, -0.36], line: 0.012 });
      R.add('wb' + s, X(ext([[0.02, 0.05], [-0.38, 0.04], [-0.35, -0.08], [-0.52, -0.16], [-0.42, -0.24], [-0.52, -0.38], [-0.34, -0.36], [-0.3, -0.5], [-0.1, -0.34], [0.02, -0.2]], 0.012, 0.009, false), [0, 0, 0]), red, { grad: [bn, 0, -0.14, -0.46], line: 0.012 });
      for (const [x, y] of [[-0.44, -0.14], [-0.44, -0.33], [-0.27, -0.44]]) R.add('wb' + s, tube([[0, -0.02, 0, 0.014], [x, y, 0, 0.006]], 5, 3), dk, { line: 0.004 });
    }
    return { lamp: [0.1, cy + 0.47, 0], dome: [0.0, cy, 0, 0.43, 0.42, 0.41], top: 1.55 };
  }

  // ------------------------------------------------------------------ Odile Brack, manatee
  function brack(R, D) {
    skeleton(R, D); const och = '#d9a441', dk = '#a06d22', ox = '#5b2b1e', sk = '#a8a29c', pk = '#d9b3a4', cy = 0.29;
    // one big soft bean
    R.add('torso', X(lathe([[0.04, -0.2], [0.27, -0.17], [0.39, 0.0], [0.41, 0.16], [0.36, 0.34], [0.27, 0.46], [0, 0.49]], 26, 26), [0, 0, 0], [0, 0, 0], [0.94, 1, 1.06]), och, { grad: [dk, 1, 0.42, 0.24] });
    R.add('torso', X(K.deform(box(0.05, 0.4, 0.46, 0.035, 5), (v) => { v.x -= v.z * v.z * 0.95 + v.y * v.y * 0.5; v.z *= 1 - v.y * 0.35; }), [0.4, 0.1, 0], [0, 0, 0.02]), ox); for (const k of [-1, 1]) R.add('torso', X(sph(0.024, 8, 6), [0.375, 0.27, k * 0.13]), C.brass, { line: 0.006 }); R.add('torso', X(box(0.04, 0.13, 0.2, 0.02), [0.435, 0.04, 0]), '#7a3d2a', { line: 0.01 }); R.add('torso', X(cyl(0.016, 0.02, 0.2, 7), [0.45, 0.13, 0.05], [0, 0, 0.1]), '#c99a62', { line: 0.008 });
    // paddle tail
    R.bone('tail', 'body', -0.34, 0.02, 0); R.add('tail', X(ext([[0.05, 0.09], [-0.12, 0.1], [-0.28, 0.22], [-0.46, 0.17], [-0.52, 0], [-0.46, -0.17], [-0.28, -0.22], [-0.12, -0.1], [0.05, -0.09]], 0.05, 0.025), [0, 0, 0], [HP, 0, 0]), och, { grad: [ox, 0, -0.55, -0.8] });
    // head: broad, no neck, all snout
    R.add('head', X(sph(1, 22, 10), [0, 0.03, 0], [0, 0, 0], [0.37, 0.1, 0.37]), ox, { line: 0.006 }); R.add('head', X(sph(1, 30, 22), [-0.03, cy, 0], [0, 0, 0], [0.31, 0.27, 0.33]), sk, { glow: 0.28, line: 0.012 });
    R.add('head', X(K.deform(sph(1, 28, 20), (v) => { v.y -= 0.12 * v.z * v.z; }), [0.2, cy - 0.07, 0], [0, 0, 0], [0.18, 0.15, 0.225]), pk, { glow: 0.32, line: 0.01 }); for (const k of [-1, 1]) { R.add('head', X(sph(1, 9, 7), [0.35, cy + 0.0, k * 0.062], [0, 0, 0.7], [0.016, 0.022, 0.03]), LINE, { line: 0 }); for (let i = 0; i < 3; i++) R.add('head', X(sph(0.0085, 6, 4), [0.355 - i * 0.012 - (i % 2) * 0.004, cy - 0.055 - (i % 2) * 0.03, k * (0.09 + i * 0.03)]), '#7a5a50', { line: 0 }); R.add('head', X(sph(1, 10, 8), [-0.03, cy + 0.08, k * 0.32], [0, 0, 0], [0.03, 0.035, 0.018]), '#8d8680', { line: 0.006, glow: 0.2 }); }
    eye(R, 'L', [0.225, cy + 0.105, -0.15], 0.052, 0.45, { iris: '#6b4a2e', brow: '#6f6660', browW: 1.7, browY: 1.9, tall: 1.1 }); eye(R, 'R', [0.225, cy + 0.105, 0.15], 0.052, 0.45, { iris: '#6b4a2e', brow: '#6f6660', browW: 1.7, browY: 1.9, tall: 1.1 }); mouth(R, [0.362, cy - 0.125, 0], 0.085, { curve: 0.5 }); blush(R, [0.215, cy + 0.01, 0.225, 0.9], 0.045, '#f08d7e');
    R.add('head', X(tor(0.385, 0.055, 32, 9), [0, 0.02, 0], [HP, 0, 0]), IRON); for (let i = 0; i < 12; i++) { const a = (i + 0.5) / 12 * TAU; R.add('head', X(sph(0.02, 7, 5), [Math.cos(a) * 0.44, 0.03, Math.sin(a) * 0.44]), C.brass, { line: 0.005 }); }
    // flat lid with welding shutter tipped up
    R.add('head', X(cyl(0.44, 0.44, 0.07, 34), [0, cy + 0.34, 0]), och); R.add('head', X(tor(0.44, 0.032, 36, 7), [0, cy + 0.31, 0], [HP, 0, 0]), IRON); R.add('head', X(cyl(0.3, 0.33, 0.045, 30), [0, cy + 0.39, 0]), IRON); for (const a of [0.9, -0.9, 2.3, -2.3]) R.add('head', X(cyl(0.02, 0.02, 0.6, 8), [Math.cos(a) * 0.41, cy + 0.03, Math.sin(a) * 0.41]), IRON, { line: 0.008 });
    R.add('head', X(K.deform(box(0.03, 0.16, 0.5, 0.02, 4), (v) => { v.x -= v.z * v.z * 1.0; }), [0.53, cy + 0.4, 0], [0, 0, 1.05]), ox); R.add('head', X(K.deform(box(0.02, 0.06, 0.3, 0.01, 4), (v) => { v.x -= v.z * v.z * 1.0; }), [0.55, cy + 0.42, 0], [0, 0, 1.05]), '#ffb35c', { line: 0.006, glow: 0.3 });
    R.add('chest', X(lathe([[0, 0.3], [0.05, 0.29], [0.12, 0.22], [0.135, 0.12], [0.135, -0.2], [0.1, -0.27], [0, -0.28]], 18), [-0.46, -0.04, 0.12]), '#b8412c'); R.add('chest', X(lathe([[0, 0.2], [0.05, 0.19], [0.1, 0.12], [0.1, -0.18], [0.07, -0.24], [0, -0.25]], 16), [-0.45, -0.06, -0.13]), C.bone); R.add('chest', X(box(0.14, 0.05, 0.5, 0.02), [-0.43, -0.02, 0]), IRON, { line: 0.012 }); R.add('chest', X(tor(0.05, 0.014, 14, 6), [-0.46, 0.31, 0.12], [HP, 0, 0]), C.coral, { line: 0.007 }); hose(R, [[-0.46, 0.93, -0.13, 0.024], [-0.52, 1.06, -0.2, 0.026], [-0.42, 1.05, -0.26, 0.024]], IRON);
    for (const s of ['L', 'R']) { limb(R, 'th' + s, 'sh' + s, D.legR, D.th, D.sh, och, dk, null); boot(R, s, 0.135, ox, IRON, 0.27, 0.13); limb(R, 'ua' + s, 'fa' + s, D.armR, D.ua, D.fa, och, dk, null); R.add('fa' + s, lathe([[0.1, 0.0], [0.15, -0.03], [0.14, -0.14], [0.12, -0.19]], 16), ox); glove(R, s, 0.155, ox, IRON); }
    return { lamp: [0.4, cy + 0.36, -0.2], dome: [0, cy + 0.03, 0, 0.42, 0.33, 0.42, 1], top: 1.5 };
  }

  // ------------------------------------------------------------------ Old Fenwick, cuttlefish
  function fenwick(R, D) {
    skeleton(R, D); const bn = '#efe3c8', sh = '#b7a888', teal = '#2f7f86', sk = '#e8a878', dark = '#8a4a35', white = '#f2eee0', cy = 0.36;
    R.add('chest', X(lathe([[0.15, -0.2], [0.17, -0.06], [0.19, 0.04], [0.15, 0.13], [0, 0.16]], 18, 20), [0, 0, 0], [0, 0, 0], [0.94, 1, 1.04]), bn);
    // bell skirt that follows both legs
    const f9 = (v, q = 1) => { const a = Math.atan2(v.z, v.x), low = smooth(0.58, 0.12, v.y) * q, f = 1 + 0.075 * low * Math.sin(a * 9); v.x *= f; v.z *= f; v.y += 0.012 * low * Math.sin(a * 9); }, sw = (x, y, z) => { const k = 0.5 * smooth(0.56, 0.15, y), r = smooth(-0.14, 0.14, z); return [['body', 1 - k], ['thL', k * (1 - r)], ['thR', k * r]]; };
    R.soft(K.deform(lathe([[0.15, 0.6], [0.18, 0.52], [0.26, 0.35], [0.33, 0.2], [0.37, 0.12], [0.365, 0.1], [0.31, 0.12], [0.22, 0.32], [0.13, 0.5]], 36), (v) => f9(v)), bn, sw, { grad: [sh, 1, 0.36, 0.13] }); R.soft(K.deform(X(tor(0.366, 0.027, 40, 7), [0, 0.115, 0], [HP, 0, 0]), (v) => f9(v)), teal, sw, { line: 0.012 }); for (let i = 0; i < 3; i++) R.soft(X(sph(0.024, 8, 6), [0.215 + i * 0.052, 0.5 - i * 0.115, 0]), C.brass, sw, { line: 0.007 });
    R.add('torso', X(tor(0.165, 0.032, 22, 8), [0, 0.05, 0], [HP, 0, 0]), teal);
    // tall bell of a head, zebra-banded, with a rippling hem fin
    const Y = D.hip + 0.04 + D.chest + cy; R.add('head', X(lathe([[0, 0.36], [0.12, 0.33], [0.22, 0.22], [0.27, 0.06], [0.285, -0.08], [0.25, -0.19], [0.14, -0.25], [0, -0.26]], 32, 28), [-0.02, cy, 0], [0, 0, 0.12]), sk, { glow: 0.3, line: 0.012 });
    for (let i = 0; i < 5; i++) { const y = 0.27 - i * 0.075, r = [0.175, 0.232, 0.262, 0.279, 0.29][i]; R.add('head', X(K.deform(tor(r, 0.013, 40, 5), (v) => { v.z += 0.02 * Math.sin(Math.atan2(v.y, v.x) * 6 + i); }), [-0.035 - y * 0.12, cy + y, 0], [HP, 0, -1.29 + 0]), dark, { line: 0, glow: 0.14 }); }
    eye(R, 'L', [0.2, cy + 0.045, -0.155], 0.098, 0.5, { iris: '#ffd36a', wavy: true, brow: white, browW: 2.1, browY: 1.3, tall: 1 }); eye(R, 'R', [0.2, cy + 0.045, 0.155], 0.098, 0.5, { iris: '#ffd36a', wavy: true, brow: white, browW: 2.1, browY: 1.3, tall: 1 }); blush(R, [0.232, cy - 0.055, 0.17, 0.7], 0.04);
    for (const k of [-1, 1]) { const f = []; for (let i = 0; i <= 12; i++) f.push([lerp(-0.2, 0.3, i / 12), 0.05 + (i % 2) * 0.03 + 0.05 * Math.sin(i / 12 * Math.PI)]); f.push([0.3, 0], [-0.2, 0]); R.add('head', X(ext(f, 0.012, 0.008, false).applyMatrix4(new T.Matrix4().set(0, -0.35, k, 0, 1, 0, 0, 0, 0, k, 0, 0, 0, 0, 0, 1)), [-0.06, cy, k * 0.235], [0, 0, 0.12]), '#fff1dc', { line: 0.009, glow: 0.22, grad: ['#4fb0b0', 2, k * 0.27, k * 0.36] }); }
    // a beard of stubby tentacles, each on its own bone
    for (let i = 0; i < 7; i++) { const a = (i - 3) / 3, b = 'bd' + i, z = a * 0.17, x = 0.245 - Math.abs(a) * 0.075, l = 0.2 - Math.abs(a) * 0.045 + (i % 2) * 0.03; R.bone(b, 'head', x, cy - 0.1 - Math.abs(a) * 0.01, z); R.add(b, tube([[-0.02, 0.03, 0, 0.034], [0.035, -0.04, a * 0.02, 0.045], [0.035, -l * 0.7, a * 0.04, 0.036], [0.075, -l, a * 0.07, 0.018]], 9, 12), i % 2 ? white : '#f0c49a', { line: 0.008, glow: 0.28 }); }
    mouth(R, [0.275, cy - 0.075, 0], 0.045); collar(R, 0.31, teal, C.brass, 0.0);
    R.add('chest', K.deform(lathe([[0.12, 0.16], [0.22, 0.12], [0.3, 0.0], [0.315, -0.06], [0.28, -0.04]], 30), (v) => { const a = Math.atan2(v.z, v.x), l = smooth(0.12, -0.04, v.y), f = 1 + 0.06 * l * Math.sin(a * 7); v.x *= f; v.z *= f; }), teal); R.add('head', X(box(0.1, 0.07, 0.085, 0.02), [0.05, cy + 0.44, 0], [0, 0, -0.08]), C.brass, { line: 0.01 }); R.add('head', X(tor(0.445, 0.02, 34, 7, 1.7), [0, cy, 0], [0, 0, 1.4]), C.brass, { line: 0.008 });
    // rolled chart, taller than he is wide
    R.add('chest', X(cyl(0.055, 0.055, 0.62, 14), [-0.27, 0.05, 0.02], [0.55, 0, 0.08]), '#e6cf9a'); for (const q of [-1, 1]) R.add('chest', X(cyl(0.03, 0.066, 0.05, 12), [-0.27 - q * 0.02, 0.05 + q * 0.27, 0.02 + q * 0.165], [0.55, 0, 0.08]), '#8f4b2a', { line: 0.009 }); R.add('chest', X(tor(0.06, 0.016, 14, 6), [-0.27, 0.05, 0.02], [HP + 0.55, 0, 0]), C.coral, { line: 0.007 });
    for (const s of ['L', 'R']) { limb(R, 'th' + s, 'sh' + s, D.legR, D.th, D.sh, sh, '#8d8168', null); boot(R, s, 0.088, '#8f4b2a', '#3a2015', 0.21, 0.1); limb(R, 'ua' + s, 'fa' + s, D.armR, D.ua, D.fa, bn, sh, null); R.add('fa' + s, lathe([[0.05, -0.04], [0.075, -0.1], [0.115, -0.18], [0.11, -0.2], [0.07, -0.17]], 14), bn); R.add('fa' + s, X(tor(0.11, 0.018, 16, 6), [0, -0.19, 0], [HP, 0, 0]), teal, { line: 0.008 }); glove(R, s, 0.068, '#8f4b2a', '#6d351d'); }
    return { lamp: [0.13, cy + 0.45, 0], dome: [0, cy + 0.02, 0, 0.43, 0.44, 0.43], top: 1.6 };
  }

  // ------------------------------------------------------------------ Wick Amadi, sea bunny
  function wick(R, D) {
    skeleton(R, D); const lil = '#c86bd6', dk = '#7d3c8d', pale = '#f6d7ff', plum = '#3d2148', sk = '#fdf3f6', cy = 0.33;
    R.add('torso', lathe([[0.03, -0.12], [0.17, -0.1], [0.2, 0], [0.18, 0.13], [0.13, 0.2], [0, 0.23]], 20, 20), lil, { grad: [dk, 1, 0.32, 0.2] });
    // frilled tail of gills through a hatch in the suit
    R.bone('tail', 'body', -0.19, 0.06, 0); for (let i = 0; i < 7; i++) { const a = (i / 7) * TAU; R.add('tail', X(ext([[0, 0.02], [-0.07, 0.045], [-0.15, 0.03], [-0.18, 0], [-0.15, -0.03], [-0.07, -0.045], [0, -0.02]], 0.016, 0.01), [0, 0, 0], [a, 0, Math.cos(a) * 0.75], [1, 1, 1]), i % 2 ? pale : '#ffb8dc', { line: 0.009, glow: 0.1 }); }
    // soft egg of a head
    R.add('head', X(K.deform(sph(1, 30, 24), (v) => { v.y *= v.y > 0 ? 1.04 : 0.88; const f = 1 - 0.1 * smooth(0, 1, v.y); v.x *= f; v.z *= f; }), [0, cy, 0], [0, 0, 0], [0.315, 0.3, 0.33]), sk, { glow: 0.3, line: 0.012 });
    for (let i = 0; i < 34; i++) { const u = i * 2.39996, y = 1 - (i / 33) * 1.5, r = Math.sqrt(1 - y * y), x = Math.cos(u) * r, z = Math.sin(u) * r; if (x > 0.35 && y < 0.75) continue; R.add('head', X(sph(0.017, 6, 5), [x * 0.3, cy + y * 0.3, z * 0.315]), i % 3 ? '#e9c9ee' : '#6b3f63', { line: 0, glow: 0.2 }); }
    eye(R, 'L', [0.245, cy + 0.0, -0.135], 0.112, 0.36, { iris: '#7b3fa8', brow: '#a06aa8', browW: 0.55, browY: 1.42, tall: 1.2 }); eye(R, 'R', [0.245, cy + 0.0, 0.135], 0.112, 0.36, { iris: '#7b3fa8', brow: '#a06aa8', browW: 0.55, browY: 1.42, tall: 1.2 }); mouth(R, [0.308, cy - 0.125, 0], 0.045, { t: 0.011 }); blush(R, [0.245, cy - 0.105, 0.2, 0.7], 0.05, '#ff9fc0');
    for (const k of [-1, 1]) for (const [y, z] of [[-0.085, 0.165], [-0.1, 0.2], [-0.072, 0.21]]) R.add('head', X(sph(0.009, 6, 4), [0.265 - (z - 0.16) * 0.7, cy + y + 0.005, k * z]), '#a8607c', { line: 0 });
    collar(R, 0.3, pale, lil, 0.0);
    // ear-stalks: soft, three joints, glowing buds, held by brass sockets in the glass
    for (const [s, k] of [['L', -1], ['R', 1]]) {
      R.bone('e0' + s, 'head', -0.05, cy + 0.36, 0.17 * k).bone('e1' + s, 'e0' + s, 0, 0.2, 0).bone('e2' + s, 'e1' + s, 0, 0.19, 0); const w = R.wpos[R.idx['e0' + s]]; R.add('e0' + s, X(lathe([[0.085, -0.03], [0.09, 0.01], [0.06, 0.04]], 14)), C.brass, { line: 0.01 });
      R.soft(X(tube([[0, -0.02, 0, 0.052], [0, 0.14, 0, 0.072], [0, 0.32, 0, 0.064], [0, 0.45, 0, 0.042]], 12, 18), w), sk, (x, y) => { const f = clamp((y - w[1]) / 0.195, 0, 2), i = Math.min(1, Math.floor(f)); return [['e' + i + s, 1 - (f - i)], ['e' + (i + 1) + s, f - i]]; }, { glow: 0.22, line: 0.012, grad: ['#e08ce6', 1, w[1] + 0.2, w[1] + 0.45] });
      R.add('e2' + s, X(sph(1, 14, 10), [0, 0.09, 0], [0, 0, 0], [0.052, 0.07, 0.052]), '#ffd6f6', { glow: 1.25, line: 0.01 }); for (let i = 0; i < 6; i++) { const a = i / 6 * TAU; R.add('e2' + s, X(sph(1, 7, 5), [Math.cos(a) * 0.05, 0.035, Math.sin(a) * 0.05], [0, 0, 0], [0.022, 0.034, 0.022]), '#c86bd6', { line: 0.006, glow: 0.4 }); }
    }
    const y0 = R.wpos[R.idx.chest][1], sash = []; for (let i = 0; i <= 16; i++) { const a = i / 16 * TAU, z = Math.cos(a), x = Math.sin(a); sash.push([x * 0.2, -0.03 + z * 0.1, z * 0.195, 0.024]); } R.add('chest', tube(sash, 7, 40), plum, { line: 0.01 });
    for (let i = 1; i < 6; i++) { const a = 0.3 + i * 0.43, z = Math.cos(a), x = Math.sin(a), g = cyl(0.024, 0.024, 0.13, 9); g.applyMatrix4(K.mat([x * 0.225, -0.03 + z * 0.1, z * 0.22], [0, -a + HP, 0]).multiply(K.mat([0, 0, 0], [-0.45, 0, 0]))); R.add('chest', g, i % 2 ? C.coral : '#ffd05a', { line: 0.009 }); }
    for (const s of ['L', 'R']) { limb(R, 'th' + s, 'sh' + s, D.legR, D.th, D.sh, lil, dk, null); boot(R, s, 0.1, plum, pale, 0.23, 0.12); limb(R, 'ua' + s, 'fa' + s, D.armR, D.ua, D.fa, lil, dk, pale); glove(R, s, 0.075, plum, pale); }
    return { lamp: [0.15, cy + 0.41, 0], dome: [0, cy + 0.01, 0, 0.42, 0.41, 0.43], top: 1.35 };
  }

  // ------------------------------------------------------------------ Bubs Pomfrey, pufferfish
  function bubs(R, D) {
    skeleton(R, D); const mint = '#8fe0b0', dk = '#2b5a48', sk = '#f6d35f', be = '#fff4d2', sp = '#c9873a', cy = 0.16; const Y = R.wpos[R.idx.head][1];
    // the ball: skin above, over-tight suit below, all one round shape on the head bone
    R.add('head', X(sph(1, 36, 26), [0, cy, 0], [0, 0, 0], [0.43, 0.41, 0.45]), sk, { glow: 0.3, line: 0.012 });
    R.add('head', X(new T.SphereGeometry(1, 36, 14, 0, TAU, 1.82, Math.PI - 1.82), [0, cy, 0], [0, 0, 0], [0.475, 0.46, 0.495]), mint, { grad: [dk, 1, Y - 0.12, Y - 0.32] }); R.add('head', X(tor(0.472, 0.045, 40, 9), [0, cy - 0.105, 0], [HP, 0, 0], [1, 1.045, 1]), dk);
    // straining laces up the front
    for (let i = 0; i < 4; i++) { const a = 2.05 + i * 0.17, q = (z) => [Math.sin(a) * 0.49 - z * z * 0.7, cy + Math.cos(a) * 0.475, z]; for (const k of [-1, 1]) R.add('head', X(tor(0.017, 0.007, 8, 5), q(0.085 * k), [0, HP, 0]), C.brass, { line: 0.004 }); R.add('head', tube([[...q(-0.085), 0.009], [...q(0), 0.011].map((v, j) => (j === 0 ? v + 0.012 : v)), [...q(0.085), 0.009]], 5, 6), be, { line: 0.005 }); }
    // cream cheeks, puffed
    for (const k of [-1, 1]) { R.bone('ck' + (k < 0 ? 'L' : 'R'), 'head', 0.31, cy + 0.0, 0.235 * k); R.add('ck' + (k < 0 ? 'L' : 'R'), X(sph(1, 18, 14), [0, 0, 0], [0, -k * 0.6, 0], [0.09, 0.11, 0.125]), be, { glow: 0.32, line: 0.007 }); R.add('ck' + (k < 0 ? 'L' : 'R'), X(sph(1, 10, 8), [0.062, 0.015, k * 0.045], [0, -k * 0.7, 0], [0.03, 0.045, 0.06]), '#ff9a7c', { line: 0, glow: 0.42 }); }
    eye(R, 'L', [0.33, cy + 0.155, -0.165], 0.096, 0.45, { iris: '#2f9a78', brow: sp, browW: 1, browY: 1.45 }); eye(R, 'R', [0.33, cy + 0.155, 0.165], 0.096, 0.45, { iris: '#2f9a78', brow: sp, browW: 1, browY: 1.45 }); mouth(R, [0.432, cy + 0.035, 0], 0.062);
    // soft nubs and spots
    for (let i = 0; i < 46; i++) { const u = i * 2.39996, y = 0.98 - (i / 45) * 1.12, r = Math.sqrt(1 - y * y), x = Math.cos(u) * r, z = Math.sin(u) * r; if (x > 0.45 && y < 0.72) continue; const n = new T.Vector3(x, y, z), g = lathe([[0, 0.05], [0.018, 0.042], [0.03, 0], [0.032, -0.02]], 8); g.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), n)); R.add('head', X(g, [x * 0.425, cy + y * 0.405, z * 0.445]), i % 3 ? be : sp, { line: 0.006, glow: 0.2 }); }
    // top fin, tail fin, tiny tank
    R.add('head', X(ext(fan(0.17, 0.7, 4, 0.82), 0.016, 0.01), [-0.12, cy + 0.44, 0], [0, 0, 1.95]), sp, { line: 0.01, glow: 0.1 }); R.bone('tail', 'head', -0.46, cy - 0.02, 0); R.add('tail', X(ext(fan(0.27, 0.75, 5, 0.82), 0.018, 0.012), [0, 0, 0], [0, Math.PI, 0]), sk, { grad: [sp, 0, -0.55, -0.75], line: 0.012 }); R.add('head', X(tor(0.075, 0.03, 14, 7), [-0.475, cy - 0.02, 0], [0, HP, 0]), dk, { line: 0.01 });
    for (const s of ['L', 'R']) {
      const k = s === 'L' ? -1 : 1; limb(R, 'th' + s, 'sh' + s, D.legR, D.th, D.sh, mint, dk, null); boot(R, s, 0.115, dk, be, 0.24, 0.12);
      R.add('ua' + s, X(tor(0.062, 0.026, 14, 7), [0, 0, k * 0.0], [0, 0, 0]), dk, { line: 0.01 }); R.add('ua' + s, X(K.deform(ext(fan(0.29, 0.62, 5, 0.86), 0.035, 0.016), (v) => { v.z += v.x * 0.0; }), [0, 0.0, k * 0.02], [0, 0, -HP]), mint, { line: 0.012 }); for (const a of [-0.35, 0, 0.35]) R.add('ua' + s, X(tube([[0.05, 0, 0, 0.012], [0.24, 0, 0, 0.007]], 5, 3), [0, 0, k * 0.02], [0, 0, -HP + a], [1, 1, 3.6]), dk, { line: 0 });
    }
    return { lamp: [0.13, cy + 0.53, 0], dome: [0.0, cy + 0.03, 0, 0.5, 0.49, 0.52], top: 1.2, ball: 1 };
  }

  // ------------------------------------------------------------------ Tilly Marl, seahorse
  function tilly(R, D) {
    skeleton(R, D, false); const blu = '#5aa9ff', dk = '#2b62a8', yl = '#ffe08a', sk = '#ffb487', be = '#ffe9cf', cy = 0.34;
    // tail: a chain that curls under her like a spring
    let x = 0, y = 0; const N = 9, pts = []; for (let i = 0; i < N; i++) { R.bone('q' + i, i ? 'q' + (i - 1) : 'body', i ? pts[i - 1][2] : 0, i ? pts[i - 1][3] : -0.02, 0); const a = -HP + 0.25 - i * 0.02 + Math.max(0, i - 2) * 0.72, l = 0.155 - i * 0.0105; pts.push([x, y, Math.cos(a) * l, Math.sin(a) * l]); x += Math.cos(a) * l; y += Math.sin(a) * l; }
    const w0 = R.wpos[R.idx.q0], P = []; for (let i = 0; i <= N; i++) { const q = i < N ? R.wpos[R.idx['q' + i]] : [R.wpos[R.idx.q8][0] + pts[8][2], R.wpos[R.idx.q8][1] + pts[8][3], 0]; P.push([q[0], q[1], 0, lerp(0.125, 0.034, Math.pow(i / N, 0.8))]); }
    const near = (px, py) => { let b = 0, bd = 9, bt = 0; for (let i = 0; i < N; i++) { const dx = P[i + 1][0] - P[i][0], dy = P[i + 1][1] - P[i][1], t = clamp(((px - P[i][0]) * dx + (py - P[i][1]) * dy) / (dx * dx + dy * dy)), d = Math.hypot(px - P[i][0] - dx * t, py - P[i][1] - dy * t); if (d < bd) { bd = d; b = i; bt = t; } } return bt > 0.5 && b < N - 1 ? [['q' + b, 1.5 - bt], ['q' + (b + 1), bt - 0.5]] : bt < 0.5 && b > 0 ? [['q' + b, 0.5 + bt], ['q' + (b - 1), 0.5 - bt]] : [['q' + b, 1]]; };
    R.soft(tube(P, 14, 54), blu, near, { grad: [dk, 1, 0.45, 0.05] }); for (let i = 1; i < N; i++) { const q = P[i], t = P[Math.min(N, i + 1)], a = Math.atan2(t[1] - q[1], t[0] - q[0]); R.add('q' + i, X(tor(q[3] * 1.02, 0.015, 14, 6), [0, 0, 0], [0, HP, 0]).applyMatrix4(K.mat([0, 0, 0], [0, 0, a])), yl, { line: 0.007 }); }
    // S-curved body with a proud belly
    R.add('torso', X(lathe([[0.1, -0.12], [0.16, -0.02], [0.185, 0.1], [0.16, 0.22], [0.11, 0.33], [0, 0.36]], 22, 22), [0.02, 0, 0], [0, 0, -0.08]), blu); R.add('torso', X(lathe([[0.02, -0.08], [0.1, 0], [0.12, 0.1], [0.08, 0.22], [0, 0.26]], 16, 16), [0.095, 0.0, 0], [0, 0, -0.04], [0.85, 1, 0.9]), '#9ed0ff', { line: 0.01 }); for (let i = 0; i < 3; i++) R.add('torso', X(tor(0.09 - i * 0.012, 0.009, 12, 5, Math.PI), [0.115, 0.04 + i * 0.07, 0], [HP, 0, -HP + 0], [1, 1.0, 1]), dk, { line: 0 });
    R.add('torso', X(tor(0.168, 0.034, 24, 8), [0.02, -0.04, 0], [HP, 0, 0]), '#7a4a2c'); for (const [a, c, h] of [[0.7, '#b8412c', 0.15], [1.35, C.brass, 0.12], [-0.8, '#8a98a0', 0.17], [-1.5, yl, 0.13]]) { const c0 = Math.cos(a) * 0.2 + 0.02, s0 = Math.sin(a) * 0.2; R.add('torso', X(box(0.06, 0.09, 0.05, 0.014), [c0, -0.07, s0], [0, -a, 0]), '#7a4a2c', { line: 0.008 }); R.add('torso', X(cyl(0.014, 0.017, h, 7), [c0, -0.0, s0], [0.15, 0, -0.1]), c, { line: 0.007 }); }
    R.bone('dor', 'torso', -0.14, 0.12, 0); R.add('dor', X(ext(fan(0.2, 0.8, 6, 0.86), 0.01, 0.007), [0, 0, 0], [0, Math.PI, 0]), yl, { line: 0.009, glow: 0.12 });
    // head: round, long trumpet snout, coronet standing out of the glass
    R.add('head', X(sph(1, 28, 20), [-0.05, cy + 0.02, 0], [0, 0, 0], [0.24, 0.25, 0.225]), sk, { glow: 0.3, line: 0.012 }); R.add('head', tube([[0.08, cy - 0.045, 0, 0.13], [0.2, cy - 0.075, 0, 0.078], [0.31, cy - 0.085, 0, 0.066], [0.375, cy - 0.08, 0, 0.082]], 16, 20), sk, { glow: 0.3, line: 0.011, grad: [be, 0, 0.2, 0.38] }); for (const xx of [0.19, 0.255]) R.add('head', X(tor(0.074, 0.009, 16, 5), [xx, cy - 0.078, 0], [0, HP, 0]), '#e98a5f', { line: 0, glow: 0.25 });
    eye(R, 'L', [0.1, cy + 0.075, -0.155], 0.1, 0.62, { iris: '#2d6fd0', brow: '#c06a3f', browW: 0.7, tall: 1.2 }); eye(R, 'R', [0.1, cy + 0.075, 0.155], 0.1, 0.62, { iris: '#2d6fd0', brow: '#c06a3f', browW: 0.7, tall: 1.2 }); mouth(R, [0.445, cy - 0.1, 0], 0.036, { t: 0.01 }); blush(R, [0.115, cy - 0.055, 0.17, 0.8], 0.045);
    for (let i = 0; i < 4; i++) R.add('head', X(cone(0.03, 0.09, 7), [-0.285 + Math.abs(i - 1) * 0.012, cy + 0.12 - i * 0.075, 0], [0, 0, 1.35 + i * 0.12]), yl, { line: 0.006, glow: 0.2 });
    collar(R, 0.26, yl, dk, 0.02); const TX = 0.02, TY = cy + 0.345; R.add('head', X(lathe([[0.12, -0.02], [0.135, 0.02], [0.12, 0.065], [0.1, 0.07]], 18), [TX, TY, 0], [0, 0, 0.14]), yl, { line: 0.01 }); for (let i = 0; i < 5; i++) { const a = i / 5 * TAU + 0.3; R.add('head', X(tube([[0, 0, 0, 0.034], [0.012, 0.06, 0, 0.03], [0.035, 0.12, 0, 0.012]], 7, 6), [TX - 0.007 + Math.cos(a) * 0.1, TY + 0.055 + Math.cos(a) * 0.014, Math.sin(a) * 0.1], [0, -a, 0]), yl, { line: 0.008, glow: 0.15 }); R.add('head', X(sph(0.024, 8, 6), [TX - 0.007 + Math.cos(a) * 0.14, TY + 0.19 + Math.cos(a) * 0.014, Math.sin(a) * 0.14]), C.coral, { line: 0.005, glow: 0.4 }); }
    R.add('chest', X(lathe([[0, 0.13], [0.05, 0.12], [0.07, 0.06], [0.07, -0.1], [0, -0.14]], 14), [-0.19, 0.04, 0]), yl); R.add('chest', X(tor(0.072, 0.014, 14, 6), [-0.19, 0.04, 0], [HP, 0, 0]), dk, { line: 0.007 });
    for (const s of ['L', 'R']) { limb(R, 'ua' + s, 'fa' + s, D.armR, D.ua, D.fa, blu, dk, yl); glove(R, s, 0.066, '#7a4a2c', yl); }
    R.add('haR', X(cyl(0.017, 0.017, 0.26, 8), [0.05, -0.05, 0], [0, 0, HP - 0.2]), '#a9b8bd', { line: 0.008 }); R.add('haR', X(tor(0.045, 0.02, 12, 6, 4.4), [0.215, -0.015, 0], [0, 0, -2.0]), '#a9b8bd', { line: 0.008 }); // her tuning spanner
    return { lamp: [0.27, cy + 0.35, 0], dome: [0.09, cy, 0, 0.43, 0.38, 0.35], top: 1.7, tail: 1 };
  }

  // ------------------------------------------------------------------ shared build and animation
  const BUILD = { skerry, brack, fenwick, wick, bubs, tilly }, cache = {};
  function template(id) {
    if (cache[id]) return cache[id]; const D = DIM[id], R = new K.Rig(0.017), info = BUILD[id](R, D), [lx, ly, lz] = info.lamp;
    R.add('head', X(cyl(0.056, 0.045, 0.07, 14), [lx, ly, lz], [0, 0, -HP - 0.1]), C.brass, { line: 0.011 }); R.add('head', X(sph(1, 12, 8), [lx + 0.034, ly, lz], [0, 0, 0], [0.018, 0.045, 0.045]), '#ffe9b8', { glow: 1.6, line: 0 });
    for (let i = 0; i < 4; i++) R.add('bub' + i, sph(0.045 + (i % 3) * 0.014, 9, 7), '#9fdedb', { glow: 0.35, line: 0.007 });
    R.build(1.8, 0.9); return (cache[id] = { R, D, info });
  }
  let domeMat = null;
  // Shared helmet glass: faint body, bright rim, one painted glint. crack: 0..1 adds a web of fractures.
  function glass(crack = 0) {
    const mk = (c) => new T.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { c: { value: c } },
      vertexShader: 'varying vec3 n; varying vec3 v; varying vec3 o; varying float d; void main(){ o=position; vec4 m = modelViewMatrix*vec4(position,1.); d=-m.z; n = normalize(normalMatrix*normal); v = normalize(-m.xyz); gl_Position = projectionMatrix*m; }',
      fragmentShader: `uniform float c; varying vec3 n; varying vec3 v; varying vec3 o; varying float d; float h(float x){ return fract(sin(x*91.7)*437.5); }
        void main(){ float f = 1.-abs(dot(n,v)); float g = smoothstep(.945,.965, dot(n, normalize(vec3(-.48,.62,.6)))) + .7*smoothstep(.985,.99, dot(n, normalize(vec3(.42,.5,.7))));
          vec3 k = mix(vec3(.08,.26,.27), vec3(.5,.82,.78), smoothstep(.62,.74,f)); float a = .06 + .24*smoothstep(.62,.74,f) + .6*g; k = mix(k, vec3(.92,1.,.96), g);
          if (c > 0.) { vec3 q = normalize(o); float an = atan(q.y-.15, q.z+.2), r = length(vec2(q.y-.15, q.z+.2)); float s = floor(an*2.4), e = abs(fract(an*2.4 + .18*sin(r*14.+s*4.)) - .5); float w = smoothstep(.055*(1.2-r*.4)/max(r,.15), 0., e)*step(r, .55+.6*h(s))*step(0., q.x); float ri = smoothstep(.03,.0,abs(r-.3-.12*h(s+9.)))*step(.4,h(s+3.))*step(0.,q.x); float cr = clamp(w+ri,0.,1.)*c; k = mix(k, vec3(.8,.94,.88), cr); a = max(a, cr*.8); k *= .8; }
          if (f > .9) { k = vec3(.015,.05,.05); a = .9; } float fg = exp(-d*d*.0012); gl_FragColor = vec4(k*mix(.5,1.,fg), a*fg); }` });
    return crack ? mk(crack) : (domeMat ||= mk(0));
  }
  function domeMesh(o, mat = glass()) { const g = sph(1, 32, 22); if (o[6]) K.deform(g, (v) => { v.y = Math.sign(v.y) * Math.min(1, Math.abs(v.y) * 1.5); const r = Math.hypot(v.x, v.z), q = Math.min(1, r * 1.5 + 0.001) / (r + 0.001); v.x *= q; v.z *= q; }); const d = new T.Mesh(g, mat); d.position.set(o[0], o[1], o[2]); d.scale.set(o[3], o[4], o[5]); d.renderOrder = 3; return d; }

  function diver(id) {
    if (!BUILD[id]) throw new Error('art: unknown diver ' + id);
    const { R, D, info } = template(id), I = R.spawn({ rim: 0.5, paint: 0.3, scale: 1.4 }), b = I.b, P = new K.Poser(b), root = I.root, TL = id === 'tilly', BA = id === 'bubs';
    const lampAnchor = new T.Object3D(); lampAnchor.position.set(info.lamp[0] + 0.1, info.lamp[1], info.lamp[2]); b.head.add(lampAnchor); const dome = domeMesh(info.dome); b.head.add(dome);
    const glow = K.glow('#ffd9a0', 2.6, 0.5); glow.position.set(0.1, 0.35, 0); b.head.add(glow);
    const w = { move: 0, run: 0, sneak: 0, crank: 0, down: 0, hidden: 0, hurt: 0, worry: 0, happy: 0, wave: 0, act: 0 };
    const cad = { skerry: 2.2, brack: -1.2, fenwick: 0.4, wick: 3, bubs: 1.6, tilly: -1.5 }[id];
    let ph = Math.random() * 9, ck = 0, first = true, blink = 1 + Math.random() * 3, idle = Math.random() * 20, bt = 0, look = 0, lookY = 0, lookT = 0, lx = 0, ly = 0; const bubsK = [0, 1, 2, 3].map((i) => ({ k: i / 4, x: 0, y: 1, z: 0 })), hp = new T.Vector3();
    const show = (n, k) => { if (b[n]) b[n].scale.setScalar(Math.max(0.001, k)); };

    function update(dt, st = {}) {
      dt = Math.min(dt || 0, 0.1); const e = first ? 0.5 : dt, q = first ? 99 : 1, sp = st.speed || 0, to = (k, v, r) => { w[k] = damp(w[k], v, r * q, e); };
      to('move', clamp(sp / 0.35), 10); to('run', st.sprint && sp > 0.4 ? 1 : 0, 8); to('sneak', st.sneak ? 1 : 0, 9); to('crank', st.crank ? 1 : 0, 10); to('down', st.down ? 1 : 0, 5); to('hidden', st.hidden ? 1 : 0, 6);
      to('worry', st.mood === 'worried' ? 1 : 0, 6); to('happy', st.mood === 'happy' ? 1 : 0, 6); to('wave', st.wave ? 1 : 0, 8); w.hurt = Math.max(clamp(st.hurt || 0), damp(w.hurt, 0, 5, dt));
      ph += dt * (sp > 0.02 ? lerp(5.6, 8.6, clamp(sp)) + sp * 2.2 + cad : 0) * (1 - 0.15 * w.sneak); idle += dt; if (w.crank > 0.1) ck += dt * 6.4 * w.crank;
      const alive = 1 - w.down, mv = w.move * alive, cr = w.crank * alive, still = (1 - w.move) * (1 - w.crank) * alive, sn = w.sneak * alive, rn = w.run * alive, s = Math.sin(ph), c = Math.cos(ph), br = Math.sin(idle * 1.9), wo = w.worry * alive, ha = w.happy * alive;
      // every nine seconds or so each critter does its own little thing
      const cyc = (idle * 0.11) % 1, act = smooth(0.62, 0.68, cyc) * (1 - smooth(0.9, 0.96, cyc)) * still * (1 - wo) * (1 - w.wave) * (1 - sn); P.zero();
      const amp = lerp(0.72, 1.05, rn) * (1 - 0.18 * sn) * ({ fenwick: 0.62, brack: 0.8, bubs: 0.85 }[id] || 1);
      for (const [S, k, f] of [['L', -1, s], ['R', 1, -s]]) {
        const g = k < 0 ? c : -c, lift = Math.max(0, g), wide = 0.16 + (id === 'brack' ? 0.3 : BA ? 0.85 : 0.06), a = ck, hx = Math.cos(a), hy = Math.sin(a);
        if (!TL) {
          P.r('th' + S, -k * D.stance * 1.6, 0, 0); P.r('th' + S, 0, 0, f * amp + 0.08 * rn, mv); P.r('sh' + S, 0, 0, -lift * lerp(1.0, 1.55, rn) - 0.12, mv); P.r('ft' + S, 0, 0, -f * 0.28 + lift * 0.34, mv);
          P.r('th' + S, -k * 0.16, 0, 0.92, sn); P.r('sh' + S, 0, 0, -1.55, sn); P.r('ft' + S, 0, 0, 0.6, sn); P.r('th' + S, -k * 0.2, 0, k < 0 ? 0.55 : -0.28, cr); P.r('sh' + S, 0, 0, k < 0 ? -0.62 : -0.18, cr);
          P.r('th' + S, -k * 0.24, 0, 0.3 + 0.12 * k, w.down); P.r('sh' + S, 0, 0, -0.45 + 0.2 * k, w.down); P.r('ft' + S, 0, 0, -0.4, w.down);
        }
        P.r('ua' + S, -k * (wide + 0.1 * rn), 0, -f * lerp(0.62, 1.0, rn) * (1 - 0.6 * sn), mv); P.r('fa' + S, 0, 0, lerp(0.42, 1.2, rn) - f * 0.22, mv);
        P.r('ua' + S, -k * (wide + 0.05 * br), 0, 0.08 + 0.05 * Math.sin(idle * 1.3 + k), still); P.r('fa' + S, 0, 0, 0.4 + 0.06 * br, still);
        P.r('ua' + S, -k * 0.28, 0, 0.55, sn * (1 - cr)); P.r('fa' + S, 0, 0, 0.75, sn * (1 - cr));
        P.r('ua' + S, k * (BA ? -0.5 : 0.14), 0, 1.12 + hy * 0.42 - hx * 0.12, cr); P.r('fa' + S, k * 0.24, 0, 0.62 - hx * 0.45, cr);
        P.r('ua' + S, -k * (1.1 + 0.12 * Math.sin(idle * 0.9 + k)), 0, 0.5 + 0.15 * Math.sin(idle * 0.7 + k * 2), w.down); P.r('fa' + S, 0, 0, 0.5, w.down); P.r('ua' + S, -k * 0.95, 0, 0.7, w.hurt * alive); P.r('fa' + S, 0, 0, 0.7, w.hurt * alive);
        // worried: hands come up to the glass and tremble; happy: arms thrown wide
        P.r('ua' + S, k * 0.12, 0, 0.85 + 0.03 * Math.sin(idle * 31), wo * still); P.r('fa' + S, k * 0.5, 0, 1.05, wo * still); P.r('ua' + S, -k * (0.55 + 0.2 * Math.sin(idle * 9)), 0, 0.35, ha * still * (1 - w.wave)); P.r('fa' + S, 0, 0, 0.45, ha * still);
        if (b['wa' + S]) { // Skerry's sleeves: folded back at rest, beating at a run
          const flap = Math.sin(ph * 2 + k * 0.4), sh = 0.09 * Math.sin(idle * 1.7 + k); P.r('ua' + S, -k * 0.75, 0, -0.35, rn); P.r('ua' + S, -k * 0.34 * flap, 0, 0, rn); P.r('fa' + S, 0, 0, -0.8, rn);
          P.r('wa' + S, 0, k * (0.12 + sh), 0.1 * s * mv); P.r('wb' + S, 0, k * (0.2 + sh * 1.6 + 0.4 * flap * rn), 0.12 * s * mv); P.r('ua' + S, -k * (1.15 + 0.3 * Math.sin(idle * 21)), 0, -0.1, act); P.r('fa' + S, 0, 0, -0.35, act);
        }
      }
      P.r('uaR', -1.75, 0, -0.1, w.wave * alive); P.r('faR', -0.75 + 0.45 * Math.sin(idle * 9), 0, -0.25, w.wave * alive); // hello
      // ---- body and head
      const heavy = id === 'brack' ? 1 : 0, bob = Math.abs(c) * lerp(0.045, 0.08, rn) * (id === 'wick' ? 1.9 : 1 + heavy * 0.2);
      P.p('body', 0, bob - 0.03, s * 0.028 * (1 + heavy), mv); P.r('body', s * (0.05 + heavy * 0.08 + (BA ? 0.12 : 0)), s * 0.13, -lerp(0.05, 0.3, rn), mv); P.r('torso', -s * 0.05, -s * 0.24, -0.04 - 0.1 * rn, mv); P.r('head', -s * 0.05, s * 0.1, lerp(0.02, 0.28, rn) + Math.sin(ph * 2) * 0.03, mv);
      P.p('body', 0, 0.012 * br + 0.045 * Math.abs(Math.sin(idle * 5.2)) * ha, 0, still); P.r('chest', 0, 0, 0.014 * br);
      lookT -= dt; if (lookT < 0) { lookT = 0.7 + Math.random() * 2.1; lx = Math.random() < 0.35 ? 0 : (Math.random() - 0.5) * 2; ly = (Math.random() - 0.45) * 1.1; } if (wo > 0.5 && lookT > 0.55) lookT = 0.55; look = damp(look, lx, 9, dt); lookY = damp(lookY, ly, 9, dt);
      P.r('head', 0.06 * Math.sin(idle * 0.31), -look * 0.42, 0.03 * br + lookY * 0.1, still); if (!TL) P.p('body', -0.05, -(D.th + D.sh) * 0.34, 0, sn); P.r('torso', 0, 0, BA ? -0.12 : -0.45, sn); P.r('head', 0, 0, BA ? 0.05 : 0.38, sn);
      P.p('body', 0.02, -0.05 + 0.028 * Math.sin(ck), 0, cr); P.r('torso', 0, 0.16 * Math.sin(ck), -0.24 + 0.16 * Math.sin(ck + 0.6), cr); P.r('head', 0, -0.1 * Math.sin(ck), 0.12, cr);
      P.r('body', 0.1 * Math.sin(idle * 0.6), 0, HP - 0.2 + 0.03 * Math.sin(idle * 0.8), w.down); P.p('body', 0, (BA ? 0.4 : 0.28) - D.hip + 0.025 * Math.sin(idle * 0.9), 0, w.down); P.r('head', 0.2, 0.2, -0.1, w.down);
      P.r('torso', 0, 0, 0.35, w.hurt * alive); P.r('head', 0.2 * Math.sin(idle * 38), 0, 0.2, w.hurt * alive); P.p('body', -0.06, 0.04, 0, w.hurt * alive); P.r('torso', 0.012 * Math.sin(idle * 34), 0, -0.12, wo); P.r('head', 0, 0, 0.06, wo);
      // ---- what makes each one itself
      if (b.tail) P.r('tail', 0, 0.3 * Math.sin(ph - 1) * mv + 0.16 * Math.sin(idle * (ha > 0.5 ? 9 : 1.6)) * (1 - mv), (id === 'brack' ? 0.12 * Math.sin(idle * 1.2) + 0.1 : 0));
      let puff = 0, yawn = 0;
      if (heavy) { P.r('body', 0.07 * Math.sin(idle * 0.9), 0, 0, still); yawn = act; P.r('head', 0, 0, 0.22, act); P.r('uaL', 0, 0, 0.75, act); P.r('faL', 0.7, 0, 1.0 + 0.12 * Math.sin(idle * 8), act); }
      if (id === 'fenwick') { for (let i = 0; i < 7; i++) P.r('bd' + i, 0.1 * Math.sin(idle * 1.7 + i * 1.1), 0, 0.12 * Math.sin(idle * 2.1 - i * 0.9) + 0.2 * mv * Math.sin(ph * 2 - i) + 0.35 * act * Math.max(0, Math.sin(idle * 4 - i * 0.6))); P.r('uaR', 0.25, 0, 0.95, act); P.r('faR', 0.75, 0, 1.35 + 0.16 * Math.sin(idle * 4), act); P.r('torso', 0, 0, -0.07); P.r('head', 0, 0, 0.07 + 0.09 * act * Math.sin(idle * 4)); }
      if (id === 'wick') { for (const [S, k] of [['L', -1], ['R', 1]]) { const pe = Math.sin(idle * 0.83 + k * 1.3) * Math.sin(idle * 1.9 + k); P.r('e0' + S, k * (0.16 + 0.12 * w.hurt) + 0.1 * pe + k * 0.35 * act * Math.max(0, Math.sin(idle * 6 + k)), 0, 0.1 + 0.18 * rn + 0.55 * wo + 0.4 * sn - 0.05 * bob * 9 + 0.12 * Math.sin(ph * 2) * mv); for (const j of [1, 2]) P.r('e' + j + S, k * 0.07 + 0.1 * pe * j, 0, 0.1 + 0.16 * Math.sin(ph * 2 - j * 0.9) * mv + 0.3 * rn + 0.35 * wo + 0.06 * Math.sin(idle * 2 - j)); } P.p('body', 0, 0.13 * Math.abs(Math.sin(idle * 6)), 0, act); }
      if (BA) { puff = 0.13 * act + 0.05 * wo + 0.018 * br + 0.1 * w.hurt; const pt = 1 + puff - 0.05 * bob; b.head.scale.setScalar(pt); show('ckL', 1 + 1.5 * puff + 0.12 * cr); show('ckR', 1 + 1.5 * puff + 0.12 * cr); for (const [S, k] of [['L', -1], ['R', 1]]) { P.r('ua' + S, -k * 0.25 * Math.sin(idle * 9 + ph), 0, 0, 0.4 + 0.6 * mv); P.r('ua' + S, k * 0.5 * Math.max(0, Math.sin(idle * 11 + k)), 0, 0.6, act * 0); } P.r('body', 0.05 * Math.sin(idle * 1.4), 0, 0, still); }
      if (TL) { // the tail is her legs: it compresses, then flicks her along
        const hop = Math.abs(Math.sin(ph * 0.5)), sq = (1 - hop) * mv, tw = 0.03 * Math.sin(idle * 1.5); P.p('body', 0, 0.2 * hop * mv * lerp(0.8, 1.3, rn) - 0.05 * sq, 0); P.r('body', 0, 0, -0.16 * mv + 0.14 * sq); P.p('body', 0, 0.02 * br + 0.05 * act * Math.sin(idle * 7), 0, still); P.r('body', 0.05 * Math.sin(idle * 1.1), 0, 0.03 * Math.sin(idle * 0.8), still);
        for (let i = 0; i < 9; i++) P.r('q' + i, 0.02 * Math.sin(idle * 1.4 - i * 0.5), 0, tw + (i < 3 ? 0.1 * sq - 0.05 * hop * mv : 0.12 * sq - 0.17 * hop * mv) + (i === 0 ? 0.4 * sn : 0) + (i < 3 ? 0.12 : 0.1) * sn - 0.18 * w.down); P.p('body', 0, -0.17, 0, sn); P.r('dor', 0, 0.55 * Math.sin(idle * 26), 0); P.r('uaR', 0, 0, 0.7, act); P.r('faR', 0.35 * Math.sin(idle * 7), 0, 0.9, act); P.r('head', 0.22 * Math.sin(idle * 3.5), 0, -0.1, act);
      }
      // ---- face
      blink -= dt; if (blink < 0) blink = (Math.random() < 0.2 ? 0.28 : 1.6 + Math.random() * 3.2) * (1 - 0.4 * wo); const joy = clamp(smooth(0.3, 0.8, ha) * (Math.sin(idle * 1.1) > -0.1 ? 1 : 0) + 0), shut = clamp((blink < 0.12 ? 1 : 0) + (w.down > 0.6 ? 1 : 0) + yawn * 0.95), open = clamp(1 - Math.max(joy, shut)), wide = 1 + 0.12 * wo + 0.18 * w.hurt - (heavy ? 0.12 : 0) * (1 - wo);
      for (const [S, k] of [['L', -1], ['R', 1]]) {
        b['eye' + S].scale.set(1, Math.max(0.001, open > 0.5 ? wide : 0.001), Math.max(0.001, open > 0.5 ? 1 : 0.001)); show('joy' + S, joy > 0.5 && shut < 0.5 ? 1 : 0); show('shut' + S, shut > 0.5 ? 1 : 0);
        const small = 1 - 0.24 * wo + 0.1 * ha; b['pup' + S].scale.set(1, small, small); P.p('pup' + S, 0, lookY * 0.014, look * 0.022); P.r('brow' + S, k * (0.42 * wo + 0.35 * w.hurt) - k * 0.42 * cr - k * 0.2 * rn, 0, 0); P.p('brow' + S, 0, 0.026 * wo + 0.02 * ha + 0.02 * w.hurt - 0.018 * cr + (k > 0 ? 0.016 * smooth(0.4, 0.8, look) : 0) + 0.02 * act, 0);
      }
      const mo = clamp(ha * 0.95 + 0.7 * rn + yawn + 0.9 * w.hurt + 0.4 * w.wave), mw = clamp(Math.max(wo, w.down * 0.6, sn * 0.6) * (1 - mo)); show('mOpen', mo > 0.12 ? 0.35 + 0.65 * mo + 0.25 * yawn : 0); show('mWorry', mw > 0.5 ? 1 : 0); show('mSmile', mo <= 0.12 && mw <= 0.5 ? 1 : 0);
      P.commit(first ? 1e4 : w.hurt > 0.4 ? 26 : 18, dt || 0.016);
      // ---- bubbles from the helmet valve, thin and slow when down
      bt += dt * lerp(0.42 + 0.5 * rn + 0.25 * cr + 0.8 * (BA ? act : 0), 0.2, w.down); root.updateWorldMatrix(true, false); if (first) hp.set(0, info.top - 0.4, 0); else { hp.setFromMatrixPosition(b.head.matrixWorld); root.worldToLocal(hp); }
      for (let i = 0; i < 4; i++) { const o = bubsK[i], n = (bt + i / 4 + (i % 2) * 0.09) % 1; if (n < o.k || first) { o.x = hp.x - 0.2; o.y = hp.y + (w.down > 0.5 ? 0.1 : info.dome[1] + info.dome[4]); o.z = hp.z + (i % 2 ? 0.1 : -0.08); } o.k = n; const u = b['bub' + i]; u.position.set(o.x - 0.1 * n + 0.05 * Math.sin(n * 14 + i), o.y + n * 1.1, o.z + 0.06 * Math.cos(n * 11 + i * 2)); u.rotation.set(0, 0, 0); u.scale.setScalar(Math.max(0.001, smooth(0, 0.12, n) * (1 - smooth(0.82, 1, n)) * (0.7 + 0.5 * n))); }
      I.u.uFlash.value = w.hurt * 0.6; I.u.uRim.value = 0.5 * (1 - 0.6 * w.hidden); glow.intensity = 0.5 * (1 - 0.55 * w.hidden) * (1 - 0.5 * w.down); first = false;
    }
    update(0, {}); first = true;
    return { root, update, lampAnchor, glow, mesh: I.mesh, bones: b, dispose() { root.removeFromParent(); glow.dispose(); I.dispose(); dome.geometry.dispose(); } };
  }

  FS.artDivers = { diver, DIM, kit: { eye, mouth, limb, boot, glove, fan, glass, domeMesh, IRON } };
})();
