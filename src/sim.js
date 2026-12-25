(function () {
  'use strict';
  const FS = (globalThis.FS ||= {});

  const W = 46, H = 34, T = 48;
  const DIVER_R = 13, CRANK_RANGE = 62, TAU = Math.PI * 2;
  const SPOT_R = 42, LOCK_T = 0.18, MAX_PLAYERS = 4, CREW = 3;

  // ---------------------------------------------------------------- rng, math

  function rnd(run) {
    run.rng = (run.rng + 0x6D2B79F5) | 0;
    let t = Math.imul(run.rng ^ (run.rng >>> 15), 1 | run.rng);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  const irnd = (run, a, b) => a + Math.floor(rnd(run) * (b - a + 1));
  const pick = (run, list) => list[Math.floor(rnd(run) * list.length)];
  function shuffle(run, list) {
    for (let i = list.length - 1; i > 0; i--) {
      const j = Math.floor(rnd(run) * (i + 1));
      [list[i], list[j]] = [list[j], list[i]];
    }
    return list;
  }
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const angleTo = (a, b) => Math.atan2(b.y - a.y, b.x - a.x);
  function angleDiff(a, b) {
    let d = (a - b) % TAU;
    if (d > Math.PI) d -= TAU;
    if (d < -Math.PI) d += TAU;
    return d;
  }
  const data = () => FS.data;
  const diverData = (id) => data().divers.find((d) => d.id === id);
  const itemData = (id) => data().items.find((d) => d.id === id);
  const perm = (run, id) => run.perms[id] || 0;
  // Humans are always first in the crew, ordered by slot.
  const humans = (run) => run.crew.filter((d) => d.isPlayer);
  const living = (run) => run.crew.filter((d) => d.isPlayer && !d.down);
  const humanAt = (run, slot) => run.crew.find((d) => d.isPlayer && d.slot === slot);
  const who = (d) => (d.isPlayer ? { slot: d.slot } : null);
  const sortCrew = (run) => run.crew.sort((a, b) => b.isPlayer - a.isPlayer || (a.isPlayer ? a.slot - b.slot : 0));

  function emit(run, type, x, y, extra) {
    const e = Object.assign({ type, x, y }, extra);
    run.events.push(e);
    // Set by FS.sync on a host: the same events again, for the guests.
    if (run.outbox && run.outbox.push(e) > 100) run.outbox.shift();
    if (run.events.length > 500) run.events.splice(0, run.events.length - 500);
  }

  // ---------------------------------------------------------------- tiles

  const solid = (world, tx, ty) =>
    tx < 0 || ty < 0 || tx >= world.w || ty >= world.h || world.tiles[ty * world.w + tx] === 0;
  function tileAt(world, x, y) {
    const tx = Math.floor(x / T), ty = Math.floor(y / T);
    return solid(world, tx, ty) ? 0 : world.tiles[ty * world.w + tx];
  }
  const tileCenter = (tx, ty) => ({ x: (tx + 0.5) * T, y: (ty + 0.5) * T });

  // Grid walk along a segment; false as soon as it touches a wall tile.
  function los(world, x0, y0, x1, y1) {
    let tx = Math.floor(x0 / T), ty = Math.floor(y0 / T);
    const ex = Math.floor(x1 / T), ey = Math.floor(y1 / T);
    const dx = x1 - x0, dy = y1 - y0;
    const sx = dx > 0 ? 1 : -1, sy = dy > 0 ? 1 : -1;
    const ddx = dx ? Math.abs(T / dx) : Infinity, ddy = dy ? Math.abs(T / dy) : Infinity;
    let mx = dx ? ((dx > 0 ? (tx + 1) * T - x0 : x0 - tx * T) / Math.abs(dx)) : Infinity;
    let my = dy ? ((dy > 0 ? (ty + 1) * T - y0 : y0 - ty * T) / Math.abs(dy)) : Infinity;
    for (let i = 0; i < world.w + world.h + 4; i++) {
      if (solid(world, tx, ty)) return false;
      if ((tx === ex && ty === ey) || Math.min(mx, my) > 1) return true;
      if (mx < my) { mx += ddx; tx += sx; } else { my += ddy; ty += sy; }
    }
    return true;
  }

  function clearLine(world, x0, y0, x1, y1, r) {
    const d = Math.hypot(x1 - x0, y1 - y0);
    if (d < 1e-6) return true;
    const ox = (-(y1 - y0) / d) * r, oy = ((x1 - x0) / d) * r;
    return los(world, x0, y0, x1, y1) && los(world, x0 + ox, y0 + oy, x1 + ox, y1 + oy) &&
      los(world, x0 - ox, y0 - oy, x1 - ox, y1 - oy);
  }

  function circleBlocked(world, x, y, r) {
    for (let ty = Math.floor((y - r) / T); ty <= Math.floor((y + r) / T); ty++) {
      for (let tx = Math.floor((x - r) / T); tx <= Math.floor((x + r) / T); tx++) {
        if (!solid(world, tx, ty)) continue;
        if (Math.hypot(x - clamp(x, tx * T, (tx + 1) * T), y - clamp(y, ty * T, (ty + 1) * T)) < r - 0.01) return true;
      }
    }
    return false;
  }

  // Push a circle out of walls, deepest overlap first, so it slides and rounds corners.
  function pushOut(world, e, r) {
    for (let pass = 0; pass < 4; pass++) {
      let best = 0, bx = 0, by = 0;
      for (let ty = Math.floor((e.y - r) / T); ty <= Math.floor((e.y + r) / T); ty++) {
        for (let tx = Math.floor((e.x - r) / T); tx <= Math.floor((e.x + r) / T); tx++) {
          if (!solid(world, tx, ty)) continue;
          const px = clamp(e.x, tx * T, (tx + 1) * T), py = clamp(e.y, ty * T, (ty + 1) * T);
          const d = Math.hypot(e.x - px, e.y - py);
          if (d >= r) continue;
          if (d > 1e-6) {
            if (r - d > best) { best = r - d; bx = ((e.x - px) / d) * best; by = ((e.y - py) / d) * best; }
          } else {
            const faces = [];
            if (!solid(world, tx - 1, ty)) faces.push([tx * T - r - e.x, 0]);
            if (!solid(world, tx + 1, ty)) faces.push([(tx + 1) * T + r - e.x, 0]);
            if (!solid(world, tx, ty - 1)) faces.push([0, ty * T - r - e.y]);
            if (!solid(world, tx, ty + 1)) faces.push([0, (ty + 1) * T + r - e.y]);
            faces.sort((a, b) => Math.abs(a[0] + a[1]) - Math.abs(b[0] + b[1]));
            if (faces.length && r * 2 > best) { best = r * 2; bx = faces[0][0]; by = faces[0][1]; }
          }
        }
      }
      if (!best) return;
      e.x += bx; e.y += by;
    }
  }

  function moveCircle(world, e, dx, dy, r) {
    const n = Math.max(1, Math.ceil(Math.hypot(dx, dy) / (r * 0.5)));
    for (let i = 0; i < n; i++) {
      e.x += dx / n; e.y += dy / n;
      pushOut(world, e, r);
    }
    e.x = clamp(e.x, r, world.w * T - r);
    e.y = clamp(e.y, r, world.h * T - r);
  }

  // ---------------------------------------------------------------- pathing

  const prev = new Int32Array(W * H), queue = new Int32Array(W * H), depthOf = new Int16Array(W * H);
  const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];

  function nearestOpen(world, x, y) {
    const tx = clamp(Math.floor(x / T), 0, world.w - 1), ty = clamp(Math.floor(y / T), 0, world.h - 1);
    if (!solid(world, tx, ty)) return ty * world.w + tx;
    for (let r = 1; r < world.w; r++) {
      for (let j = -r; j <= r; j++) {
        for (let i = -r; i <= r; i++) {
          if (Math.max(Math.abs(i), Math.abs(j)) === r && !solid(world, tx + i, ty + j)) return (ty + j) * world.w + tx + i;
        }
      }
    }
    return ty * world.w + tx;
  }

  // Breadth-first flood from a tile; fills prev/depthOf and returns the visit count.
  function flood(world, start, goal, maxDepth) {
    prev.fill(-1);
    prev[start] = start; depthOf[start] = 0; queue[0] = start;
    let head = 0, tail = 1;
    while (head < tail) {
      const c = queue[head++];
      if (c === goal) break;
      if (depthOf[c] >= maxDepth) continue;
      const cx = c % world.w, cy = (c / world.w) | 0;
      for (const [dx, dy] of DIRS) {
        if (solid(world, cx + dx, cy + dy)) continue;
        const n = (cy + dy) * world.w + cx + dx;
        if (prev[n] !== -1) continue;
        prev[n] = c; depthOf[n] = depthOf[c] + 1; queue[tail++] = n;
      }
    }
    return tail;
  }

  // Tile-centre waypoints (pixels) from a point to a point, excluding the starting tile.
  function findPath(world, x0, y0, x1, y1) {
    const start = nearestOpen(world, x0, y0), goal = nearestOpen(world, x1, y1);
    if (start === goal) return [];
    flood(world, start, goal, 9999);
    if (prev[goal] === -1) return [];
    const path = [];
    for (let c = goal; c !== start; c = prev[c]) path.push(tileCenter(c % world.w, (c / world.w) | 0));
    return path.reverse();
  }

  // Walk e toward a point, pathing round walls. Returns the remaining straight-line distance.
  function navigate(world, e, gx, gy, speed, dt, r, repath) {
    const nav = (e.nav ||= { path: null, goal: -1, t: 0 });
    const goal = nearestOpen(world, gx, gy);
    let tx = gx, ty = gy;
    nav.t -= dt;
    if (!clearLine(world, e.x, e.y, gx, gy, r)) {
      if (!nav.path || (nav.t <= 0 && (nav.goal !== goal || !nav.path.length || repath >= 0.5))) {
        nav.path = findPath(world, e.x, e.y, gx, gy);
        nav.goal = goal; nav.t = repath;
      }
      const p = nav.path;
      while (p.length && Math.hypot(p[0].x - e.x, p[0].y - e.y) < 3) p.shift();
      while (p.length > 1 && clearLine(world, e.x, e.y, p[1].x, p[1].y, r)) p.shift();
      if (p.length) {
        tx = p[0].x; ty = p[0].y;
        if (!clearLine(world, e.x, e.y, tx, ty, r)) {
          const c = tileCenter(Math.floor(e.x / T), Math.floor(e.y / T));
          if (Math.hypot(c.x - e.x, c.y - e.y) > 2) { tx = c.x; ty = c.y; }
        }
      }
    } else {
      nav.path = null;
    }
    const d = Math.hypot(tx - e.x, ty - e.y);
    if (d > 0.5) {
      const s = Math.min(speed * dt, d);
      e.face = Math.atan2(ty - e.y, tx - e.x);
      moveCircle(world, e, ((tx - e.x) / d) * s, ((ty - e.y) / d) * s, r);
    }
    return Math.hypot(gx - e.x, gy - e.y);
  }

  // ---------------------------------------------------------------- map generation

  function makeRooms(run, atLeast) {
    const want = Math.max(irnd(run, 9, 12), atLeast);
    for (;;) {
      const rooms = [];
      for (let tries = 0; tries < 600 && rooms.length < want; tries++) {
        const w = irnd(run, 5, 9), h = irnd(run, 4, 7);
        const r = { x: irnd(run, 1, W - w - 1), y: irnd(run, 1, H - h - 1), w, h };
        if (rooms.every((o) => r.x + r.w + 2 <= o.x || o.x + o.w + 2 <= r.x || r.y + r.h + 2 <= o.y || o.y + o.h + 2 <= r.y)) rooms.push(r);
      }
      if (rooms.length === want) return rooms;
    }
  }

  const roomTile = (r) => ({ x: r.x + (r.w >> 1), y: r.y + (r.h >> 1) });

  function carve(tiles, x, y) {
    for (let j = 0; j < 2; j++) {
      for (let i = 0; i < 2; i++) {
        const tx = clamp(x + i, 1, W - 2), ty = clamp(y + j, 1, H - 2);
        tiles[ty * W + tx] = 1;
      }
    }
  }

  function corridor(run, tiles, a, b) {
    let { x, y } = roomTile(a);
    const end = roomTile(b);
    const horizontalFirst = rnd(run) < 0.5;
    const goX = () => { while (x !== end.x) { carve(tiles, x, y); x += Math.sign(end.x - x); } };
    const goY = () => { while (y !== end.y) { carve(tiles, x, y); y += Math.sign(end.y - y); } };
    if (horizontalFirst) { goX(); goY(); } else { goY(); goX(); }
    carve(tiles, x, y);
  }

  function makeMap(run, atLeast) {
    const rooms = makeRooms(run, atLeast);
    const tiles = new Uint8Array(W * H);
    for (const r of rooms) {
      for (let y = r.y; y < r.y + r.h; y++) tiles.fill(1, y * W + r.x, y * W + r.x + r.w);
    }
    const gap = (i, j) => {
      const a = roomTile(rooms[i]), b = roomTile(rooms[j]);
      return Math.hypot(a.x - b.x, a.y - b.y);
    };
    const linked = new Set(), inTree = [0];
    const key = (i, j) => (i < j ? i * 100 + j : j * 100 + i);
    const links = [];
    while (inTree.length < rooms.length) {
      let best = null;
      for (const i of inTree) {
        for (let j = 0; j < rooms.length; j++) {
          if (inTree.includes(j)) continue;
          const d = gap(i, j);
          if (!best || d < best.d) best = { i, j, d };
        }
      }
      inTree.push(best.j);
      links.push([best.i, best.j]);
      linked.add(key(best.i, best.j));
    }
    const spare = [];
    for (let i = 0; i < rooms.length; i++) {
      for (let j = i + 1; j < rooms.length; j++) {
        if (!linked.has(key(i, j))) spare.push({ i, j, d: gap(i, j) * (0.7 + rnd(run) * 0.6) });
      }
    }
    spare.sort((a, b) => a.d - b.d);
    for (const s of spare.slice(0, irnd(run, 3, 5))) links.push([s.i, s.j]);
    for (const [i, j] of links) corridor(run, tiles, rooms[i], rooms[j]);
    return { rooms, tiles, links };
  }

  function patches(run, world, bellRoom) {
    const rooms = world.rooms.filter((r) => r !== bellRoom);
    shuffle(run, rooms);
    for (let k = 0; k < 8; k++) {
      const r = rooms[k % rooms.length];
      const kind = k % 2 ? 2 : 3;
      const cx = irnd(run, r.x, r.x + r.w - 1), cy = irnd(run, r.y, r.y + r.h - 1);
      const rad = 1.2 + rnd(run) * 1.3;
      for (let y = r.y; y < r.y + r.h; y++) {
        for (let x = r.x; x < r.x + r.w; x++) {
          if (Math.hypot(x - cx, y - cy) <= rad) world.tiles[y * W + x] = kind;
        }
      }
    }
  }

  function floorTiles(world) {
    const out = [];
    for (let y = 0; y < world.h; y++) {
      for (let x = 0; x < world.w; x++) if (!solid(world, x, y)) out.push(tileCenter(x, y));
    }
    return out;
  }

  const inRoom = (r, x, y) => x >= r.x * T && x < (r.x + r.w) * T && y >= r.y * T && y < (r.y + r.h) * T;

  // checks: one gauge per player slot. check is the viewer's own.
  function makePump(run, x, y, face) {
    return Object.defineProperty({ x, y, face, progress: 0, done: false, workers: 0, checks: {} }, 'check', {
      enumerable: true,
      get() { return this.checks[run.localSlot] || null; },
      set(v) { if (v) this.checks[run.localSlot] = v; else delete this.checks[run.localSlot]; },
    });
  }

  function buildWorld(run) {
    const depth = run.depth;
    const need = Math.min(3 + Math.floor(depth / 2), 8) + Math.max(0, humans(run).length - 1);
    const { rooms, tiles } = makeMap(run, need + 1);
    const world = {
      w: W, h: H, tile: T, tiles, rooms, bell: null, pumps: [], pickups: [], crew: run.crew, creatures: [],
      flares: [], noises: [], tune: 0, lampScale: 1, modifier: 'none', need, done: 0,
      alarmT: 0, alarmMax: 0, reveal: 0,
    };
    if (depth >= 3 && rnd(run) < 0.6) world.modifier = pick(run, data().modifiers.filter((m) => m.id !== 'none')).id;

    const edge = (r) => Math.min(r.x, r.y, W - r.x - r.w, H - r.y - r.h);
    const bellRoom = pick(run, rooms.slice().sort((a, b) => edge(a) - edge(b)).slice(0, 3));
    const bt = roomTile(bellRoom);
    world.bell = Object.assign(tileCenter(bt.x, bt.y), { r: 70, open: false });
    patches(run, world, bellRoom);

    const others = shuffle(run, rooms.filter((r) => r !== bellRoom));
    for (let i = 0; i < world.need; i++) {
      const r = others[i];
      const p = tileCenter(irnd(run, r.x + 1, r.x + r.w - 2), irnd(run, r.y + 1, r.y + r.h - 2));
      // The wheel faces into the room. No dice rolled, so maps stay as they were.
      const c = tileCenter(r.x + (r.w >> 1), r.y + (r.h >> 1)), dx = c.x - p.x, dy = c.y - p.y;
      const face = !dx && !dy ? ((i + depth) % 4) * (Math.PI / 2)
        : Math.abs(dx) >= Math.abs(dy) ? (dx > 0 ? 0 : Math.PI) : (dy > 0 ? 1 : -1) * (Math.PI / 2);
      world.pumps.push(makePump(run, p.x, p.y, face));
    }

    const floor = floorTiles(world);
    const count = irnd(run, 10, 15) * (world.modifier === 'rich' ? 2 : 1);
    const spots = shuffle(run, floor.filter((p) => !inRoom(bellRoom, p.x, p.y)));
    for (let i = 0; i < count && i < spots.length; i++) {
      world.pickups.push({ x: spots[i].x, y: spots[i].y, value: irnd(run, 2, 5), taken: false });
    }
    return world;
  }

  // ---------------------------------------------------------------- creatures

  function makeCreature(run, type, x, y) {
    return {
      id: type, x, y, vx: 0, vy: 0, face: rnd(run) * TAU,
      state: type === 'lampwife' ? 'idle' : type === 'stiltmother' ? 'chase' : 'patrol',
      t: 0, calm: 0, target: null, gx: null, gy: null, lostT: 0, dx: 0, dy: 0, nav: null,
      noticed: false, sonarT: 7, ring: 0, knows: 0, hop: 0, air: false, heard: false,
    };
  }

  // Which twins turn up this depth. Fallen crewmates who "turned" come first.
  function brinedTypes(run, fallen, count) {
    // The Brined are the main threat, so they fill about half of the slots or more.
    const d = run.depth, max = d < 3 ? 1 : d < 6 ? 2 : 3;
    const want = d < 3 ? 1 : d < 5 ? irnd(run, 1, 2) : d < 8 ? irnd(run, 2, 3) : 3;
    const n = Math.min(Math.max(want, fallen.length), max, count);
    const ids = shuffle(run, fallen.slice()).slice(0, n);
    const firstDepth = (id) => data().creatures['brined-' + id].firstDepth;
    const eligible = data().divers.map((o) => o.id).filter((id) => !ids.includes(id) && firstDepth(id) <= d);
    let open = eligible.filter((id) => run.crew.every((m) => m.id !== id || (m.isPlayer && d >= 5)));
    // A big crew can rule out every twin that is old enough; then a crewmate's own will do.
    if (!open.length && !ids.length) open = eligible;
    const fresh = open.filter((id) => firstDepth(id) === d);
    while (ids.length < n && open.length) {
      const id = fresh.length ? pick(run, fresh) : pick(run, open);
      fresh.length = 0;
      ids.push(id);
      open.splice(open.indexOf(id), 1);
    }
    return ids.map((id) => 'brined-' + id);
  }

  function creatureTypes(run, fallen) {
    const d = run.depth, n = humans(run).length;
    const count = Math.min(1 + Math.floor(d * 0.6), 8) + (run.world.modifier === 'infested' ? 1 : 0) + Math.floor(n / 2);
    const cap = { hagmaw: d < 7 ? 1 : 2, hark: d < 5 ? 1 : 2, lampwife: 3, veil: 2, tallyman: d < 6 ? 1 : 2 };
    const unlocked = Object.keys(cap).filter((id) => data().creatures[id].firstDepth <= d);
    const types = brinedTypes(run, fallen, count);
    const fresh = unlocked.filter((id) => data().creatures[id].firstDepth === d);
    if (fresh.length && types.length < count) types.push(pick(run, fresh));
    while (types.length < count) {
      const open = unlocked.filter((id) => types.filter((t) => t === id).length < cap[id]);
      if (!open.length) break;
      types.push(pick(run, open));
    }
    // Shallow water may not have enough kinds for a big crew: more twins make up the number.
    if (n > 1 && types.length < count) {
      const spare = data().divers.map((o) => 'brined-' + o.id)
        .filter((id) => !types.includes(id) && data().creatures[id].firstDepth <= d);
      shuffle(run, spare).sort((a, b) => run.crew.some((m) => 'brined-' + m.id === a) - run.crew.some((m) => 'brined-' + m.id === b));
      while (types.length < count && spare.length) types.push(spare.shift());
    }
    return types.slice(0, count);
  }

  function spawnCreatures(run, fallen) {
    const world = run.world, bell = world.bell;
    const floor = floorTiles(world);
    const far = floor.filter((p) => dist(p, bell) >= 720);
    const pool = far.length ? far : floor.slice().sort((a, b) => dist(b, bell) - dist(a, bell)).slice(0, 20);
    for (const type of creatureTypes(run, fallen)) {
      let p = pick(run, pool);
      for (let i = 0; i < 20 && world.creatures.some((c) => dist(c, p) < 200); i++) p = pick(run, pool);
      world.creatures.push(makeCreature(run, type, p.x, p.y));
    }
  }

  // ---------------------------------------------------------------- run setup

  function makeDiver(id, isPlayer) {
    const d = diverData(id);
    return {
      id, isPlayer, slot: null, name: '', item: null, x: 0, y: 0, vx: 0, vy: 0, face: 0, look: 0,
      seals: d.seals, maxSeals: d.seals, air: d.air, maxAir: d.air,
      down: false, aboard: false, inv: 0, slow: 0, hidden: false, moving: false, sprinting: false, sneaking: false,
      cranking: false, abilityCd: 0, noise: 0, winded: false, jetT: 0, jetX: 0, jetY: 0, airFree: 0, stepT: 0,
      crankT: 0, checkIn: 0, lampScale: 1, lock: null, held: false, warp: 0, pump: null, nav: null, bot: {},
    };
  }

  // An empty run. run.item is the first player's item.
  function baseRun(seed) {
    const run = {
      seed, rng: seed | 0, depth: 0, phase: 'dive', time: 0, brass: 0, perms: {}, localSlot: 0, bought: null,
      stats: { pumps: 0, brass: 0, perfect: 0, hits: 0 }, lostReason: '', world: null, events: [], crew: [],
    };
    return Object.defineProperty(run, 'item', {
      enumerable: true,
      get() { return this.crew[0]?.item ?? null; },
      set(v) { if (this.crew[0]) this.crew[0].item = v; },
    });
  }

  const cleanName = (s) => (typeof s === 'string' ? s.replace(/[\u0000-\u001f\u007f-\u009f\u2028-\u202e\u2066-\u2069]/g, '').trim().slice(0, 16) : '');

  // The requested characters and slots, made unique.
  function seat(list) {
    const ids = data().divers.map((d) => d.id), slots = new Set(), used = new Set(), out = [];
    for (const p of list.slice(0, MAX_PLAYERS)) {
      let slot = p?.slot;
      if (!Number.isInteger(slot) || slot < 0 || slot >= MAX_PLAYERS || slots.has(slot)) slot = [0, 1, 2, 3].find((i) => !slots.has(i));
      const id = ids.includes(p?.diverId) && !used.has(p.diverId) ? p.diverId : ids.find((i) => !used.has(i));
      slots.add(slot); used.add(id);
      out.push({ slot, id, name: cleanName(p?.name) });
    }
    return out.sort((a, b) => a.slot - b.slot);
  }

  function newRun(opts) {
    const seed = Number.isFinite(opts?.seed) ? opts.seed >>> 0 : (Date.now() >>> 0);
    const run = baseRun(seed);
    const players = seat(Array.isArray(opts?.players) && opts.players.length ? opts.players : [{ slot: 0, diverId: opts?.diverId }]);
    const others = shuffle(run, data().divers.map((d) => d.id).filter((id) => !players.some((p) => p.id === id)));
    const want = Math.max(0, CREW - players.length);
    const bots = others.slice(0, want);
    // Depth 1 needs a Skerry or Brack who stayed home, so the two never dive together.
    const early = (id) => id === 'skerry' || id === 'brack';
    if ([...players.map((p) => p.id), ...bots].filter(early).length > 1) {
      for (let i = bots.length - 1; i >= 0; i--) {
        if (early(bots[i])) { bots[i] = others.slice(want).find((id) => !early(id)); break; }
      }
    }
    run.crew = [...players.map((p) => Object.assign(makeDiver(p.id, true), { slot: p.slot, name: p.name })),
      ...bots.map((id) => makeDiver(id, false))];
    run.localSlot = players[0].slot;
    return run;
  }

  function startDepth(run) {
    run.depth += 1;
    run.phase = 'dive';
    run.lostReason = '';
    run.world = buildWorld(run);
    const fallen = run.crew.filter((d) => !d.isPlayer && d.down && rnd(run) < 0.35).map((d) => d.id);
    const bell = run.world.bell;
    run.crew.forEach((d, i) => {
      if (d.down) { d.down = false; d.seals = 1; }
      Object.assign(d, {
        x: bell.x + [0, -30, 30, 0][i], y: bell.y + [0, 22, 22, -30][i], vx: 0, vy: 0, air: d.maxAir, aboard: false,
        inv: 2, slow: 0, hidden: false, moving: false, sprinting: false, sneaking: false, cranking: false,
        abilityCd: 0, noise: 0, winded: false, jetT: 0, airFree: 0, checkIn: 0, lampScale: 1, lock: null, pump: null,
        warp: d.warp + 1, nav: null, bot: {},
      });
      pushOut(run.world, d, DIVER_R);
    });
    spawnCreatures(run, fallen);
    return run;
  }

  // A player drops out: a bot takes over the suit at once. The last player cannot be removed.
  function removePlayer(run, slot) {
    const d = humanAt(run, slot);
    if (!d || humans(run).length < 2) return false;
    release(run, d, false);
    Object.assign(d, { isPlayer: false, slot: null, name: '', item: null, remote: false, net: null, netIn: null, nav: null, bot: {} });
    sortCrew(run);
    if (run.world && (run.phase === 'dive' || run.phase === 'alarm') && !living(run).length) lose(run, 'Nobody is left to finish the shift.');
    return true;
  }

  // Join between depths, taking over a bot of the same character if there is one.
  function addPlayer(run, p) {
    if (run.world && (run.phase === 'dive' || run.phase === 'alarm')) return false;
    const slot = p?.slot;
    if (!Number.isInteger(slot) || slot < 0 || slot >= MAX_PLAYERS || humanAt(run, slot) || !diverData(p.diverId)) return false;
    let d = run.crew.find((o) => o.id === p.diverId);
    if (d?.isPlayer || humans(run).length >= MAX_PLAYERS) return false;
    if (!d) {
      const bot = run.crew.map((o) => !o.isPlayer).lastIndexOf(true);
      if (bot >= 0 && run.crew.length >= CREW) run.crew.splice(bot, 1);
      d = makeDiver(p.diverId, false);
      run.crew.push(d);
    }
    const base = diverData(d.id);
    Object.assign(d, {
      isPlayer: true, slot, name: cleanName(p.name), item: null, held: false, nav: null, bot: {},
      maxSeals: base.seals + Math.min(2, perm(run, 'extraseal')), maxAir: base.air + 20 * perm(run, 'bigtank'),
    });
    d.seals = Math.min(d.maxSeals, d.seals + Math.min(2, perm(run, 'extraseal')));
    sortCrew(run);
    return true;
  }

  function earn(run, amount) {
    run.brass += amount;
    run.stats.brass += amount;
  }

  // ---------------------------------------------------------------- shop

  function shopOffer(run) {
    if (run.offer && run.offer.depth === run.depth) return run.offer.ids.slice();
    const ids = data().items.map((i) => i.id).filter((id) => id !== 'extraseal' || perm(run, id) < 2);
    const offer = shuffle(run, ids).slice(0, 3);
    // Someone with a broken seal can always buy a repair.
    if (run.world && humans(run).some((d) => d.seals < d.maxSeals) && !offer.includes('sealant')) offer[2] = 'sealant';
    run.offer = { depth: run.depth, ids: offer };
    return run.offer.ids.slice();
  }

  // With several players, supplies are limited: each perm once per shop, each use item once per player.
  function buy(run, itemId, slot = 0) {
    const it = itemData(itemId);
    const d = humanAt(run, slot) || (humans(run).length === 1 && slot === 0 ? run.crew[0] : null);
    if (!it || !d || run.phase === 'lost' || run.brass < it.cost) return false;
    if (run.bought?.depth !== run.depth) run.bought = { depth: run.depth, log: [] };
    const crowd = humans(run).length > 1;
    if (crowd && run.bought.log.some((b) => b.id === itemId && (it.kind === 'perm' || b.slot === d.slot))) return false;
    if (it.kind === 'use') {
      if (d.item === itemId) return false;
      d.item = itemId;
    } else {
      if (itemId === 'extraseal' && perm(run, itemId) >= 2) return false;
      run.perms[itemId] = perm(run, itemId) + 1;
      for (const p of humans(run)) {
        if (itemId === 'extraseal') { p.maxSeals++; p.seals++; }
        if (itemId === 'bigtank') { p.maxAir += 20; p.air += 20; }
      }
    }
    run.bought.log.push({ slot: d.slot, id: itemId });
    run.brass -= it.cost;
    return true;
  }

  // ---------------------------------------------------------------- noise, abilities, items

  const quietOf = (run, d) => diverData(d.id).quiet * (d.isPlayer ? Math.pow(0.85, perm(run, 'softboots')) : 1);

  function loudNoise(run, x, y, r, life) {
    run.world.noises.push({ x, y, r, t: life });
    emit(run, 'noise', x, y, { r });
  }

  function stun(run, c, seconds) {
    if (c.id === 'brined-brack') seconds *= 0.25;
    c.ring = 0; c.air = false;
    c.state = 'stunned'; c.t = seconds; c.target = null; c.nav = null;
    emit(run, 'stun', c.x, c.y, { creature: c.id });
  }

  function startJet(d, input) {
    const m = Math.hypot(input.mx || 0, input.my || 0);
    d.jetX = m > 0.1 ? (input.mx || 0) / m : Math.cos(d.face);
    d.jetY = m > 0.1 ? (input.my || 0) / m : Math.sin(d.face);
    d.jetT = 0.35;
  }

  function useAbility(run, d, input) {
    if (d.abilityCd > 0) return;
    const world = run.world, ab = diverData(d.id).ability;
    if (ab.id === 'jet') {
      release(run, d, true);
      startJet(d, input);
    } else if (ab.id === 'patch') {
      const hurt = world.crew.filter((o) => !o.down && o.seals < o.maxSeals && (o === d || dist(o, d) <= 160));
      if (!hurt.length) return;
      for (const o of hurt) o.seals++;
    } else if (ab.id === 'ping') {
      world.reveal = 6;
    } else if (ab.id === 'flare') {
      world.flares.push({ x: d.x, y: d.y, t: 6 });
    } else if (ab.id === 'puff') {
      for (const c of world.creatures) {
        const phases = c.id === 'veil' || c.id === 'stiltmother';
        if (dist(c, d) > 140 || (!phases && !los(world, d.x, d.y, c.x, c.y))) continue;
        shove(world, c, angleTo(d, c), 110, Math.min(data().creatures[c.id].radius, 22));
        stun(run, c, 1.3);
      }
    } else if (ab.id === 'tune') {
      world.tune = 9;
      for (const p of world.pumps) Object.values(p.checks).forEach(widen);
    }
    d.abilityCd = ab.cd;
    emit(run, 'ability', d.x, d.y, { id: ab.id, ...who(d) });
  }

  // Push a creature in steps, stopping at the first wall.
  function shove(world, c, a, length, r) {
    for (let s = 0; s < length; s += 8) {
      const x = c.x + Math.cos(a) * 8, y = c.y + Math.sin(a) * 8;
      if (circleBlocked(world, x, y, r)) return;
      c.x = x; c.y = y;
    }
  }

  function widen(check) {
    check.width = 0.32;
    check.start = Math.min(check.start, 0.98 - check.width);
  }

  function useItem(run, d, input) {
    const id = d.item;
    if (!id) return;
    const world = run.world;
    if (id === 'sealant') {
      if (d.seals >= d.maxSeals) return;
      d.seals++;
    } else if (id === 'airflask') {
      d.air = d.maxAir; d.airFree = 8; d.winded = false;
    } else if (id === 'noisemaker') {
      const a = Number.isFinite(input.aim) ? input.aim : d.look;
      let x = d.x, y = d.y;
      for (let s = 8; s <= 260; s += 8) {
        const nx = d.x + Math.cos(a) * s, ny = d.y + Math.sin(a) * s;
        if (!tileAt(world, nx, ny)) break;
        x = nx; y = ny;
      }
      loudNoise(run, x, y, 600 * quietOf(run, d), 3);
    } else if (id === 'depthcharge') {
      for (const c of world.creatures) if (dist(c, d) <= 220) stun(run, c, 5);
    }
    d.item = null;
    emit(run, 'item', d.x, d.y, { id, ...who(d) });
  }

  // ---------------------------------------------------------------- divers

  function moveDiver(run, d, mx, my, dt) {
    const world = run.world;
    const len = Math.hypot(mx, my);
    if (len > 1) { mx /= len; my /= len; }
    let speed = diverData(d.id).speed * (d.isPlayer ? 1 + 0.06 * perm(run, 'fins') : 1);
    if (tileAt(world, d.x, d.y) === 2) speed *= 0.72;
    if (d.slow > 0) speed *= 0.5;
    if (d.sprinting) speed *= 1.55;
    else if (d.sneaking) speed *= 0.5;
    if (d.jetT > 0) {
      moveCircle(world, d, d.jetX * diverData(d.id).speed * 3.2 * dt, d.jetY * diverData(d.id).speed * 3.2 * dt, DIVER_R);
    } else if (len > 0.05) {
      moveCircle(world, d, mx * speed * dt, my * speed * dt, DIVER_R);
    }
  }

  function breathe(run, d, wantSprint, dt) {
    d.sprinting = wantSprint && !d.winded && d.air > 0;
    if (d.airFree > 0) return;
    if (d.sprinting) {
      d.air -= 22 * (run.world.modifier === 'cold' ? 1.4 : 1) * dt;
      if (d.air <= 0) { d.air = 0; d.winded = true; }
    } else {
      d.air = Math.min(d.maxAir, d.air + 14 * dt);
      if (d.winded && d.air >= d.maxAir * 0.25) d.winded = false;
    }
  }

  // ---------------------------------------------------------------- lock-on

  // Up to four places to stand: in front of the wheel, right, left, behind. Blocked ones are left out.
  function pumpSpots(world, pump) {
    const out = [];
    [0, Math.PI / 2, -Math.PI / 2, Math.PI].forEach((turn, spot) => {
      const a = (pump.face || 0) + turn;
      const x = pump.x + Math.cos(a) * SPOT_R, y = pump.y + Math.sin(a) * SPOT_R;
      if (!circleBlocked(world, x, y, DIVER_R) && los(world, pump.x, pump.y, x, y)) out.push({ x, y, spot, face: angleTo({ x, y }, pump) });
    });
    return out;
  }

  // Where the slide is at k (0..1): round the pump if arc, else straight.
  function slideAt(lock, pump, to, k) {
    if (!lock.arc) return { x: lock.x0 + (to.x - lock.x0) * k, y: lock.y0 + (to.y - lock.y0) * k };
    const from = { x: lock.x0, y: lock.y0 };
    const r = dist(pump, from) + (SPOT_R - dist(pump, from)) * k;
    const a0 = angleTo(pump, from), a = a0 + angleDiff(angleTo(pump, to), a0) * k;
    return { x: pump.x + Math.cos(a) * r, y: pump.y + Math.sin(a) * r };
  }

  function slideClear(world, lock, pump, to) {
    for (let i = 1; i <= 24; i++) {
      const p = slideAt(lock, pump, to, i / 24);
      if (circleBlocked(world, p.x, p.y, DIVER_R - 0.5)) return false;
    }
    return true;
  }

  // Claim the best free spot. False if none can be reached without touching a wall.
  function engage(run, d, index) {
    const world = run.world, pump = world.pumps[index];
    if (!pump || pump.done || d.jetT > 0 || dist(d, pump) > CRANK_RANGE || !los(world, d.x, d.y, pump.x, pump.y)) return false;
    for (const s of pumpSpots(world, pump)) {
      if (run.crew.some((o) => o !== d && !o.down && o.lock?.pump === index && o.lock.spot === s.spot)) continue;
      const lock = { pump: index, spot: s.spot, t: 0, x0: d.x, y0: d.y, arc: dist(d, pump) > 8, free: false };
      if (lock.arc && !slideClear(world, lock, pump, s)) lock.arc = false;
      if (!lock.arc && !slideClear(world, lock, pump, s)) continue;
      d.lock = lock;
      return true;
    }
    return false;
  }

  function holdLock(run, d, dt) {
    const lock = d.lock, pump = run.world.pumps[lock.pump];
    const to = pumpSpots(run.world, pump).find((s) => s.spot === lock.spot);
    if (!to) return release(run, d, false);
    const before = lock.t;
    lock.t = Math.min(LOCK_T, lock.t + dt);
    const k = lock.t / LOCK_T;
    const p = slideAt(lock, pump, to, k * k * (3 - 2 * k));
    d.x = p.x; d.y = p.y;
    d.face = before < LOCK_T ? d.face + angleDiff(angleTo(d, pump), d.face) * Math.min(1, dt / (LOCK_T - before)) : angleTo(d, pump);
    d.cranking = lock.t >= LOCK_T;
    d.pump = pump;
  }

  // miss: the diver chose to let go, so a gauge check in progress is failed. A guest (predicting) leaves that to the host.
  function release(run, d, miss, predicting) {
    if (!d.lock) return;
    const pump = run.world.pumps[d.lock.pump];
    d.lock = null; d.cranking = false; d.pump = null;
    if (d.isPlayer) d.face = d.look;
    if (!d.isPlayer || !pump?.checks[d.slot]) return;
    if (miss && !predicting) endCheck(run, pump, d, 'fail');
    else delete pump.checks[d.slot];
  }

  // Lock, release and movement for one player: shared by the host's step and a guest's prediction.
  // input is undefined when nothing arrived: stand still, keep the lock.
  function control(run, d, input, dt, predicting) {
    const i = input || {};
    const mx = clamp(+i.mx || 0, -1, 1), my = clamp(+i.my || 0, -1, 1);
    const wants = Math.hypot(mx, my) > 0.05;
    const press = i.press ?? (!!i.interact && !d.held);
    if (input) d.held = !!i.interact;
    if (d.lock) {
      if (input && (!wants || i.still)) d.lock.free = true;
      if ((wants && d.lock.free) || press) release(run, d, true, predicting);
    } else if (press) {
      let best = -1, bd = CRANK_RANGE;
      run.world.pumps.forEach((p, n) => { const k = dist(p, d); if (!p.done && k <= bd) { best = n; bd = k; } });
      if (best >= 0 && engage(run, d, best) && !predicting) d.warp++;
    }
    if (d.lock) holdLock(run, d, dt);
    else {
      d.cranking = false; d.pump = null;
      // A guest's own position arrives through FS.sync.acceptMove instead.
      if (!d.remote || predicting) moveDiver(run, d, mx, my, dt);
    }
  }

  function updatePlayer(run, d, input, dt) {
    const i = input || {};
    const wants = Math.hypot(+i.mx || 0, +i.my || 0) > 0.05;
    const aimed = Number.isFinite(i.aim);
    if (aimed) { d.look = i.aim; if (!d.lock) d.face = i.aim; }
    else if (input && !d.lock) d.look = d.face;
    if (input) d.sneaking = !!i.sneak;
    if (i.ability) useAbility(run, d, i);
    if (i.item) useItem(run, d, i);
    breathe(run, d, wants && !!i.sprint && !d.sneaking && !d.lock, dt);
    control(run, d, input, dt);
  }

  // Guest side: move your own diver at once. The host's snapshots have the last word.
  function predict(run, d, input, dt) {
    const i = input || {};
    const wants = Math.hypot(+i.mx || 0, +i.my || 0) > 0.05;
    const ox = d.x, oy = d.y;
    if (Number.isFinite(i.aim)) { d.look = i.aim; if (!d.lock) d.face = i.aim; }
    if (input) d.sneaking = !!i.sneak;
    const ab = diverData(d.id).ability;
    // Only the movement half of Jet: the host does the rest and sends the events.
    if (i.ability && ab.id === 'jet' && d.abilityCd <= 0) {
      release(run, d, false, true);
      startJet(d, i);
      d.abilityCd = ab.cd;
    }
    if (d.lock && run.world.pumps[d.lock.pump].done) release(run, d, false, true);
    d.sprinting = wants && !!i.sprint && !d.sneaking && !d.lock && !d.winded && d.air > 0;
    control(run, d, input, dt, true);
    d.jetT = Math.max(0, d.jetT - dt);
    d.abilityCd = Math.max(0, d.abilityCd - dt);
    d.vx = (d.x - ox) / dt;
    d.vy = (d.y - oy) / dt;
    d.moving = Math.hypot(d.x - ox, d.y - oy) > 0.2;
    d.hidden = tileAt(run.world, d.x, d.y) === 3 && (d.sneaking || !d.moving);
  }

  function nearestPump(world, d, range) {
    let best = null, bd = range;
    for (const p of world.pumps) {
      const k = dist(p, d);
      if (!p.done && k <= bd) { best = p; bd = k; }
    }
    return best;
  }

  const threatens = (c) => c.state !== 'stunned' && !(c.id === 'lampwife' && (c.state === 'idle' || c.state === 'rest'));

  function fleeTarget(world, d, threats) {
    const start = nearestOpen(world, d.x, d.y);
    const n = flood(world, start, -1, 8);
    let best = start, score = -Infinity;
    for (let i = 0; i < n; i++) {
      const p = tileCenter(queue[i] % world.w, (queue[i] / world.w) | 0);
      let s = Infinity;
      for (const c of threats) s = Math.min(s, dist(c, p));
      s -= depthOf[queue[i]] * 8;
      if (s > score) { score = s; best = queue[i]; }
    }
    return tileCenter(best % world.w, (best / world.w) | 0);
  }

  function updateBot(run, d, dt) {
    const world = run.world, bot = d.bot;
    d.sneaking = false;
    d.cranking = false;
    d.pump = null;
    // Pumps the players are on or beside belong to them.
    const theirs = new Set(living(run).map((h) => (h.lock ? world.pumps[h.lock.pump] : nearestPump(world, h, CRANK_RANGE))));
    let goal = null, stopAt = 6, sprint = false;
    const threats = world.creatures.filter((c) => threatens(c) && dist(c, d) < 190 &&
      (c.id === 'veil' || c.id === 'stiltmother' || dist(c, d) < 110 || los(world, d.x, d.y, c.x, c.y)));

    bot.fleeT = (bot.fleeT || 0) - dt;
    if (d.lock) {
      const pump = world.pumps[d.lock.pump];
      if (pump.done || theirs.has(pump) || run.phase !== 'dive' || (threats.length && !d.aboard)) release(run, d, false);
      else {
        bot.stuckT = 0; bot.lx = undefined; bot.mode = 'pump';
        breathe(run, d, false, dt);
        holdLock(run, d, dt);
        return;
      }
    }
    if (threats.length && !d.aboard) {
      if (bot.fleeT <= 0 || !bot.flee) { bot.flee = fleeTarget(world, d, threats); bot.fleeT = 0.5; }
      goal = bot.flee; sprint = true; bot.mode = 'flee';
    } else if (run.phase === 'alarm') {
      goal = world.bell; stopAt = 24; bot.mode = 'bell';
      sprint = d.air > d.maxAir * 0.3;
    } else {
      bot.flee = null;
      const taken = new Set(world.crew.filter((o) => o !== d && !o.isPlayer && !o.down).map((o) => o.bot.pump));
      for (const p of theirs) if (p) taken.add(p);
      if (!bot.pump || bot.pump.done || taken.has(bot.pump)) {
        bot.pump = null;
        let bd = Infinity;
        for (const p of world.pumps) {
          if (p.done || taken.has(p)) continue;
          const k = dist(p, d);
          if (k < bd) { bd = k; bot.pump = p; }
        }
      }
      if (bot.pump) {
        goal = bot.pump; stopAt = 40; bot.mode = 'pump';
      } else {
        // Nothing free: keep near a player.
        goal = nearestDiver(d, living(run)) || world.bell; stopAt = 110; bot.mode = 'follow';
      }
    }
    breathe(run, d, sprint, dt);
    if (goal && goal === bot.pump && engage(run, d, world.pumps.indexOf(goal))) {
      d.warp++;
      d.sprinting = false;
      holdLock(run, d, dt);
      return;
    }

    const moving = !!goal && dist(d, goal) > stopAt;
    if (moving) {
      let speed = diverData(d.id).speed * (d.sprinting ? 1.55 : 1) * (d.slow > 0 ? 0.5 : 1);
      if (tileAt(world, d.x, d.y) === 2) speed *= 0.72;
      navigate(world, d, goal.x, goal.y, speed, dt, DIVER_R, 0.5);
      bot.stuckT = (bot.stuckT || 0) + dt;
      if (bot.lx === undefined || Math.hypot(d.x - bot.lx, d.y - bot.ly) > 20) {
        bot.lx = d.x; bot.ly = d.y; bot.stuckT = 0;
      } else if (bot.stuckT > 1.5) {
        const k = nearestOpen(world, d.x, d.y);
        Object.assign(d, tileCenter(k % world.w, (k / world.w) | 0));
        d.nav = null; bot.pump = null; bot.stuckT = 0;
      }
    } else {
      bot.stuckT = 0; bot.lx = undefined;
    }
  }

  function updateDiver(run, d, input, dt) {
    d.inv = Math.max(0, d.inv - dt);
    d.slow = Math.max(0, d.slow - dt);
    d.abilityCd = Math.max(0, d.abilityCd - dt);
    d.airFree = Math.max(0, d.airFree - dt);
    if (d.down) {
      d.vx = d.vy = d.noise = 0;
      d.moving = d.sprinting = d.sneaking = d.cranking = d.hidden = d.aboard = false;
      d.pump = null; d.lock = null;
      return;
    }
    const ox = d.x, oy = d.y;
    if (d.isPlayer) updatePlayer(run, d, input, dt);
    else { updateBot(run, d, dt); d.look = d.face; }
    d.jetT = Math.max(0, d.jetT - dt);
    d.vx = (d.x - ox) / dt;
    d.vy = (d.y - oy) / dt;
    d.moving = Math.hypot(d.x - ox, d.y - oy) > 0.2;
    // A guest moves between steps, in FS.sync.acceptMove: keep that motion alive until the next message.
    if (d.remote && !d.lock && d.net) {
      d.net.stir = Math.max(0, d.net.stir - dt);
      if (d.net.stir > 0) { d.vx = d.net.vx; d.vy = d.net.vy; d.moving = true; }
    }
    d.hidden = tileAt(run.world, d.x, d.y) === 3 && (d.sneaking || !d.moving);
    d.noise = d.moving && !d.lock ? (d.sprinting ? 340 : d.sneaking ? 25 : 130) * quietOf(run, d) : 0;

    if (d.moving && d.isPlayer && !d.lock) {
      d.stepT -= dt;
      if (d.stepT <= 0) {
        d.stepT = d.sprinting ? 0.26 : d.sneaking ? 0.6 : 0.4;
        emit(run, d.sprinting ? 'sprintstep' : 'step', d.x, d.y, who(d));
      }
    }

    const aboard = run.phase === 'alarm' && dist(d, run.world.bell) <= run.world.bell.r;
    if (aboard && !d.aboard) emit(run, 'aboard', d.x, d.y, { id: d.id, player: d.isPlayer, ...who(d) });
    d.aboard = aboard;
  }

  // ---------------------------------------------------------------- pumps

  function endCheck(run, pump, d, result) {
    delete pump.checks[d.slot];
    if (result === 'perfect') {
      pump.progress += 0.10; earn(run, 3); run.stats.perfect++;
      emit(run, 'checkperfect', pump.x, pump.y, who(d));
    } else if (result === 'good') {
      pump.progress += 0.06;
      emit(run, 'checkgood', pump.x, pump.y, who(d));
    } else {
      pump.progress = Math.max(0, pump.progress - 0.04);
      emit(run, 'checkfail', pump.x, pump.y, who(d));
      if (run.world.tune > 0) return;
      loudNoise(run, pump.x, pump.y, 520 * quietOf(run, d), 0.5);
      run.world.noises[run.world.noises.length - 1].gauge = true;
    }
  }

  function updateCheck(run, pump, d, input, dt) {
    const c = pump.checks[d.slot];
    if (input?.action) {
      // A guest presses against the needle it saw, a little behind ours.
      const pos = d.remote && input.cp >= c.pos - 0.4 && input.cp <= c.pos ? input.cp : c.pos;
      const inside = pos >= c.start && pos <= c.start + c.width;
      const third = c.width / 3;
      const middle = pos >= c.start + third && pos <= c.start + 2 * third;
      endCheck(run, pump, d, inside ? (middle ? 'perfect' : 'good') : 'fail');
      return;
    }
    c.pos += c.speed * dt;
    // A guest's last-moment press is still on its way.
    if (c.pos >= (d.remote ? 1.25 : 1)) endCheck(run, pump, d, 'fail');
  }

  function soundAlarm(run) {
    const world = run.world;
    run.phase = 'alarm';
    world.alarmMax = Math.min(55 + 2 * (run.depth - 1), 80) + 5 * Math.max(0, humans(run).length - 1);
    world.alarmT = world.alarmMax;
    world.bell.open = true;
    for (const d of world.crew) release(run, d, false);
    for (const p of world.pumps) p.checks = {};
    emit(run, 'alarm', world.bell.x, world.bell.y);
    emit(run, 'bellopen', world.bell.x, world.bell.y);
    if (run.depth >= data().creatures.stiltmother.firstDepth && !world.creatures.some((c) => c.id === 'stiltmother')) {
      const players = living(run);
      const near = (p) => Math.min(...players.map((h) => dist(p, h)));
      const floor = floorTiles(world);
      const far = floor.filter((p) => near(p) >= 700 && dist(p, world.bell) >= 700);
      const p = far.length ? pick(run, far) : floor.sort((a, b) => near(b) - near(a))[0];
      world.creatures.push(makeCreature(run, 'stiltmother', p.x, p.y));
    }
  }

  function updatePumps(run, inputOf, dt) {
    const world = run.world;
    const base = Math.min(16 + 0.5 * (run.depth - 1), 24);
    const last = world.need - world.done === 1;
    world.pumps.forEach((pump, index) => {
      for (const d of humans(run)) {
        if (!pump.checks[d.slot]) continue;
        if (d.lock?.pump === index) updateCheck(run, pump, d, inputOf(d), dt);
        else delete pump.checks[d.slot];
      }
      const workers = world.crew.filter((d) => !d.down && d.cranking && d.pump === pump);
      pump.workers = workers.length;
      if (pump.done || !workers.length) return;
      const rates = workers.map((d) => (diverData(d.id).crank *
        (d.isPlayer ? 1 + 0.12 * perm(run, 'greased') : 0.55)) / base).sort((a, b) => b - a);
      let gain = 0;
      rates.forEach((r, i) => { gain += (i ? 0.7 : 1) * r * dt; });
      const mine = workers.filter((d) => d.isPlayer);
      if (mine.length) pump.helped = true;
      // Bots cannot finish the final pump without a player.
      const cap = last && !pump.helped ? Math.max(pump.progress, 0.9) : Infinity;
      pump.progress = Math.min(cap, pump.progress + gain);

      for (const d of mine) {
        d.crankT -= dt;
        if (d.crankT <= 0) { d.crankT = 0.25; emit(run, 'crank', pump.x, pump.y, who(d)); }
        if (!pump.checks[d.slot] && pump.progress < 1) {
          if (!(d.checkIn > 0)) d.checkIn = 2.5 + rnd(run) * 2;
          d.checkIn -= dt;
          if (d.checkIn <= 0) {
            d.checkIn = 2.5 + rnd(run) * 2;
            const sweep = Math.max(0.8, 1.25 - 0.05 * (run.depth - 1));
            const check = pump.checks[d.slot] = { pos: 0, start: 0.45 + rnd(run) * 0.33, width: 0.16, speed: 1 / sweep };
            if (world.tune > 0) widen(check);
            emit(run, 'checkstart', pump.x, pump.y, who(d));
          }
        }
      }
    });
    world.pumps.forEach((pump, index) => {
      if (pump.done || pump.progress < 1) return;
      pump.progress = 1; pump.done = true; pump.checks = {}; pump.workers = 0;
      for (const d of world.crew) if (d.lock?.pump === index) release(run, d, false);
      world.done++;
      run.stats.pumps++;
      earn(run, 10);
      emit(run, 'pumpdone', pump.x, pump.y);
      if (world.done >= world.need && run.phase === 'dive') soundAlarm(run);
    });
  }

  // ---------------------------------------------------------------- creature behaviour

  const targetable = (d) => !d.down && !d.aboard;
  const sightScale = (world) => (world.modifier === 'silt' ? 0.7 : 1);
  // The first five depths are slower while a new player learns; from depth 6 it builds to +25%.
  const depthPace = (d) => (d < 6 ? 0.82 + 0.03 * d : 1 + Math.min(0.02 * (d - 6), 0.25));
  const speedScale = (run) => depthPace(run.depth) * (run.phase === 'alarm' ? 1.08 : 1);

  function canSee(world, c, d, range, halfCone) {
    if (!targetable(d) || d.hidden || c.calm > 0) return false;
    const k = dist(c, d);
    if (k > range) return false;
    if (halfCone && k > 50 && Math.abs(angleDiff(angleTo(c, d), c.face)) > halfCone) return false;
    return los(world, c.x, c.y, d.x, d.y);
  }

  function nearestDiver(c, list) {
    let best = null, bd = Infinity;
    for (const d of list) {
      const k = dist(c, d);
      if (k < bd) { bd = k; best = d; }
    }
    return best;
  }

  const visibleDiver = (world, c, range, halfCone) =>
    nearestDiver(c, world.crew.filter((d) => canSee(world, c, d, range, halfCone)));

  function wander(run, c, speed, dt, goals) {
    if (c.gx === null || Math.hypot(c.gx - c.x, c.gy - c.y) < 24 || (c.wanderT = (c.wanderT || 0) - dt) <= 0) {
      let g;
      if (goals && goals.length) g = pick(run, goals);
      else {
        const r = pick(run, run.world.rooms);
        g = tileCenter(irnd(run, r.x, r.x + r.w - 1), irnd(run, r.y, r.y + r.h - 1));
      }
      c.gx = g.x; c.gy = g.y; c.wanderT = 20;
    }
    navigate(run.world, c, c.gx, c.gy, speed, dt, data().creatures[c.id].radius, 0.3);
  }

  function spot(run, c, d, windup) {
    c.state = 'windup'; c.t = windup; c.target = d.id;
    c.gx = d.x; c.gy = d.y; c.lostT = 0;
    c.face = angleTo(c, d);
    emit(run, 'spotted', c.x, c.y, { creature: c.id });
    emit(run, 'windup', c.x, c.y, { creature: c.id });
  }

  function hearing(world, c) {
    let best = null, score = 0;
    for (const n of world.noises) {
      const s = n.r - dist(c, n) + 1000;
      if (dist(c, n) <= n.r && s > score) { best = n; score = s; }
    }
    if (best) return best;
    for (const d of world.crew) {
      if (!targetable(d) || !d.noise) continue;
      const s = d.noise - dist(c, d);
      if (s >= 0 && s + 1 > score) { best = { x: d.x, y: d.y, r: d.noise, id: d.id }; score = s + 1; }
    }
    return best;
  }

  function hagmaw(run, c, info, dt) {
    const world = run.world, k = speedScale(run), sight = info.sight * sightScale(world);
    if (c.state === 'windup') {
      c.t -= dt;
      if (c.t <= 0) { c.state = 'chase'; c.lostT = 0; }
      return;
    }
    if (c.state === 'chase') {
      const d = visibleDiver(world, c, sight * 1.25, 0);
      if (d) { c.gx = d.x; c.gy = d.y; c.target = d.id; c.lostT = 0; } else c.lostT += dt;
      if (c.lostT > 2.8) { c.state = 'patrol'; c.target = null; c.gx = null; return; }
      if (navigate(world, c, c.gx, c.gy, info.chase * k, dt, info.radius, 0.3) < 8 && !d) c.face += 3 * dt;
      return;
    }
    const seen = visibleDiver(world, c, sight, (35 * Math.PI) / 180);
    if (seen) return spot(run, c, seen, 0.5);
    const noise = hearing(world, c);
    if (noise && noise.r > 300) {
      c.state = 'alert'; c.t = 1.8;
      c.face = angleTo(c, noise);
    }
    if (c.state === 'alert') {
      c.t -= dt;
      if (c.t <= 0) { c.state = 'patrol'; c.gx = null; }
      return;
    }
    c.state = 'patrol';
    wander(run, c, info.speed * k, dt);
  }

  function hark(run, c, info, dt) {
    const world = run.world, k = speedScale(run);
    const noise = hearing(world, c);
    if (noise) {
      // A short, visible flinch before it charges.
      if (c.state !== 'chase' && c.state !== 'windup') {
        emit(run, 'spotted', c.x, c.y, { creature: c.id });
        c.state = 'windup'; c.t = 0.5; c.face = angleTo(c, noise);
      }
      c.gx = noise.x; c.gy = noise.y; c.target = noise.id || null;
    }
    if (c.state === 'windup') {
      c.t -= dt;
      if (c.t <= 0) c.state = 'chase';
      return;
    }
    if (c.state === 'chase') {
      const left = navigate(world, c, c.gx, c.gy, info.chase * k, dt, info.radius, 0.3);
      if (left < 16) { c.state = 'alert'; c.t = 3; c.target = null; c.hx = c.gx; c.hy = c.gy; c.gx = null; }
    } else if (c.state === 'alert') {
      // Feel around where the sound came from.
      c.t -= dt;
      const a = c.t * 2.6;
      moveCircle(world, c, Math.cos(a) * 40 * dt, Math.sin(a) * 40 * dt, info.radius);
      c.face = a;
      if (c.t <= 0) { c.state = 'patrol'; c.gx = null; }
    } else {
      c.state = 'patrol';
      wander(run, c, info.speed * k, dt);
    }
  }

  function relocate(run, c) {
    const world = run.world;
    const rooms = world.rooms.filter((r) => !inRoom(r, world.bell.x, world.bell.y));
    for (let i = 0; i < 40; i++) {
      const r = pick(run, rooms);
      const p = tileCenter(irnd(run, r.x + 1, r.x + r.w - 2), irnd(run, r.y + 1, r.y + r.h - 2));
      if (dist(p, world.bell) >= 500 && world.crew.every((d) => dist(p, d) >= 350)) {
        c.x = p.x; c.y = p.y;
        return;
      }
    }
  }

  function lampwife(run, c, info, dt) {
    const world = run.world;
    if (c.state === 'idle') {
      const d = visibleDiver(world, c, info.sight * sightScale(world), 0);
      if (d) spot(run, c, d, 0.35);
    } else if (c.state === 'windup') {
      c.t -= dt;
      const d = world.crew.find((o) => o.id === c.target);
      if (d) c.face = angleTo(c, d);
      if (c.t <= 0) {
        c.state = 'lunge'; c.t = 0.6;
        c.dx = Math.cos(c.face); c.dy = Math.sin(c.face);
        emit(run, 'lunge', c.x, c.y, { creature: c.id });
      }
    } else if (c.state === 'lunge') {
      c.t -= dt;
      const v = info.chase * speedScale(run) * dt;
      moveCircle(world, c, c.dx * v, c.dy * v, info.radius);
      if (c.t <= 0) { c.state = 'rest'; c.t = 3; }
    } else {
      c.t -= dt;
      if (c.t <= 0) { relocate(run, c); c.state = 'idle'; c.target = null; }
    }
  }

  function drift(world, c, goal, speed, dt) {
    const d = dist(c, goal);
    if (d < 1) return;
    c.face = angleTo(c, goal);
    const s = Math.min(d, speed * dt);
    c.x = clamp(c.x + Math.cos(c.face) * s, 0, world.w * T);
    c.y = clamp(c.y + Math.sin(c.face) * s, 0, world.h * T);
  }

  function seeker(run, c, info, dt) {
    const d = nearestDiver(c, run.world.crew.filter(targetable));
    c.target = d ? d.id : null;
    c.state = d ? (c.id === 'veil' ? 'patrol' : 'chase') : 'idle';
    const scale = c.id === 'veil' ? speedScale(run) : 1;
    if (d) drift(run.world, c, d, info.speed * scale, dt);
  }

  function tallyman(run, c, info, dt) {
    const world = run.world;
    if (c.state === 'windup') {
      c.t -= dt;
      if (c.t <= 0) { c.state = 'lunge'; emit(run, 'lunge', c.x, c.y, { creature: c.id }); }
      return;
    }
    if (c.state === 'lunge') {
      let left = info.chase * speedScale(run) * dt;
      while (left > 0) {
        const s = Math.min(8, left);
        if (circleBlocked(world, c.x + c.dx * s, c.y + c.dy * s, info.radius)) return stun(run, c, 1.5);
        c.x += c.dx * s; c.y += c.dy * s; left -= s;
      }
      return;
    }
    c.state = 'patrol';
    const d = visibleDiver(world, c, info.sight * sightScale(world), 0);
    if (d) {
      spot(run, c, d, 0.6);
      // Direction locks as it rears up, so stepping aside works.
      c.dx = Math.cos(c.face); c.dy = Math.sin(c.face);
      return;
    }
    wander(run, c, info.speed * speedScale(run), dt, world.pumps);
  }

  // ------------------------------------------------------------ the Brined
  // None of them hurts by touch: every hit comes out of a telegraphed attack.

  function notice(run, c, d) {
    if (!d?.isPlayer || c.noticed) return;
    c.noticed = true;
    emit(run, 'brined', c.x, c.y, { creature: c.id });
  }

  function rear(run, c, d, seconds) {
    spot(run, c, d, seconds);
    c.dx = Math.cos(c.face); c.dy = Math.sin(c.face);
    notice(run, c, d);
  }

  function attack(run, c, seconds) {
    c.state = 'lunge'; c.t = seconds;
    emit(run, 'lunge', c.x, c.y, { creature: c.id });
  }

  function rest(c, seconds) {
    c.state = 'rest'; c.t = seconds; c.gx = null; c.air = false;
  }

  // Hurt every diver within reach. True if anyone was hit.
  function strike(run, c, reach, push) {
    let hit = false;
    for (const d of run.world.crew) {
      if (run.phase === 'lost') break;
      if (!targetable(d) || d.inv > 0 || dist(c, d) >= reach || !los(run.world, c.x, c.y, d.x, d.y)) continue;
      touch(run, c, d, push);
      hit = true;
    }
    return hit;
  }

  // A short straight dash: skerry's burst, and the stab of fenwick and wick.
  function dash(run, c, speed, after, dt) {
    const r = data().creatures[c.id].radius;
    const v = speed * speedScale(run) * dt;
    moveCircle(run.world, c, c.dx * v, c.dy * v, r);
    if (strike(run, c, r + DIVER_R + 4)) { rest(c, after); c.calm = after + 4; return; }
    c.t -= dt;
    if (c.t <= 0) rest(c, after);
  }

  // Follow a diver that can be seen, then the last place it was, for a while.
  function pursue(run, c, d, memory, dt) {
    const info = data().creatures[c.id];
    if (d) {
      c.state = 'chase'; c.gx = d.x; c.gy = d.y; c.target = d.id; c.lostT = 0;
      notice(run, c, d);
    } else if (c.state === 'chase') {
      c.lostT += dt;
      if (c.lostT > memory) { c.state = 'patrol'; c.gx = null; c.target = null; return; }
    } else {
      c.state = 'patrol';
      wander(run, c, info.speed * speedScale(run), dt);
      return;
    }
    navigate(run.world, c, c.gx, c.gy, info.chase * speedScale(run), dt, info.radius, 0.3);
  }

  function brinedSkerry(run, c, info, dt) {
    const world = run.world;
    if (c.state === 'windup') {
      c.t -= dt;
      if (c.t <= 0) attack(run, c, 0.7);
      return;
    }
    if (c.state === 'lunge') return dash(run, c, 340, 1.7, dt);
    const sight = info.sight * sightScale(world);
    const d = c.state === 'chase' ? visibleDiver(world, c, sight * 1.2, 0) : visibleDiver(world, c, sight, Math.PI / 3);
    if (d && dist(c, d) < 210) return rear(run, c, d, 0.6);
    pursue(run, c, d, 2.5, dt);
  }

  function brinedBrack(run, c, info, dt) {
    const world = run.world;
    if (c.state === 'windup') {
      c.t -= dt;
      if (c.t > 0) return;
      attack(run, c, 0.15);
      emit(run, 'slam', c.x, c.y, { r: 95 });
      const pump = world.pumps.find((p) => !p.done && dist(p, c) <= 140);
      if (pump) pump.progress = Math.max(0, pump.progress - 0.15);
      strike(run, c, 95);
      return;
    }
    if (c.state === 'lunge') {
      c.t -= dt;
      if (c.t <= 0) rest(c, 1.4);
      return;
    }
    // It cannot guard one spot for ever: after a long chase it trudges off for a while.
    c.chaseT = c.state === 'chase' ? (c.chaseT || 0) + dt : Math.max(0, (c.chaseT || 0) - dt * 0.5);
    if (c.chaseT > 16) {
      c.chaseT = 0; c.calm = 9; c.state = 'patrol'; c.target = null;
      const away = world.pumps.slice().sort((p, q) => dist(q, c) - dist(p, c))[0];
      c.gx = away.x; c.gy = away.y;
    }
    const sight = info.sight * sightScale(world);
    const d = visibleDiver(world, c, c.state === 'chase' ? sight * 1.6 : sight, 0);
    if (d && dist(c, d) < 80) return rear(run, c, d, 0.8);
    pursue(run, c, d, 3, dt);
  }

  function brinedFenwick(run, c, info, dt) {
    const world = run.world;
    if (c.state === 'windup') {
      c.t -= dt;
      if (c.t <= 0) attack(run, c, 0.25);
      return;
    }
    if (c.state === 'lunge') return dash(run, c, 260, 1.4, dt);
    if (c.state === 'ping') {
      c.t -= dt;
      if (c.t > 0) return;
      const old = c.ring;
      if (!old) emit(run, 'sonar', c.x, c.y, { creature: c.id, r: info.sight });
      c.ring = old + 600 * dt;
      for (const d of world.crew) {
        const k = dist(c, d);
        if (!targetable(d) || !d.moving || k < old || k >= c.ring || k > info.sight) continue;
        if (c.knows > 0 && !d.isPlayer) continue;
        c.knows = 5; c.target = d.id;
        notice(run, c, d);
      }
      if (c.ring >= info.sight) { c.ring = 0; c.state = 'patrol'; c.sonarT = 6; c.gx = null; }
      return;
    }
    c.sonarT -= dt;
    if (c.sonarT <= 0 && c.calm <= 0) {
      c.state = 'ping'; c.t = 0.9; c.ring = 0; c.knows = 0;
      emit(run, 'windup', c.x, c.y, { creature: c.id });
      return;
    }
    const near = visibleDiver(world, c, 55, 0);
    if (near) return rear(run, c, near, 0.5);
    c.knows = c.calm > 0 ? 0 : Math.max(0, c.knows - dt);
    const d = c.knows > 0 && world.crew.find((o) => o.id === c.target && targetable(o));
    if (d) {
      if (dist(c, d) < 60 && los(world, c.x, c.y, d.x, d.y)) return rear(run, c, d, 0.5);
      c.state = 'chase';
      navigate(world, c, d.x, d.y, info.chase * speedScale(run), dt, info.radius, 0.3);
    } else {
      c.state = 'patrol';
      wander(run, c, info.speed * speedScale(run), dt);
    }
  }

  function lampRange(run, d) {
    const mod = run.world.modifier;
    return 380 * (1 + 0.15 * perm(run, 'lens')) * (mod === 'brownout' ? 0.65 : mod === 'silt' ? 0.85 : 1) * d.lampScale;
  }

  // The player whose lamp is on it, if any.
  const lit = (run, c) => living(run).find((p) => dist(p, c) <= lampRange(run, p) &&
    Math.abs(angleDiff(angleTo(p, c), p.look)) <= 0.83 && los(run.world, p.x, p.y, c.x, c.y));

  function brinedWick(run, c, info, dt) {
    const world = run.world;
    if (c.state === 'lunge') return dash(run, c, 260, 1.4, dt);
    const lamp = lit(run, c);
    if (lamp) {
      c.state = 'frozen';
      notice(run, c, lamp);
      return;
    }
    if (c.state === 'windup') {
      c.t -= dt;
      if (c.t <= 0) attack(run, c, 0.2);
      return;
    }
    const d = c.calm > 0 ? null : nearestDiver(c, world.crew.filter((o) => targetable(o) && !o.hidden && dist(c, o) <= info.sight));
    if (!d) {
      c.state = 'patrol';
      wander(run, c, info.speed * speedScale(run), dt);
      return;
    }
    c.state = 'chase'; c.target = d.id;
    if (dist(c, d) < 60 && los(world, c.x, c.y, d.x, d.y)) return rear(run, c, d, 0.5);
    navigate(world, c, d.x, d.y, info.chase * speedScale(run), dt, info.radius, 0.3);
  }

  function brinedBubs(run, c, info, dt) {
    const world = run.world;
    if (c.state === 'windup') {
      c.t -= dt;
      const d = world.crew.find((o) => o.id === c.target);
      if (d) navigate(world, c, d.x, d.y, info.speed * speedScale(run), dt, info.radius, 0.3);
      if (c.t > 0) return;
      attack(run, c, 0.15);
      emit(run, 'burst', c.x, c.y, { r: 150 });
      strike(run, c, 150, 120);
      c.state = 'lunge'; c.t = 0.15;
      return;
    }
    if (c.state === 'lunge') {
      c.t -= dt;
      if (c.t <= 0) { c.state = 'flee'; c.t = 4; c.fleeT = 0; }
      return;
    }
    if (c.state === 'flee') {
      c.t -= dt;
      c.fleeT -= dt;
      if (c.fleeT <= 0) {
        const g = fleeTarget(world, c, world.crew.filter(targetable).concat(living(run)));
        c.gx = g.x; c.gy = g.y; c.fleeT = 0.5;
      }
      navigate(world, c, c.gx, c.gy, info.chase * speedScale(run), dt, info.radius, 0.3);
      if (c.t <= 0) { c.state = 'patrol'; c.gx = null; }
      return;
    }
    // Bob after anyone it sees, and start to swell once they are close.
    const d = visibleDiver(world, c, info.sight * sightScale(world) * (c.state === 'chase' ? 1.4 : 1), 0);
    if (d && dist(c, d) < 125) return rear(run, c, d, 1);
    pursue(run, c, d, 2, dt);
  }

  const HOP = 0.45, AIRTIME = 0.32;

  // Move only while airborne. True on the frame it lands.
  function hop(run, c, gx, gy, speed, dt) {
    const before = c.hop;
    c.hop = (c.hop + dt) % HOP;
    c.air = c.hop < AIRTIME;
    if (c.air) {
      navigate(run.world, c, gx, gy, speed * (HOP / AIRTIME) * speedScale(run), dt, data().creatures[c.id].radius, 0.3);
    }
    return before < AIRTIME && !c.air;
  }

  function brinedTilly(run, c, info, dt) {
    const world = run.world;
    const noise = c.calm > 0 ? null : world.noises.find((n) => n.gauge && dist(c, n) <= 900);
    if (noise) {
      if (c.state !== 'chase' && c.state !== 'windup') {
        c.state = 'windup'; c.t = 0.6; c.air = false; c.face = angleTo(c, noise);
        emit(run, 'spotted', c.x, c.y, { creature: c.id });
        emit(run, 'windup', c.x, c.y, { creature: c.id });
        notice(run, c, world.crew[0]);
      }
      c.heard = true; c.gx = noise.x; c.gy = noise.y; c.lostT = 0;
    }
    if (c.state === 'windup') {
      c.t -= dt;
      if (c.t <= 0) { c.state = 'chase'; c.hop = 0; }
      return;
    }
    const near = visibleDiver(world, c, (c.state === 'chase' ? 220 : info.sight) * sightScale(world), 0);
    if (c.state === 'chase') {
      if (near) { c.gx = near.x; c.gy = near.y; c.lostT = 0; notice(run, c, near); } else c.lostT += dt;
      if (hop(run, c, c.gx, c.gy, c.heard ? info.chase : 110, dt)) strike(run, c, info.radius + DIVER_R + 14);
      if (c.state !== 'chase') { c.air = false; return; }
      const arrived = Math.hypot(c.gx - c.x, c.gy - c.y) < 20;
      if (!near && (c.lostT > 2 && (arrived || !c.heard) || c.lostT > 8)) { c.state = 'alert'; c.t = 2; c.air = false; }
      return;
    }
    if (c.state === 'alert') {
      c.t -= dt;
      if (c.t <= 0) { c.state = 'patrol'; c.gx = null; }
      return;
    }
    c.state = 'patrol';
    if (near) {
      rear(run, c, near, 0.6);
      c.heard = false; c.air = false;
      return;
    }
    if (c.gx === null || Math.hypot(c.gx - c.x, c.gy - c.y) < 30) {
      const p = pick(run, world.pumps);
      c.gx = p.x; c.gy = p.y;
    }
    hop(run, c, c.gx, c.gy, info.speed, dt);
  }

  const BRAINS = {
    hagmaw, hark, lampwife, veil: seeker, stiltmother: seeker, tallyman,
    'brined-skerry': brinedSkerry, 'brined-brack': brinedBrack, 'brined-fenwick': brinedFenwick,
    'brined-wick': brinedWick, 'brined-bubs': brinedBubs, 'brined-tilly': brinedTilly,
  };

  function updateCreature(run, c, dt) {
    const world = run.world, info = data().creatures[c.id];
    const ox = c.x, oy = c.y;
    c.calm = Math.max(0, c.calm - dt);
    let flare = null;
    if (c.id !== 'lampwife') {
      for (const f of world.flares) if (dist(c, f) <= 520) flare = f;
    }
    if (c.state === 'stunned' || c.state === 'rest' && c.id !== 'lampwife') {
      c.t -= dt;
      if (c.t <= 0) {
        c.state = c.id === 'lampwife' ? 'idle' : 'patrol';
        c.gx = null; c.target = null;
      }
    } else if (flare && c.state !== 'lunge') {
      c.state = 'alert'; c.t = 0.5; c.target = null; c.lured = true;
      const speed = Math.max(info.speed * 1.4, 50) * speedScale(run);
      if (c.id === 'veil' || c.id === 'stiltmother') drift(world, c, flare, c.id === 'veil' ? speed : info.speed, dt);
      else if (dist(c, flare) > 20) navigate(world, c, flare.x, flare.y, speed, dt, info.radius, 0.3);
    } else {
      if (c.lured) { c.lured = false; c.state = 'patrol'; c.gx = null; }
      BRAINS[c.id](run, c, info, dt);
    }
    c.vx = (c.x - ox) / dt;
    c.vy = (c.y - oy) / dt;
    // A lampwife teleporting is not movement.
    if (Math.abs(c.vx) + Math.abs(c.vy) > 1500) c.vx = c.vy = 0;
  }

  function touch(run, c, d, push = 36) {
    const world = run.world, info = data().creatures[c.id];
    d.inv = 1.6;
    run.stats.hits += d.isPlayer ? 1 : 0;
    emit(run, 'hit', d.x, d.y, { creature: c.id, player: d.isPlayer, ...who(d) });
    release(run, d, false);
    d.warp++;
    const a = dist(c, d) > 0.5 ? angleTo(c, d) : c.face;
    moveCircle(world, d, Math.cos(a) * push, Math.sin(a) * push, DIVER_R);
    c.state = 'rest'; c.t = c.id === 'lampwife' ? 3 : 1.2; c.target = null; c.nav = null;
    // After a bite it loses interest for a while, so one mistake is not two.
    c.calm = c.t + 4; c.gx = null; c.air = false; c.knows = 0;
    if (c.id === 'veil') {
      d.slow = 3;
      d.air = Math.max(0, d.air - 30);
      if (d.air === 0) d.winded = true;
      return;
    }
    d.seals = Math.max(0, d.seals - 1);
    if (d.seals > 0) return;
    d.down = true; d.aboard = false;
    if (d.isPlayer && !living(run).length) {
      lose(run, c.id === 'hark' ? 'The Hark heard you.' : (c.id === 'stiltmother' ? 'The Stiltmother found you.' : `${info.brined ? '' : 'The '}${info.name} got you.`));
    } else {
      emit(run, 'crewdown', d.x, d.y, { id: d.id, player: d.isPlayer, ...who(d) });
    }
  }

  const info = (c) => data().creatures[c.id];

  function contacts(run) {
    const world = run.world;
    for (const c of world.creatures) {
      if (c.state === 'stunned' || c.state === 'rest' || info(c).brined) continue;
      // A lampwife only bites while lunging.
      if (c.id === 'lampwife' && c.state !== 'lunge') continue;
      const r = data().creatures[c.id].radius + DIVER_R;
      for (const d of world.crew) {
        if (!targetable(d) || d.inv > 0 || dist(c, d) >= r) continue;
        if (c.id !== 'veil' && c.id !== 'stiltmother' && !los(world, c.x, c.y, d.x, d.y)) continue;
        touch(run, c, d);
        break;
      }
      if (run.phase === 'lost') return;
    }
  }

  // ---------------------------------------------------------------- phases

  function lose(run, reason) {
    run.phase = 'lost';
    run.lostReason = reason;
    const p = run.world.crew[0];
    emit(run, 'lost', p.x, p.y);
  }

  function clearDepth(run) {
    const crew = run.world.crew;
    run.phase = 'cleared';
    earn(run, 15 + 5 * Math.max(0, crew.filter((d) => !d.down).length - 1));
    for (const d of crew) if (!d.down) d.seals = Math.min(d.maxSeals, d.seals + 1);
    emit(run, 'cleared', run.world.bell.x, run.world.bell.y);
  }

  // input: one input for the first player, or { [slot]: input }.
  function inputs(run, input) {
    const map = !!input && Object.keys(input).some((k) => /^[0-3]$/.test(k));
    return (d) => {
      const own = map ? input[d.slot] : d === run.crew[0] ? input : undefined;
      // A guest's latest message stands in for half a second.
      return own || (d.remote && d.net && run.time - d.net.t < 0.5 ? d.netIn : undefined);
    };
  }

  function step(run, input, dt) {
    if (!run.world || (run.phase !== 'dive' && run.phase !== 'alarm')) return;
    dt = Math.min(0.05, +dt || 0);
    if (dt <= 0) return;
    const world = run.world, inputOf = inputs(run, input);
    run.time += dt;
    world.reveal = Math.max(0, world.reveal - dt);
    world.tune = Math.max(0, world.tune - dt);
    for (const f of world.flares) f.t -= dt;
    world.flares = world.flares.filter((f) => f.t > 0);

    for (const d of world.crew) updateDiver(run, d, d.isPlayer ? inputOf(d) : undefined, dt);

    for (const p of world.pickups) {
      if (p.taken) continue;
      const d = living(run).find((h) => dist(p, h) <= 26);
      if (!d) continue;
      p.taken = true;
      earn(run, p.value);
      emit(run, 'brass', p.x, p.y, { value: p.value, ...who(d) });
    }

    updatePumps(run, inputOf, dt);
    // Guests' one-off presses have now been used.
    for (const d of humans(run)) {
      if (d.netIn) Object.assign(d.netIn, { press: false, still: false, action: false, ability: false, item: false });
    }

    for (const d of humans(run)) {
      d.lampScale = world.creatures.some((c) => c.id === 'brined-wick' && dist(c, d) <= 260) ? 0.5 : 1;
    }
    world.lampScale = (humanAt(run, run.localSlot) || world.crew[0]).lampScale;
    for (const c of world.creatures) updateCreature(run, c, dt);
    contacts(run);
    for (const n of world.noises) n.t -= dt;
    world.noises = world.noises.filter((n) => n.t > 0);
    if (run.phase === 'lost') return;

    if (run.phase === 'alarm') {
      world.alarmT = Math.max(0, world.alarmT - dt);
      const alive = living(run);
      if (world.alarmT <= 0) {
        if (!alive.some((h) => h.aboard)) return lose(run, 'The bell left without you.');
        for (const d of world.crew) {
          if (d.down || d.aboard) continue;
          release(run, d, false);
          d.down = true;
          emit(run, 'crewdown', d.x, d.y, { id: d.id, player: d.isPlayer, ...who(d) });
        }
        clearDepth(run);
      } else if (alive.length && alive.every((h) => h.aboard) &&
        (world.crew.every((d) => d.down || d.aboard) || alive.some((h) => inputOf(h)?.interact))) {
        clearDepth(run);
      }
    }
  }

  FS.sim = {
    newRun, startDepth, step, shopOffer, buy, findPath, lineOfSight: los, makeCreature,
    pumpSpots, addPlayer, removePlayer,
    // for FS.sync
    baseRun, makeDiver, makePump, predict, sortCrew, cleanName, circleBlocked, moveCircle,
  };
})();
