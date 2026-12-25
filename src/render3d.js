/* Bloop Troop: third-person 3D renderer. Art comes from FS.art; anything missing gets a plain placeholder. */
(function () {
  'use strict';
  const FS = (globalThis.FS ||= {});
  const T3 = globalThis.THREE;

  const S = 1 / 24;                 // sim pixels to world units
  const TILE = 2;                   // world units per tile
  const WALL_H = 3.4;
  const CAM_DIST = 4.6, CAM_R = 0.28, SHOULDER = 0.65;
  const PITCH_MIN = -35 * Math.PI / 180, PITCH_MAX = 40 * Math.PI / 180;
  const PI = Math.PI, TAU = PI * 2;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const lerp = (a, b, t) => a + (b - a) * t;
  const ease = (rate, dt) => 1 - Math.exp(-rate * dt);
  const angleDiff = (a, b) => { let d = (a - b) % TAU; if (d > PI) d -= TAU; if (d < -PI) d += TAU; return d; };

  const warned = new Set();
  function safe(label, fn) {
    try { return fn(); } catch (e) {
      if (!warned.has(label)) { warned.add(label); console.warn('render: ' + label, e); }
      return undefined;
    }
  }

  // The diver this screen belongs to, and the one the camera is on (a teammate while spectating).
  const mine = (run) => run.world.crew.find((d) => d.isPlayer && d.slot === run.localSlot) || run.world.crew[0];
  const subject = (run) => (run.viewing && run.world.crew.includes(run.viewing) ? run.viewing : mine(run));

  let renderer = null, canvas = null, composer = null, passes = null;
  let cssW = 960, cssH = 540, time = 0, buildMs = 0;
  const cfg = { quality: 'medium', fov: 62, sens: 1, invertY: false };
  const cam = { yaw: 0, pitch: -0.2, dist: CAM_DIST, side: SHOULDER, fov: 62, sneak: 0, sprint: 0, shake: 0 };
  let camera = null, level = null, title = null;
  let prev = new WeakMap();

  /* ====================================================================== placeholders */

  const DIVER_COL = { skerry: 0xff5a3c, brack: 0xd9a441, fenwick: 0xefe3c8, wick: 0xc86bd6, bubs: 0x8fe0b0, tilly: 0x5aa9ff };
  const CREATURE_COL = { hagmaw: 0xff3d8b, hark: 0x7df9ff, lampwife: 0xe8ff5a, veil: 0x7df9ff, tallyman: 0xe8ff5a, stiltmother: 0xff3d8b };

  function kit() {
    const owned = [], root = new T3.Group();
    const mat = (color, extra) => { const m = new T3.MeshLambertMaterial(Object.assign({ color }, extra)); owned.push(m); return m; };
    const mesh = (geo, m, x, y, z, parent) => {
      owned.push(geo);
      const o = new T3.Mesh(geo, m);
      o.position.set(x || 0, y || 0, z || 0);
      o.castShadow = true;
      (parent || root).add(o);
      return o;
    };
    return { root, mat, mesh, dispose: () => owned.forEach((o) => o.dispose()) };
  }

  const stub = {
    diver(id) {
      const k = kit(), body = new T3.Group(); k.root.add(body);
      const suit = k.mat(DIVER_COL[id] ?? 0xefe3c8), dark = k.mat(0x10272b), glass = k.mat(0x0a1416, { emissive: 0x6fd8e0, emissiveIntensity: 0.7 });
      const brass = k.mat(0xa07c34);
      k.mesh(new T3.CylinderGeometry(0.3, 0.22, 0.62, 8), suit, 0, 0.92, 0, body);
      k.mesh(new T3.CylinderGeometry(0.36, 0.36, 0.1, 8), brass, 0, 1.24, 0, body);
      k.mesh(new T3.CylinderGeometry(0.2, 0.25, 0.34, 10), brass, 0, 1.45, 0, body);
      k.mesh(new T3.SphereGeometry(0.2, 10, 6, 0, TAU, 0, PI / 2), brass, 0, 1.62, 0, body);
      k.mesh(new T3.TorusGeometry(0.1, 0.03, 6, 14), dark, 0.23, 1.45, 0, body).rotation.y = PI / 2;
      k.mesh(new T3.CircleGeometry(0.09, 14), glass, 0.235, 1.45, 0, body).rotation.y = PI / 2;
      k.mesh(new T3.BoxGeometry(0.22, 0.56, 0.42), dark, -0.34, 0.98, 0, body);
      for (const z of [-0.4, 0.4]) {
        k.mesh(new T3.BoxGeometry(0.15, 0.62, 0.15), suit, 0.02, 0.9, z, body).rotation.x = z < 0 ? 0.18 : -0.18;
        k.mesh(new T3.BoxGeometry(0.18, 0.14, 0.16), brass, 0.02, 0.56, z * 1.14, body);
      }
      const legs = [-0.16, 0.16].map((z) => {
        const leg = k.mesh(new T3.BoxGeometry(0.2, 0.6, 0.2), suit, 0, 0.32, z, body);
        k.mesh(new T3.BoxGeometry(0.34, 0.13, 0.24), dark, 0.05, -0.27, 0, leg);
        return leg;
      });
      const lampAnchor = new T3.Object3D(); lampAnchor.position.set(0.3, 1.72, 0); body.add(lampAnchor);
      let walk = 0;
      return {
        root: k.root, lampAnchor, dispose: k.dispose,
        update(dt, s) {
          walk += dt * 9 * s.speed;
          legs.forEach((l, i) => { l.rotation.z = Math.sin(walk + i * PI) * 0.6 * Math.min(1, s.speed); });
          body.scale.y = lerp(body.scale.y, s.sneak || s.crank ? 0.75 : 1, ease(10, dt));
          body.rotation.z = lerp(body.rotation.z, s.down ? PI / 2 : s.sprint ? -0.18 : 0, ease(8, dt));
          body.position.y = s.down ? 0.35 : 0;
        }
      };
    },
    creature(id) {
      if (String(id).startsWith('brined-')) {
        const k = kit(), twin = String(id).slice(7);
        const skin = k.mat(new T3.Color(DIVER_COL[twin] ?? 0xefe3c8).multiplyScalar(0.28)), crust = k.mat(0x8d8a76);
        const salt = k.mat(0x0a0a0a, { emissive: 0xd8fff2 });
        const tall = { skerry: 0.7, brack: 1.2, fenwick: 1.1, wick: 1.7, bubs: 1.3, tilly: 1.5 }[twin] || 1;
        const wide = { brack: 1.8, bubs: 1.9, wick: 0.55, tilly: 0.7 }[twin] || 1;
        const g = new T3.Group(); k.root.add(g);
        k.mesh(new T3.CylinderGeometry(0.28 * wide, 0.36 * wide, 1.3 * tall, 9), skin, 0, 0.75 * tall, 0, g);
        k.mesh(new T3.SphereGeometry(0.34, 12, 10), skin, 0.08, 1.55 * tall, 0, g);
        for (const z of [-0.12, 0.12]) k.mesh(new T3.SphereGeometry(0.055, 8, 6), salt, 0.4, 1.57 * tall, z, g);
        for (let i = 0; i < 7; i++) k.mesh(new T3.ConeGeometry(0.1, 0.4, 5), crust, -0.25 * wide, 0.5 * tall + i * 0.17 * tall, Math.sin(i * 2.4) * 0.3 * wide, g).rotation.z = 0.9;
        return { root: k.root, dispose: k.dispose, update(dt, s) { g.rotation.z = s.state === 'chase' || s.state === 'lunge' ? -0.3 : Math.sin(s.t * 1.3) * 0.04; } };
      }
      const k = kit(), col = CREATURE_COL[id] ?? 0xff3d8b;
      const skin = k.mat(0x1a3338), lit = k.mat(0x0a0a0a, { emissive: col });
      const eye = (x, y, z, r) => k.mesh(new T3.SphereGeometry(r || 0.08, 8, 6), lit, x, y, z);
      if (id === 'stiltmother') {
        for (let i = 0; i < 5; i++) { const a = i / 5 * TAU; k.mesh(new T3.CylinderGeometry(0.06, 0.1, 5, 6), skin, Math.cos(a) * 1.3, 2.5, Math.sin(a) * 1.3).rotation.z = Math.cos(a) * 0.15; }
        k.mesh(new T3.SphereGeometry(0.7, 12, 10), skin, 0, 4.9, 0); eye(0.6, 4.9, 0.2, 0.14); eye(0.6, 4.9, -0.2, 0.14);
      } else if (id === 'veil') {
        k.mesh(new T3.SphereGeometry(0.6, 16, 8, 0, TAU, 0, PI / 2), k.mat(0x2b7078, { transparent: true, opacity: 0.55, emissive: 0x1a5560 }), 0, 1.3, 0);
        for (let i = 0; i < 6; i++) k.mesh(new T3.CylinderGeometry(0.02, 0.02, 0.9, 4), lit, Math.cos(i) * 0.35, 0.85, Math.sin(i) * 0.35);
      } else if (id === 'tallyman') {
        k.mesh(new T3.SphereGeometry(0.75, 14, 8), skin, 0, 0.6, 0).scale.y = 0.55;
        for (let i = 0; i < 3; i++) k.mesh(new T3.SphereGeometry(0.28, 10, 8), k.mat(0x8a7b52), -0.2 + i * 0.15, 1.1, (i - 1) * 0.4);
        for (let i = 0; i < 6; i++) k.mesh(new T3.CylinderGeometry(0.05, 0.05, 0.8, 5), skin, (i % 3 - 1) * 0.45, 0.3, i < 3 ? 0.8 : -0.8).rotation.x = i < 3 ? -0.6 : 0.6;
        eye(0.7, 0.75, 0.2); eye(0.7, 0.75, -0.2);
      } else if (id === 'lampwife') {
        const hidden = k.mat(0x10262a, { transparent: true, opacity: 0.05, depthWrite: false });
        const body = k.mesh(new T3.SphereGeometry(0.75, 12, 10), hidden, -0.6, 0.8, 0);
        const lure = k.mesh(new T3.TorusGeometry(0.18, 0.06, 8, 16), k.mat(0xd9a441, { emissive: 0x6b4c10 }), 0, 0.4, 0);
        return { root: k.root, dispose: k.dispose, update(dt, s) { const up = s.state !== 'idle' && s.state !== 'rest'; hidden.opacity = up ? 0.95 : 0.05; body.position.x = up ? 0 : -0.6; lure.rotation.y += dt * 2; } };
      } else {
        const long = id === 'hark';
        const b = k.mesh(new T3.SphereGeometry(0.5, 14, 10), skin, -0.2, 1, 0); b.scale.set(long ? 2.4 : 1.6, long ? 0.6 : 1, long ? 0.5 : 0.9);
        k.mesh(new T3.ConeGeometry(0.3, 0.8, 6), skin, -1.2, 1, 0).rotation.z = PI / 2;
        if (!long) { k.mesh(new T3.BoxGeometry(0.5, 0.18, 1.1), skin, 0.55, 0.65, 0); eye(0.5, 1.2, 0.25); eye(0.5, 1.2, -0.25); }
        else { eye(0.7, 1.2, 0.35, 0.14); eye(0.7, 1.2, -0.35, 0.14); }
      }
      return { root: k.root, dispose: k.dispose, update(dt, s) { k.root.children[0].rotation.x = Math.sin(s.t * (2 + s.speed * 6)) * 0.08; } };
    },
    pump() {
      const k = kit();
      const brass = k.mat(0xa07c34), lamp = k.mat(0x111111, { emissive: 0xff5a3c });
      k.mesh(new T3.CylinderGeometry(0.55, 0.65, 1.1, 14), k.mat(0x2a5559), 0, 0.55, 0);
      const wheel = k.mesh(new T3.TorusGeometry(0.45, 0.08, 8, 20), brass, 0, 0.85, 0.68);
      k.mesh(new T3.BoxGeometry(0.06, 0.82, 0.08), brass, 0, 0, 0, wheel); k.mesh(new T3.BoxGeometry(0.82, 0.06, 0.08), brass, 0, 0, 0, wheel);
      k.mesh(new T3.SphereGeometry(0.16, 10, 8), lamp, 0, 1.32, 0);
      const light = new T3.PointLight(0xff5a3c, 4, 7, 2); light.position.y = 1.7; k.root.add(light);
      return {
        root: k.root, dispose: k.dispose,
        update(dt, s) {
          if (s.cranking) wheel.rotation.z += dt * 6;
          lamp.emissive.set(s.done ? 0x7df9ff : 0xff5a3c); light.color.copy(lamp.emissive);
        }
      };
    },
    bell() {
      const k = kit(), metal = k.mat(0x8a7b52), warm = k.mat(0x0a0a0a, { emissive: 0xffc46b, emissiveIntensity: 0 });
      k.mesh(new T3.SphereGeometry(1.3, 20, 10, 0, TAU, 0, PI / 2), metal, 0, 1.5, 0);
      k.mesh(new T3.CylinderGeometry(1.3, 1.4, 0.3, 20), metal, 0, 1.4, 0);
      for (let i = 0; i < 4; i++) { const a = PI / 4 + i * PI / 2; k.mesh(new T3.CylinderGeometry(0.09, 0.09, 1.4, 8), metal, Math.cos(a) * 1.1, 0.7, Math.sin(a) * 1.1); }
      k.mesh(new T3.CylinderGeometry(0.07, 0.07, 8, 6), metal, 0, 6.6, 0);
      k.mesh(new T3.CircleGeometry(0.9, 20), warm, 0, 1.22, 0).rotation.x = PI / 2;
      const light = new T3.PointLight(0xffc46b, 3, 12, 2); light.position.y = 1.0; k.root.add(light);
      return { root: k.root, dispose: k.dispose, update(dt, s) { warm.emissiveIntensity = s.open ? 1 : 0.1; light.intensity = s.open ? 14 + (s.alarm ? Math.sin(s.t * 6) * 5 : 0) : 3; } };
    },
    pickup() {
      const k = kit();
      const o = k.mesh(new T3.TorusGeometry(0.18, 0.06, 8, 16), k.mat(0xd9a441, { emissive: 0x6b4c10 }), 0, 0.4, 0);
      return { root: k.root, dispose: k.dispose, update(dt) { o.rotation.y += dt * 2; } };
    },
    flare() {
      const k = kit();
      k.mesh(new T3.SphereGeometry(0.14, 8, 6), k.mat(0x111111, { emissive: 0xff6a8a }), 0, 0.15, 0);
      const light = new T3.PointLight(0xff5a6a, 12, 10, 2); light.position.y = 0.6; k.root.add(light);
      return { root: k.root, dispose: k.dispose, update(dt, s) { light.intensity = 10 + Math.sin((s?.t || 0) * 23) * 3; } };
    },
    station(world) {
      const k = kit(), m4 = new T3.Matrix4(), col = new T3.Color();
      const at = (x, y) => (x < 0 || y < 0 || x >= world.w || y >= world.h ? 0 : world.tiles[y * world.w + x]);
      const floors = [], walls = [], water = [], weed = [];
      for (let y = 0; y < world.h; y++) {
        for (let x = 0; x < world.w; x++) {
          const t = at(x, y);
          if (t) { floors.push([x, y]); if (t === 2) water.push([x, y]); if (t === 3) weed.push([x, y]); continue; }
          let edge = false;
          for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) if (at(x + i, y + j)) edge = true;
          if (edge) walls.push([x, y]);
        }
      }
      const inst = (geo, mat, list, place) => {
        const im = new T3.InstancedMesh(geo, mat, list.length);
        list.forEach((p, i) => { place(p, i); im.setMatrixAt(i, m4); });
        k.root.add(im);
        return im;
      };
      const flat = new T3.PlaneGeometry(TILE, TILE).rotateX(-PI / 2);
      const box = new T3.BoxGeometry(TILE, WALL_H, TILE), trim = new T3.BoxGeometry(TILE + 0.04, 0.14, TILE + 0.04);
      const blade = new T3.ConeGeometry(0.12, 1.5, 5);
      const white = k.mat(0xffffff), bone = k.mat(0x8d8a76), sheet = k.mat(0x2a8a96, { transparent: true, opacity: 0.35, depthWrite: false }), leaf = k.mat(0x2f7a4a);
      const f = inst(flat, white, floors, ([x, y]) => m4.makeTranslation((x + 0.5) * TILE, 0, (y + 0.5) * TILE));
      floors.forEach(([x, y], i) => f.setColorAt(i, col.set((x + y) % 2 ? 0x18474d : 0x1d5258)));
      f.receiveShadow = true;
      inst(box, k.mat(0x1b5a5f), walls, ([x, y]) => m4.makeTranslation((x + 0.5) * TILE, WALL_H / 2, (y + 0.5) * TILE)).receiveShadow = true;
      inst(trim, bone, walls, ([x, y]) => m4.makeTranslation((x + 0.5) * TILE, WALL_H, (y + 0.5) * TILE));
      inst(flat, sheet, water, ([x, y]) => m4.makeTranslation((x + 0.5) * TILE, 0.12, (y + 0.5) * TILE));
      const blades = [];
      weed.forEach(([x, y]) => { for (let i = 0; i < 5; i++) blades.push([x + 0.2 + ((i * 0.37 + x * 0.13) % 0.6), y + 0.2 + ((i * 0.53 + y * 0.29) % 0.6)]); });
      inst(blade, leaf, blades, ([x, y]) => m4.makeTranslation(x * TILE, 0.7, y * TILE));
      k.owned = [flat, box, trim, blade];
      return { root: k.root, dispose() { k.dispose(); k.owned.forEach((g) => g.dispose()); k.root.children.forEach((c) => c.dispose?.()); }, update() {} };
    },
    environment(scene, modifier) {
      const fog = { brownout: [0x02090b, 0.07], silt: [0x141d14, 0.085], cold: [0x041a26, 0.055] }[modifier] || [0x031418, 0.048];
      scene.background = new T3.Color(fog[0]);
      scene.fog = new T3.FogExp2(fog[0], fog[1]);
      const hemi = new T3.HemisphereLight(0x6fb8c0, 0x0a1a18, modifier === 'brownout' ? 0.5 : 0.95);
      scene.add(hemi);
      const n = 500, pos = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) { pos[i * 3] = Math.random() * 24 - 12; pos[i * 3 + 1] = Math.random() * 4; pos[i * 3 + 2] = Math.random() * 24 - 12; }
      const geo = new T3.BufferGeometry(); geo.setAttribute('position', new T3.BufferAttribute(pos, 3));
      const mat = new T3.PointsMaterial({ color: 0xcfe8e0, size: 0.03, transparent: true, opacity: 0.45, depthWrite: false });
      const points = new T3.Points(geo, mat); points.frustumCulled = false; scene.add(points);
      return {
        update(dt, t) {
          if (camera) points.position.set(Math.round(camera.position.x / 24) * 24, Math.sin(t * 0.2) * 0.3, Math.round(camera.position.z / 24) * 24);
        },
        dispose() { scene.remove(points, hemi); geo.dispose(); mat.dispose(); hemi.dispose(); }
      };
    },
    lamp() {
      const root = new T3.Group();
      const light = new T3.SpotLight(0xffe2ae, 110, 16, 0.72, 0.6, 1.4);
      light.castShadow = true;
      light.shadow.bias = -0.002;
      light.shadow.camera.near = 0.3;
      light.target.position.set(6, -1.6, 0);
      root.add(light, light.target);
      return { root, setRange(u) { light.distance = u * 1.25; }, update() {}, dispose() { light.shadow.dispose(); light.dispose(); } };
    },
    titleScene() {
      const scene = new T3.Scene(), camera2 = new T3.PerspectiveCamera(40, 16 / 9, 0.1, 80);
      scene.background = new T3.Color(0x04191d);
      scene.fog = new T3.FogExp2(0x04191d, 0.05);
      const sun = new T3.DirectionalLight(0xffe2c0, 2.2); sun.position.set(3, 6, 5);
      scene.add(sun, new T3.HemisphereLight(0x7fd0d8, 0x06100f, 1.2));
      const crew = Object.keys(DIVER_COL).map((id, i) => {
        const d = stub.diver(id);
        d.root.position.set(-0.6 + i * 0.85, 0, (i % 2) * -0.8);
        d.root.rotation.y = -PI / 2 + (i - 1.5) * 0.15;
        scene.add(d.root);
        return d;
      });
      const bell = stub.bell(); bell.root.position.set(1.5, 0, -4); scene.add(bell.root);
      const maw = stub.creature('hagmaw'); maw.root.position.set(4.6, 0.8, -2); maw.root.rotation.y = -PI * 0.8; scene.add(maw.root);
      return {
        scene, camera: camera2,
        update(t, aspect) {
          camera2.position.set(Math.sin(t * 0.15) * 0.3, 2.2, aspect < 0.9 ? 12 : 7.5);
          camera2.lookAt(aspect < 0.9 ? 1.4 : -0.4, aspect < 0.9 ? -0.4 : 1.2, 0);
          crew.forEach((d, i) => { d.update(0.016, { speed: 0.25, t: t + i }); d.root.position.y = Math.abs(Math.sin(t * 2 + i)) * 0.12; });
          bell.update(0.016, { open: true, t });
          maw.update(0.016, { speed: 0.4, t });
          maw.root.position.x = 4.6 + Math.sin(t * 0.4) * 0.6;
        },
        dispose() { [...crew, bell, maw].forEach((m) => m.dispose()); sun.dispose(); }
      };
    },
    portraitScene(id) {
      const scene = new T3.Scene(), camera2 = new T3.PerspectiveCamera(30, 1, 0.1, 30);
      const sun = new T3.DirectionalLight(0xffe2c0, 2.4); sun.position.set(3, 4, 2);
      scene.add(sun, new T3.HemisphereLight(0x7fd0d8, 0x06100f, 1.3));
      const twin = String(id).startsWith('brined-');
      const d = twin ? stub.creature(id) : stub.diver(id); scene.add(d.root);
      camera2.position.set(twin ? 5 : 3.6, 1.7, twin ? 2.2 : 1.6); camera2.lookAt(0, twin ? 1.1 : 0.95, 0);
      return { scene, camera: camera2, update(t) { d.update(0.016, { speed: 0, state: 'idle', t }); d.root.rotation.y = Math.sin(t * 0.7) * 0.35; }, dispose() { d.dispose(); sun.dispose(); } };
    }
  };

  /* Ask the art module first; a missing or throwing factory gets the placeholder. */
  function make(kind, ...args) {
    const art = FS.art;
    if (art && typeof art[kind] === 'function') {
      const made = safe('art.' + kind, () => art[kind](...args));
      const ok = made && (kind === 'environment' || made.root || made.scene);
      if (ok) return made;
    }
    return stub[kind](...args);
  }
  function update(model, ...args) {
    if (!model?.update || model.broken) return;
    try { model.update(...args); } catch (e) { model.broken = true; console.warn('render: art update failed', e); }
  }

  /* ====================================================================== meters and effects */

  // A ring floating over each pump that fills as it is cranked.
  function makeMeter(scene) {
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const tex = new T3.CanvasTexture(c);
    tex.colorSpace = T3.SRGBColorSpace;
    const mat = new T3.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, fog: false, toneMapped: false });
    const sprite = new T3.Sprite(mat);
    sprite.scale.setScalar(0.85);
    sprite.visible = false;
    scene.add(sprite);
    let shown = -1;
    return {
      sprite,
      set(progress) {
        const step = Math.round(clamp(progress, 0, 1) * 100);
        if (step === shown) return;
        shown = step;
        const g = c.getContext('2d');
        g.clearRect(0, 0, 128, 128);
        g.beginPath(); g.arc(64, 64, 54, 0, TAU); g.fillStyle = 'rgba(2,16,19,.82)'; g.fill();
        g.lineWidth = 14; g.strokeStyle = '#1b5a5f'; g.beginPath(); g.arc(64, 64, 44, 0, TAU); g.stroke();
        g.strokeStyle = step >= 100 ? '#7df9ff' : '#ff5a3c'; g.beginPath(); g.arc(64, 64, 44, -PI / 2, -PI / 2 + TAU * step / 100); g.stroke();
        g.fillStyle = '#efe3c8'; g.font = '900 40px "Big Shoulders Stencil Display","Bahnschrift",sans-serif';
        g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(step), 64, 67);
        tex.needsUpdate = true;
      },
      dispose() { scene.remove(sprite); tex.dispose(); mat.dispose(); }
    };
  }

  // Expanding rings on the floor, with a low glowing wall so they read from behind the diver.
  function wave(x, z, radius, color, secs, opts) {
    const g = new T3.Group();
    const mat = new T3.MeshBasicMaterial({ color, transparent: true, opacity: 0, depthWrite: false, side: T3.DoubleSide, blending: T3.AdditiveBlending });
    const flat = new T3.Mesh(new T3.RingGeometry(0.93, 1, 64).rotateX(-PI / 2), mat);
    const wall = new T3.Mesh(new T3.CylinderGeometry(1, 1, opts?.height || 0.5, 64, 1, true), mat.clone());
    flat.position.y = 0.16; wall.position.y = (opts?.height || 0.5) / 2 + 0.1;
    g.add(flat, wall);
    g.position.set(x, 0, z);
    g.visible = false;
    level.scene.add(g);
    level.waves.push({ g, flat, wall, radius, secs, age: -(opts?.delay || 0), warn: opts?.delay || 0 });
  }

  function dropWave(w) {
    level.scene.remove(w.g);
    for (const m of [w.flat, w.wall]) { m.geometry.dispose(); m.material.dispose(); }
  }

  function updateWaves(dt) {
    level.waves = level.waves.filter((w) => {
      w.age += dt;
      if (w.age >= w.secs) { dropWave(w); return false; }
      w.g.visible = true;
      let r, a;
      if (w.age < 0) {
        // warning: a small flickering collar that tightens before the wave leaves
        const u = 1 + w.age / w.warn;
        r = 1.6 - u * 0.9;
        a = 0.35 + 0.35 * Math.sin(u * 40);
      } else {
        const u = w.age / w.secs;
        r = Math.max(0.2, w.radius * (w.warn ? u : 1 - (1 - u) * (1 - u)));
        a = 0.85 * (1 - u * u);
      }
      w.g.scale.set(r, 1, r);
      w.flat.material.opacity = a;
      w.wall.material.opacity = a * 0.22;
      return true;
    });
  }

  // Brined Fenwick: a tightening collar while he draws breath, then the wave at its true radius.
  function updateSonar(run) {
    for (const c of run.world.creatures) {
      if (c.id !== 'brined-fenwick') continue;
      let q = level.sonar.get(c);
      if (!q) {
        const make2 = (geo, k) => {
          const m = new T3.Mesh(geo, new T3.MeshBasicMaterial({ color: 0x7df9ff, transparent: true, opacity: 0, depthWrite: false, side: T3.DoubleSide, blending: T3.AdditiveBlending, fog: false }));
          m.userData.k = k;
          return m;
        };
        const g = new T3.Group();
        const flat = make2(new T3.RingGeometry(0.94, 1, 96).rotateX(-PI / 2), 1), wall = make2(new T3.CylinderGeometry(1, 1, 1.7, 96, 1, true), 0.2);
        flat.position.y = 0.18; wall.position.y = 0.95;
        g.add(flat, wall);
        level.scene.add(g);
        level.sonar.set(c, q = { g, parts: [flat, wall] });
      }
      q.g.visible = c.state === 'ping';
      if (!q.g.visible) continue;
      const reach = (FS.data.creatures[c.id]?.sight || 420) * S;
      const warning = !(c.ring > 0);
      const r = warning ? 0.7 + Math.max(0, c.t) * 1.4 : Math.max(0.3, c.ring * S);
      const a = warning ? 0.45 + 0.35 * Math.sin(time * 34) : 0.95 - 0.55 * clamp(r / reach, 0, 1);
      q.g.position.set(c.x * S, 0, c.y * S);
      q.g.scale.set(r, 1, r);
      for (const m of q.parts) m.material.opacity = a * m.userData.k;
    }
  }

  // Brined Tilly is only dangerous where she comes down: the shadow swells as she drops.
  function updateShadows(run) {
    for (const c of run.world.creatures) {
      if (c.id !== 'brined-tilly') continue;
      let q = level.shadows.get(c);
      if (!q) {
        const disc = new T3.Mesh(new T3.CircleGeometry(1, 32).rotateX(-PI / 2), new T3.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.5, depthWrite: false }));
        const rim = new T3.Mesh(new T3.RingGeometry(0.86, 1, 32).rotateX(-PI / 2), new T3.MeshBasicMaterial({ color: 0xff5a3c, transparent: true, depthWrite: false }));
        disc.add(rim);
        level.scene.add(disc);
        level.shadows.set(c, q = { disc, rim });
      }
      const m = level.creatures.get(c);
      const hunting = c.state === 'chase' || c.state === 'patrol';
      q.disc.visible = !!m?.root.visible && hunting;
      if (!q.disc.visible) continue;
      // 0 as she takes off, 1 as she lands.
      const beat = c.air ? clamp((c.hop || 0) / 0.32, 0, 1) : 1;
      q.disc.position.set(m.root.position.x, 0.15, m.root.position.z);
      q.disc.scale.setScalar(0.45 + 0.6 * beat);
      q.disc.material.opacity = 0.25 + 0.45 * beat;
      q.rim.material.opacity = c.state === 'chase' && beat > 0.6 ? 0.9 : 0.2;
    }
  }

  /* ====================================================================== post processing */

  const OUTLINE = {
    uniforms: { tDiffuse: { value: null }, tMask: { value: null }, px: { value: null }, on: { value: 0 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
    fragmentShader: [
      'uniform sampler2D tDiffuse; uniform sampler2D tMask; uniform vec2 px; uniform float on; varying vec2 vUv;',
      'void main(){ vec4 c=texture2D(tDiffuse,vUv); if(on>0.0){ vec2 m=texture2D(tMask,vUv).rg; vec2 n=m;',
      'for(int i=0;i<8;i++){ float a=float(i)*0.7853981; n=max(n,texture2D(tMask,vUv+vec2(cos(a),sin(a))*px*3.0).rg); }',
      'vec2 e=clamp(n-m,0.0,1.0);',
      'c.rgb+=on*(e.r*vec3(1.6,0.12,0.45)+e.g*vec3(0.25,1.3,1.5)+m.r*vec3(0.14,0.01,0.05)+m.g*vec3(0.01,0.09,0.1)); }',
      'gl_FragColor=c; }'
    ].join('\n')
  };
  const VIGNETTE = {
    uniforms: { tDiffuse: { value: null }, red: { value: 0 }, dark: { value: 0.55 } },
    vertexShader: OUTLINE.vertexShader,
    fragmentShader: [
      'uniform sampler2D tDiffuse; uniform float red; uniform float dark; varying vec2 vUv;',
      'void main(){ vec4 c=texture2D(tDiffuse,vUv); float d=length((vUv-0.5)*vec2(1.15,1.0));',
      'c.rgb*=1.0-dark*smoothstep(0.35,0.85,d);',
      'c.rgb=mix(c.rgb,vec3(0.62,0.07,0.05),clamp(red*smoothstep(0.22,0.72,d),0.0,0.85));',
      'gl_FragColor=c; }'
    ].join('\n')
  };

  function buildComposer() {
    composer = new T3.EffectComposer(renderer);
    const render = new T3.RenderPass(new T3.Scene(), new T3.PerspectiveCamera());
    const outline = new T3.ShaderPass(OUTLINE);
    const bloom = new T3.UnrealBloomPass(new T3.Vector2(256, 256), 0.34, 0.35, 0.82);
    const output = new T3.OutputPass();
    const smaa = new T3.SMAAPass();
    const vignette = new T3.ShaderPass(VIGNETTE);
    [render, outline, bloom, output, smaa, vignette].forEach((p) => composer.addPass(p));
    const mask = new T3.WebGLRenderTarget(4, 4);
    outline.uniforms.tMask.value = mask.texture;
    outline.uniforms.px.value = new T3.Vector2(1, 1);
    outline.enabled = false;
    passes = { render, outline, bloom, smaa, vignette, mask };
  }

  const pixelScale = () => {
    const d = window.devicePixelRatio || 1;
    return cfg.quality === 'low' ? Math.min(d, 2) * 0.75 : cfg.quality === 'medium' ? Math.min(d, 1.25) : Math.min(d, 2);
  };

  function resize() {
    if (!renderer) return;
    cssW = Math.max(1, window.innerWidth); cssH = Math.max(1, window.innerHeight);
    const s = pixelScale();
    renderer.setPixelRatio(s);
    renderer.setSize(cssW, cssH, false);
    composer.setPixelRatio(s);
    composer.setSize(cssW, cssH);
    const w = Math.max(4, Math.round(cssW * s / 2)), h = Math.max(4, Math.round(cssH * s / 2));
    passes.mask.setSize(w, h);
    passes.outline.uniforms.px.value.set(0.5 / w, 0.5 / h);
    if (camera) { camera.aspect = cssW / cssH; camera.updateProjectionMatrix(); }
  }

  function applyQuality() {
    if (!renderer) return;
    const low = cfg.quality === 'low';
    const shadows = !low;
    passes.bloom.enabled = !low;
    if (renderer.shadowMap.enabled !== shadows) {
      renderer.shadowMap.enabled = shadows;
      level?.scene.traverse((o) => { for (const m of [].concat(o.material || [])) m.needsUpdate = true; });
    }
    level?.lamp.root.traverse((o) => {
      if (!o.isLight || !o.shadow) return;
      const size = cfg.quality === 'high' ? 2048 : 1024;
      if (o.shadow.mapSize.x !== size) { o.shadow.mapSize.set(size, size); o.shadow.map?.dispose(); o.shadow.map = null; }
    });
    resize();
  }

  function configure(next) {
    const q = next?.quality !== undefined && next.quality !== cfg.quality;
    Object.assign(cfg, next);
    if (q) applyQuality();
  }

  function init(cv) {
    canvas = cv;
    renderer = new T3.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = T3.PCFShadowMap;
    renderer.info.autoReset = false;
    camera = new T3.PerspectiveCamera(cfg.fov, 1, 0.1, 90);
    camera.rotation.order = 'YXZ';
    safe('art.init', () => FS.art?.init?.(renderer));
    buildComposer();
    applyQuality();
  }

  /* ====================================================================== level */

  function lampRange(run) {
    const mod = run?.world?.modifier;
    const scale = mod === 'brownout' ? 0.65 : mod === 'silt' ? 0.85 : 1;
    return 380 * (1 + 0.15 * (run?.perms?.lens || 0)) * scale;
  }

  const solidAt = (world, x, z) => {
    const tx = Math.floor(x / TILE), ty = Math.floor(z / TILE);
    return tx < 0 || ty < 0 || tx >= world.w || ty >= world.h || world.tiles[ty * world.w + tx] === 0;
  };
  function blocked(world, x, z, r) {
    return solidAt(world, x - r, z - r) || solidAt(world, x + r, z - r) || solidAt(world, x - r, z + r) || solidAt(world, x + r, z + r);
  }
  // How far a ball of radius CAM_R can travel from (x, z) along a unit direction before touching a wall.
  function march(world, x, z, dx, dz, len) {
    const STEP = 0.06;
    let free = 0;
    for (let d = STEP; d < len + STEP; d += STEP) {
      const k = Math.min(d, len);
      if (blocked(world, x + dx * k, z + dz * k, CAM_R)) break;
      free = k;
    }
    return free;
  }

  // Virtual lights: art lights are hidden and copied into a fixed pool, so the shader light count never changes.
  function harvest(model, key) {
    model.root?.traverse((o) => {
      if (o.isPointLight && !o.userData.pooled) { o.userData.pooled = true; level.lights.push({ light: o, key }); }
    });
  }

  function add(kind, ...args) {
    const model = make(kind, ...args);
    level.scene.add(model.root);
    harvest(model, model);
    model.root.traverse((o) => { if (o.isMesh && (kind === 'diver' || kind === 'creature')) o.castShadow = true; });
    return model;
  }

  function drop(model) {
    if (!model || !level) return;
    unfade(model);
    model.fadeMats?.forEach((m) => m.dispose());
    level.scene.remove(model.root);
    level.lights = level.lights.filter((l) => l.key !== model);
    safe('dispose', () => model.dispose?.());
  }

  function outlineLayer(model, layer) {
    model.root.traverse((o) => { if (o.isMesh) o.layers.enable(layer); });
  }

  function disposeLevel() {
    if (!level) return;
    const L = level;
    for (const m of [...L.divers.values(), ...L.creatures.values(), ...L.pumps.values(), ...L.pickups.values(), ...L.flares.values(), L.bell, L.station]) drop(m);
    safe('lamp.dispose', () => { L.scene.remove(L.lamp.root); L.lamp.dispose?.(); });
    safe('env.dispose', () => L.env?.dispose?.());
    L.pool.forEach((l) => l.dispose());
    L.meters.forEach((m) => m.dispose());
    L.waves.forEach(dropWave);
    L.waves = [];
    L.fx.dispose();
    // Sweep up anything a factory left behind. Disposing something shared only means it uploads again.
    L.scene.traverse((o) => {
      o.geometry?.dispose();
      for (const m of [].concat(o.material || [])) m.dispose();
      if (o.isLight) { o.shadow?.dispose(); o.dispose?.(); }
    });
    L.scene.clear();
    L.masks.forEach((m) => m.dispose());
    renderer.renderLists.dispose();
    level = null;
    prev = new WeakMap();
  }

  function disposeTitle() {
    if (!title) return;
    safe('title.dispose', () => title.dispose?.());
    title = null;
    renderer.renderLists.dispose();
  }

  function makeFx(scene) {
    const N = 240, pos = new Float32Array(N * 3).fill(-50), life = new Float32Array(N), vel = new Float32Array(N * 3);
    const geo = new T3.BufferGeometry(); geo.setAttribute('position', new T3.BufferAttribute(pos, 3));
    const c = document.createElement('canvas'); c.width = c.height = 32;
    const g = c.getContext('2d'); g.strokeStyle = '#fff'; g.lineWidth = 3; g.beginPath(); g.arc(16, 16, 12, 0, TAU); g.stroke();
    const tex = new T3.CanvasTexture(c);
    const mat = new T3.PointsMaterial({ map: tex, color: 0xd8f6ee, size: 0.14, transparent: true, depthWrite: false });
    const points = new T3.Points(geo, mat); points.frustumCulled = false; scene.add(points);
    const ringGeo = new T3.RingGeometry(0.94, 1, 40).rotateX(-PI / 2);
    const rings = [0, 1, 2, 3].map(() => {
      const m = new T3.Mesh(ringGeo, new T3.MeshBasicMaterial({ color: 0xefe3c8, transparent: true, opacity: 0, depthWrite: false }));
      m.visible = false; scene.add(m);
      return { m, t: 0, r: 1 };
    });
    let next = 0, nr = 0;
    return {
      bubbles(x, y, z, n, spread, rise) {
        for (let i = 0; i < n; i++) {
          const k = next = (next + 1) % N;
          pos.set([x + (Math.random() - 0.5) * spread, y + Math.random() * 0.3, z + (Math.random() - 0.5) * spread], k * 3);
          vel.set([(Math.random() - 0.5) * 0.3, (rise || 0.8) * (0.6 + Math.random() * 0.8), (Math.random() - 0.5) * 0.3], k * 3);
          life[k] = 1 + Math.random();
        }
      },
      ring(x, z, r) { const q = rings[nr = (nr + 1) % rings.length]; q.t = 0.7; q.r = r; q.m.position.set(x, 0.14, z); q.m.visible = true; },
      update(dt) {
        for (let k = 0; k < N; k++) {
          if (life[k] <= 0) continue;
          life[k] -= dt;
          for (let a = 0; a < 3; a++) pos[k * 3 + a] += vel[k * 3 + a] * dt;
          if (life[k] <= 0) pos[k * 3 + 1] = -50;
        }
        geo.attributes.position.needsUpdate = true;
        for (const q of rings) {
          if (!q.m.visible) continue;
          q.t -= dt;
          const u = 1 - Math.max(0, q.t) / 0.7;
          q.m.scale.setScalar(0.3 + q.r * u);
          q.m.material.opacity = (1 - u) * 0.5;
          if (q.t <= 0) q.m.visible = false;
        }
      },
      dispose() { geo.dispose(); mat.dispose(); tex.dispose(); ringGeo.dispose(); rings.forEach((q) => q.m.material.dispose()); }
    };
  }

  // Face the first view down the longest open line from the bell.
  function openYaw(world) {
    const x = world.bell.x * S, z = world.bell.y * S;
    let best = 0, bd = -1;
    for (let i = 0; i < 16; i++) {
      const a = i / 16 * TAU, d = march(world, x, z, Math.cos(a), Math.sin(a), 30);
      if (d > bd) { bd = d; best = a; }
    }
    return best;
  }

  function prepare(run) {
    if (!renderer || !run?.world) return;
    if (level && level.world === run.world) return;
    const t0 = performance.now();
    disposeTitle();
    disposeLevel();
    const world = run.world, scene = new T3.Scene();
    level = {
      world, scene, lights: [], pool: [], divers: new Map(), creatures: new Map(), pumps: new Map(), pickups: new Map(), flares: new Map(),
      fog: 34, hurt: new WeakMap(), happyUntil: 0, lampShrink: 1, meters: new Map(), waves: [], shadows: new Map(), sonar: new Map(),
      masks: [0xff0000, 0x00ff00].map((c) => new T3.MeshBasicMaterial({ color: c, fog: false, depthTest: false, depthWrite: false, side: T3.DoubleSide, blending: T3.AdditiveBlending, transparent: true }))
    };
    level.env = make('environment', scene, world.modifier);
    if (level.env?.root && !level.env.root.parent) scene.add(level.env.root);
    level.station = add('station', world);
    level.bell = add('bell');
    level.bell.root.position.set(world.bell.x * S, 0, world.bell.y * S);
    level.bell.root.traverse((o) => { o.castShadow = false; }); // divers stand under it; its shadow would swallow the lamp
    for (const p of world.pumps) {
      const m = add('pump');
      m.root.position.set(p.x * S, 0, p.y * S);
      // The wheel is on the model's +Z side; turn it to the pump's first standing spot.
      m.root.rotation.y = PI / 2 - (p.face ?? Math.atan2(world.bell.y - p.y, world.bell.x - p.x));
      outlineLayer(m, 2);
      level.pumps.set(p, m);
      const meter = makeMeter(scene);
      meter.sprite.position.set(p.x * S, 2.35, p.y * S);
      level.meters.set(p, meter);
    }
    level.lamp = make('lamp');
    scene.add(level.lamp.root);
    for (let i = 0; i < 3; i++) {
      const l = new T3.PointLight(0xffffff, 0, 1, 2);
      scene.add(l);
      level.pool.push(l);
    }
    level.rim = new T3.PointLight(0x9fe8e0, 3, 5, 2); // keeps your own diver readable from behind
    scene.add(level.rim);
    level.fx = makeFx(scene);
    const fog = scene.fog;
    if (fog) level.fog = clamp(fog.isFogExp2 ? 2.2 / Math.max(0.001, fog.density) : fog.far, 22, 48);
    syncEntities(run);

    cam.yaw = openYaw(world);
    cam.pitch = -0.2;
    cam.dist = CAM_DIST; cam.side = SHOULDER; cam.sneak = cam.sprint = cam.shake = cam.hold = 0; cam.ease = null;
    applyQuality();
    safe('compile', () => renderer.compile(scene, camera));
    buildMs = performance.now() - t0;
  }

  // Create and remove models as the sim adds and removes things.
  function syncEntities(run) {
    const world = run.world;
    for (const [d, m] of level.divers) if (!world.crew.includes(d) || m.diverId !== d.id) { drop(m); level.divers.delete(d); }
    for (const d of world.crew) {
      if (level.divers.has(d)) continue;
      const m = add('diver', d.id);
      m.diverId = d.id;
      level.divers.set(d, m);
    }
    for (const [c, m] of level.creatures) if (!world.creatures.includes(c)) { drop(m); level.creatures.delete(c); }
    for (const c of world.creatures) {
      if (level.creatures.has(c)) continue;
      const m = add('creature', c.id);
      outlineLayer(m, 1);
      level.creatures.set(c, m);
    }
    for (const p of world.pickups) {
      const m = level.pickups.get(p);
      if (p.taken) { if (m) { drop(m); level.pickups.delete(p); } continue; }
      if (!m) { const n = add('pickup'); n.root.position.set(p.x * S, 0, p.y * S); level.pickups.set(p, n); }
    }
    for (const f of world.flares) {
      if (!level.flares.has(f)) { const m = add('flare'); m.root.position.set(f.x * S, 0, f.y * S); level.flares.set(f, m); }
    }
    for (const [f, m] of level.flares) if (!world.flares.includes(f)) { drop(m); level.flares.delete(f); }
  }

  /* ====================================================================== interpolation */

  // Called by main just before every fixed sim step.
  function snapshot(run) {
    const w = run?.world;
    if (!w) return;
    const keep = (e) => { let p = prev.get(e); if (!p) prev.set(e, p = {}); p.x = e.x; p.y = e.y; };
    for (const d of w.crew) keep(d);
    for (const c of w.creatures) keep(c);
    for (const p of w.pumps) for (const c of p.checks ? Object.values(p.checks) : [p.check]) if (c) prev.set(c, { pos: c.pos });
  }

  const at = { x: 0, y: 0 };
  function lerped(e, alpha) {
    const p = prev.get(e);
    if (!p || Math.abs(p.x - e.x) + Math.abs(p.y - e.y) > 100) { at.x = e.x; at.y = e.y; }
    else { at.x = lerp(p.x, e.x, alpha); at.y = lerp(p.y, e.y, alpha); }
    // A guest's own diver is drawn easing toward where the host just put it.
    if (e.nudge) { at.x += e.nudge.x; at.y += e.nudge.y; }
    return at;
  }
  function shift(e, dx, dy) { const p = prev.get(e); if (p) { p.x += dx; p.y += dy; } }
  const checkPos = (check, alpha) => { const p = prev.get(check); return p ? lerp(p.pos, check.pos, alpha) : check.pos; };

  /* ====================================================================== player fade */

  function fadeTo(model, opacity) {
    if (opacity >= 0.999) return unfade(model);
    if (!model.fade) {
      model.fade = [];
      model.fadeMats = model.fadeMats || [];
      const cache = model.cloneCache = model.cloneCache || new Map();
      const clone = (m) => {
        let c = cache.get(m);
        if (!c) {
          c = m.clone();
          c.onBeforeCompile = m.onBeforeCompile;
          c.customProgramCacheKey = m.customProgramCacheKey;
          c.userData.base = m.opacity;
          c.transparent = true;
          c.depthWrite = false;
          cache.set(m, c);
          model.fadeMats.push(c);
        }
        return c;
      };
      model.root.traverse((o) => {
        if (!o.isMesh) return;
        const original = o.material;
        o.material = Array.isArray(original) ? original.map(clone) : clone(original);
        model.fade.push([o, original]);
      });
    }
    for (const m of model.fadeMats) m.opacity = m.userData.base * opacity;
  }
  function unfade(model) {
    if (!model?.fade) return;
    for (const [o, m] of model.fade) o.material = m;
    model.fade = null;
  }

  /* ====================================================================== frame */

  const v3 = new T3.Vector3(), v3b = new T3.Vector3();

  function diverSpeed(d) {
    const base = FS.data?.divers?.find((x) => x.id === d.id)?.speed || 170;
    return d.moving ? clamp(Math.hypot(d.vx, d.vy) / base, 0, 1.6) : 0;
  }

  function moodOf(world, d) {
    if (time < level.happyUntil) return 'happy';
    for (const c of world.creatures) {
      if (c.state !== 'stunned' && c.id !== 'lampwife' && Math.hypot(c.x - d.x, c.y - d.y) < 270) return 'worried';
    }
    return 'calm';
  }

  // Where a locked-on diver is drawn: a little closer than the standing spot, so their hands meet the wheel.
  const HOLD = 1.5;
  function updateDivers(run, alpha, dt) {
    const world = run.world, own = mine(run), eye = subject(run);
    world.crew.forEach((d) => {
      const m = level.divers.get(d);
      if (!m) return;
      const p = lerped(d, alpha);
      const pump = d.lock ? world.pumps[d.lock.pump] : null;
      if (pump) m.pump = pump;
      m.lean = lerp(m.lean ?? 0, pump && !d.down ? 1 : 0, ease(16, dt));
      let x = p.x * S, z = p.y * S;
      if (m.pump && m.lean > 0.01) {
        const dx = m.pump.x * S - x, dz = m.pump.y * S - z, gap = Math.hypot(dx, dz);
        const push = clamp(gap - HOLD, 0, 0.6) * m.lean;
        if (gap > 0.01) { x += dx / gap * push; z += dz / gap * push; }
      }
      m.root.position.set(x, 0, z);
      const speed = diverSpeed(d);
      m.speed = lerp(m.speed ?? 0, speed, ease(14, dt));
      let face = d.face;
      if (pump) face = Math.atan2(pump.y - d.y, pump.x - d.x);
      else if (d.cranking && d.pump) face = Math.atan2(d.pump.y - d.y, d.pump.x - d.x);
      else if (d.isPlayer) {
        // People turn toward where they walk, unless they are backing away from where they look.
        const look = d === own ? cam.yaw : d.face;
        face = look;
        if (speed > 0.15) {
          const heading = Math.atan2(d.vy, d.vx);
          if (Math.abs(angleDiff(heading, look)) < 1.75) face = heading;
        }
      }
      if (m.face === undefined) m.face = face;
      m.face += angleDiff(face, m.face) * ease(14, dt);
      if (!d.down) m.root.rotation.y = -m.face;
      const hurt = Math.max(0, (level.hurt.get(d) || 0) - dt * 1.5);
      level.hurt.set(d, hurt);
      if (dt > 0) update(m, dt, {
        speed: m.speed, sprint: d.sprinting && d.moving, sneak: d.sneaking, crank: d.cranking, down: d.down, hidden: d.hidden, hurt, t: time, mood: moodOf(world, d)
      });
      m.root.visible = d === eye || !d.aboard;
      if (d !== eye && !d.down && d.cranking && Math.random() < dt * 3) level.fx.bubbles(p.x * S, 1.5, p.y * S, 1, 0.2);
      if (d.down && Math.random() < dt * 2) level.fx.bubbles(p.x * S, 0.4, p.y * S, 1, 0.2);
      else if (d.moving && d.sprinting && Math.random() < dt * 12) level.fx.bubbles(p.x * S, 1.2, p.y * S, 1, 0.3);
    });
  }

  function updateCreatures(run, alpha, dt) {
    const world = run.world, pl = subject(run);
    for (const c of world.creatures) {
      const m = level.creatures.get(c);
      if (!m) continue;
      const info = FS.data.creatures[c.id] || {};
      const p = lerped(c, alpha);
      m.root.position.set(p.x * S, 0, p.y * S);
      if (m.face === undefined) m.face = c.face;
      m.face += angleDiff(c.face, m.face) * ease(10, dt);
      m.root.rotation.y = -m.face;
      const far = Math.hypot(p.x - pl.x, p.y - pl.y) * S > level.fog;
      m.root.visible = !far || world.reveal > 0;
      let noise = 0;
      for (const n of world.noises) if (Math.hypot(n.x - c.x, n.y - c.y) <= n.r) noise = 1;
      for (const d of world.crew) if (!d.down && d.noise > 25 && Math.hypot(d.x - c.x, d.y - c.y) <= d.noise) noise = Math.max(noise, clamp(d.noise / 340, 0, 1));
      m.noise = Math.max(noise, (m.noise || 0) - dt * 1.2);
      if (dt > 0 && m.root.visible) update(m, dt, { state: c.state, speed: clamp(Math.hypot(c.vx, c.vy) / (info.speed || 60), 0, 1.6), noise: m.noise, t: time, hop: c.hop, air: c.air, ring: c.ring });
    }
  }

  function updateProps(run, dt) {
    const world = run.world, me = subject(run);
    for (const [p, meter] of level.meters) {
      meter.sprite.visible = !p.done && (p.progress > 0.005 || Math.hypot(p.x - me.x, p.y - me.y) < 150);
      if (meter.sprite.visible) meter.set(p.progress);
    }
    for (const [p, m] of level.pumps) {
      if (dt <= 0) continue;
      const cranking = !p.done && p.workers > 0;
      update(m, dt, { progress: p.progress, done: p.done, cranking, t: time });
      if (p.done && Math.random() < dt * 5) level.fx.bubbles(p.x * S, 1.4, p.y * S, 1, 0.25, 1.2);
    }
    if (dt <= 0) return;
    update(level.bell, dt, { open: world.bell.open, alarm: run.phase === 'alarm', t: time });
    for (const [p, m] of level.pickups) { m.root.visible = Math.hypot(p.x - me.x, p.y - me.y) * S < level.fog; if (m.root.visible) update(m, dt, { t: time }); }
    for (const m of level.flares.values()) update(m, dt, { t: time });
    update(level.station, dt, time);
    update(level.env, dt, time);
    level.fx.update(dt);
    updateWaves(dt);
    updateShadows(run);
    updateSonar(run);
  }

  function updateCamera(run, alpha, dt, ui) {
    const world = run.world, d = subject(run);
    const p = lerped(d, alpha);
    let px = p.x * S, pz = p.y * S;
    const pump = d.lock ? world.pumps[d.lock.pump] : null;
    // Locking on swings the view round to the diver's side once; the mouse takes over at any moment.
    if (pump && !cam.locked && d === mine(run)) {
      const face = Math.atan2(pump.y - d.y, pump.x - d.x);
      const score = (yaw) => march(world, px, pz, -Math.cos(yaw), -Math.sin(yaw), CAM_DIST) - Math.abs(angleDiff(yaw, cam.yaw)) * 0.35;
      const a = face + 1.15, b = face - 1.15;
      cam.ease = { yaw: score(a) >= score(b) ? a : b, pitch: -0.3, t: 0.9 };
    }
    cam.locked = !!pump && d === mine(run);
    if (!pump && d === mine(run)) cam.ease = null;
    if (cam.ease) {
      const k = ease(7, dt);
      cam.yaw = angleDiff(cam.yaw + angleDiff(cam.ease.yaw, cam.yaw) * k, 0);
      cam.pitch += (cam.ease.pitch - cam.pitch) * k;
      cam.ease.t -= dt;
      if (cam.ease.t <= 0) cam.ease = null;
    }
    if (pump) cam.pump = pump;
    cam.hold = lerp(cam.hold || 0, pump ? 1 : 0, ease(6, dt));
    if (cam.pump && cam.hold > 0.01) {
      // Look a third of the way toward the pump so both stay in frame.
      px += (cam.pump.x * S - px) * 0.3 * cam.hold;
      pz += (cam.pump.y * S - pz) * 0.3 * cam.hold;
    }
    cam.sneak = lerp(cam.sneak, d.sneaking || d.cranking ? 1 : 0, ease(8, dt));
    cam.sprint = lerp(cam.sprint, d.sprinting && d.moving ? 1 : 0, ease(6, dt));
    const head = 1.65 - 0.5 * cam.sneak;
    const cy = Math.cos(cam.yaw), sy = Math.sin(cam.yaw), cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);

    // shoulder offset first, then the boom behind it; both pull in at once and ease back out
    const sideFree = march(world, px, pz, -sy, cy, SHOULDER);
    cam.side = Math.min(sideFree, cam.side + (sideFree - cam.side) * ease(5, dt));
    const sx = px - sy * cam.side, sz = pz + cy * cam.side;
    const boom = CAM_DIST - 0.5 * cam.sneak;
    const free = march(world, sx, sz, -cy, -sy, boom * cp) / cp;
    cam.dist = Math.min(free, cam.dist + (free - cam.dist) * ease(4, dt));

    camera.position.set(sx - cy * cp * cam.dist, clamp(head + 0.25 - sp * cam.dist, 0.35, 4.3), sz - sy * cp * cam.dist);
    cam.shake = Math.max(0, cam.shake - dt * 2.5);
    if (cam.shake > 0 && ui.shake) {
      const k = cam.shake * cam.shake * 0.09;
      camera.position.x += (Math.random() - 0.5) * k;
      camera.position.y += (Math.random() - 0.5) * k;
      camera.position.z += (Math.random() - 0.5) * k;
    }
    camera.rotation.set(cam.pitch, -cam.yaw - PI / 2, 0);
    const fov = cfg.fov + (ui.reducedMotion ? 0 : 8 * cam.sprint);
    if (Math.abs(camera.fov - fov) > 0.01 || camera.aspect !== cssW / cssH) { camera.fov = fov; camera.aspect = cssW / cssH; camera.updateProjectionMatrix(); }
    camera.updateMatrixWorld();

    const gap = Math.hypot(camera.position.x - px, camera.position.y - head, camera.position.z - pz);
    // The crew stand under the bell, so it turns ghostly whenever it would hide them.
    const bx = world.bell.x * S, bz = world.bell.y * S;
    const sx2 = camera.position.x - px, sz2 = camera.position.z - pz;
    const u = clamp(((bx - px) * sx2 + (bz - pz) * sz2) / Math.max(0.01, sx2 * sx2 + sz2 * sz2), 0, 1);
    const clear = Math.hypot(px + sx2 * u - bx, pz + sz2 * u - bz);
    level.bellFade = lerp(level.bellFade ?? 1, clear < 2.2 ? 0.14 : 1, ease(9, dt || 0.016));
    fadeTo(level.bell, level.bellFade);
    const m = level.divers.get(d);
    if (m) fadeTo(m, gap < 1.2 ? clamp((gap - 0.45) / 0.75, 0.12, 1) : 1);
    return { px, pz, d };
  }

  function updateLamp(run, me, dt) {
    const m = level.divers.get(me.d), lamp = level.lamp;
    if (m?.lampAnchor) m.lampAnchor.getWorldPosition(v3); else v3.set(me.px, 1.7, me.pz);
    // Nudge forward so the diver's own helmet does not eclipse the light.
    v3.x += Math.cos(cam.yaw) * 0.12; v3.z += Math.sin(cam.yaw) * 0.12;
    lamp.root.position.copy(v3);
    lamp.root.rotation.set(0, -cam.yaw, cam.pitch * 0.6, 'YZX');
    const target = run.world.lampScale ?? 1; // Brined Wick drinks the light when close
    level.lampShrink = lerp(level.lampShrink, target, ease(3, dt));
    const range = lampRange(run) * S * level.lampShrink;
    if (Math.abs((lamp.range || 0) - range) > 0.05) { lamp.range = range; safe('lamp.range', () => lamp.setRange?.(range)); }
    if (dt > 0) update(lamp, dt, { t: time });
  }

  function updateLights(me) {
    const list = [];
    for (const l of level.lights) {
      const o = l.light;
      o.visible = false;
      if (o.intensity <= 0) continue;
      o.updateWorldMatrix(true, false);
      o.getWorldPosition(v3b);
      const dist = Math.hypot(v3b.x - me.px, v3b.z - me.pz) - (o.distance || 6);
      let shown = true;
      for (let n = o.parent; n && shown; n = n.parent) shown = n.visible;
      // The bell's lamp hangs at head height, so lift and soften it or the diver under it burns out.
      const bell = l.key === level.bell;
      if (shown && dist < level.fog) list.push({ o, dist, x: v3b.x, y: bell ? Math.max(v3b.y, 2.7) : v3b.y, z: v3b.z, k: bell ? 0.3 : 1 });
    }
    list.sort((a, b) => a.dist - b.dist);
    level.pool.forEach((p, i) => {
      const s = list[i];
      if (!s) { p.intensity = 0; return; }
      p.position.set(s.x, s.y, s.z);
      p.color.copy(s.o.color);
      p.intensity = s.o.intensity * s.k;
      p.distance = s.o.distance || 8;
      p.decay = s.o.decay;
    });
  }

  // Ping: draw revealed creatures and pumps into a flat mask, which the outline pass turns into glowing rims.
  function renderMask(run) {
    const reveal = run.world.reveal;
    passes.outline.enabled = reveal > 0;
    if (reveal <= 0) return;
    const scene = level.scene, bg = scene.background, clear = renderer.getClearColor(new T3.Color()), alpha = renderer.getClearAlpha();
    const auto = renderer.shadowMap.autoUpdate;
    for (const [p, m] of level.pumps) m.root.traverse((o) => { if (o.isMesh) o.layers[p.done ? 'disable' : 'enable'](2); });
    scene.background = null;
    renderer.shadowMap.autoUpdate = false;
    renderer.setRenderTarget(passes.mask);
    renderer.setClearColor(0x000000, 1);
    renderer.clear();
    renderer.autoClear = false;
    for (let i = 0; i < 2; i++) {
      scene.overrideMaterial = level.masks[i];
      camera.layers.set(i + 1);
      renderer.render(scene, camera);
    }
    camera.layers.set(0);
    renderer.autoClear = true;
    renderer.setRenderTarget(null);
    renderer.setClearColor(clear, alpha);
    renderer.shadowMap.autoUpdate = auto;
    scene.overrideMaterial = null;
    scene.background = bg;
    passes.outline.uniforms.on.value = Math.min(1, reveal);
  }

  function composite(scene, cam3) {
    passes.render.scene = scene;
    passes.render.camera = cam3;
    composer.render();
  }

  function draw(run, ui, dt) {
    if (!renderer || !run?.world) return;
    prepare(run);
    ui = ui || {};
    const alpha = clamp(ui.alpha ?? 1, 0, 1);
    time += dt;
    level.own = mine(run);
    level.eye = subject(run);
    syncEntities(run);
    updateDivers(run, alpha, dt);
    updateCreatures(run, alpha, dt);
    updateProps(run, dt);
    const me = updateCamera(run, alpha, dt, ui);
    updateLamp(run, me, dt);
    updateLights(me);
    const under = Math.hypot(me.d.x - run.world.bell.x, me.d.y - run.world.bell.y) < run.world.bell.r * 1.3;
    level.rim.intensity = lerp(level.rim.intensity, under ? 0.6 : 3, ease(5, dt));
    level.rim.position.set(me.px - Math.cos(cam.yaw) * 1.1, 2.5, me.pz - Math.sin(cam.yaw) * 1.1);

    const p = mine(run);
    const low = p.seals === 1 && !p.down && run.phase !== 'cleared';
    const pulse = ui.reducedMotion ? 0.5 : 0.5 + 0.5 * Math.sin(time * 5);
    level.flash = Math.max(0, (level.flash || 0) - dt * 2);
    passes.vignette.uniforms.red.value = clamp((low ? 0.3 + 0.2 * pulse : 0) + (run.phase === 'alarm' ? 0.22 * pulse : 0) + level.flash * 0.6, 0, 0.9);
    passes.vignette.uniforms.dark.value = 0.55 + 0.2 * cam.sneak;

    renderer.info.reset();
    renderMask(run);
    composite(level.scene, camera);
  }

  function drawTitle(t) {
    if (!renderer) return;
    disposeLevel();
    if (!title) title = make('titleScene');
    const aspect = window.innerWidth / Math.max(1, window.innerHeight);
    update(title, t, aspect);
    const c = title.camera;
    if (c.aspect !== aspect) { c.aspect = aspect; c.updateProjectionMatrix(); }
    passes.outline.enabled = false;
    passes.vignette.uniforms.red.value = 0;
    passes.vignette.uniforms.dark.value = 0.4;
    renderer.info.reset();
    composite(title.scene, c);
  }

  /* ---------- crew portraits: a small second renderer copied into the menu canvases ---------- */
  let mini = null;
  const portraits = new Map();
  function portrait(ctx, diverId, size, t, silhouette) {
    if (!ctx) return;
    if (!mini) {
      mini = new T3.WebGLRenderer({ antialias: true, alpha: true });
      mini.setClearColor(0x04191d, 1);
    }
    let p = portraits.get(diverId);
    if (!p) portraits.set(diverId, p = make('portraitScene', diverId));
    const px = Math.round(size * Math.min(2, window.devicePixelRatio || 1));
    if (mini.domElement.width !== px) mini.setSize(px, px, false);
    update(p, t);
    const bg = p.scene.background;
    if (silhouette) p.scene.background = null;
    mini.setClearColor(0x04191d, silhouette ? 0 : 1);
    mini.render(p.scene, p.camera);
    p.scene.background = bg;
    ctx.drawImage(mini.domElement, 0, 0, size, size);
  }
  function closePortraits() {
    if (!portraits.size) return;
    for (const p of portraits.values()) safe('portrait.dispose', () => p.dispose?.());
    portraits.clear();
    mini.renderLists.dispose();
  }

  /* ====================================================================== events and queries */

  function onEvent(ev) {
    if (!level || !ev) return;
    const x = ev.x * S, z = ev.y * S, fx = level.fx;
    if (ev.type === 'hit') {
      const d = level.world.crew.reduce((a, b) => (Math.hypot(a.x - ev.x, a.y - ev.y) < Math.hypot(b.x - ev.x, b.y - ev.y) ? a : b));
      level.hurt.set(d, 1);
      fx.bubbles(x, 1, z, 18, 0.8, 1.4);
      if (ev.player && d === level.own) { cam.shake = 1; level.flash = 1; }
    } else if (ev.type === 'pumpdone') { fx.bubbles(x, 1.2, z, 50, 0.9, 2); fx.ring(x, z, 4); level.happyUntil = time + 2; }
    else if (ev.type === 'checkperfect') fx.bubbles(x, 1.2, z, 16, 0.8, 1.6);
    else if (ev.type === 'checkgood') fx.bubbles(x, 1.2, z, 7, 0.6);
    else if (ev.type === 'checkfail') { fx.ring(x, z, 5); cam.shake = Math.max(cam.shake, 0.4); }
    else if (ev.type === 'noise') fx.ring(x, z, Math.min(9, (ev.r || 100) * S));
    else if (ev.type === 'brass') fx.bubbles(x, 0.4, z, 5, 0.3);
    else if (ev.type === 'stun') fx.bubbles(x, 1.4, z, 12, 0.8);
    else if (ev.type === 'ability' && ev.id === 'puff') { wave(x, z, (ev.r || 140) * S, 0x8fe0b0, 0.55, { height: 0.45 }); fx.bubbles(x, 0.9, z, 40, 1.8, 1.2); }
    else if (ev.type === 'ability' && ev.id === 'tune') { wave(x, z, 2.2, 0xffe08a, 0.9); fx.bubbles(x, 1.2, z, 10, 0.6); }
    else if (ev.type === 'ability' || ev.type === 'item') { fx.ring(x, z, 3); fx.bubbles(x, 0.8, z, 14, 0.7); }
    else if (ev.type === 'burst') { wave(x, z, (ev.r || 150) * S, 0xff8a7a, 0.5, { height: 1.6 }); fx.bubbles(x, 1, z, 40, 1.6, 1.6); shakeNear(ev, 260, 0.6); }
    else if (ev.type === 'slam') { wave(x, z, (ev.r || 95) * S, 0xd9a441, 0.45, { height: 0.6 }); fx.bubbles(x, 0.2, z, 30, 2.2, 1); shakeNear(ev, 320, 0.8); }
  }

  function shakeNear(ev, range, amount) {
    const p = level.eye || level.world.crew[0];
    if (Math.hypot(p.x - ev.x, p.y - ev.y) < range) cam.shake = Math.max(cam.shake, amount);
  }

  function look(dx, dy) {
    cam.ease = null;
    cam.yaw = angleDiff(cam.yaw + dx * 0.0024 * cfg.sens, 0);
    cam.pitch = clamp(cam.pitch - dy * 0.0024 * cfg.sens * (cfg.invertY ? -1 : 1), PITCH_MIN, PITCH_MAX);
  }
  function setView(yaw, pitch) { cam.yaw = yaw; if (pitch !== undefined) cam.pitch = clamp(pitch, PITCH_MIN, PITCH_MAX); }

  // Screen position just above a diver's helmet, for name tags.
  function overhead(diver) {
    const m = level?.divers.get(diver);
    if (!m || !m.root.visible) return null;
    const at = project(m.root.position.x / S, m.root.position.z / S, 2.15);
    return at.onScreen ? at : null;
  }

  // Screen position of a sim point; used by the HUD arrows and warnings.
  function project(x, y, h) {
    v3.set(x * S, h ?? 1, y * S).applyMatrix4(camera.matrixWorldInverse);
    const behind = v3.z > -0.1;
    v3.applyMatrix4(camera.projectionMatrix);
    const sx = (v3.x + 1) / 2 * cssW, sy = (1 - v3.y) / 2 * cssH;
    return { x: sx, y: sy, behind, onScreen: !behind && sx >= 0 && sx <= cssW && sy >= 0 && sy <= cssH };
  }

  const stats = () => ({
    geometries: renderer.info.memory.geometries, textures: renderer.info.memory.textures, programs: renderer.info.programs?.length || 0,
    calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, buildMs: Math.round(buildMs),
    lights: level ? level.pool.length + 1 : 0, camDist: +cam.dist.toFixed(3), camera: camera.position.toArray().map((n) => +n.toFixed(3))
  });

  /* ---------- 2D item icons ---------- */
  const INK = '#02090b', BONE = '#efe3c8', CORAL = '#ff5a3c', CYAN = '#7df9ff', ACID = '#e8ff5a', BRASS = '#d9a441';
  function circ(g, x, y, r) { g.beginPath(); g.arc(x, y, Math.abs(r), 0, TAU); }
  function paint(g, fill, lw) {
    if (fill) { g.fillStyle = fill; g.fill(); }
    if (lw) { g.lineWidth = lw; g.strokeStyle = INK; g.stroke(); }
  }
  function box(g, x, y, w, h, r) { g.beginPath(); if (g.roundRect) g.roundRect(x, y, w, h, r); else g.rect(x, y, w, h); }
  function itemIcon(g, id, size) {
    if (!g || !(size > 0)) return;
    g.save();
    g.clearRect(0, 0, size, size);
    g.scale(size / 64, size / 64);
    g.lineJoin = 'round'; g.lineCap = 'round';
    const rect = (x, y, w, h, r, f) => { box(g, x, y, w, h, r); paint(g, f, 3); };
    const poly = (f, ...p) => { g.beginPath(); g.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]); g.closePath(); paint(g, f, 3); };
    const line = (color, lw, x0, y0, x1, y1) => { g.strokeStyle = color; g.lineWidth = lw; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke(); };
    switch (id) {
      case 'sealant':
        poly(BONE, 27, 14, 37, 14, 34, 5, 30, 5); rect(20, 14, 24, 8, 2, BRASS); rect(18, 22, 28, 36, 6, CORAL);
        rect(18, 32, 28, 14, 0, BONE); circ(g, 32, 39, 4.5); paint(g, '#2f7f86', 2); break;
      case 'airflask':
        rect(26, 6, 12, 8, 2, BRASS); rect(28, 13, 8, 6, 1, BONE); rect(19, 18, 26, 40, 12, '#2f7f86');
        line(BONE, 4, 25, 28, 25, 46); g.strokeStyle = CYAN; g.lineWidth = 2.5; circ(g, 50, 16, 4); g.stroke(); circ(g, 55, 6, 2.5); g.stroke(); break;
      case 'noisemaker':
        g.strokeStyle = ACID; g.lineWidth = 3;
        for (let r = 25; r <= 30; r += 5) { g.beginPath(); g.arc(30, 36, r, -0.6, 0.35); g.stroke(); g.beginPath(); g.arc(30, 36, r, PI - 0.35, PI + 0.6); g.stroke(); }
        poly(BRASS, 16, 46, 21, 28, 26, 22, 34, 22, 39, 28, 44, 46); rect(13, 45, 34, 7, 3, '#8a5f1e'); circ(g, 30, 55, 5); paint(g, BONE, 3); circ(g, 30, 17, 5); g.lineWidth = 3; g.strokeStyle = BONE; g.stroke(); break;
      case 'depthcharge':
        for (let i = 0; i < 8; i++) { const a = i / 8 * TAU; line(INK, 8, 32, 35, 32 + Math.cos(a) * 26, 35 + Math.sin(a) * 26); line(BONE, 3.5, 32, 35, 32 + Math.cos(a) * 25, 35 + Math.sin(a) * 25); }
        circ(g, 32, 35, 18); paint(g, '#35777b', 3.5); line(INK, 3, 14, 35, 50, 35); circ(g, 32, 27, 4); paint(g, CORAL, 2.5);
        g.fillStyle = BONE; for (let i = 0; i < 5; i++) { circ(g, 20 + i * 6, 41, 1.6); g.fill(); } break;
      case 'fins':
        for (let s = 0; s < 2; s++) {
          g.save(); g.translate(20 + s * 24, 32); g.rotate(s ? 0.22 : -0.22);
          poly(CORAL, -5, -24, 5, -24, 12, 24, 5, 20, 0, 25, -5, 20, -12, 24); rect(-7, -27, 14, 11, 5, BONE); line(INK, 2, -3, -8, -6, 17); line(INK, 2, 3, -8, 6, 17); g.restore();
        }
        break;
      case 'bigtank':
        rect(12, 12, 19, 46, 9, BRASS); rect(33, 12, 19, 46, 9, BRASS); rect(10, 28, 44, 6, 2, '#5b2b1e'); rect(10, 44, 44, 6, 2, '#5b2b1e');
        rect(18, 6, 7, 7, 1, BONE); rect(39, 6, 7, 7, 1, BONE); line(INK, 3, 25, 7, 39, 7); line(BONE, 3, 17, 18, 17, 24); break;
      case 'greased':
        line(INK, 12, 16, 50, 40, 26); line(BONE, 6, 16, 50, 40, 26); circ(g, 14, 52, 6); paint(g, CORAL, 3);
        circ(g, 42, 23, 14); paint(g, BRASS, 3.5); circ(g, 42, 23, 5); paint(g, INK, 0);
        poly(ACID, 50, 36, 56, 48, 53, 54, 47, 54, 45, 48); break;
      case 'softboots':
        poly('#7a5a8c', 18, 8, 36, 8, 36, 34, 54, 40, 56, 50, 18, 50); rect(16, 49, 42, 9, 4, BONE); rect(16, 8, 22, 8, 3, BONE);
        line(INK, 2.5, 25, 24, 34, 26); line(INK, 2.5, 25, 31, 34, 33); break;
      case 'lens':
        g.globalAlpha = 0.6; poly(ACID, 36, 26, 62, 10, 62, 54, 36, 40); g.globalAlpha = 1;
        rect(6, 40, 14, 14, 3, '#5b2b1e'); circ(g, 28, 32, 21); paint(g, BRASS, 3.5); circ(g, 28, 32, 14); paint(g, CYAN, 3);
        g.strokeStyle = BONE; g.lineWidth = 3.5; g.beginPath(); g.arc(28, 32, 9, PI, PI * 1.55); g.stroke(); break;
      case 'extraseal':
        g.beginPath(); g.arc(32, 32, 23, 0, TAU); g.lineWidth = 16; g.strokeStyle = INK; g.stroke(); g.lineWidth = 10; g.strokeStyle = CORAL; g.stroke();
        g.fillStyle = BONE; for (let i = 0; i < 8; i++) { circ(g, 32 + Math.cos(i * TAU / 8) * 23, 32 + Math.sin(i * TAU / 8) * 23, 2.6); g.fill(); }
        line(INK, 10, 32, 23, 32, 41); line(INK, 10, 23, 32, 41, 32); line(ACID, 5, 32, 23, 32, 41); line(ACID, 5, 23, 32, 41, 32); break;
      default:
        rect(14, 18, 36, 34, 4, '#8a6a34'); line(BONE, 4, 14, 30, 50, 30);
    }
    g.restore();
  }

  FS.render = {
    init, resize, draw, prepare, snapshot, configure, drawTitle, portrait, closePortraits, itemIcon, onEvent, lampRange,
    look, setView, shift, project, overhead, checkPos, stats, leave: () => disposeLevel(), yaw: () => cam.yaw, pitch: () => cam.pitch, buildTime: () => buildMs
  };
})();
