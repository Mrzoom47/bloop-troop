// Water, lamp, title scene and portraits.
(function () {
  'use strict';
  const FS = globalThis.FS, T = globalThis.THREE, K = FS.artkit, C = K.C;
  const { X, sph, box, cyl, tor, cone, lathe, tube, ext, clamp, lerp, smooth, rng, TAU } = K;
  const HP = Math.PI / 2;
  const diver = (id) => FS.artDivers.diver(id), creature = (id) => FS.artCreatures.creature(id);

  // Particles that wrap round the camera on the GPU: one draw call, no per-frame work.
  function motes(n, span, color, size, rise, drift, opacity) {
    const g = new T.BufferGeometry(), p = new Float32Array(n * 3), s = new Float32Array(n), r = rng(n);
    for (let i = 0; i < n; i++) { p[i * 3] = r() * span; p[i * 3 + 1] = r() * span * 0.6; p[i * 3 + 2] = r() * span; s[i] = 0.4 + r() * r() * 1.6; }
    g.setAttribute('position', new T.BufferAttribute(p, 3)); g.setAttribute('s', new T.BufferAttribute(s, 1));
    const m = new T.ShaderMaterial({
      transparent: true, depthWrite: false, blending: T.AdditiveBlending,
      uniforms: { t: K.U.uTime, span: { value: span }, c: { value: new T.Color(color) }, size: { value: size }, rise: { value: rise }, drift: { value: new T.Vector2(...drift) }, o: { value: opacity }, map: { value: K.textures().halo } },
      vertexShader: `attribute float s; uniform float t, span, size, rise; uniform vec2 drift; varying float a;
        void main(){ vec3 b = vec3(span, span*.6, span); vec3 p = position + vec3(drift.x*t + sin(t*.5+position.z*3.)*.25, rise*t*(.5+s*.5), drift.y*t + cos(t*.4+position.x*3.)*.25);
          p = mod(p - cameraPosition + b*.5, b) - b*.5 + cameraPosition; vec4 v = viewMatrix*vec4(p,1.); float d = -v.z;
          a = smoothstep(span*.5, span*.2, d)*smoothstep(.4, 1.6, d)*step(0., p.y)*(.55+.45*sin(t*1.3+position.x*9.)); gl_Position = projectionMatrix*v; gl_PointSize = min(size*s*600./max(d,.1), 40.); }`,
      fragmentShader: 'uniform sampler2D map; uniform vec3 c; uniform float o; varying float a; void main(){ gl_FragColor = vec4(c, texture2D(map, gl_PointCoord).a*a*o); }',
    });
    const q = new T.Points(g, m); q.frustumCulled = false; q.renderOrder = 6; return q;
  }

  const WATER = {
    none: { fog: '#0b3339', far: 33, near: 3, sky: '#5fa8a6', gnd: '#0c2022', hemi: 0.62, ca: 0.42, mote: 420, col: '#a9dcd2', op: 0.55 },
    brownout: { fog: '#0c2426', far: 28, near: 2, sky: '#6d8a7a', gnd: '#120f0a', hemi: 0.4, ca: 0.22, mote: 420, col: '#d9bd8c', op: 0.5 },
    silt: { fog: '#2b3a2c', far: 21, near: 1, sky: '#8d9a6a', gnd: '#1c1a10', hemi: 0.62, ca: 0.15, mote: 1300, col: '#cdbb84', op: 0.75 },
    cold: { fog: '#12404f', far: 32, near: 3, sky: '#8fd0e6', gnd: '#0b1d2a', hemi: 0.66, ca: 0.6, mote: 800, col: '#e6fbff', op: 0.85 },
  };
  function environment(scene, mod) {
    const w = WATER[mod] || WATER.none, root = new T.Group(); K.hookScene(scene);
    scene.fog = new T.Fog(w.fog, w.near, w.far); scene.background = new T.Color(w.fog);
    const h = new T.HemisphereLight(w.sky, w.gnd, w.hemi); root.add(h);
    const m = motes(w.mote, 18, w.col, 0.055, mod === 'cold' ? -0.12 : 0.05, mod === 'cold' ? [0.9, 0.35] : [0.14, 0.09], w.op); root.add(m); scene.add(root); K.U.uCaustic.value = w.ca;
    return { root, far: w.far, update(dt, t) { if (typeof t === 'number') K.U.uTime.value = t; }, dispose() { root.removeFromParent(); m.geometry.dispose(); m.material.dispose(); h.dispose(); } };
  }

  // Warm helmet lamp: a shadowed spot along +X and a soft beam that thins with distance.
  function lamp() {
    const root = new T.Group(), s = new T.SpotLight('#ffe0b8', 60, 20, 0.92, 0.85, 0.35), aim = new T.Object3D(); aim.position.set(6, -1.5, 0); root.add(s, aim); s.target = aim;
    s.castShadow = true; s.shadow.mapSize.set(1024, 1024); s.shadow.camera.near = 0.25; s.shadow.bias = -0.0012; s.shadow.normalBias = 0.03; s.shadow.radius = 3;
    const g = new T.ConeGeometry(0.62, 1, 36, 12, true); g.translate(0, -0.5, 0); g.rotateZ(HP); // apex at the origin, opening along +X
    const m = new T.ShaderMaterial({ transparent: true, depthWrite: false, side: T.DoubleSide, blending: T.AdditiveBlending, uniforms: { t: K.U.uTime, k: { value: 1 } },
      vertexShader: 'varying float d; varying vec3 n; varying vec3 v; varying vec3 o; void main(){ d=abs(position.x); o=position; vec4 q=modelViewMatrix*vec4(position,1.); n=normalize(normalMatrix*normal); v=normalize(-q.xyz); gl_Position=projectionMatrix*q; }',
      fragmentShader: 'uniform float t,k; varying float d; varying vec3 n; varying vec3 v; varying vec3 o; void main(){ float e=pow(abs(dot(n,v)),2.2); float s=.8+.2*sin(atan(o.y,o.z)*7.+t*.6)*sin(d*18.-t*1.1); gl_FragColor=vec4(vec3(1.,.8,.5), k*.13*e*s*pow(1.-d,2.)*smoothstep(0.,.06,d)); }' });
    const b = new T.Mesh(g, m); b.renderOrder = 3; b.frustumCulled = false; root.add(b);
    const api = { root, light: s, beam: b, setRange(u) { s.distance = u * 1.35; s.intensity = 12 + u * 0.95; b.scale.set(u * 0.62, u * 0.62, u * 0.62); aim.position.set(6, -1.5, 0); }, update(dt, st) { const t = (st && st.t) || K.U.uTime.value; m.uniforms.k.value = 0.94 + 0.06 * Math.sin(t * 7) * Math.sin(t * 3.1); }, dispose() { root.removeFromParent(); s.shadow.map?.dispose(); s.dispose(); g.dispose(); m.dispose(); } };
    api.setRange(16); return api;
  }

  // ------------------------------------------------------------------ title
  function bubbleField(n, seed, box3) {
    const A = new K.Acc(0.1); A.add(sph(1, 12, 9), '#8fd9d2', { glow: 0.75, line: 0 }); A.add(X(sph(1, 7, 5), [-0.38, 0.45, 0.68], [0, 0, 0], 0.17), '#f2fffb', { glow: 1, line: 0 });
    const g = A.geometry(), mat = K.inkMat({ transparent: true, rim: 0.5, rimC: '#b9fff2', paint: 0 }); mat.opacity = 0.45; mat.depthWrite = false;
    const im = new T.InstancedMesh(g, mat, n), r = rng(seed), q = Array.from({ length: n }, () => ({ x: lerp(box3[0], box3[1], r()), z: lerp(box3[4], box3[5], r()), k: r(), v: 0.05 + r() * 0.11, s: 0.025 + r() * r() * 0.13, w: r() * 9 })), m = new T.Matrix4(); im.frustumCulled = false;
    return { mesh: im, update(t) { q.forEach((b, i) => { const k = (b.k + t * b.v) % 1, s = b.s * smooth(0, 0.08, k) * (1 + 0.5 * k); m.makeScale(s, s * (1 + 0.08 * Math.sin(t * 5 + b.w)), s); m.setPosition(b.x + 0.22 * Math.sin(t * 0.9 + b.w + k * 6), lerp(box3[2], box3[3], k), b.z); im.setMatrixAt(i, m); }); im.instanceMatrix.needsUpdate = true; }, dispose() { g.dispose(); mat.dispose(); im.dispose(); } };
  }
  function seabed() {
    const A = new K.Acc(0.03), r = rng(8), g = new T.PlaneGeometry(60, 34, 60, 34); g.rotateX(-HP); K.deform(g, (v) => { v.y = 0.16 * Math.sin(v.x * 0.7 + 1) * Math.sin(v.z * 0.6) + 0.05 * Math.sin(v.x * 2.1 + v.z) - 0.05 - 0.35 * smooth(4, 12, v.z) + 0.8 * smooth(-7, -14, v.z); if (Math.hypot(v.x - 1.6, v.z) < 4.5) v.y = Math.min(v.y, 0); }); A.add(g, '#2b7773', { line: 0 });
    const rock = (x, z, s, c) => A.add(X(K.deform(sph(1, 12, 9), (v) => { v.multiplyScalar(1 + 0.16 * Math.sin(v.x * 5 + x) * Math.sin(v.y * 4 + z)); }), [x, s * 0.25, z], [0, x, 0.2], [s * 1.2, s * 0.8, s]), c);
    for (const [x, z, s, c] of [[-7.5, -5, 1.7, '#1f4f52'], [-5.6, -6.6, 1.1, '#28595a'], [8.8, -5.5, 2.1, '#1f4f52'], [6.4, -7.5, 1.4, '#28595a'], [7, 2.4, 0.5, '#55776c'], [-3.6, 2.2, 0.36, '#55776c'], [-6.8, 0.8, 0.55, '#44685f']]) rock(x, z, s, c);
    // broken station pillars in the distance
    for (const [x, z, h, t] of [[-9, -10, 6.5, 0.06], [-4.6, -12, 8, -0.05], [11, -10, 7, -0.09], [6.2, -13, 9, 0.04]]) { const m = K.mat([x, 0, z], [0, 0, t]); for (const [q, c] of [[lathe([[0.95, 0], [0.95, 0.6], [0.62, 0.9], [0.55, h - 0.8], [0.85, h - 0.4], [0.85, h]], 14), '#24565a']]) A.add(q, c, { m }); for (const y of [h * 0.3, h * 0.6]) A.add(X(tor(0.62, 0.09, 18, 6), [0, y, 0], [HP, 0, 0]), '#6f8a7e', { m }); }
    for (let i = 0; i < 26; i++) { const x = (r() - 0.5) * 22, z = r() < 0.5 ? -3.6 - r() * 5 : 2.6 + r() * 1.5, h = 0.4 + r() * 0.9, a = r() * 6; if (z > 0 && Math.abs(x - 2) < 4.6) continue; for (let k = 0; k < 4; k++) A.add(tube([[x + Math.cos(a + k * 1.6) * 0.1, 0, z + Math.sin(a + k * 1.6) * 0.1, 0.05], [x + Math.cos(a + k) * 0.25, h * 0.5, z + Math.sin(a + k) * 0.2, 0.07], [x + Math.cos(a + k * 1.3) * 0.34, h * (0.8 + 0.2 * (k % 2)), z, 0.012]], 6, 8, 0.4), i % 3 ? '#3f8a55' : '#d0623f', { line: 0.014, grad: [i % 3 ? '#a7c65a' : '#ffb08a', 1, 0.2, h] }); }
    return A.geometry();
  }
  // Six on stage, each with a job and a habit; one more, far back, who is not on the crew list.
  function titleScene() {
    const scene = new T.Scene(); K.hookScene(scene); scene.fog = new T.Fog('#0f4a4d', 9, 27); scene.background = new T.Color('#0f4a4d');
    scene.add(new T.HemisphereLight('#a5ded6', '#173a38', 0.95)); const key = new T.DirectionalLight('#ffdfae', 1.9); key.position.set(-3, 7, 7); key.castShadow = true; key.shadow.mapSize.set(2048, 2048); Object.assign(key.shadow.camera, { left: -8, right: 9, top: 7, bottom: -3, near: 1, far: 24 }); key.shadow.normalBias = 0.03; scene.add(key);
    const back = new T.DirectionalLight('#5fe0dc', 0.9); back.position.set(4, 4, -6); scene.add(back);
    const bg = seabed(), bm = K.inkMat({ paint: 0.6, scale: 0.25 }), bed = new T.Mesh(bg, bm); bed.receiveShadow = true; scene.add(bed);
    const crew = new T.Group(); scene.add(crew); const bell = FS.artStation.bell(); bell.root.position.set(1.8, 0, -4.8); bell.root.rotation.y = HP; crew.add(bell.root);
    // id, x, z, facing (0 = to camera), size
    const CAST = [['brack', 3.45, -1.2, -0.2, 1.14], ['skerry', -0.95, 0.3, 0.35, 1], ['wick', 1.2, 1.15, 0.1, 1.02], ['bubs', 2.35, 0.95, -0.15, 1.02], ['fenwick', 0.42, -0.9, 0.15, 1.06], ['tilly', 4.2, 0.4, -0.5, 1]];
    const people = CAST.map(([id, x, z, a, s], i) => { const d = diver(id); d.root.scale.setScalar(s); d.mesh.material.userData.u.uGlow.value = 0.45; crew.add(d.root); return { id, d, x, z, a, i }; });
    const lurk = creature('brined-wick'); lurk.root.position.set(5.7, 0, -8.8); lurk.root.rotation.y = -HP - 0.35; lurk.root.scale.setScalar(1.15); scene.add(lurk.root);
    const bub = bubbleField(70, 5, [-3.5, 7.5, -0.6, 7, -4, 2.6]); scene.add(bub.mesh); const m = motes(260, 16, '#c9fff0', 0.05, 0.12, [0.1, 0], 0.6); scene.add(m);
    const camera = new T.PerspectiveCamera(30, 16 / 9, 0.1, 60); let last = 0, warm = false;
    function update(t, aspect = 16 / 9) {
      const dt = clamp(t - last, 0, 0.05); last = t; K.U.uTime.value = t; K.U.uCaustic.value = 0.7;
      const tall = aspect < 0.9, beat = t % 14;
      for (const p of people) {
        const o = p.d.root, k = t + p.i * 1.7, hopT = (k * 0.42) % 3, hop = hopT < 0.5 ? Math.sin(hopT * TAU) : 0; let speed = 0, y = 0, x = p.x, z = p.z, a = p.a, crank = false, mood = 'happy', sprint = false;
        if (p.id === 'skerry') { speed = 0.95; x += 0.28 * Math.sin(t * 0.9); y = 0.06 * Math.abs(Math.sin(t * 4)); sprint = Math.sin(t * 0.5) > 0; }
        if (p.id === 'wick') { y = Math.max(0, hop) * 0.34; a += 0.25 * Math.sin(t * 0.8); }
        if (p.id === 'bubs') { y = Math.max(0, hop) * 0.2; a += 0.2 * Math.sin(k); }
        if (p.id === 'tilly') { a += 0.3 * Math.sin(k * 0.6); }
        if (p.id === 'brack') { a += 0.1 * Math.sin(k * 0.5); mood = beat > 10 ? 'worried' : 'calm'; }
        if (p.id === 'fenwick') { mood = beat > 9.5 && beat < 12.5 ? 'worried' : 'calm'; a += beat > 9.5 && beat < 12.5 ? 1.5 * smooth(9.5, 10.2, beat) * (1 - smooth(11.8, 12.5, beat)) : 0; }
        o.position.set(x, y, z); o.rotation.y = -HP + a; p.d.update(dt, { speed, sprint, crank, mood, t: k, wave: p.id === 'wick' || p.id === 'bubs' });
      }
      bell.update(warm ? dt : 9, { open: true, alarm: false, t }); warm = true; lurk.update(dt, { state: 'frozen', speed: 0, t }); bub.update(t);
      // wide: crew right, calm left third.  tall: crew fills the upper half.
      camera.aspect = aspect; camera.fov = tall ? 34 : 30; const sway = 0.12 * Math.sin(t * 0.22);
      if (tall) { const d = 6.7 / (Math.tan(17 * Math.PI / 180) * Math.max(0.42, aspect) * 2) + 0.6; camera.position.set(1.65 + sway, 2.0, d); camera.lookAt(1.65, 1.15 - d * 0.16, 0); }
      else { const d = Math.max(11.2, 19.5 / aspect); camera.position.set(-0.4 + sway, 1.9, d); camera.lookAt(-0.4, 1.5, 0); }
      camera.updateProjectionMatrix();
    }
    update(0);
    return { scene, camera, update, dispose() { for (const p of people) p.d.dispose(); bell.dispose(); lurk.dispose(); bub.dispose(); bg.dispose(); bm.dispose(); m.geometry.dispose(); m.material.dispose(); key.shadow.map?.dispose(); key.dispose(); } };
  }

  // ------------------------------------------------------------------ portraits
  const FRAME = { skerry: [1.14, 1.62], brack: [1.02, 1.75], fenwick: [1.08, 1.6], wick: [0.98, 1.75], bubs: [0.8, 1.55], tilly: [1.24, 1.65], 'brined-skerry': [0.85, 2.5], 'brined-brack': [1.3, 3.0], 'brined-fenwick': [1.5, 3.1], 'brined-wick': [2.15, 3.9], 'brined-bubs': [1.2, 2.7], 'brined-tilly': [1.45, 2.9] };
  function portraitScene(id) {
    const evil = String(id).startsWith('brined-'), who = evil ? id.slice(7) : id, data = FS.data?.divers?.find((d) => d.id === who), scene = new T.Scene(); K.hookScene(scene);
    const base = new T.Color(evil ? '#0a2529' : '#17575a'); if (!evil && data) base.lerp(new T.Color(data.trim), 0.1); scene.background = base; scene.fog = new T.Fog(base.getHex(), 9, 16);
    scene.add(new T.HemisphereLight(evil ? '#6fa7a5' : '#c4efe6', '#1a3836', evil ? 2.7 : 1.25)); const key = new T.DirectionalLight(evil ? '#c9e6d4' : '#ffe2b5', evil ? 6.4 : 2.6); key.position.set(evil ? -2 : 3, evil ? 1 : 4, evil ? 4 : 4); scene.add(key); const rim = new T.DirectionalLight(evil ? '#ff5a3c' : '#6ff0e6', evil ? 1.1 : 1); rim.position.set(-3, 3, -4); scene.add(rim);
    const A = new K.Acc(0.03); A.add(X(cyl(1.5, 1.62, 0.16, 40), [0, -0.08, 0]), evil ? '#1b3d3f' : '#2b7b7b'); A.add(X(tor(1.5, 0.05, 44, 6), [0, 0.0, 0], [HP, 0, 0]), evil ? '#6b705c' : C.bone); A.add(X(tor(1.7, 0.16, 48, 8), [0, 1.25, -1.9]), evil ? '#273a3b' : '#357f80'); A.add(X(cyl(1.62, 1.62, 0.04, 48), [0, 1.25, -1.95], [HP, 0, 0]), evil ? '#0b2023' : '#134b50', { line: 0 }); for (let i = 0; i < 12; i++) A.add(X(sph(0.07, 8, 6), [Math.cos(i * TAU / 12) * 1.7, 1.25 + Math.sin(i * TAU / 12) * 1.7, -1.76]), evil ? '#7d7a62' : C.brass, { line: 0.016 });
    const g = A.geometry(), gm = K.inkMat({ paint: 0.6 }), set = new T.Mesh(g, gm); scene.add(set);
    const d = evil ? creature(id) : diver(id); scene.add(d.root); const camera = new T.PerspectiveCamera(26, 1, 0.1, 40), [cy, size] = FRAME[id] || [1, 2.2], D = size / 2 / Math.tan(13 * Math.PI / 180) * 1.04; camera.position.set(0, cy + D * 0.07, D); camera.lookAt(0, cy, 0); set.rotation.y = 0;
    const bub = evil ? null : bubbleField(14, 3, [-1.2, 1.2, -0.3, 3, -1.4, -0.7]); if (bub) scene.add(bub.mesh); let last = 0;
    function update(t) { const dt = clamp(t - last, 0, 0.05); last = t; K.U.uTime.value = t; K.U.uCaustic.value = 0.35; d.root.rotation.y = -HP + 0.5 + (evil ? 0.05 * Math.sin(t * 0.3) : 0.16 * Math.sin(t * 0.7)); d.update(dt, evil ? { state: 'patrol', speed: 0, t, hop: 0.4, air: false } : { speed: 0, t, mood: Math.sin(t * 0.45) > -0.3 ? 'happy' : 'calm', wave: Math.sin(t * 0.45) > 0.75 }); bub?.update(t); }
    update(0); return { scene, camera, update, dispose() { d.dispose(); g.dispose(); gm.dispose(); bub?.dispose(); } };
  }

  FS.artScenes = { environment, lamp, titleScene, portraitScene };
})();
