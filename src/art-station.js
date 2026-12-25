// Undertow Station: walls swept along the smoothed tile outline, floors, brine pools, weed, props, plus pump and bell.
(function () {
  'use strict';
  const FS = globalThis.FS, T = globalThis.THREE, K = FS.artkit, C = K.C;
  const { X, sph, box, cyl, tor, cone, lathe, tube, ext, clamp, lerp, damp, smooth, rng, TAU } = K;
  const HP = Math.PI / 2, U = 2, WALL = 3.4, CH = 12, cache = {};
  const once = (k, f) => (cache[k] ||= f());
  const V = (x, y, z) => new T.Vector3(x, y, z);

  // ================================================================== painted textures
  function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; }
  function toTex(c, srgb = true, repeat = true) {
    const t = new T.CanvasTexture(c); if (srgb) t.colorSpace = T.SRGBColorSpace;
    if (repeat) t.wrapS = t.wrapT = T.RepeatWrapping; t.anisotropy = 8; return t;
  }
  const INK = '#071a1b';
  // A slightly wobbly hand-inked line.
  function inkLine(g, r, x0, y0, x1, y1, w = 4, col = INK) {
    const n = Math.max(2, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 60)); g.strokeStyle = col; g.lineCap = 'round';
    let px = x0, py = y0;
    for (let i = 1; i <= n; i++) { const k = i / n, x = lerp(x0, x1, k) + (i < n ? (r() - 0.5) * 3 : 0), y = lerp(y0, y1, k) + (i < n ? (r() - 0.5) * 3 : 0); g.lineWidth = w * (0.7 + r() * 0.6); g.beginPath(); g.moveTo(px, py); g.lineTo(x, y); g.stroke(); px = x; py = y; }
  }
  function dot(g, x, y, r) { g.fillStyle = INK; g.beginPath(); g.arc(x, y + 1, r + 1.6, 0, TAU); g.fill(); g.fillStyle = '#c9d2c4'; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); g.fillStyle = '#fff'; g.beginPath(); g.arc(x - r * 0.3, y - r * 0.3, r * 0.35, 0, TAU); g.fill(); }
  function plate(g, r, x, y, w, h, tone, rivet = 26) {
    g.fillStyle = tone; g.fillRect(x, y, w, h);
    const gr = g.createLinearGradient(0, y, 0, y + h); gr.addColorStop(0, 'rgba(255,255,240,.16)'); gr.addColorStop(0.25, 'rgba(255,255,240,0)'); gr.addColorStop(1, 'rgba(0,20,24,.3)'); g.fillStyle = gr; g.fillRect(x, y, w, h);
    for (let i = 0; i < 14; i++) { g.fillStyle = r() < 0.5 ? 'rgba(255,255,240,.05)' : 'rgba(0,20,24,.07)'; g.fillRect(x + r() * w * 0.9, y + r() * h, w * (0.1 + r() * 0.4), 2 + r() * 8); }
    inkLine(g, r, x, y, x + w, y, 5); inkLine(g, r, x, y + h, x + w, y + h, 5); inkLine(g, r, x, y, x, y + h, 5); inkLine(g, r, x + w, y, x + w, y + h, 5);
    g.strokeStyle = 'rgba(255,255,235,.3)'; g.lineWidth = 2.5; g.beginPath(); g.moveTo(x + 6, y + h - 8); g.lineTo(x + 6, y + 6); g.lineTo(x + w - 8, y + 6); g.stroke();
    if (rivet) for (let a = rivet * 0.8; a < w - 8; a += rivet * 1.6) for (const yy of [y + 14, y + h - 14]) dot(g, x + a, yy, 4.2);
    if (rivet) for (let a = rivet * 1.8; a < h - 20; a += rivet * 1.6) for (const xx of [x + 14, x + w - 14]) dot(g, xx, y + a, 4.2);
  }
  function rust(g, r, x, y, len, w = 7) {
    for (let i = 0; i < 4; i++) { const gr = g.createLinearGradient(0, y, 0, y + len); gr.addColorStop(0, 'rgba(150,66,30,.6)'); gr.addColorStop(1, 'rgba(120,60,30,0)'); g.fillStyle = gr; g.fillRect(x + (r() - 0.5) * w * 2, y, 2 + r() * w, len * (0.5 + r() * 0.5)); }
  }
  // Two rows of four 4-unit bays: rooms above, corridors below.
  function wallTex() {
    const S = 512, H = 336, [c, g] = canvas(S * 4, H * 2), r = rng(5);
    g.fillStyle = '#9aa79f'; g.fillRect(0, 0, S * 4, H * 2);
    const at = (i, j, f) => { g.save(); g.beginPath(); g.rect(i * S, j * H, S, H); g.clip(); g.translate(i * S, j * H); f(); g.restore(); };
    at(0, 0, () => { plate(g, r, 0, 0, 300, H, '#a5b1a8'); plate(g, r, 300, 0, 212, 150, '#93a199'); plate(g, r, 300, 150, 212, 186, '#9da89c'); rust(g, r, 90, 20, 170); rust(g, r, 420, 160, 110); });
    at(1, 0, () => { // glazed tile, some lost
      g.fillStyle = '#5f6d69'; g.fillRect(0, 0, S, H);
      for (let y = 0; y < 7; y++) for (let x = 0; x < 12; x++) {
        const ox = (y % 2) * -23;
        if (r() < 0.1) { g.fillStyle = '#4a5754'; g.fillRect(x * 47 + ox, y * 48, 45, 46); continue; }
        g.fillStyle = ['#c4cdbd', '#b7c3b6', '#bccabf', '#a9b7ab'][Math.floor(r() * 4)]; g.fillRect(x * 47 + ox + 2, y * 48 + 2, 43, 44);
        g.fillStyle = 'rgba(255,255,255,.35)'; g.fillRect(x * 47 + ox + 6, y * 48 + 6, 22, 5); g.strokeStyle = INK; g.globalAlpha = 0.55; g.lineWidth = 3; g.strokeRect(x * 47 + ox + 1, y * 48 + 1, 45, 46); g.globalAlpha = 1;
        if (r() < 0.07) inkLine(g, r, x * 47 + ox + 5, y * 48 + 8, x * 47 + ox + 38, y * 48 + 40, 2);
      }
    });
    at(2, 0, () => { plate(g, r, 0, 0, S, H, '#98a69e', 0); g.lineWidth = 9; for (const [rr, f] of [[128, '#adb8ac'], [96, '#8b9a93']]) { g.fillStyle = f; g.strokeStyle = INK; g.beginPath(); g.arc(256, 172, rr, 0, TAU); g.fill(); g.stroke(); g.lineWidth = 5; } for (let i = 0; i < 12; i++) dot(g, 256 + Math.cos(i * TAU / 12) * 112, 172 + Math.sin(i * TAU / 12) * 112, 6); inkLine(g, r, 190, 172, 322, 172, 5); inkLine(g, r, 256, 106, 256, 238, 5); rust(g, r, 250, 280, 60, 26); for (const x of [30, 482]) for (let y = 24; y < H; y += 40) dot(g, x, y, 4.5); });
    at(3, 0, () => { for (let i = 0; i < 4; i++) plate(g, r, 0, i * 84, S, 84, ['#a1ada3', '#949f97', '#a9b3a6', '#909d96'][i], i % 2 ? 0 : 30); plate(g, r, 170, 60, 150, 120, '#b0a58d', 22); rust(g, r, 200, 180, 130, 12); rust(g, r, 60, 90, 120); });
    for (let i = 0; i < 4; i++) at(i, 1, () => { // corridors: close vertical ribs, a painted guide stripe
      for (let x = 0; x < S; x += 32) { const gr = g.createLinearGradient(x, 0, x + 32, 0); gr.addColorStop(0, '#6d7c77'); gr.addColorStop(0.35, '#aab5aa'); gr.addColorStop(0.7, '#8f9d95'); gr.addColorStop(1, '#5a6966'); g.fillStyle = gr; g.fillRect(x, 0, 32, H); inkLine(g, r, x, 0, x, H, 2.6); }
      if (i % 2) { g.fillStyle = '#ff7a55'; g.globalAlpha = 0.85; g.fillRect(0, 206, S, 26); g.globalAlpha = 1; inkLine(g, r, 0, 205, S, 205, 4); inkLine(g, r, 0, 233, S, 233, 4); for (let k = 0; k < 16; k++) { g.fillStyle = '#8f9d95'; g.fillRect(r() * S, 204 + r() * 22, 5 + r() * 26, 3 + r() * 6); } }
      if (i === 2) plate(g, r, 120, 50, 260, 150, '#a7b0a2', 28); rust(g, r, 60 + i * 110, 10, 190, 12);
    });
    // grime towards the floor and under the cornice
    for (let j = 0; j < 2; j++) { const gr = g.createLinearGradient(0, j * H, 0, j * H + H); gr.addColorStop(0, 'rgba(3,22,26,.55)'); gr.addColorStop(0.16, 'rgba(3,22,26,0)'); gr.addColorStop(0.62, 'rgba(3,22,26,0)'); gr.addColorStop(1, 'rgba(3,22,26,.75)'); g.fillStyle = gr; g.fillRect(0, j * H, S * 4, H); g.save(); g.beginPath(); g.rect(0, j * H, S * 4, H); g.clip(); for (let i = 0; i < 50; i++) { g.fillStyle = 'rgba(3,26,28,.28)'; g.beginPath(); g.ellipse(r() * S * 4, (j + 1) * H, 8 + r() * 46, 20 + r() * 120, 0, 0, TAU); g.fill(); } g.restore(); }
    const t = toTex(c); t.wrapT = T.ClampToEdgeWrapping; return t;
  }
  function floorTex() {
    const S = 256, [c, g] = canvas(S * 4, S * 4), [b, h] = canvas(S * 4, S * 4), r = rng(9);
    h.fillStyle = '#6a6a6a'; h.fillRect(0, 0, S * 4, S * 4);
    for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) {
      const x = i * S, y = j * S, kind = [0, 1, 0, 2, 1, 0, 3, 0, 0, 2, 0, 1, 3, 0, 1, 0][j * 4 + i], tone = 118 + Math.floor(r() * 34);
      g.save(); g.beginPath(); g.rect(x, y, S, S); g.clip();
      g.fillStyle = `rgb(${tone - 8},${tone + 8},${tone})`; g.fillRect(x, y, S, S);
      for (let k = 0; k < 40; k++) { g.fillStyle = r() < 0.5 ? 'rgba(235,245,225,.06)' : 'rgba(0,24,28,.1)'; g.beginPath(); g.ellipse(x + r() * S, y + r() * S, 10 + r() * 50, 4 + r() * 22, r() * 3, 0, TAU); g.fill(); }
      if (kind === 1) for (let a = 0; a < 8; a++) for (let q = 0; q < 8; q++) { const ro = (a + q) % 2 ? 0.8 : -0.8; g.save(); g.translate(x + a * 30 + 23, y + q * 30 + 23); g.rotate(ro); g.fillStyle = 'rgba(4,28,30,.5)'; g.fillRect(-10, -3, 20, 8); g.fillStyle = 'rgba(225,235,215,.4)'; g.fillRect(-10, -4, 20, 4); g.restore(); h.save(); h.translate(x + a * 30 + 23, y + q * 30 + 23); h.rotate(ro); h.fillStyle = '#c0c0c0'; h.fillRect(-10, -4, 20, 8); h.restore(); }
      if (kind === 2) { g.fillStyle = '#0a2224'; g.fillRect(x + 26, y + 26, S - 52, S - 52); h.fillStyle = '#101010'; h.fillRect(x + 26, y + 26, S - 52, S - 52); for (let a = 0; a < 9; a++) { g.fillStyle = '#7d8f88'; g.fillRect(x + 30 + a * 22.5, y + 26, 12, S - 52); g.fillStyle = 'rgba(240,250,230,.4)'; g.fillRect(x + 30 + a * 22.5, y + 26, 3, S - 52); h.fillStyle = '#8a8a8a'; h.fillRect(x + 30 + a * 22.5, y + 26, 12, S - 52); } g.strokeStyle = INK; g.lineWidth = 6; g.strokeRect(x + 26, y + 26, S - 52, S - 52); }
      if (kind === 3) { plate(g, r, x + 34, y + 50, 170, 140, '#8d8570', 26); rust(g, r, x + 100, y + 180, 70, 20); inkLine(g, r, x + 10, y + 220, x + 60, y + 250, 3); }
      inkLine(g, r, x, y, x + S, y, 8); inkLine(g, r, x, y, x, y + S, 8); g.strokeStyle = 'rgba(235,245,225,.2)'; g.lineWidth = 3; g.beginPath(); g.moveTo(x + 7, y + S - 6); g.lineTo(x + 7, y + 7); g.lineTo(x + S - 6, y + 7); g.stroke();
      for (const [a, q] of [[18, 18], [S - 18, 18], [18, S - 18], [S - 18, S - 18]]) dot(g, x + a, y + q, 5);
      g.restore(); h.fillStyle = '#1c1c1c'; h.fillRect(x - 3, y, 6, S); h.fillRect(x, y - 3, S, 6);
    }
    // wetness: glossy blots stored as a roughness map
    const n = 256, rl = rng(21), l1 = K.lattice(5, rl), l2 = K.lattice(16, rl), wet = new Uint8Array(n * n * 4);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const v = K.vnoise(l1, 5, x / n * 5, y / n * 5) * 0.72 + K.vnoise(l2, 16, x / n * 16, y / n * 16) * 0.28, w = smooth(0.5, 0.6, v), i = (y * n + x) * 4; wet[i] = 255; wet[i + 1] = lerp(168, 34, w); wet[i + 2] = 0; wet[i + 3] = 255; }
    const rt = new T.DataTexture(wet, n, n); rt.wrapS = rt.wrapT = T.RepeatWrapping; rt.magFilter = rt.minFilter = T.LinearFilter; rt.needsUpdate = true;
    return { map: toTex(c), bump: toTex(b, false), rough: rt };
  }
  function rippleTex() {
    const n = 128, r = rng(3), a = K.lattice(8, r), b = K.lattice(16, r), d = new Uint8Array(n * n * 4), f = (x, y) => K.vnoise(a, 8, x / n * 8, y / n * 8) * 0.7 + K.vnoise(b, 16, x / n * 16, y / n * 16) * 0.3;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const dx = (f(x + 1, y) - f(x - 1, y)) * 5, dy = (f(x, y + 1) - f(x, y - 1)) * 5, l = Math.hypot(dx, dy, 1), i = (y * n + x) * 4; d[i] = (-dx / l * 0.5 + 0.5) * 255; d[i + 1] = (-dy / l * 0.5 + 0.5) * 255; d[i + 2] = (1 / l * 0.5 + 0.5) * 255; d[i + 3] = 255; }
    const t = new T.DataTexture(d, n, n); t.wrapS = t.wrapT = T.RepeatWrapping; t.magFilter = T.LinearFilter; t.minFilter = T.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t;
  }
  // Signs and floor paint: 4 x 8 cells of 256 x 128.
  const SIGNS = ['VALVES BITE', 'COUNT YOUR|FINGERS', 'NO RUNNING|(LOUDLY)', 'DAYS SINCE|LAST LEAK: 0', 'BUBBLES|ARE NORMAL', 'WIPE YOUR|FLIPPERS', 'TEA ROOM|(FLOODED)', 'DRY STORE|(WET)', 'KEEP IT|CRANKING', 'PUMP HALL', 'LOCKERS', 'BOILERS', 'IF IT GLOWS|LEAVE IT', 'SPARE LEGS|SEE FOREMAN', 'UNDERTOW|STATION', 'QUIET PLEASE|IT LISTENS'];
  function signTex() {
    const [c, g] = canvas(1024, 1024), r = rng(31), font = '"Arial Narrow", "Bahnschrift", Impact, sans-serif';
    SIGNS.forEach((s, i) => {
      const x = (i % 4) * 256, y = Math.floor(i / 4) * 128, st = i === 4 || i === 5 ? 2 : i % 3, bg = [C.bone, '#c94a30', '#1f6a70'][st], fg = [INK, C.bone, C.bone][st];
      g.save(); g.beginPath(); g.rect(x, y, 256, 128); g.clip(); g.fillStyle = bg; g.fillRect(x, y, 256, 128); g.strokeStyle = fg; g.lineWidth = 6; g.strokeRect(x + 11, y + 11, 234, 106); g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle';
      const arrow = /[<>]/.exec(s), ls = s.replace(/ ?[<>]/, '').split('|');
      if (arrow) { const k = arrow[0] === '<' ? -1 : 1, cx = x + 128 + k * 62; g.font = `900 70px ${font}`; g.fillText(ls[0], x + 128 - k * 38, y + 68, 130); g.lineWidth = 15; g.lineCap = 'square'; g.beginPath(); g.moveTo(cx - k * 22, y + 64); g.lineTo(cx + k * 18, y + 64); g.moveTo(cx, y + 42); g.lineTo(cx + k * 22, y + 64); g.lineTo(cx, y + 86); g.stroke(); }
      else ls.forEach((t, k) => { const z = ls.length > 1 ? 40 : 60; g.font = `900 ${z}px ${font}`; g.fillText(t, x + 128, y + 66 + (k - (ls.length - 1) / 2) * 44, 206); });
      for (let k = 0; k < 9; k++) { const e = r() * 4 | 0, a = e < 2 ? r() * 256 : e === 2 ? 0 : 256, q = e < 2 ? e * 128 : r() * 128; g.fillStyle = r() < 0.5 ? '#6b3a22' : '#23302f'; g.beginPath(); g.ellipse(x + a, y + q, 5 + r() * 15, 4 + r() * 9, r() * 3, 0, TAU); g.fill(); }
      for (const [a, q] of [[20, 20], [236, 20], [20, 108], [236, 108]]) dot(g, x + a, y + q, 4); g.restore();
    });
    // floor paint, lower half, on transparent: big numerals and chevrons
    g.clearRect(0, 512, 1024, 512);
    for (let i = 0; i < 12; i++) { const x = (i % 6) * 170, y = 512 + Math.floor(i / 6) * 180; g.fillStyle = '#cdbf9c'; g.font = `900 190px ${font}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(i + 1), x + 85, y + 96, 150); }
    g.fillStyle = '#e0583c'; for (let k = 0; k < 4; k++) { g.beginPath(); g.moveTo(20 + k * 60, 890); g.lineTo(60 + k * 60, 945); g.lineTo(20 + k * 60, 1000); g.lineTo(48 + k * 60, 1000); g.lineTo(88 + k * 60, 945); g.lineTo(48 + k * 60, 890); g.fill(); }
    g.globalCompositeOperation = 'destination-out'; for (let k = 0; k < 700; k++) { g.beginPath(); g.ellipse(r() * 1024, 524 + r() * 500, 1 + r() * 9, 1 + r() * 4, r() * 3, 0, TAU); g.fill(); } g.globalCompositeOperation = 'source-over';
    return toTex(c, true, false);
  }

  let MAT = null;
  function mats() {
    if (MAT) return MAT;
    const f = floorTex(), ramp = K.textures().ramp;
    MAT = {
      ink: K.inkMat({ paint: 0.7, scale: 0.35, rim: 0.12 }),
      wall: K.patch(new T.MeshToonMaterial({ map: wallTex(), vertexColors: true, gradientMap: ramp }), { noGlowAttr: true, key: 'wall', paint: 0.45, scale: 0.22, rim: 0.05 }),
      floor: K.patch(new T.MeshStandardMaterial({ map: f.map, bumpMap: f.bump, bumpScale: 1.6, roughnessMap: f.rough, vertexColors: true, metalness: 0 }), {
        noGlowAttr: true, key: 'floor', paint: 0.5, scale: 0.16, rim: 0,
        // cheap wet sheen: puddles mirror the glow registry back at the camera
        emissive: `{ float wet = smoothstep(.5, .16, roughnessFactor); vec3 vd = normalize(cameraPosition - vWld); vec3 rn = normalize(wn + vec3(sin(vWld.x*3.1+uTime*.9), 0., cos(vWld.z*2.7+uTime*.7))*.035);
          vec3 rf = reflect(-vd, rn); for (int i = 0; i < ${K.U.uGP.value.length}; i++) { vec3 d = uGP[i].xyz - vWld; float l = length(d); float a = clamp(1. - l/(uGP[i].w*1.7), 0., 1.); totalEmissiveRadiance += uGC[i]*a*pow(max(dot(rf, d/l), 0.), 26.)*wet*.6; }
          diffuseColor.rgb *= 1. - .35*wet; totalEmissiveRadiance += vec3(.03,.11,.12)*wet*pow(1.-max(dot(vd,wn),0.),3.); }`,
      }),
      sign: K.patch(new T.MeshToonMaterial({ map: once('sign', signTex), vertexColors: true, gradientMap: ramp, alphaTest: 0.5 }), { noGlowAttr: true, key: 'wall', paint: 0.35, scale: 0.8, rim: 0 }),
      pool: K.patch(new T.MeshStandardMaterial({ color: '#0c5c5c', roughness: 0.16, metalness: 0, normalMap: once('ripple', rippleTex), normalScale: new T.Vector2(0.5, 0.5), transparent: true, opacity: 0.8, depthWrite: false }), {
        noGlowAttr: true, key: 'pool', paint: 0.3, scale: 0.3, rim: 0,
        emissive: `{ vec2 q = vWld.xz*.23; float a1 = texture2D(uPaint, q + vec2(uTime*.021, uTime*.016)).g, a2 = texture2D(uPaint, q*1.31 - vec2(uTime*.017, uTime*.024)).g; float fr = pow(1.-max(dot(normalize(cameraPosition - vWld), vec3(0.,1.,0.)),0.), 2.5);
          totalEmissiveRadiance += vec3(.12,.62,.58)*(.07 + .55*min(a1,a2)*uCaustic + .2*fr); }`,
      }),
      weed: K.inkMat({
        side: T.DoubleSide, key: 'weed', paint: 0.3, rim: 0.2, rimC: '#79a35a',
        vertex: `{ vec2 ip = vec2(0.);
          #ifdef USE_INSTANCING
            ip = vec2(instanceMatrix[3].x, instanceMatrix[3].z);
          #endif
          float h = position.y, b = h*h*.16; vec2 off = vec2(sin(uTime*1.1 + ip.x*.55 + ip.y*.3 + h*1.4), cos(uTime*.83 + ip.y*.6 + h*1.2))*b + vec2(b*.7, 0.);
          vec2 aw = ip - uFocus.xz; float fl = length(aw); off += aw/max(fl,.2)*smoothstep(1.35,.2,fl)*h*.55;
          transformed.x += off.x; transformed.z += off.y; transformed.y -= dot(off,off)*.25; }`,
      }),
    };
    return MAT;
  }

  // ================================================================== outline tracing
  // Boundary loops of a cell mask with rounded corners. Each run is a straight side; samples carry position and inward normal.
  function trace(open, w, h, rIn, rOut) {
    const edges = new Map(), list = [];
    const put = (x0, y0, x1, y1, cx, cy) => { const e = { x0, y0, x1, y1, cx, cy, used: false }; const k = x0 + y0 * 1000; if (!edges.has(k)) edges.set(k, []); edges.get(k).push(e); list.push(e); };
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      if (!open(x, y)) continue;
      if (!open(x, y - 1)) put(x, y, x + 1, y, x, y); if (!open(x + 1, y)) put(x + 1, y, x + 1, y + 1, x, y);
      if (!open(x, y + 1)) put(x + 1, y + 1, x, y + 1, x, y); if (!open(x - 1, y)) put(x, y + 1, x, y, x, y);
    }
    const loops = [];
    for (const e0 of list) {
      if (e0.used) continue;
      const verts = []; let e = e0;
      while (!e.used) { const cur = e; cur.used = true; verts.push(cur); const c = edges.get(cur.x1 + cur.y1 * 1000).filter((q) => !q.used); if (!c.length) break; e = c.find((q) => q.cx === cur.cx && q.cy === cur.cy) || c[0]; }
      // merge collinear edges into runs, starting at a corner
      const dir = (q) => [q.x1 - q.x0, q.y1 - q.y0], same = (a, b) => dir(a)[0] === dir(b)[0] && dir(a)[1] === dir(b)[1];
      let s = 0; while (s < verts.length && same(verts[s], verts[(s + verts.length - 1) % verts.length])) s++;
      const runs = [];
      for (let i = 0; i < verts.length; i++) { const q = verts[(s + i) % verts.length], l = runs[runs.length - 1]; if (l && same(l.e[0], q)) l.e.push(q); else runs.push({ e: [q] }); }
      for (const q of runs) { const a = q.e[0], b = q.e[q.e.length - 1]; q.d = dir(a); q.n = [-q.d[1], q.d[0]]; q.a = [a.x0 * U, a.y0 * U]; q.b = [b.x1 * U, b.y1 * U]; }
      runs.forEach((q, i) => { const nx = runs[(i + 1) % runs.length]; q.turn = q.d[0] * nx.d[1] - q.d[1] * nx.d[0]; });
      runs.forEach((q, i) => { const pv = runs[(i + runs.length - 1) % runs.length]; const r0 = pv.turn > 0 ? rIn : rOut, r1 = q.turn > 0 ? rIn : rOut; q.p0 = [q.a[0] + q.d[0] * r0, q.a[1] + q.d[1] * r0]; q.p1 = [q.b[0] - q.d[0] * r1, q.b[1] - q.d[1] * r1]; q.r1 = r1; q.len = Math.hypot(q.p1[0] - q.p0[0], q.p1[1] - q.p0[1]); });
      loops.push(runs);
    }
    return loops;
  }
  const arc = (q, n) => { // corner after run q
    const k = q.turn > 0 ? 1 : -1, r = q.r1, cx = q.p1[0] + q.n[0] * r * k, cz = q.p1[1] + q.n[1] * r * k, out = [];
    for (let i = 0; i <= n; i++) { const a = (i / n) * HP * k, c = Math.cos(a), s = Math.sin(a), nx = q.n[0] * c - q.n[1] * s, nz = q.n[0] * s + q.n[1] * c; out.push({ x: cx - nx * r * k, z: cz - nz * r * k, nx, nz }); }
    return out;
  };
  const outline = (runs, n = 5) => runs.flatMap((q) => [{ x: q.p0[0], z: q.p0[1], nx: q.n[0], nz: q.n[1] }, ...arc(q, n)]);

  // ================================================================== prop library
  // Local frame: x along the wall, y up, z out of the wall (kept under 0.4 deep). Each is baked once and stamped.
  const P = {};
  const iron = '#4d6265', dkIron = '#2a3b3e', bone = '#d9cba8', brass = '#c48b35', coral = '#d9502f', teal = '#2b7a7c', wood = '#8a6238';
  const baked = {};
  const bake = (k) => (baked[k] ||= (() => { const A = new K.Acc(0.02); P[k](A); return A.arrays(); })());
  const wheel = (A, x, y, z, r, c) => { A.add(X(tor(r, r * 0.15, 24, 8), [x, y, z]), c); for (let i = 0; i < 5; i++) A.add(X(box(r * 0.14, r, r * 0.14, 0.01), [x + Math.sin(i * TAU / 5) * r * 0.5, y + Math.cos(i * TAU / 5) * r * 0.5, z], [0, 0, -i * TAU / 5]), c, { line: 0.012 }); A.add(X(cyl(r * 0.2, r * 0.24, 0.1, 10), [x, y, z], [HP, 0, 0]), brass); };
  const dial = (A, x, y, z, r, a, c = '#efe3c8') => { A.add(X(cyl(r * 1.18, r * 1.28, 0.1, 22), [x, y, z], [HP, 0, 0]), brass); A.add(X(cyl(r, r, 0.02, 22), [x, y, z + 0.055], [HP, 0, 0]), c, { line: 0, glow: 0.1 }); A.add(X(tor(r * 0.76, r * 0.07, 14, 4, 1.5), [x, y, z + 0.066], [0, 0, 0.1]), '#d9502f', { line: 0 }); A.add(X(box(r * 0.1, r * 0.86, 0.012, 0.004), [x + Math.sin(-a) * r * 0.32, y + Math.cos(a) * r * 0.32, z + 0.075], [0, 0, a]), '#0a1c1d', { line: 0 }); };
  const flange = (A, x, y, z, r, rot = [0, 0, 0]) => A.add(X(cyl(r, r, 0.07, 12), [x, y, z], rot), bone, { line: 0.012 });
  P.gauges = (A) => {
    A.add(X(box(1.7, 0.9, 0.09, 0.04), [0, 1.62, 0.05]), teal); dial(A, -0.48, 1.7, 0.13, 0.24, 0.7); dial(A, 0.12, 1.76, 0.13, 0.17, -0.9); dial(A, 0.58, 1.66, 0.13, 0.13, 0.2);
    for (let i = 0; i < 4; i++) A.add(X(sph(0.042, 8, 6), [0.0 + i * 0.15, 1.36, 0.11]), i === 1 ? C.amber : i === 3 ? C.coral : '#35514f', { glow: i % 2 ? 1.1 : 0, line: 0.01 });
    for (const [x, c] of [[-0.48, iron], [0.12, bone], [0.58, iron]]) { A.add(X(cyl(0.05, 0.05, 1.2, 10), [x, 0.6, 0.12]), c); flange(A, x, 0.9, 0.12, 0.085); }
    A.add(tube([[-0.8, 1.9, 0.08, 0.035], [-1.0, 2.2, 0.1, 0.035], [-0.9, 2.62, 0.1, 0.035]], 7), dkIron);
  };
  P.valve = (A) => { A.add(tube([[-0.5, 0, 0.16, 0.13], [-0.5, 0.9, 0.16, 0.13], [-0.38, 1.3, 0.16, 0.13], [0.1, 1.42, 0.16, 0.13], [0.46, 1.62, 0.16, 0.13], [0.5, 2.7, 0.14, 0.13]], 12, 26), iron); for (const [x, y] of [[-0.5, 0.35], [-0.5, 0.8], [0.5, 1.95], [0.5, 2.5]]) flange(A, x, y, 0.16, 0.2); A.add(X(sph(0.2, 14, 10), [0.02, 1.4, 0.17], [0, 0, 0], [1.3, 1, 0.8]), brass); A.add(X(cyl(0.04, 0.04, 0.2, 8), [0.02, 1.4, 0.32], [HP, 0, 0]), brass); wheel(A, 0.02, 1.4, 0.37, 0.27, coral); };
  P.lockers = (A) => { for (let i = 0; i < 3; i++) { const x = (i - 1) * 0.6, aj = i === 2; A.add(X(box(0.58, 1.95, 0.3, 0.03), [x, 1.02, 0.14]), aj ? '#142425' : teal); const m = aj ? K.mat([x + 0.27, 1.02, 0.3], [0, 0.5, 0]).multiply(K.mat([-0.26, 0, 0.02])) : K.mat([x, 1.02, 0.31]); A.add(box(0.5, 1.8, 0.045, 0.02), i === 1 ? '#a8542f' : '#35898a', { m }); for (let k = 0; k < 4; k++) A.add(box(0.28, 0.026, 0.02, 0.008), dkIron, { m: m.clone().multiply(K.mat([0, 0.66 - k * 0.08, 0.025])), line: 0 }); A.add(box(0.04, 0.15, 0.05, 0.012), brass, { m: m.clone().multiply(K.mat([-0.18, 0, 0.035])), line: 0.01 }); } A.add(X(tube([[-0.2, 0, 0, 0.1], [0, 0.06, 0.03, 0.1], [0.24, 0, 0, 0.06]], 8), [-0.6, 2.08, 0.16]), '#7a4a35'); A.add(X(sph(0.15, 14, 10), [0.02, 2.1, 0.15]), bone); A.add(X(tor(0.085, 0.022, 14, 6), [0.02, 2.11, 0.28]), brass, { line: 0.01 }); };
  P.crates = (A) => { const cr = (x, y, s, a, c) => { const m = K.mat([x, y + s / 2, 0.15], [0, 0, a]), G = (g, q, o) => A.add(g, q, { m: m.clone().multiply(o || K.mat()), line: 0.016 }); G(box(s, s, 0.34, 0.02), c); for (const k of [-1, 1]) { G(box(s * 1.03, 0.1, 0.05, 0.012), wood, K.mat([0, k * (s / 2 - 0.05), 0.175])); G(box(0.1, s * 1.03, 0.05, 0.012), wood, K.mat([k * (s / 2 - 0.05), 0, 0.172])); } G(box(s * 1.15, 0.09, 0.04, 0.012), wood, K.mat([0, 0, 0.17], [0, 0, 0.72])); }; cr(-0.38, 0, 0.78, 0, '#6f4c2c'); cr(0.45, 0, 0.62, 0, '#5f4a33'); cr(-0.22, 0.79, 0.58, 0.08, '#7b5735'); A.add(X(cyl(0.11, 0.12, 0.26, 10), [0.4, 0.76, 0.16]), coral); A.add(X(cyl(0.04, 0.08, 0.1, 8), [0.4, 0.93, 0.16]), bone, { line: 0.01 }); };
  P.hose = (A) => { A.add(X(cyl(0.5, 0.5, 0.07, 24), [0, 1.65, 0.04], [HP, 0, 0]), coral); for (let i = 0; i < 4; i++) A.add(X(tor(0.2 + i * 0.08, 0.045, 26, 7), [0, 1.65, 0.14 + (i % 2) * 0.03]), '#b7a27a', { line: 0.012 }); wheel(A, 0, 1.65, 0.24, 0.14, brass); A.add(tube([[0.44, 1.6, 0.16, 0.045], [0.5, 1.1, 0.2, 0.045], [0.38, 0.6, 0.22, 0.045], [0.55, 0.12, 0.26, 0.045], [0.85, 0.06, 0.3, 0.045]], 7, 26), '#b7a27a'); A.add(X(cone(0.08, 0.26, 10), [0.96, 0.07, 0.31], [0, 0, HP]), brass); };
  P.porthole = (A) => { A.add(X(cyl(0.72, 0.76, 0.1, 30), [0, 1.75, 0.03], [HP, 0, 0]), iron); A.add(X(tor(0.6, 0.095, 34, 9), [0, 1.75, 0.1]), brass); A.add(X(cyl(0.56, 0.56, 0.02, 28), [0, 1.75, 0.09], [HP, 0, 0]), '#1b6e78', { line: 0, glow: 0.42, grad: ['#063038', 1, 2.1, 1.3] }); const fish = (x, y, s, k) => A.add(X(ext([[0.16, 0], [0.04, 0.07], [-0.08, 0.02], [-0.18, 0.08], [-0.15, 0], [-0.18, -0.08], [-0.08, -0.02], [0.04, -0.07]], 0.004, 0), [x, y, 0.105], [0, k < 0 ? Math.PI : 0, 0.1], s), '#04191d', { line: 0 }); fish(-0.12, 1.9, 1.1, 1); fish(0.2, 1.68, 0.7, 1); fish(-0.24, 1.55, 0.55, -1); for (let i = 0; i < 10; i++) A.add(X(sph(0.035, 7, 5), [Math.cos(i * TAU / 10) * 0.68, 1.75 + Math.sin(i * TAU / 10) * 0.68, 0.1]), bone, { line: 0.01 }); A.add(X(tor(0.44, 0.02, 10, 5, 0.8), [0, 1.75, 0.11], [0, 0, 1.9]), '#bfeef0', { line: 0, glow: 0.5 }); };
  P.fuse = (A) => { A.add(X(box(0.85, 1.05, 0.2, 0.04), [0, 1.65, 0.1]), '#5a6b52'); A.add(X(box(0.68, 0.42, 0.04, 0.02), [0, 1.87, 0.21]), dkIron); for (let i = 0; i < 4; i++) A.add(X(cyl(0.04, 0.04, 0.24, 8), [-0.24 + i * 0.16, 1.87, 0.25]), i === 2 ? C.amber : '#c9d6c8', { glow: i === 2 ? 1.3 : 0.05, line: 0.01 }); A.add(X(box(0.09, 0.36, 0.07, 0.02), [0.22, 1.45, 0.27], [-0.5, 0, 0]), coral); A.add(X(sph(0.055, 10, 8), [-0.22, 1.42, 0.22]), C.coral, { glow: 1.5, line: 0.01 }); for (const x of [-0.25, 0, 0.25]) A.add(tube([[x, 2.15, 0.1, 0.03], [x, 2.4, 0.1, 0.03], [x * 1.8, 2.7, 0.08, 0.03]], 6), dkIron, { line: 0.012 }); };
  P.shelf = (A) => { for (const y of [1.05, 1.75]) { A.add(X(box(1.7, 0.06, 0.32, 0.015), [0, y, 0.16]), wood); for (const x of [-0.7, 0.7]) A.add(X(box(0.05, 0.2, 0.24, 0.012), [x, y - 0.11, 0.12]), dkIron, { line: 0.01 }); } const jar = (x, y, r, h, c, k) => { A.add(X(lathe([[r * 0.95, 0], [r, 0.03], [r, h * 0.8], [r * 0.7, h]], 12), [x, y, 0.17]), c, { glow: k, line: 0.014, grad: ['#123b3c', 1, y + h * 0.4, y + h] }); A.add(X(cyl(r * 0.78, r * 0.78, 0.05, 12), [x, y + h, 0.17]), brass, { line: 0.01 }); }; jar(-0.62, 1.08, 0.12, 0.36, '#58cfd6', 0.55); jar(-0.3, 1.08, 0.09, 0.26, '#a98b4b', 0.05); jar(0.02, 1.08, 0.13, 0.3, '#c8de55', 0.4); jar(0.55, 1.08, 0.11, 0.42, '#4b7f7b', 0.05); jar(-0.5, 1.78, 0.1, 0.24, '#4b7f7b', 0.05); jar(0.25, 1.78, 0.12, 0.34, '#d8578a', 0.4); for (let i = 0; i < 4; i++) A.add(X(box(0.07, 0.3 - (i % 2) * 0.05, 0.22, 0.01), [-0.2 + i * 0.085, 1.93 - (i % 2) * 0.02, 0.16], [0, 0, i === 3 ? -0.25 : 0]), ['#8c4326', teal, bone, '#6d5a7a'][i], { line: 0.01 }); };
  P.boiler = (A) => { const s = [1, 1, 0.42]; A.add(X(lathe([[0, 2.6], [0.3, 2.55], [0.62, 2.3], [0.72, 1.95], [0.72, 0.35], [0.8, 0.3], [0.8, 0], [0, 0]], 30), [0, 0, 0.02], [0, 0, 0], s), '#8c4326', { grad: ['#4c2a20', 1, 1.2, 0.1] }); for (const y of [0.75, 1.9]) A.add(X(X(tor(0.73, 0.04, 30, 7), [0, 0, 0], [HP, 0, 0]), [0, y, 0.02], [0, 0, 0], [1, 1, 0.45]), brass); A.add(X(box(0.56, 0.5, 0.08, 0.05), [0, 1.12, 0.32]), dkIron); for (let i = 0; i < 4; i++) A.add(X(box(0.4, 0.045, 0.03, 0.01), [0, 0.98 + i * 0.09, 0.37]), '#ff8a3c', { glow: 0.95, line: 0 }); dial(A, 0.0, 1.62, 0.32, 0.13, 0.5); A.add(tube([[0, 2.5, 0.05, 0.16], [0, 3.1, 0.06, 0.16], [0, 4.3, 0.0, 0.16]], 12, 12), iron); flange(A, 0, 3.0, 0.06, 0.23); A.add(X(cyl(0.26, 0.17, 0.2, 14), [0, 4.35, 0]), iron); };
  P.suits = (A) => { A.add(X(box(1.9, 0.09, 0.07, 0.02), [0, 2.3, 0.05]), wood); const suit = (x, c, d, k) => { A.add(X(cyl(0.02, 0.02, 0.18, 6), [x, 2.24, 0.14], [0.8, 0, 0]), brass, { line: 0.008 }); A.add(X(lathe([[0.06, 2.12], [0.24, 1.98], [0.22, 1.5], [0.2, 1.15], [0.24, 1.05]], 12), [x, 0, 0.15], [0, 0, 0], [1, 1, 0.5]), c, { grad: [d, 1, 1.9, 1.1] }); for (const q of [-1, 1]) { A.add(tube([[x + q * 0.2, 1.93, 0.15, 0.08], [x + q * 0.3, 1.5, 0.17, 0.075], [x + q * 0.27, 1.12, 0.19, 0.06]], 8), c); A.add(X(sph(0.075, 8, 6), [x + q * 0.27, 1.06, 0.19]), '#4a2b20'); A.add(tube([[x + q * 0.11, 1.16, 0.15, 0.1], [x + q * 0.12, 0.72, 0.17, 0.09], [x + q * 0.11, 0.36, 0.16, 0.08]], 8), c, { grad: [d, 1, 1.1, 0.4] }); A.add(X(box(0.13, 0.12, 0.24, 0.04), [x + q * 0.11, 0.3, 0.2], [0.35, 0, 0]), '#4a2b20'); } if (k) { A.add(X(sph(0.2, 16, 12), [x, 2.22, 0.18], [0.3, 0, 0.12]), bone); A.add(X(tor(0.12, 0.026, 16, 6), [x, 2.17, 0.36], [0.3, 0, 0]), brass, { line: 0.01 }); A.add(X(cyl(0.11, 0.11, 0.03, 14), [x, 2.17, 0.355], [HP + 0.3, 0, 0]), '#031214', { line: 0 }); } }; suit(-0.62, '#9c7a3a', '#5a4422', 1); suit(0.02, '#4c7a78', '#26403f', 0); suit(0.66, '#a3563c', '#5c2d20', 1); };
  P.vent = (A) => { A.add(X(box(1.15, 1.15, 0.1, 0.05), [0, 1.8, 0.04]), iron); A.add(X(cyl(0.46, 0.46, 0.02, 26), [0, 1.8, 0.1], [HP, 0, 0]), '#041416', { line: 0 }); A.add(X(tor(0.48, 0.06, 28, 7), [0, 1.8, 0.1]), bone); for (let i = 0; i < 5; i++) A.add(X(box(0.18, 0.4, 0.025, 0.012), [Math.sin(i * TAU / 5) * 0.23, 1.8 + Math.cos(i * TAU / 5) * 0.23, 0.13], [0, 0.45, -i * TAU / 5]), '#6d7f7b', { line: 0.01 }); A.add(X(sph(0.09, 10, 8), [0, 1.8, 0.15]), brass); for (const q of [-0.2, 0.2]) A.add(tube([[q, 1.2, 0.05, 0.022], [q * 1.2, 0.95, 0.07, 0.04], [q, 0.7, 0.05, 0.008]], 6), '#2f5a3c', { line: 0.01 }); };
  P.growth = (A) => { const r = rng(4); for (let i = 0; i < 9; i++) { const x = (r() - 0.5) * 1.5, y = 0.5 + r() * 1.3, h = 0.16 + r() * 0.22, a = (r() - 0.5) * 0.8; const top = [x + a * h, y + h * 0.7, 0.08 + h * 0.8]; A.add(tube([[x, y, 0, 0.055], [x + a * h * 0.5, y + h * 0.2, h * 0.5, 0.05], [...top, 0.065]], 8, 8), '#b46a4c', { grad: ['#e8b48c', 2, 0.1, 0.32] }); for (let k = 0; k < 7; k++) { const b = k / 7 * TAU; A.add(tube([[...top, 0.014], [top[0] + Math.cos(b) * 0.08, top[1] + Math.sin(b) * 0.08 + 0.03, top[2] + 0.07, 0.013], [top[0] + Math.cos(b) * 0.13, top[1] + Math.sin(b) * 0.13 + 0.02, top[2] + 0.04, 0.005]], 5, 5), i % 3 ? '#ff9c7a' : C.cyan, { line: 0, glow: 0.35 }); } } for (let i = 0; i < 18; i++) A.add(X(lathe([[0.07, 0], [0.045, 0.06], [0.025, 0.065], [0.018, 0.02]], 7), [(r() - 0.5) * 2, 0.35 + r() * 1.7, 0], [HP, 0, 0], 0.7 + r() * 0.9), bone, { line: 0.01 }); };
  P.ladder = (A) => { for (const x of [-0.25, 0.25]) { A.add(X(cyl(0.035, 0.035, 4.1, 8), [x, 2.05, 0.18]), brass); for (const y of [0.4, 1.8, 3.2]) A.add(X(box(0.06, 0.06, 0.2, 0.01), [x, y, 0.09]), dkIron, { line: 0.008 }); } for (let i = 0; i < 11; i++) if (i !== 4) A.add(X(cyl(0.024, 0.024, 0.5, 7), [0, 0.3 + i * 0.35, 0.18], [0, 0, i === 7 ? HP + 0.3 : HP]), brass, { line: 0.012 }); };
  P.post = (A) => { A.add(lathe([[0.2, 0], [0.2, 0.36], [0.135, 0.46], [0.12, 2.9], [0.18, 3.05], [0.22, 3.36], [0.1, 3.42], [0, 3.42]], 12), '#76877f', { grad: ['#33494a', 1, 0.9, 0.1] }); A.add(X(tor(0.14, 0.035, 14, 6), [0, 1.25, 0], [HP, 0, 0]), bone, { line: 0.012 }); A.add(X(tor(0.135, 0.03, 14, 6), [0, 2.7, 0], [HP, 0, 0]), bone, { line: 0.012 }); };
  // a rib that climbs the wall and hooks inward overhead, broken off
  P.rib = (A) => { A.add(tube([[0, 0.2, 0.0, 0.15], [0, 1.8, 0.02, 0.14], [0, 3.3, 0.04, 0.17], [0, 4.3, 0.28, 0.14], [0, 5.0, 0.9, 0.1], [0, 5.25, 1.5, 0.05]], 9, 22), '#7d8a7e', { grad: ['#3b5150', 1, 1.2, 0.1] }); A.add(X(box(0.44, 0.34, 0.16, 0.03), [0, 3.2, 0.1]), iron); for (const x of [-0.13, 0.13]) A.add(X(sph(0.035, 7, 5), [x, 3.2, 0.19]), bone, { line: 0.008 }); };
  P.pipes = (A) => { for (const [x, r, c] of [[-0.1, 0.07, coral], [0.1, 0.05, bone]]) { A.add(X(cyl(r, r, 3.6, 10), [x, 1.8, 0.02 + r]), c); for (const y of [0.6, 1.9, 2.9]) flange(A, x, y, 0.02 + r, r * 1.6); } };
  P.rubble = (A) => { const r = rng(12); for (let i = 0; i < 7; i++) A.add(X(sph(1, 7, 5), [(r() - 0.5) * 0.5, 0.05, (r() - 0.5) * 0.5], [r() * 3, r() * 3, 0], [0.07 + r() * 0.12, 0.06 + r() * 0.08, 0.07 + r() * 0.1]), i % 3 ? '#53665f' : '#8b8468', { line: 0.014 }); A.add(tube([[0, 0.05, 0, 0.02], [0.06, 0.24, 0.03, 0.045], [0.02, 0.42, 0, 0.05]], 7), '#d8875a'); A.add(tube([[0.12, 0.05, 0.1, 0.02], [0.2, 0.16, 0.12, 0.035], [0.2, 0.26, 0.1, 0.038]], 7), '#d8875a'); };
  P.lamp = (A) => { A.add(tube([[0, 0.9, 0, 0.02], [0, 0.3, 0, 0.02]], 5, 2), dkIron, { line: 0.01 }); A.add(X(lathe([[0.02, 0.34], [0.1, 0.3], [0.2, 0.12], [0.24, 0.08]], 14), [0, 0, 0]), coral); A.add(X(sph(0.1, 10, 8), [0, 0.05, 0]), '#ffc474', { glow: 1.5, line: 0 }); for (let i = 0; i < 3; i++) A.add(X(tor(0.13, 0.01, 12, 4, Math.PI), [0, 0.06, 0], [0, i * Math.PI / 3, Math.PI]), dkIron, { line: 0 }); };
  // rooftop silhouettes, standing on solid rock above the walls
  P.tank = (A) => { A.add(lathe([[0, 3.2], [0.9, 3.05], [1.9, 2.5], [2.1, 2.1], [2.1, 0], [2.2, -0.1]], 26), '#2f5558', { grad: ['#16353a', 1, 2, 0] }); for (const y of [0.5, 1.9]) A.add(X(tor(2.12, 0.07, 30, 6), [0, y, 0], [HP, 0, 0]), bone); A.add(X(cyl(0.3, 0.3, 0.5, 12), [0, 3.3, 0]), iron); A.add(X(sph(0.14, 8, 6), [0, 3.65, 0]), C.coral, { glow: 1.4 }); for (let i = 0; i < 2; i++) A.add(X(cyl(0.04, 0.04, 2.7, 6), [2.12, 1.2, -0.2 + i * 0.4]), brass); };
  P.stacks = (A) => { for (const [x, z, h, r] of [[-0.9, 0.3, 5.2, 0.55], [0.7, -0.5, 4.1, 0.48], [0.8, 1.0, 2.6, 0.36]]) { A.add(X(lathe([[r * 1.3, 0], [r * 1.05, 0.4], [r * 0.85, h - 0.4], [r * 1.15, h - 0.25], [r * 1.15, h], [r * 0.8, h]], 16), [x, 0, z]), '#5c3b30', { grad: ['#23383a', 1, h * 0.8, 0] }); A.add(X(tor(r * 0.92, 0.06, 18, 6), [x, h * 0.72, z], [HP, 0, 0]), bone); } A.add(X(sph(0.12, 8, 6), [-0.9, 5.35, 0.3]), C.amber, { glow: 1.4 }); };
  P.gear = (A) => { const p = []; for (let i = 0; i < 48; i++) { const a = i / 48 * TAU, r = i % 4 < 2 ? 2.3 : 2.0; p.push([Math.cos(a) * r, Math.sin(a) * r]); } const hole = (cx, cy, r) => [...Array(12)].map((_, i) => [cx + Math.cos(-i * TAU / 12) * r, cy + Math.sin(-i * TAU / 12) * r]); A.add(X(ext(p, 0.35, 0.04, false, [0, 1, 2, 3, 4].map((i) => hole(Math.cos(i * TAU / 5) * 1.15, Math.sin(i * TAU / 5) * 1.15, 0.42))), [0, 1.1, 0], [0.12, 0, 0.2]), '#6d4a26', { grad: ['#23383a', 1, 2, 0] }); A.add(X(cyl(0.4, 0.4, 0.8, 14), [0, 1.1, 0], [HP, 0, 0]), iron); for (const z of [-0.7, 0.7]) A.add(X(box(0.5, 2.2, 0.3, 0.05), [0, 0.6, z]), dkIron); };

  // ================================================================== mesh buffers
  class Buf {
    constructor(uv) { this.p = []; this.n = []; this.c = []; this.g = []; this.u = uv ? [] : null; this.i = []; }
    stamp(a, m, tint) {
      const e = m.elements, b = this.p.length / 3, P0 = a.p, N0 = a.n, C0 = a.c, tr = tint || [1, 1, 1];
      for (let i = 0; i < P0.length; i += 3) {
        const x = P0[i], y = P0[i + 1], z = P0[i + 2], nx = N0[i], ny = N0[i + 1], nz = N0[i + 2];
        this.p.push(e[0] * x + e[4] * y + e[8] * z + e[12], e[1] * x + e[5] * y + e[9] * z + e[13], e[2] * x + e[6] * y + e[10] * z + e[14]);
        const ax = e[0] * nx + e[4] * ny + e[8] * nz, ay = e[1] * nx + e[5] * ny + e[9] * nz, az = e[2] * nx + e[6] * ny + e[10] * nz, l = Math.hypot(ax, ay, az) || 1;
        this.n.push(ax / l, ay / l, az / l); this.c.push(C0[i] * tr[0], C0[i + 1] * tr[1], C0[i + 2] * tr[2]);
      }
      for (let i = 0; i < a.g.length; i++) this.g.push(a.g[i]); for (let i = 0; i < a.i.length; i++) this.i.push(a.i[i] + b);
    }
    v(x, y, z, nx, ny, nz, c, u, w) { this.p.push(x, y, z); this.n.push(nx, ny, nz); this.c.push(c[0], c[1], c[2]); if (this.u) this.u.push(u, w); else this.g.push(u || 0); return this.p.length / 3 - 1; }
    geo() { const g = new T.BufferGeometry(), f = (a, s) => new T.Float32BufferAttribute(a, s); g.setAttribute('position', f(this.p, 3)); g.setAttribute('normal', f(this.n, 3)); g.setAttribute('color', f(this.c, 3)); if (this.u) g.setAttribute('uv', f(this.u, 2)); else g.setAttribute('aGlow', f(this.g, 1)); g.setIndex(this.i); g.computeBoundingSphere(); return g; }
  }
  const rgb = (h, k = 1) => { const c = new T.Color(h); return [c.r * k, c.g * k, c.b * k]; };

  // Room moods: wall tint, trim, and what tends to stand against the walls there.
  const THEMES = [
    { wall: '#86aaa6', trim: '#d9cba8', props: ['gauges', 'valve', 'boiler', 'fuse', 'vent'], sign: [9, 0, 8, 11] },
    { wall: '#a3ad92', trim: '#d9cba8', props: ['lockers', 'suits', 'hose', 'crates', 'porthole'], sign: [10, 13, 1] },
    { wall: '#b9917a', trim: '#c9a86a', props: ['boiler', 'valve', 'gauges', 'crates', 'ladder'], sign: [11, 0, 1] },
    { wall: '#7f9fb5', trim: '#d9cba8', props: ['shelf', 'porthole', 'growth', 'shelf', 'vent'], sign: [12, 15, 7] },
    { wall: '#a9a583', trim: '#c96a4a', props: ['crates', 'hose', 'shelf', 'lockers', 'growth'], sign: [6, 7, 3] },
  ];

  function station(world) {
    const M = mats(), root = new T.Group(), W = world.w, H = world.h, tile = (x, y) => (x < 0 || y < 0 || x >= W || y >= H ? 0 : world.tiles[y * W + x]);
    let seed = 7; for (let i = 0; i < world.tiles.length; i++) seed = (Math.imul(seed, 31) + world.tiles[i]) | 0;
    const r = rng(seed), pick = (a) => a[Math.floor(r() * a.length)], open = (x, y) => tile(x, y) !== 0;
    const roomAt = new Int8Array(W * H).fill(-1); (world.rooms || []).forEach((q, i) => { for (let y = q.y; y < q.y + q.h; y++) for (let x = q.x; x < q.x + q.w; x++) roomAt[y * W + x] = i; });
    const theme = (world.rooms || []).map((_, i) => THEMES[(i + (seed >>> 3)) % THEMES.length]);
    const S = 1 / 24, dispose = [], glows = [], lampG = [];

    // walking distance from the bell, so the signs tell the truth
    const far = new Int16Array(W * H).fill(-1); { const q = [Math.floor(world.bell.y / 48) * W + Math.floor(world.bell.x / 48)]; far[q[0]] = 0; for (let k = 0; k < q.length; k++) { const c = q[k], x = c % W, y = (c / W) | 0; for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (open(x + a, y + b) && far[(y + b) * W + x + a] < 0) { far[(y + b) * W + x + a] = far[c] + 1; q.push((y + b) * W + x + a); } } }

    const chunks = new Map();
    const chunk = (x, z) => { const k = Math.floor(clamp(x / U, 0, W - 1) / CH) + ',' + Math.floor(clamp(z / U, 0, H - 1) / CH); if (!chunks.has(k)) chunks.set(k, { ink: new Buf(), wall: new Buf(true), floor: new Buf(true), sign: new Buf(true) }); return chunks.get(k); };

    // ---- floor, darker where it meets the walls
    const wallDist = (px, pz) => { let d = 9; const cx = Math.floor(px / U), cz = Math.floor(pz / U); for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) if (!open(cx + i, cz + j)) d = Math.min(d, Math.hypot(px - clamp(px, (cx + i) * U, (cx + i + 1) * U), pz - clamp(pz, (cz + j) * U, (cz + j + 1) * U))); return d; };
    const FT = [rgb('#86b3b0'), rgb('#96b09c'), rgb('#b8a88c'), rgb('#82a6b8'), rgb('#a9ab94')], FC = rgb('#86a6a4');
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      let near = false; for (let j = -1; j <= 1 && !near; j++) for (let i = -1; i <= 1; i++) if (open(x + i, y + j)) { near = true; break; } if (!near) continue;
      const B = chunk(x * U, y * U).floor, q = 4, b = B.p.length / 3, ri = roomAt[y * W + x], c = ri < 0 ? FC : FT[THEMES.indexOf(theme[ri])], solid = !open(x, y);
      for (let j = 0; j <= q; j++) for (let i = 0; i <= q; i++) { const px = (x + i / q) * U, pz = (y + j / q) * U, k = solid ? 0.3 : lerp(0.3, 1, smooth(0, 1.15, wallDist(clamp(px, x * U + 0.01, x * U + U - 0.01), clamp(pz, y * U + 0.01, y * U + U - 0.01)))); B.v(px, 0, pz, 0, 1, 0, [c[0] * k, c[1] * k, c[2] * k], px / 8, pz / 8); }
      for (let j = 0; j < q; j++) for (let i = 0; i < q; i++) { const a = b + j * (q + 1) + i; B.i.push(a, a + q + 1, a + 1, a + 1, a + q + 1, a + q + 2); }
    }

    // ---- walls: a moulding profile swept along each outline
    const loops = trace(open, W, H, 0.62, 0.62), plinth = rgb('#23484a'), inkC = rgb(C.ink), panelY0 = 0.38, panelY1 = 3.0;
    const strip = (pts, o0, y0, o1, y1, c0, c1, glow = 0) => { // one band of the profile
      const dy = y1 - y0, dO = o1 - o0, l = Math.hypot(dy, dO) || 1, ny = -dO / l, no = dy / l, B = chunk(pts[0].x, pts[0].z).ink; let prev = null;
      for (const p of pts) {
        const a = B.v(p.x + p.nx * o0, y0, p.z + p.nz * o0, p.nx * no, ny, p.nz * no, c0, glow), d = B.v(p.x + p.nx * o1, y1, p.z + p.nz * o1, p.nx * no, ny, p.nz * no, c1 || c0, glow);
        if (prev) B.i.push(prev[0], a, prev[1], a, d, prev[1]); prev = [a, d];
      }
    };
    const profile = (pts, trim, rail) => {
      const t = rgb(trim), td = rgb(trim, 0.55);
      strip(pts, 0.17, 0, 0.17, 0.27, rgb('#142e31'), plinth); strip(pts, 0.17, 0.27, 0.1, 0.35, rgb('#4d7a78')); strip(pts, 0.1, 0.35, 0.1, 0.385, inkC, inkC, -1); strip(pts, 0.1, 0.385, 0, 0.386, plinth);
      if (rail) { strip(pts, 0, 1.15, 0.075, 1.16, inkC, inkC, -1); strip(pts, 0.075, 1.16, 0.075, 1.185, inkC, inkC, -1); strip(pts, 0.075, 1.185, 0.085, 1.29, td, t); strip(pts, 0.085, 1.29, 0.06, 1.33, t); strip(pts, 0.06, 1.33, 0, 1.35, inkC, inkC, -1); }
      strip(pts, 0, 2.97, 0.1, 2.98, inkC, inkC, -1); strip(pts, 0.1, 2.98, 0.1, 3.01, inkC, inkC, -1); strip(pts, 0.1, 3.01, 0.2, 3.14, td, t); strip(pts, 0.2, 3.14, 0.22, 3.31, t); strip(pts, 0.22, 3.31, 0.22, 3.335, inkC, inkC, -1); strip(pts, 0.22, 3.335, 0.14, WALL, t); strip(pts, 0.14, WALL, -0.55, WALL + 0.02, td, rgb('#1d3e40'));
    };
    const panel = (pts, us, row, tint) => {
      const c = rgb(tint), B = chunk(pts[0].x, pts[0].z).wall, v0 = 1 - (row + 1) * 0.5 + 0.002, v1 = 1 - row * 0.5 - 0.002; let prev = null;
      pts.forEach((p, i) => { const a = B.v(p.x, panelY0, p.z, p.nx, 0, p.nz, c, us[i], v0), d = B.v(p.x, panelY1, p.z, p.nx, 0, p.nz, c, us[i], v1); if (prev) B.i.push(prev[0], a, prev[1], a, d, prev[1]); prev = [a, d]; });
    };
    const frame = (x, z, n, y = 0, out = 0) => new T.Matrix4().makeBasis(V(n[1], 0, -n[0]), V(0, 1, 0), V(n[0], 0, n[1])).setPosition(x + n[0] * out, y, z + n[1] * out);
    const stamp = (k, m, tint) => chunk(m.elements[12], m.elements[14]).ink.stamp(bake(k), m, tint);
    const quad = (m, w, h, u0, v0, u1, v1, c = [1, 1, 1]) => { const B = chunk(m.elements[12], m.elements[14]).sign, n = V(0, 0, 1).transformDirection(m), b = B.p.length / 3; for (const [a, q, u, v] of [[-1, -1, u0, v0], [1, -1, u1, v0], [1, 1, u1, v1], [-1, 1, u0, v1]]) { const p = V(a * w / 2, q * h / 2, 0).applyMatrix4(m); B.v(p.x, p.y, p.z, n.x, n.y, n.z, c, u, v); } B.i.push(b, b + 1, b + 2, b, b + 2, b + 3); };
    const sign = (id, m, w = 1.05) => { quad(m, w, w / 2, (id % 4) / 4, 1 - (Math.floor(id / 4) + 1) / 8, (id % 4 + 1) / 4, 1 - Math.floor(id / 4) / 8); const A = once('signback' + w, () => { const q = new K.Acc(0.022); q.add(X(box(w + 0.02, w / 2 + 0.02, 0.03, 0.01), [0, 0, -0.02]), '#55625c'); return q.arrays(); }); chunk(m.elements[12], m.elements[14]).ink.stamp(A, m); };
    const arches = []; let lastProp = '';
    for (const runs of loops) for (const q of runs) {
      const mid = q.e[q.e.length >> 1], ri = roomAt[mid.cy * W + mid.cx], corr = ri < 0, th = corr ? null : theme[ri], tint = corr ? '#84a09f' : th.wall, trim = corr ? '#9fae9c' : th.trim;
      const bays = Math.max(1, Math.round(q.len / 4)), u0 = Math.floor(r() * 4), pts = [], us = [], n = Math.max(1, Math.ceil(q.len / 2));
      for (let i = 0; i <= n; i++) { const k = i / n; pts.push({ x: lerp(q.p0[0], q.p1[0], k), z: lerp(q.p0[1], q.p1[1], k), nx: q.n[0], nz: q.n[1] }); us.push((u0 + k * (q.len / 4 < 0.75 ? q.len / 4 : bays)) / 4); }
      if (q.len > 0.05) { panel(pts, us, corr ? 1 : 0, tint); profile(pts, trim, !corr); }
      const c = arc(q, 5); panel(c, c.map((_, i) => (i / 5) * 0.06), corr ? 1 : 0, tint); profile(c, trim, !corr);
      const at = (d) => [q.p0[0] + q.d[0] * d, q.p0[1] + q.d[1] * d];
      if (q.turn < 0) { const p = c[2]; stamp('post', frame(p.x, p.z, [p.nx, p.nz], 0, -0.02)); }
      else if (r() < 0.6) { const p = c[2]; stamp(r() < 0.55 ? 'pipes' : 'rubble', frame(p.x, p.z, [p.nx, p.nz], 0, 0.12)); }
      // ribs between bays; corridors close overhead as full arches
      for (let i = 1; i < bays; i++) { const [x, z] = at((q.len * i) / bays); if (corr) arches.push({ x, z, n: q.n }); else stamp('rib', frame(x, z, q.n)); }
      if (corr && bays === 1 && q.len > 2.4) { const [x, z] = at(q.len / 2); arches.push({ x, z, n: q.n }); }
      for (let i = 0; i < bays; i++) {
        if (q.len / bays < 2.3) continue; const [x, z] = at((q.len * (i + 0.5)) / bays), m = frame(x, z, q.n), cx = Math.floor((x + q.n[0]) / U), cz = Math.floor((z + q.n[1]) / U);
        // which way along this wall is home?  local +x is to a reader's right
        const rx = q.n[1], rz = -q.n[0], fr = open(cx + rx * 2, cz + rz * 2) ? far[(cz + rz * 2) * W + cx + rx * 2] : 999, fl = open(cx - rx * 2, cz - rz * 2) ? far[(cz - rz * 2) * W + cx - rx * 2] : 999;
        const home = far[cz * W + cx] > 4 && fr !== fl ? (fr < fl ? 5 : 4) : -1;
        if (corr) { if (home >= 0 && r() < 0.34) sign(home, frame(x, z, q.n, 1.95, 0.06)); else if (r() < 0.4) stamp(pick(['pipes', 'fuse', 'growth', 'hose', 'pipes']), m); else if (r() < 0.15) sign(pick([1, 2, 12, 15]), frame(x, z, q.n, 1.95, 0.06)); continue; }
        if (r() < 0.86) {
          let k = pick(th.props); if (k === lastProp) k = pick(th.props); lastProp = k; stamp(k, m, r() < 0.3 ? [0.8, 0.9, 0.95] : null);
          if (k === 'boiler') glows.push(['#ff8a3c', 3, 0.5, x + q.n[0] * 0.7, 1.1, z + q.n[1] * 0.7]); if (k === 'porthole') glows.push(['#2fb6c4', 2.8, 0.32, x + q.n[0] * 0.8, 1.75, z + q.n[1] * 0.8]);
          if (r() < 0.45 && !['boiler', 'ladder', 'valve', 'suits', 'shelf', 'lockers', 'porthole'].includes(k)) sign(pick(th.sign), frame(x, z, q.n, 2.55, 0.08), 0.84);
        } else sign(home >= 0 && r() < 0.6 ? home : pick(th.sign), frame(x, z, q.n, 1.95, 0.06));
      }
      // service pipes riding high on the wall
      if (q.len > 5 && r() < 0.7) for (const [y, rad, col] of [[2.78, 0.075, pick([coral, brass, '#5f8f86'])], [2.6, 0.05, '#c9bd98']]) { const A = new K.Acc(0.016); A.add(X(cyl(rad, rad, q.len, 9), [0, 0, 0], [0, 0, HP]), col); for (let k = 0.6; k < q.len; k += 1.9) flange(A, k - q.len / 2, 0, 0, rad * 1.55, [0, 0, HP]); const [x, z] = at(q.len / 2); chunk(x, z).ink.stamp(A.arrays(), frame(x, z, q.n, y, 0.14)); }
    }
    // ---- corridor arches with hanging lamps
    let lampN = 0; const done = [];
    for (const a of arches) {
      let w = 0; while (w < 6 && open(Math.floor((a.x + a.n[0] * (w * U + 1)) / U), Math.floor((a.z + a.n[1] * (w * U + 1)) / U))) w++; const span = w * U, cx = a.x + a.n[0] * span / 2, cz = a.z + a.n[1] * span / 2;
      if (span < 3 || span > 5 || roomAt[Math.floor(cz / U) * W + Math.floor(cx / U)] >= 0) { stamp('rib', frame(a.x, a.z, a.n)); continue; }
      if (done.some((d) => Math.hypot(d[0] - cx, d[1] - cz) < 2.4)) continue; done.push([cx, cz]);
      const arch = once('arch' + span, () => { const A = new K.Acc(0.022), p = [[0, 0.1, 0, 0.15], [0, 3.0, 0, 0.14]]; for (let i = 0; i <= 8; i++) { const t = i / 8 * Math.PI; p.push([0, 3.35 + Math.sin(t) * 1.45, span / 2 - Math.cos(t) * (span / 2 - 0.05), 0.15]); } p.push([0, 3.0, span, 0.14], [0, 0.1, span, 0.15]); A.add(tube(p, 9, 44), '#84917f', { grad: ['#3b5150', 1, 1.4, 0.1] }); for (const z of [0.08, span - 0.08]) { A.add(X(box(0.42, 0.34, 0.2, 0.03), [0, 3.2, z]), iron); A.add(X(box(0.42, 0.42, 0.24, 0.04), [0, 0.2, z]), dkIron); } return A.arrays(); });
      chunk(cx, cz).ink.stamp(arch, frame(a.x, a.z, a.n));
      if (lampN++ % 3 === 0) { stamp('lamp', new T.Matrix4().makeTranslation(cx, 3.8, cz)); lampG.push([lampN % 2 ? C.amber : '#ff8f5c', 5.6, 0.62, cx, 3.55, cz]); }
    }

    // ---- solid mass tops and what stands on them
    const capC = rgb('#17383b'), poly = (o) => o.map((p) => new T.Vector2(p.x, p.z)), outer = new T.Shape([new T.Vector2(-26, -26), new T.Vector2(W * U + 26, -26), new T.Vector2(W * U + 26, H * U + 26), new T.Vector2(-26, H * U + 26)]), shapes = [outer];
    for (const runs of loops) { const p = poly(outline(runs)); if (T.ShapeUtils.area(p) > 0) outer.holes.push(new T.Path(p)); else shapes.push(new T.Shape(p)); }
    const lay = (g, y) => { const p = g.attributes.position, nm = g.attributes.normal, ix = g.index.array; for (let i = 0; i < p.count; i++) { p.setXYZ(i, p.getX(i), y, p.getY(i)); nm.setXYZ(i, 0, 1, 0); } for (let i = 0; i < ix.length; i += 3) { const a = ix[i]; ix[i] = ix[i + 1]; ix[i + 1] = a; } return g; };
    const cap = lay(new T.ShapeGeometry(shapes), WALL + 0.01); { const n = cap.attributes.position.count, col = new Float32Array(n * 3); for (let i = 0; i < n; i++) col.set(capC, i * 3); cap.setAttribute('color', new T.BufferAttribute(col, 3)); cap.setAttribute('aGlow', new T.BufferAttribute(new Float32Array(n), 1)); }
    root.add(new T.Mesh(cap, M.ink)); dispose.push(cap);
    const taken = new Set(); for (let y = -2; y < H; y += 1) for (let x = -2; x < W; x += 1) {
      if (r() > 0.42) continue; let ok = true; for (let j = 0; j < 3 && ok; j++) for (let i = 0; i < 3; i++) if (open(x + i, y + j) || taken.has(x + i + ',' + (y + j))) { ok = false; break; } if (!ok) continue;
      for (let j = -1; j < 4; j++) for (let i = -1; i < 4; i++) taken.add(x + i + ',' + (y + j)); stamp(pick(['tank', 'stacks', 'gear', 'tank', 'stacks']), new T.Matrix4().makeRotationY(Math.floor(r() * 4) * HP + 0.3).setPosition((x + 1.5) * U, WALL, (y + 1.5) * U));
    }

    // ---- floor paint: room numbers and the boarding ring
    const flat = (x, z, a, y = 0.012) => new T.Matrix4().makeRotationY(a).multiply(new T.Matrix4().makeRotationX(-HP)).setPosition(x, y, z);
    (world.rooms || []).forEach((q, i) => { const x = (q.x + 1.2) * U, z = (q.y + q.h - 1.1) * U, k = i % 12, u = (k % 6) * 170 / 1024, v = 1 - (512 + Math.floor(k / 6) * 180) / 1024; if (tile(q.x + 1, q.y + q.h - 2) === 1) quad(flat(x, z, 0), 1.5, 1.6, u, v - 180 / 1024, u + 170 / 1024, v, [0.62, 0.62, 0.58]); });
    { const bx = world.bell.x * S, bz = world.bell.y * S, B = chunk(bx, bz).ink, R0 = world.bell.r * S; for (let i = 0; i < 36; i++) { const a0 = i / 36 * TAU, a1 = a0 + TAU / 36 * 0.72, c = i % 2 ? rgb('#d9502f') : rgb('#d9cba8'), b = B.p.length / 3; for (let k = 0; k <= 3; k++) { const a = lerp(a0, a1, k / 3); for (const q of [R0 - 0.16, R0 + 0.04]) B.v(bx + Math.cos(a) * q, 0.014, bz + Math.sin(a) * q, 0, 1, 0, c, 0.05); } for (let k = 0; k < 3; k++) { const a = b + k * 2; B.i.push(a, a + 2, a + 1, a + 2, a + 3, a + 1); } }
      for (let i = 0; i < 4; i++) { const a = i * HP + HP / 2; quad(flat(bx + Math.cos(a) * (R0 + 0.55), bz + Math.sin(a) * (R0 + 0.55), Math.PI - a), 0.95, 0.42, 10 / 1024, 1 - 1004 / 1024, 280 / 1024, 1 - 886 / 1024); } }

    for (const c of chunks.values()) for (const k of ['floor', 'wall', 'ink', 'sign']) { if (!c[k].i.length) continue; const g = c[k].geo(), m = new T.Mesh(g, M[k]); m.name = k; m.receiveShadow = true; m.castShadow = k === 'wall'; m.matrixAutoUpdate = false; root.add(m); dispose.push(g); }

    // ---- brine pools: heavy still water lying on the sea floor
    const pools = trace((x, y) => tile(x, y) === 2, W, H, 0.95, 0.7);
    if (pools.length) {
      const sh = [], holes = [], rim = new Buf(), rc = rgb('#7fe0d2'), rd = rgb('#0d4a4b');
      for (const runs of pools) { const o = outline(runs, 7), n = o.length, p = poly(o), b = rim.p.length / 3; if (T.ShapeUtils.area(p) > 0) sh.push(new T.Shape(p)); else holes.push(p); o.forEach((q, i) => { const w = 0.05 * Math.sin(i * 1.9); rim.v(q.x + q.nx * (0.1 + w), 0.16, q.z + q.nz * (0.1 + w), 0, 1, 0, rc, 0.34); rim.v(q.x, 0.15, q.z, -q.nx, 0.6, -q.nz, rc, 0.2); rim.v(q.x - q.nx * 0.14, 0.012, q.z - q.nz * 0.14, -q.nx, 0.4, -q.nz, rd, 0); }); for (let i = 0; i < n; i++) for (let k = 0; k < 2; k++) { const a = b + i * 3 + k, d = b + ((i + 1) % n) * 3 + k; rim.i.push(a, a + 1, d, d, a + 1, d + 1); } }
      for (const h of holes) { const s = sh.find((q) => { const p = q.getPoints(); let inn = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) if ((p[i].y > h[0].y) !== (p[j].y > h[0].y) && h[0].x < ((p[j].x - p[i].x) * (h[0].y - p[i].y)) / (p[j].y - p[i].y) + p[i].x) inn = !inn; return inn; }); if (s) s.holes.push(new T.Path(h)); }
      const g = lay(new T.ShapeGeometry(sh), 0.15), p = g.attributes.position; for (let i = 0; i < p.count; i++) g.attributes.uv.setXY(i, p.getX(i) * 0.22, p.getZ(i) * 0.22);
      const m = new T.Mesh(g, M.pool); m.renderOrder = 2; root.add(m); const rm = new T.Mesh(rim.geo(), M.ink); root.add(rm); dispose.push(g, rm.geometry);
    }

    // ---- weed: tall enough to swallow a crouched diver
    const clearOf = [world.bell, ...(world.pumps || [])], spots = []; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (tile(x, y) === 3) for (let k = 0; k < 11; k++) { const gx = (x + Math.min(0.98, (k % 4 + r()) / 4)) * U, gz = (y + Math.min(0.98, (Math.floor(k / 4) + r()) / 3.6)) * U; if (wallDist(gx, gz) > 0.15 && !clearOf.some((c) => Math.hypot(c.x * S - gx, c.y * S - gz) < 1.75)) spots.push([gx, gz]); }
    if (spots.length) {
      const g = once('weed', () => {
        const B = new Buf(), rr = rng(2);
        for (let k = 0; k < 6; k++) {
          const a = k * 1.05 + rr(), h = 0.7 + rr() * 0.42, w = 0.085 + rr() * 0.05, bx = Math.cos(a * 2) * 0.17, bz = Math.sin(a * 2) * 0.17, lean = 0.12 + rr() * 0.22, dx = Math.cos(a), dz = Math.sin(a), b = B.p.length / 3, n = 7, tip = rgb(k % 3 ? '#5f8f4c' : '#a88a4a'), base = rgb('#0c2f2e');
          for (let i = 0; i <= n; i++) { const t = i / n, ww = w * Math.sin(Math.min(1, t * 1.6 + 0.25) * HP) * (1 - Math.pow(t, 4)) * (1 + 0.28 * Math.sin(i * 2.6)), x = bx + dx * lean * t * t, z = bz + dz * lean * t * t, c = tip.map((q, j) => lerp(base[j], q, t)); for (const s of [-1, 0, 1]) B.v(x - dz * ww * s, t * h - Math.abs(s) * 0.02, z + dx * ww * s, dx * 0.5 * (s || 0.4), 0.75, dz * 0.5 * (s || 0.4), s ? c : c.map((q) => q * 0.62), t > 0.9 ? 0.12 : 0.02); }
          for (let i = 0; i < n; i++) for (const s of [0, 1]) { const q = b + i * 3 + s; B.i.push(q, q + 3, q + 1, q + 1, q + 3, q + 4); }
        }
        return B.geo();
      });
      const by = {}; for (const s of spots) (by[Math.floor(s[0] / 24) + ',' + Math.floor(s[1] / 24)] ||= []).push(s); const m4 = new T.Matrix4(), qq = new T.Quaternion(), up = V(0, 1, 0);
      for (const k in by) { const im = new T.InstancedMesh(g, M.weed, by[k].length); by[k].forEach(([x, z], i) => { const s = 0.82 + r() * 0.4; m4.compose(V(x, 0, z), qq.setFromAxisAngle(up, r() * TAU), V(s, s * (0.9 + r() * 0.25), s)); im.setMatrixAt(i, m4); }); im.computeBoundingSphere(); im.receiveShadow = true; root.add(im); dispose.push(im); }
    }

    for (const [list, base] of [[glows, 0], [lampG, 1]]) for (const [c, rad, k, x, y, z] of list) { const g = K.glow(c, rad, k); g.base = k; g.lamp = base; g.ph = r() * 9; g.bad = r() < 0.3; g.position.set(x, y, z); root.add(g); dispose.push(g); if (base) { const h = K.halo(c, 1.5, 0.32); h.position.set(x, 3.85, z); root.add(h); g.halo = h; dispose.push(h.material); } }
    const lit = root.children.filter((o) => o.isGlow);
    root.updateMatrixWorld(true);
    // focus (optional Vector3): bends the weed away from whoever is walking through it
    function update(dt, t, focus) {
      if (typeof t !== 'number') t = t?.t || 0;
      K.U.uTime.value = t; M.pool.normalMap.offset.set(t * 0.012, t * 0.017); if (focus) M.weed.userData.u.uFocus.value.copy(focus);
      for (const g of lit) { let k = g.base * (1 + 0.05 * Math.sin(t * 2.1 + g.ph)); if (g.lamp && g.bad) k *= Math.sin(t * 1.7 + g.ph) + Math.sin(t * 13.1 + g.ph * 3) * 0.5 > -0.7 ? 1 : 0.18; g.intensity = k; if (g.halo) g.halo.material.opacity = 0.32 * k / g.base; }
    }
    update(0, 0);
    return { root, update, dispose() { root.removeFromParent(); for (const d of dispose) d.dispose(); } };
  }

  // ================================================================== pump
  function pumpRig() {
    const R = new K.Rig(0.024), co = '#cf4a2e', dk = '#7c2a20', br = '#d29a3a', bn = C.bone, ir = '#40575a';
    R.bone('base', null, 0, 0, 0); R.add('base', lathe([[0.92, 0], [0.92, 0.1], [0.8, 0.16], [0.74, 0.3], [0, 0.3]], 28), ir); for (let i = 0; i < 8; i++) R.add('base', X(cyl(0.055, 0.055, 0.08, 6), [Math.cos(i * TAU / 8 + 0.2) * 0.82, 0.16, Math.sin(i * TAU / 8 + 0.2) * 0.82]), bn, { line: 0.01 });
    // pot-bellied pressure vessel
    R.add('base', lathe([[0.36, 0.28], [0.5, 0.42], [0.6, 0.72], [0.56, 1.05], [0.38, 1.34], [0.24, 1.46], [0.24, 1.56]], 30, 30), co, { grad: [dk, 1, 0.75, 0.3] });
    R.add('base', X(tor(0.595, 0.055, 34, 8), [0, 0.76, 0], [HP, 0, 0]), bn); R.add('base', X(tor(0.4, 0.045, 28, 8), [0, 1.33, 0], [HP, 0, 0]), br);
    for (let i = 0; i < 14; i++) R.add('base', X(sph(0.026, 7, 5), [Math.cos(i * TAU / 14) * 0.65, 0.76, Math.sin(i * TAU / 14) * 0.65]), br, { line: 0.007 });
    R.add('base', lathe([[0.3, 1.54], [0.34, 1.6], [0.3, 1.68], [0.14, 1.78], [0.1, 1.86]], 22), br);
    // swan-neck pipe, down through the floor
    R.add('base', tube([[-0.1, 1.45, 0, 0.13], [-0.42, 1.66, -0.12, 0.13], [-0.78, 1.45, -0.22, 0.13], [-0.82, 0.8, -0.24, 0.13], [-0.82, 0.02, -0.24, 0.13]], 12, 26), ir); for (const y of [0.35, 0.95]) R.add('base', X(cyl(0.2, 0.2, 0.08, 12), [-0.82, y, -0.24]), bn, { line: 0.014 });
    // front dial and sight glass
    R.add('base', X(cyl(0.27, 0.31, 0.16, 26), [0.55, 1.12, 0], [0, 0, -HP + 0.32]), br); R.add('base', X(cyl(0.23, 0.23, 0.02, 24), [0.63, 1.148, 0], [0, 0, -HP + 0.32]), bn, { line: 0, glow: 0.22 });
    R.bone('needle', 'base', 0.645, 1.153, 0); R.add('needle', X(box(0.014, 0.2, 0.03, 0.006), [0.0, 0.075, 0]), '#0b1c1d', { line: 0 }); R.add('needle', X(sph(0.03, 8, 6), [0.0, 0, 0]), co, { line: 0.005 });
    for (const y of [0.3, 1.02]) R.add('base', X(cyl(0.075, 0.075, 0.06, 14), [0.5, y, -0.42]), br); R.add('base', X(cyl(0.05, 0.05, 0.7, 12), [0.5, 0.66, -0.42]), '#10393c', { line: 0.012 }); R.bone('fill', 'base', 0.5, 0.33, -0.42); R.add('fill', X(cyl(0.058, 0.058, 0.66, 12), [0, 0.33, 0]), C.cyan, { glow: 1.1, line: 0 });
    // flywheel on its bracket: curved spokes, a grab handle, one coral mark so the turn is easy to read
    R.add('base', X(box(0.3, 0.85, 0.16, 0.05), [0, 0.65, 0.6]), ir); R.add('base', X(cyl(0.13, 0.15, 0.34, 14), [0, 1.0, 0.68], [HP, 0, 0]), br); R.bone('wheel', 'base', 0, 1.0, 0.86);
    R.add('wheel', tor(0.62, 0.075, 44, 10), '#5d7672'); R.add('wheel', X(tor(0.62, 0.05, 44, 6), [0, 0, 0.05]), bn, { line: 0 }); R.add('wheel', X(cyl(0.14, 0.14, 0.18, 14), [0, 0, 0], [HP, 0, 0]), br);
    for (let i = 0; i < 6; i++) { const g = tube([[0.1, 0, 0, 0.05], [0.33, 0.07, 0, 0.04], [0.6, 0, 0, 0.05]], 7, 8); g.applyMatrix4(K.mat([0, 0, 0], [0, 0, i * TAU / 6])); R.add('wheel', g, i ? ir : co, { line: 0.014 }); }
    R.add('wheel', X(cyl(0.045, 0.045, 0.24, 10), [0.5, 0, 0.16], [HP, 0, 0]), wood); R.add('wheel', X(sph(0.06, 10, 8), [0.5, 0, 0.29]), co, { line: 0.012 });
    // caged pilot lamp: two bulbs, one shown at a time
    R.add('base', X(cyl(0.13, 0.15, 0.07, 14), [0, 1.88, 0]), ir); for (let i = 0; i < 4; i++) R.add('base', X(tor(0.15, 0.013, 16, 5, Math.PI), [0, 1.93, 0], [0, i * Math.PI / 4, 0], [1, 1.35, 1]), br, { line: 0.004 });
    for (const [n, c] of [['dead', C.coral], ['live', C.cyan]]) { R.bone(n, 'base', 0, 1.98, 0); R.add(n, X(sph(0.095, 14, 10), [0, 0, 0], [0, 0, 0], [1, 1.2, 1]), c, { glow: 1.7, line: 0 }); }
    for (let i = 0; i < 7; i++) { R.bone('b' + i, null, 0, 0, 0); R.add('b' + i, sph(0.05 + (i % 3) * 0.018, 9, 7), '#a8ece8', { glow: 0.4, line: 0.008 }); }
    return R.build(1.9, 1.1);
  }
  function pump() {
    const I = once('pump', pumpRig).spawn({ rim: 0.45, paint: 0.55 }), b = I.b, glow = K.glow(C.coral, 3.6, 0.6); glow.position.set(0, 2.05, 0); I.root.add(glow);
    const h = K.halo(C.coral, 0.95, 0.5); h.position.set(0, 1.98, 0); I.root.add(h);
    let vel = 0, ang = Math.random() * 6, kick = 0, was = null, shown = 0;
    function update(dt, st = {}) {
      dt = Math.min(dt || 0, 0.1); const t = st.t || 0, done = !!st.done; if (was === false && done) kick = 1; was = done; kick = damp(kick, 0, 1.6, dt); shown = damp(shown, st.progress || 0, 7, dt || 1);
      vel = damp(vel, done ? 3.4 : st.cranking ? 6.4 : 0, st.cranking || done ? 5 : 1.1, dt); ang -= vel * dt; b.wheel.rotation.z = ang; const run = clamp(vel / 6);
      const jig = 0.012 * run * Math.sin(t * 38) + 0.05 * kick * Math.sin(t * 46); b.base.rotation.set(jig, 0, 0.6 * jig); b.base.scale.set(1 + 0.012 * run * Math.sin(ang * 2) + 0.07 * kick, 1 - 0.014 * run * Math.sin(ang * 2) + 0.05 * kick, 1 + 0.012 * run * Math.sin(ang * 2) + 0.07 * kick);
      b.needle.rotation.x = lerp(2.2, -2.2, shown) + (0.09 * run + 0.02) * Math.sin(t * 21); b.fill.scale.y = Math.max(0.02, done ? 1 : shown + 0.015 * run * Math.sin(t * 9));
      b.dead.scale.setScalar(done ? 0.001 : 1); b.live.scale.setScalar(done ? 1 : 0.001); const p = done ? 1 : st.cranking ? 0.75 + 0.35 * Math.sin(t * 12) : 0.6 + 0.4 * Math.max(0, Math.sin(t * 2.2));
      const c = done ? C.cyan : C.coral; glow.color.set(c); glow.radius = done ? 5 : 3.6; glow.intensity = (done ? 0.95 : 0.6) * p + kick; h.material.color.set(c); h.material.opacity = 0.5 * p; I.u.uFlashC.value.set(C.cyan); I.u.uFlash.value = kick * 0.5;
      for (let i = 0; i < 7; i++) { const k = (t * 0.55 + i / 7) % 1, on = done ? 1 : 0.55 * run; b['b' + i].position.set(-0.4 + 0.16 * Math.sin(i * 2.4 + k * 8), 1.7 + k * 2.6, -0.1 + 0.16 * Math.cos(i * 1.9 + k * 7)); b['b' + i].scale.setScalar(Math.max(0.001, on * smooth(0, 0.1, k) * (1 - smooth(0.8, 1, k)) * (0.8 + k))); }
    }
    update(0, {}); return { root: I.root, update, glow, mesh: I.mesh, dispose() { I.root.removeFromParent(); glow.dispose(); I.dispose(); h.material.dispose(); } };
  }

  // ================================================================== diving bell: hangs high enough to walk beneath
  function bellRig() {
    const R = new K.Rig(0.034), bn = C.bone, co = '#d9502f', br = '#c98f36', ir = '#3b5356', Y = 2.7;
    R.bone('base', null, 0, 0, 0).bone('bell', null, 0, Y, 0); const pr = [[1.62, 0], [1.62, 0.5], [1.55, 1.0], [1.36, 1.55], [1.0, 2.0], [0.5, 2.28], [0.3, 2.32]];
    R.add('bell', lathe(pr, 36, 30), '#dccfae', { grad: ['#9d9476', 1, Y + 0.8, Y] }); R.add('bell', X(tor(1.66, 0.13, 44, 9), [0, 0.02, 0], [HP, 0, 0]), ir); R.add('bell', X(tor(1.62, 0.08, 44, 8), [0, 0.62, 0], [HP, 0, 0]), co);
    for (let i = 0; i < 8; i++) { const a = i * TAU / 8 + TAU / 16, p = pr.map(([r, y]) => [Math.cos(a) * (r + 0.02), y, Math.sin(a) * (r + 0.02), 0.075]); R.add('bell', tube(p, 7, 20), i % 2 ? co : br); }
    for (let i = 0; i < 4; i++) { const a = i * HP, m = K.mat([Math.cos(a) * 1.5, 1.05, Math.sin(a) * 1.5], [0, -a, 0.18]), G = (g, c, o) => { g.applyMatrix4(m); R.add('bell', g, c, o); }; G(X(tor(0.33, 0.075, 24, 8), [0.05, 0, 0], [0, HP, 0]), br); G(X(sph(1, 18, 10), [0.03, 0, 0], [0, 0, 0], [0.07, 0.3, 0.3]), '#ffc978', { glow: 0.95, line: 0 }); G(X(box(0.03, 0.6, 0.035, 0.01), [0.1, 0, 0]), br, { line: 0.01 }); G(X(box(0.03, 0.035, 0.6, 0.01), [0.1, 0, 0]), br, { line: 0.01 }); }
    for (let i = 0; i < 24; i++) R.add('bell', X(sph(0.045, 7, 5), [Math.cos(i * TAU / 24) * 1.72, 0.2, Math.sin(i * TAU / 24) * 1.72]), bn, { line: 0.012 });
    // side ballast bottles, crown shackle and chain
    for (const a of [0.78, 2.36, 3.92, 5.5]) { R.add('bell', X(lathe([[0, 0.55], [0.12, 0.5], [0.17, 0.36], [0.17, -0.4], [0.1, -0.5], [0, -0.5]], 14), [Math.cos(a) * 1.8, 0.6, Math.sin(a) * 1.8]), ir); R.add('bell', X(tor(0.175, 0.03, 16, 6), [Math.cos(a) * 1.8, 0.72, Math.sin(a) * 1.8], [HP, 0, 0]), br, { line: 0.012 }); }
    R.add('bell', lathe([[0.46, 2.2], [0.46, 2.42], [0.3, 2.5], [0.2, 2.72]], 20), ir); R.add('bell', X(tor(0.24, 0.075, 20, 8), [0, 2.92, 0]), br);
    for (let i = 0; i < 44; i++) R.add('bell', X(tor(0.13, 0.045, 12, 6), [0, 3.2 + i * 0.3, 0], [0, i % 2 ? HP : 0, 0], [0.8, 1.35, 1]), '#6b7f78', { line: 0.016 });
    // underside: lit well, two hatch leaves, a ladder that drops
    R.add('bell', X(cyl(1.56, 1.56, 0.04, 34), [0, 0.12, 0]), '#ffbe6a', { glow: 0.7, line: 0 });
    for (const [n, k] of [['hL', -1], ['hR', 1]]) { R.bone(n, 'bell', 0, 0.0, 1.5 * k); const half = new T.CylinderGeometry(1.5, 1.5, 0.09, 26, 1, false, k > 0 ? -HP : HP, Math.PI); R.add(n, X(half, [0, 0, -1.5 * k]), ir); R.add(n, X(box(0.7, 0.05, 0.12, 0.02), [0, -0.07, -0.75 * k]), co, { line: 0.012 }); }
    R.bone('ladder', 'bell', 1.15, 0, 0); for (const z of [-0.26, 0.26]) R.add('ladder', X(cyl(0.035, 0.035, 2.7, 8), [0, -1.25, z]), br); for (let i = 0; i < 8; i++) R.add('ladder', X(cyl(0.028, 0.028, 0.52, 8), [0, -0.12 - i * 0.33, 0], [HP, 0, 0]), bn, { line: 0.012 });
    // landing legs, splayed clear of the way in
    for (let i = 0; i < 4; i++) { const a = i * HP + HP / 2, c = Math.cos(a), s = Math.sin(a); R.add('base', tube([[c * 1.5, Y + 0.1, s * 1.5, 0.09], [c * 1.95, 1.6, s * 1.95, 0.085], [c * 2.25, 0.12, s * 2.25, 0.1]], 9, 12), ir); R.add('base', X(cyl(0.24, 0.32, 0.12, 14), [c * 2.27, 0.06, s * 2.27]), br); R.add('base', X(tor(0.11, 0.03, 12, 6), [c * 1.98, 1.5, s * 1.98], [HP, 0, 0]), co, { line: 0.012 }); }
    // alarm beacon
    R.bone('beacon', 'bell', 0, 2.56, 0); for (const k of [0, Math.PI]) R.add('beacon', X(sph(0.12, 10, 8), [Math.cos(k) * 0.42, 0, Math.sin(k) * 0.42]), C.coral, { glow: 1.2, line: 0.012 });
    return R.build(9, 6);
  }
  function bell() {
    const I = once('bell', bellRig).spawn({ rim: 0.35, paint: 0.5, scale: 0.6 }), b = I.b, inner = K.glow('#ffb65e', 5.5, 0.4), red = K.glow(C.coral, 13, 0); inner.position.set(0, 2.2, 0); red.position.set(0, 5.4, 0); I.root.add(inner, red);
    const spill = new T.Mesh(once('spill', () => { const g = new T.CylinderGeometry(1.4, 2.5, 2.7, 40, 1, true); g.translate(0, 1.36, 0); return g; }), new T.ShaderMaterial({ transparent: true, depthWrite: false, side: T.DoubleSide, blending: T.AdditiveBlending, uniforms: { k: { value: 0 }, t: K.U.uTime }, vertexShader: 'varying vec2 u; varying vec3 n; varying vec3 v; void main(){ u=uv; vec4 m=modelViewMatrix*vec4(position,1.); n=normalize(normalMatrix*normal); v=normalize(-m.xyz); gl_Position=projectionMatrix*m; }', fragmentShader: 'uniform float k,t; varying vec2 u; varying vec3 n; varying vec3 v; void main(){ float e=pow(abs(dot(n,v)),1.4); float s=.75+.25*sin(u.x*44.+t*.8)*sin(u.x*17.-t*.5); gl_FragColor=vec4(vec3(1.,.66,.3), k*.3*e*s*pow(u.y,.8)); }' }));
    spill.renderOrder = 4; I.root.add(spill); let o = 0, al = 0; const hBell = K.halo('#ffb65e', 5, 0.2); hBell.position.set(0, 3.7, 0); I.root.add(hBell);
    function update(dt, st = {}) {
      dt = Math.min(dt || 0, 0.1); const t = st.t || 0; o = damp(o, st.open ? 1 : 0, 1.6, dt || 9); al = damp(al, st.alarm ? 1 : 0, 3, dt || 9);
      b.bell.rotation.set(0.014 * Math.sin(t * 0.8) + 0.012 * al * Math.sin(t * 9), 0, 0.016 * Math.sin(t * 0.63)); b.bell.position.y = 2.7 + 0.03 * Math.sin(t * 0.7);
      b.hL.rotation.x = 1.75 * smooth(0, 0.8, o); b.hR.rotation.x = -1.75 * smooth(0, 0.8, o); b.ladder.scale.set(1, Math.max(0.01, smooth(0.45, 1, o)), 1);
      b.beacon.rotation.y = t * lerp(0.3, 5.5, al); const fl = 0.5 + 0.5 * Math.sin(t * 5.5); inner.intensity = 0.4 + 1.5 * o; inner.radius = 5.5 + 3 * o; inner.position.y = lerp(2.3, 1.9, o); red.intensity = al * (0.25 + 0.65 * fl); I.u.uGlow.value = 1 + 0.55 * o + 0.3 * al * fl; spill.material.uniforms.k.value = o; spill.visible = o > 0.01; hBell.material.opacity = 0.16 + 0.22 * o;
    }
    update(0, {}); return { root: I.root, update, glow: inner, mesh: I.mesh, dispose() { I.root.removeFromParent(); inner.dispose(); red.dispose(); I.dispose(); spill.material.dispose(); hBell.material.dispose(); } };
  }

  FS.artStation = { station, pump, bell, WALL };
})();
