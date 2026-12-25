// Bloop Troop art kit: geometry helpers, the inked toon shader, the glow registry and the one-draw-call rig.
(function () {
  'use strict';
  const FS = (globalThis.FS ||= {}), T = globalThis.THREE;
  const K = (FS.artkit = {});
  const TAU = Math.PI * 2;
  const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
  const lerp = (a, b, k) => a + (b - a) * k;
  const damp = (a, b, rate, dt) => a + (b - a) * (1 - Math.exp(-rate * dt));
  const smooth = (a, b, x) => { const k = clamp((x - a) / (b - a)); return k * k * (3 - 2 * k); };
  function rng(seed) {
    let s = seed | 0;
    return () => {
      s = (s + 0x6D2B79F5) | 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  Object.assign(K, { TAU, clamp, lerp, damp, smooth, rng });

  K.C = {
    ink: '#04100f', water: '#04191d', fog: '#0a3036', floor: '#0d3a40', wall: '#1b5a5f', deep: '#0b2a2e',
    bone: '#efe3c8', boneDim: '#b9ad8e', coral: '#ff5a3c', brass: '#d29a3a', brassDark: '#8a5a22', iron: '#2c3f42',
    rust: '#8c4326', pink: '#ff3d8b', cyan: '#7df9ff', acid: '#e8ff5a', amber: '#ffb35c',
  };

  // ------------------------------------------------------------------ textures
  // Tileable value noise on an n-cell lattice.
  function lattice(n, r) { const a = new Float32Array(n * n); for (let i = 0; i < a.length; i++) a[i] = r(); return a; }
  function vnoise(l, n, x, y) {
    const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0;
    const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
    const g = (i, j) => l[(((j % n) + n) % n) * n + (((i % n) + n) % n)];
    return lerp(lerp(g(x0, y0), g(x0 + 1, y0), u), lerp(g(x0, y0 + 1), g(x0 + 1, y0 + 1), u), v);
  }
  K.vnoise = vnoise; K.lattice = lattice;

  function dataTex(size, fn) {
    const d = new Uint8Array(size * size * 4);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const v = fn(x / size, y / size), i = (y * size + x) * 4;
      d[i] = v[0] * 255; d[i + 1] = v[1] * 255; d[i + 2] = v[2] * 255; d[i + 3] = 255;
    }
    const t = new T.DataTexture(d, size, size, T.RGBAFormat);
    t.wrapS = t.wrapT = T.RepeatWrapping; t.magFilter = T.LinearFilter; t.minFilter = T.LinearMipmapLinearFilter;
    t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
    return t;
  }

  let tex = null;
  K.textures = function () {
    if (tex) return tex;
    const r = rng(77);
    const a = lattice(8, r), b = lattice(16, r), c = lattice(32, r), s = lattice(64, r);
    // r: brushy blotches, g: caustic web, b: fine grain
    const cells = 6, pts = [];
    for (let i = 0; i < cells * cells; i++) pts.push([r(), r()]);
    const paint = dataTex(256, (u, v) => {
      const warp = vnoise(a, 8, u * 8, v * 8);
      const blot = 0.5 * warp + 0.3 * vnoise(b, 16, u * 16 + warp * 2, v * 16) + 0.2 * vnoise(c, 32, u * 32, v * 32 + warp);
      const stroke = vnoise(s, 64, u * 16 + warp, v * 64);
      let f1 = 9, f2 = 9;
      const cx = u * cells, cy = v * cells;
      for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
        const gx = Math.floor(cx) + i, gy = Math.floor(cy) + j;
        const p = pts[((gy + cells) % cells) * cells + ((gx + cells) % cells)];
        const d = Math.hypot(gx + p[0] - cx, gy + p[1] - cy);
        if (d < f1) { f2 = f1; f1 = d; } else if (d < f2) f2 = d;
      }
      return [clamp(blot * 0.72 + stroke * 0.28), Math.pow(1 - clamp((f2 - f1) * 2.2), 3), vnoise(s, 64, u * 64, v * 64)];
    });
    const ramp = new T.DataTexture(new Uint8Array([62, 128, 205, 255]), 4, 1, T.RedFormat);
    ramp.minFilter = ramp.magFilter = T.NearestFilter; ramp.needsUpdate = true;
    const halo = document.createElement('canvas'); halo.width = halo.height = 64;
    const g = halo.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.18, 'rgba(255,255,255,.42)');
    gr.addColorStop(0.5, 'rgba(255,255,255,.1)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
    tex = { paint, ramp, halo: new T.CanvasTexture(halo) };
    return tex;
  };

  // ------------------------------------------------------------------ glow registry
  // Creatures, pumps and lamps light the world through a small uniform array instead of real lights,
  // so the light count (and the compiled shaders) never changes while playing.
  const MAXG = 10;
  const U = (K.U = {
    uGP: { value: Array.from({ length: MAXG }, () => new T.Vector4(0, -99, 0, 0.01)) },
    uGC: { value: Array.from({ length: MAXG }, () => new T.Vector3()) },
    uTime: { value: 0 }, uCaustic: { value: 0.5 }, uPaint: { value: null },
  });
  const glows = new Set();
  const v = new T.Vector3(), cp = new T.Vector3();
  // A glow is an Object3D with colour, radius and intensity; add it to any model.
  K.glow = function (color, radius, intensity = 1) {
    const o = new T.Object3D();
    o.color = new T.Color(color); o.radius = radius; o.intensity = intensity; o.isGlow = true;
    glows.add(o);
    o.dispose = () => glows.delete(o);
    return o;
  };
  const picked = [];
  K.syncGlows = function (scene, camera) {
    camera.getWorldPosition(cp);
    picked.length = 0;
    for (const o of glows) {
      if (o.intensity <= 0.001) continue;
      let p = o, vis = true;
      while (p) { if (!p.visible) vis = false; if (p === scene) break; p = p.parent; }
      if (!p || !vis) continue;
      v.setFromMatrixPosition(o.matrixWorld);
      const d = v.distanceTo(cp);
      if (d < 46) picked.push({ o, d: d - o.radius * 0.5, x: v.x, y: v.y, z: v.z });
    }
    picked.sort((a, b) => a.d - b.d);
    const edge = picked.length > MAXG ? picked[MAXG].d : 46;
    for (let i = 0; i < MAXG; i++) {
      const g = picked[i];
      if (!g) { U.uGP.value[i].set(0, -99, 0, 0.01); U.uGC.value[i].set(0, 0, 0); continue; }
      const k = g.o.intensity * clamp((edge - g.d) / 3 + 0.02);
      U.uGP.value[i].set(g.x, g.y, g.z, g.o.radius);
      U.uGC.value[i].set(g.o.color.r * k, g.o.color.g * k, g.o.color.b * k);
    }
  };
  K.hookScene = (scene) => { scene.onBeforeRender = (r, s, cam) => K.syncGlows(scene, cam); };

  // ------------------------------------------------------------------ shader
  const VERT_HEAD = `
    attribute float aGlow; varying float vGlow; varying vec3 vObj; varying vec3 vWld;
    uniform float uTime; uniform vec3 uFocus;
  `;
  const FRAG_HEAD = `
    varying float vGlow; varying vec3 vObj; varying vec3 vWld;
    uniform vec4 uGP[${MAXG}]; uniform vec3 uGC[${MAXG}];
    uniform float uTime, uCaustic, uGlow, uFlash, uRim, uPaintAmt, uPaintScale;
    uniform vec3 uFlashC, uRimC; uniform sampler2D uPaint;
    vec3 glowLight(vec3 n) {
      vec3 sum = vec3(0.);
      for (int i = 0; i < ${MAXG}; i++) {
        vec3 d = uGP[i].xyz - vWld; float l = length(d);
        float a = clamp(1. - l / uGP[i].w, 0., 1.); a *= a;
        float nl = dot(n, d / max(l, .001));
        sum += uGC[i] * a * (.18 + .5 * smoothstep(-.05, .08, nl) + .42 * smoothstep(.45, .6, nl));
      }
      return sum;
    }
  `;
  // Extends a built-in material: painterly breakup, caustics, rim, glow lights, self-lit vertices.
  K.patch = function (m, o = {}) {
    const u = {
      uGlow: { value: 1 }, uFlash: { value: 0 }, uFlashC: { value: new T.Color('#ff5a3c') },
      uRim: { value: o.rim ?? 0.35 }, uRimC: { value: new T.Color(o.rimC || '#3fa3a6') },
      uPaintAmt: { value: o.paint ?? 0.5 }, uPaintScale: { value: o.scale ?? 0.6 }, uFocus: { value: new T.Vector3(0, -99, 0) },
      uTime: U.uTime, uCaustic: U.uCaustic, uGP: U.uGP, uGC: U.uGC, uPaint: { value: K.textures().paint },
    };
    Object.defineProperty(m.userData, 'u', { value: u, enumerable: false }); // hidden, so Material.clone() does not serialise it
    const hasGlow = !o.noGlowAttr;
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, u);
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + (hasGlow ? VERT_HEAD : VERT_HEAD.replace('attribute float aGlow;', '')))
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          vGlow = ${hasGlow ? 'aGlow' : '0.'}; vObj = position; ${o.vertex || ''}`)
        .replace('#include <project_vertex>', `#include <project_vertex>
          { vec4 wp = vec4(transformed, 1.);
          #ifdef USE_INSTANCING
            wp = instanceMatrix * wp;
          #endif
          vWld = (modelMatrix * wp).xyz; }`);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + FRAG_HEAD + (o.fragHead || ''))
        .replace('#include <color_fragment>', `#include <color_fragment>
          float isInk = step(vGlow, -.5);
          { vec3 q = vObj * uPaintScale;
            float n = texture2D(uPaint, q.xy + q.z * .37).r * .6 + texture2D(uPaint, q.zy * 1.3 + q.x * .21).r * .4;
            diffuseColor.rgb *= mix(1., .42 + 1.16 * n, uPaintAmt * (1. - isInk)); }
          ${o.color || ''}`)
        // Soft shoulder on direct light: things right in front of a lamp keep their colour instead of burning to white.
        .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
          { vec3 dl = reflectedLight.directDiffuse; float pk = max(dl.r, max(dl.g, dl.b)); if (pk > .3) reflectedLight.directDiffuse = dl * (.3 + .4 * (1. - exp(-(pk - .3) / .4))) / pk; }`)
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
          vec3 wn = inverseTransformDirection(normal, viewMatrix);
          totalEmissiveRadiance += diffuseColor.rgb * glowLight(wn) * (1. - isInk);
          { vec2 cq = vWld.xz * .11;
            float c1 = texture2D(uPaint, cq + vec2(uTime * .012, uTime * .009)).g, c2 = texture2D(uPaint, cq * 1.17 - vec2(uTime * .011, -uTime * .013)).g;
            totalEmissiveRadiance += diffuseColor.rgb * vec3(.55, 1., .95) * min(c1, c2) * uCaustic * smoothstep(.1, .8, wn.y) * (1. - isInk); }
          #ifdef USE_COLOR
            totalEmissiveRadiance += vColor.rgb * max(vGlow, 0.) * uGlow;
          #endif
          { float f = 1. - abs(dot(normal, normalize(vViewPosition)));
            totalEmissiveRadiance += uRimC * smoothstep(.55, .72, f) * uRim * (1. - isInk) * (.35 + .65 * max(wn.y, 0.));
            totalEmissiveRadiance += uFlashC * uFlash * (.35 + f); }
          ${o.emissive || ''}`);
    };
    m.customProgramCacheKey = () => 'bt' + (o.key || '') + hasGlow;
    return m;
  };
  // The one material for everything built with Acc: vertex colours, stepped light, baked ink hull.
  K.inkMat = (o = {}) => K.patch(new T.MeshToonMaterial({
    vertexColors: true, gradientMap: K.textures().ramp, transparent: !!o.transparent, side: o.side ?? T.FrontSide,
  }), o);

  // ------------------------------------------------------------------ geometry helpers
  const M = new T.Matrix4(), E = new T.Euler(), Q = new T.Quaternion(), P = new T.Vector3(), S = new T.Vector3();
  K.mat = (p = [0, 0, 0], r = [0, 0, 0], s = 1) => new T.Matrix4().compose(P.fromArray(p), Q.setFromEuler(E.set(r[0], r[1], r[2])),
    typeof s === 'number' ? S.set(s, s, s) : S.fromArray(s));
  // Place a geometry: position, euler rotation, scale.
  K.X = (g, p, r, s) => g.applyMatrix4(K.mat(p, r, s));
  K.sph = (r, w = 16, h = 12, ...a) => new T.SphereGeometry(r, w, h, ...a);
  K.box = (x, y, z, r = 0.03, seg = 2) => new T.RoundedBoxGeometry(x, y, z, seg, Math.min(r, x / 2.01, y / 2.01, z / 2.01));
  K.cyl = (a, b, h, n = 16) => new T.CylinderGeometry(a, b, h, n);
  K.tor = (r, t, n = 20, m = 8, arc = TAU) => new T.TorusGeometry(r, t, m, n, arc);
  K.cone = (r, h, n = 8) => new T.ConeGeometry(r, h, n);
  // Lathe from [radius, y] pairs; pass smoothPts to run a spline through them first.
  K.lathe = (pts, n = 20, smoothPts = 0) => {
    let p = pts.map((q) => new T.Vector2(Math.max(q[0], 0.0005), q[1]));
    if (smoothPts) p = new T.SplineCurve(p).getPoints(smoothPts).map((q) => q.set(Math.max(q.x, 0.0005), q.y));
    if (p[0].y > p[p.length - 1].y) p.reverse();
    return new T.LatheGeometry(p, n);
  };
  // Tapered tube through [x, y, z, r] points with rounded ends. flat squashes the section along its binormal.
  K.tube = (pts, rad = 8, seg = 0, flat = 1) => {
    const n = seg || (pts.length - 1) * 4;
    const curve = new T.CatmullRomCurve3(pts.map((p) => new T.Vector3(p[0], p[1], p[2])), false, 'centripetal');
    const pos = [], idx = [], t = new T.Vector3(), nrm = new T.Vector3(), bin = new T.Vector3(), c = new T.Vector3(), old = new T.Vector3();
    curve.getTangent(0, t);
    nrm.set(0, 1, 0); if (Math.abs(t.y) > 0.9) nrm.set(1, 0, 0);
    nrm.addScaledVector(t, -nrm.dot(t)).normalize();
    const ring = (k, r) => {
      curve.getPoint(k, c);
      for (let j = 0; j < rad; j++) {
        const a = (j / rad) * TAU, x = Math.cos(a) * r, y = Math.sin(a) * r * flat;
        pos.push(c.x + nrm.x * x + bin.x * y, c.y + nrm.y * x + bin.y * y, c.z + nrm.z * x + bin.z * y);
      }
    };
    const rows = [];
    for (let i = 0; i <= n; i++) {
      const k = i / n, f = k * (pts.length - 1), a = Math.min(Math.floor(f), pts.length - 2);
      old.copy(t); curve.getTangent(k, t);
      Q.setFromUnitVectors(old, t); nrm.applyQuaternion(Q).addScaledVector(t, -nrm.dot(t)).normalize();
      bin.crossVectors(t, nrm);
      const r = lerp(pts[a][3], pts[a + 1][3], smooth(0, 1, f - a));
      if (i === 0) { rows.push(pos.length / 3); ring(k, r * 0.55); }
      rows.push(pos.length / 3); ring(k, r);
      if (i === n) { rows.push(pos.length / 3); ring(k, r * 0.55); }
    }
    for (let i = 0; i < rows.length - 1; i++) for (let j = 0; j < rad; j++) {
      const a = rows[i] + j, b = rows[i] + (j + 1) % rad, d = rows[i + 1] + j, e = rows[i + 1] + (j + 1) % rad;
      idx.push(a, b, d, b, e, d);
    }
    for (const [row, flip] of [[rows[0], 1], [rows[rows.length - 1], 0]]) {
      for (let j = 1; j < rad - 1; j++) flip ? idx.push(row, row + j + 1, row + j) : idx.push(row, row + j, row + j + 1);
    }
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
    return g;
  };
  // Extruded outline from [x, y] points in the XY plane, centred on z. curve: spline through the points.
  K.ext = (pts, depth, bevel = 0.015, curve = true, holes = []) => {
    const v2 = pts.map((p) => new T.Vector2(p[0], p[1]));
    const s = new T.Shape();
    if (curve) { s.moveTo(v2[0].x, v2[0].y); s.splineThru(v2.slice(1).concat(v2[0].clone())); } else s.setFromPoints(v2);
    for (const h of holes) s.holes.push(new T.Path(h.map((p) => new T.Vector2(p[0], p[1]))));
    const g = new T.ExtrudeGeometry(s, { depth, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2, curveSegments: 4 });
    g.translate(0, 0, -depth / 2);
    return g;
  };
  K.deform = (g, fn) => {
    const p = g.attributes.position, w = new T.Vector3();
    for (let i = 0; i < p.count; i++) { w.fromBufferAttribute(p, i); fn(w); p.setXYZ(i, w.x, w.y, w.z); }
    g.computeVertexNormals();
    return g;
  };

  // ------------------------------------------------------------------ accumulator with baked ink outline
  const col = new T.Color(), col2 = new T.Color(), INK = new T.Color(K.C.ink);
  class Acc {
    constructor(line = 0.018) { this.line = line; this.p = []; this.n = []; this.c = []; this.g = []; this.si = []; this.sw = []; this.i = []; this.skinned = false; }
    // opts: glow, line, m (matrix), grad [colour, axis 0..2, from, to], bone index, weights fn(x,y,z)->[[bone,w],...]
    add(geo, color, o = {}) {
      const line = o.line ?? this.line, glow = o.glow || 0;
      if (o.m) geo.applyMatrix4(o.m);
      const P0 = geo.attributes.position, N0 = geo.attributes.normal, cnt = P0.count, base = this.p.length / 3;
      const ix = geo.index ? geo.index.array : null, tri = ix ? ix.length : cnt;
      col.set(color); if (o.grad) col2.set(o.grad[0]);
      const push = (off, ink) => {
        for (let i = 0; i < cnt; i++) {
          const x = P0.getX(i), y = P0.getY(i), z = P0.getZ(i);
          if (ink) {
            const h = off.get(key(x, y, z)), l = Math.hypot(h[0], h[1], h[2]) || 1;
            this.p.push(x + h[0] / l * line, y + h[1] / l * line, z + h[2] / l * line);
            this.c.push(INK.r, INK.g, INK.b); this.g.push(-1);
          } else {
            this.p.push(x, y, z);
            const k = o.grad ? smooth(o.grad[2], o.grad[3], [x, y, z][o.grad[1]]) : 0;
            this.c.push(lerp(col.r, col2.r, k), lerp(col.g, col2.g, k), lerp(col.b, col2.b, k)); this.g.push(glow);
          }
          this.n.push(N0.getX(i), N0.getY(i), N0.getZ(i));
          if (o.weights) {
            const w = o.weights(x, y, z);
            for (let j = 0; j < 4; j++) { this.si.push(w[j] ? w[j][0] : 0); this.sw.push(w[j] ? w[j][1] : 0); }
          } else { this.si.push(o.bone || 0, 0, 0, 0); this.sw.push(1, 0, 0, 0); }
        }
      };
      const key = (x, y, z) => Math.round(x * 2000) + '_' + Math.round(y * 2000) + '_' + Math.round(z * 2000);
      push(null, false);
      for (let i = 0; i < tri; i++) this.i.push(base + (ix ? ix[i] : i));
      if (line > 0) {
        const sum = new Map();
        for (let i = 0; i < cnt; i++) {
          const k = key(P0.getX(i), P0.getY(i), P0.getZ(i)), s = sum.get(k) || [0, 0, 0];
          s[0] += N0.getX(i); s[1] += N0.getY(i); s[2] += N0.getZ(i); sum.set(k, s);
        }
        push(sum, true);
        const b2 = base + cnt;
        for (let i = 0; i < tri; i += 3) {
          const a = ix ? ix[i] : i, b = ix ? ix[i + 1] : i + 1, c = ix ? ix[i + 2] : i + 2;
          this.i.push(b2 + a, b2 + c, b2 + b);
        }
      }
      return this;
    }
    arrays() { return { p: new Float32Array(this.p), n: new Float32Array(this.n), c: new Float32Array(this.c), g: new Float32Array(this.g), i: new Uint32Array(this.i) }; }
    geometry(skinned = false) {
      const g = new T.BufferGeometry(), f = (a, s) => new T.Float32BufferAttribute(a, s);
      g.setAttribute('position', f(this.p, 3)); g.setAttribute('normal', f(this.n, 3)); g.setAttribute('color', f(this.c, 3)); g.setAttribute('aGlow', f(this.g, 1));
      if (skinned) { g.setAttribute('skinIndex', new T.Uint16BufferAttribute(this.si, 4)); g.setAttribute('skinWeight', f(this.sw, 4)); }
      g.setIndex(this.i);
      return g;
    }
  }
  K.Acc = Acc;

  // ------------------------------------------------------------------ rig: a whole character in one skinned mesh
  class Rig {
    constructor(line) { this.acc = new Acc(line); this.names = []; this.par = []; this.off = []; this.wpos = []; this.idx = {}; }
    bone(name, parent, x, y, z) {
      const p = parent == null ? -1 : this.idx[parent], w = p < 0 ? [0, 0, 0] : this.wpos[p];
      this.idx[name] = this.names.length; this.names.push(name); this.par.push(p); this.off.push([x, y, z]);
      this.wpos.push([w[0] + x, w[1] + y, w[2] + z]);
      return this;
    }
    // Geometry given in the bone's own rest space.
    add(bone, geo, color, o = {}) {
      const i = this.idx[bone]; if (i == null) throw new Error('no bone ' + bone);
      const w = this.wpos[i]; geo.translate(w[0], w[1], w[2]);
      this.acc.add(geo, color, { ...o, bone: i });
      return this;
    }
    // Geometry in root space, bound by a weight function that uses bone names.
    soft(geo, color, fn, o = {}) {
      this.acc.add(geo, color, { ...o, weights: (x, y, z) => fn(x, y, z).map((q) => [this.idx[q[0]], q[1]]) });
      return this;
    }
    build(radius = 2.5, cy = 0.9) {
      this.geo = this.acc.geometry(true); this.acc = null;
      this.sphere = new T.Sphere(new T.Vector3(0, cy, 0), radius);
      return this;
    }
    spawn(matOpts) {
      const bones = this.names.map((n, i) => { const b = new T.Bone(); b.name = n; b.position.fromArray(this.off[i]); return b; });
      const mat = K.inkMat(matOpts), mesh = new T.SkinnedMesh(this.geo, mat), root = new T.Group();
      bones.forEach((b, i) => (this.par[i] < 0 ? mesh : bones[this.par[i]]).add(b));
      mesh.updateMatrixWorld(true);
      mesh.bind(new T.Skeleton(bones), new T.Matrix4());
      mesh.boundingSphere = this.sphere.clone(); mesh.castShadow = true; mesh.receiveShadow = true;
      root.add(mesh);
      const b = {}; bones.forEach((q, i) => { b[q.name] = q; q.rest = this.off[i]; });
      return { root, mesh, mat, b, u: mat.userData.u, dispose() { mesh.skeleton.dispose(); mat.dispose(); } };
    }
  }
  K.Rig = Rig;

  // Rotation smoothing buffer: poses write targets, commit() eases the bones toward them.
  K.Poser = class {
    constructor(b) { this.b = b; this.t = {}; for (const k in b) this.t[k] = [0, 0, 0, 0, 0, 0]; }
    zero() { for (const k in this.t) this.t[k].fill(0); }
    r(k, x, y, z, w = 1) { const t = this.t[k]; if (t) { t[0] += x * w; t[1] += y * w; t[2] += z * w; } }
    p(k, x, y, z, w = 1) { const t = this.t[k]; if (t) { t[3] += x * w; t[4] += y * w; t[5] += z * w; } }
    commit(rate, dt) {
      const k = dt > 0 ? 1 - Math.exp(-rate * dt) : 1;
      for (const n in this.t) {
        const b = this.b[n], t = this.t[n];
        b.rotation.set(lerp(b.rotation.x, t[0], k), lerp(b.rotation.y, t[1], k), lerp(b.rotation.z, t[2], k));
        b.position.set(lerp(b.position.x, b.rest[0] + t[3], k), lerp(b.position.y, b.rest[1] + t[4], k), lerp(b.position.z, b.rest[2] + t[5], k));
      }
    }
  };

  // Two-bone limb: places flat (unparented) upper and lower bones, whose geometry runs down -Y, from hip to foot.
  const a3 = new T.Vector3(), b3 = new T.Vector3(), c3 = new T.Vector3(), DOWN = new T.Vector3(0, -1, 0);
  K.ik = function (upper, lower, hip, foot, l1, l2, pole) {
    a3.subVectors(foot, hip); let d = a3.length(); d = clamp(d, Math.abs(l1 - l2) + 0.01, l1 + l2 - 0.005); a3.normalize();
    const x = (l1 * l1 - l2 * l2 + d * d) / (2 * d), h = Math.sqrt(Math.max(l1 * l1 - x * x, 0));
    b3.copy(pole).addScaledVector(a3, -pole.dot(a3)).normalize();
    c3.copy(hip).addScaledVector(a3, x).addScaledVector(b3, h);
    upper.position.copy(hip); lower.position.copy(c3);
    upper.quaternion.setFromUnitVectors(DOWN, a3.subVectors(c3, hip).normalize());
    lower.quaternion.setFromUnitVectors(DOWN, a3.subVectors(foot, c3).normalize());
  };

  // Soft additive billboard.
  K.halo = function (color, size, opacity = 0.6) {
    const s = new T.Sprite(new T.SpriteMaterial({ map: K.textures().halo, color, transparent: true, opacity, blending: T.AdditiveBlending, depthWrite: false, fog: true }));
    s.scale.setScalar(size); s.renderOrder = 5;
    return s;
  };
})();
