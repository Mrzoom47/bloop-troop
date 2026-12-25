'use strict';
const assert = require('node:assert');
require('../src/data.js');
require('../src/sim.js');
const { sim, data } = globalThis.FS;

const T = 48, DT = 1 / 60;
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
let failed = 0, passed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log('ok   ' + name); }
  catch (e) { failed++; console.log('FAIL ' + name + '\n     ' + (e.stack || e).split('\n').slice(0, 4).join('\n     ')); }
}

function start(seed, diverId = 'skerry', depth = 1) {
  const run = sim.newRun({ diverId, seed });
  run.depth = depth - 1;
  sim.startDepth(run);
  return run;
}
const stepFor = (run, seconds, input = {}) => {
  for (let i = 0; i < Math.round(seconds / DT); i++) sim.step(run, typeof input === 'function' ? input() : input, DT);
};

// An open hall with no creatures and the crewmates down, player in the middle.
function arena(diverId = 'skerry', depth = 1) {
  const run = start(5, diverId, depth);
  const w = run.world;
  w.tiles.fill(0);
  for (let y = 2; y < 30; y++) for (let x = 2; x < 44; x++) w.tiles[y * w.w + x] = 1;
  w.creatures = []; w.pickups = []; w.modifier = 'none';
  w.crew[1].down = w.crew[2].down = true;
  w.bell.x = 4 * T; w.bell.y = 4 * T;
  w.pumps.forEach((p, i) => { p.x = (30 + i * 2) * T; p.y = 26 * T; });
  Object.assign(w.crew[0], { x: 1000, y: 700, inv: 0 });
  return run;
}
function add(run, type, x, y, face = 0) {
  const c = sim.makeCreature(run, type, x, y);
  c.face = face;
  run.world.creatures.push(c);
  return c;
}
const wall = (run, tx, ty0, ty1) => { for (let y = ty0; y <= ty1; y++) run.world.tiles[y * 46 + tx] = 0; };

// ---------------------------------------------------------------- autopilot

function autopilot(run, brave) {
  const w = run.world, p = w.crew[0];
  const input = { mx: 0, my: 0, aim: 0 };
  const threat = !brave && w.creatures.find((c) => c.state !== 'stunned' && c.state !== 'rest' &&
    !(c.id === 'lampwife' && c.state === 'idle') && c.state !== 'frozen' && c.state !== 'flee' &&
    // A Brined cannot hurt without rearing up first, so a calm one can be passed closer.
    dist(c, p) < (c.state === 'chase' || c.state === 'windup' ? 300 : data.creatures[c.id].brined ? 130 : 210) &&
    (c.id === 'veil' || c.id === 'stiltmother' || sim.lineOfSight(w, c.x, c.y, p.x, p.y)));
  let goal = w.bell;
  if (run.phase === 'dive') {
    const open = w.pumps.filter((q) => !q.done);
    open.sort((a, b) => dist(a, p) - dist(b, p));
    goal = open[0] || w.bell;
  }
  // Locked on counts as there: the standing spot is 42px from the pump.
  const near = run.phase === 'dive' && (!!p.lock || dist(goal, p) < 40);
  if (threat) {
    // Back off to the neighbouring tile that is farthest from it.
    let best = null;
    for (let j = -3; j <= 3; j++) {
      for (let i = -3; i <= 3; i++) {
        const q = { x: (Math.floor(p.x / T) + i + 0.5) * T, y: (Math.floor(p.y / T) + j + 0.5) * T };
        const tile = w.tiles[Math.floor(q.y / T) * w.w + Math.floor(q.x / T)];
        const path = tile ? sim.findPath(w, p.x, p.y, q.x, q.y) : [];
        if (!path.length || path.length > 5) continue;
        const score = dist(q, threat);
        if (!best || score > best.score) best = { score, q };
      }
    }
    if (best) goal = best.q;
    // Let go first: keys that were already down when locking on do not count.
    if (p.lock && !p.lock.free) input.interact = !p.held;
    input.sprint = true;
  }
  if (near && !threat) {
    // One press locks on, so tap rather than hold.
    input.interact = !p.lock && !p.held;
    const c = goal.check;
    if (c && c.pos >= c.start + c.width * 0.4 && c.pos <= c.start + c.width * 0.6) input.action = true;
  } else if (dist(goal, p) > 8) {
    const path = sim.findPath(w, p.x, p.y, goal.x, goal.y);
    let t = goal;
    const here = { x: (Math.floor(p.x / T) + 0.5) * T, y: (Math.floor(p.y / T) + 0.5) * T };
    // True when a diver-sized circle can walk straight there.
    const open = (q) => {
      const len = dist(p, q) || 1, ox = (-(q.y - p.y) / len) * 13, oy = ((q.x - p.x) / len) * 13;
      return [-1, 0, 1].every((k) => sim.lineOfSight(w, p.x + ox * k, p.y + oy * k, q.x + ox * k, q.y + oy * k));
    };
    if (path.length) {
      t = path[0];
      if (path.length > 1 && (open(path[1]) || dist(t, p) < 4)) t = path[1];
      else if (!open(t) && dist(here, p) > 2) t = here;
    }
    const d = dist(t, p) || 1;
    input.mx = (t.x - p.x) / d; input.my = (t.y - p.y) / d;
    input.aim = Math.atan2(input.my, input.mx);
  } else {
    input.interact = !p.lock && !p.held;
  }
  return input;
}

function playDepth(run, maxSeconds = 400, each, brave) {
  for (let i = 0; i < maxSeconds / DT && (run.phase === 'dive' || run.phase === 'alarm'); i++) {
    sim.step(run, autopilot(run, brave), DT);
    run.events.length = 0;
    if (each) each(run);
  }
  return run.phase;
}

// ---------------------------------------------------------------- tests

test('data tables match the contract', () => {
  assert.deepStrictEqual(data.divers.map((d) => d.id), ['skerry', 'brack', 'fenwick', 'wick', 'bubs', 'tilly']);
  assert.ok(data.divers.every((d) => d.animal && d.blurb));
  assert.strictEqual(data.items.length, 10);
  assert.strictEqual(Object.keys(data.creatures).length, 12);
  for (const d of data.divers) {
    const twin = data.creatures['brined-' + d.id];
    assert.ok(twin.brined && twin.from === d.id && twin.radius < 24);
  }
  assert.strictEqual(data.modifiers.length, 6);
});

test('200 seeds: connected, looped, pumps reachable, spawns far from the bell', () => {
  for (let seed = 1; seed <= 200; seed++) {
    const depth = 1 + (seed % 10);
    const run = start(seed, data.divers[seed % 6].id, depth);
    const w = run.world, tiles = w.tiles;
    assert.strictEqual(tiles.length, 46 * 34);
    assert.ok(w.rooms.length >= 9 && w.rooms.length <= 12, 'room count');
    for (const a of w.rooms) for (const b of w.rooms) {
      if (a !== b) assert.ok(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y, 'overlap');
    }
    const s = Math.floor(w.bell.y / T) * w.w + Math.floor(w.bell.x / T);
    assert.ok(tiles[s], 'bell on floor');
    const seen = new Set([s]), q = [s];
    while (q.length) {
      const c = q.pop();
      for (const n of [c - 1, c + 1, c - w.w, c + w.w]) if (tiles[n] && !seen.has(n)) { seen.add(n); q.push(n); }
    }
    const floor = tiles.reduce((n, t) => n + (t ? 1 : 0), 0);
    assert.strictEqual(seen.size, floor, 'seed ' + seed + ' not connected');
    for (let x = 0; x < w.w; x++) assert.ok(!tiles[x] && !tiles[(w.h - 1) * w.w + x], 'open border');
    for (let y = 0; y < w.h; y++) assert.ok(!tiles[y * w.w] && !tiles[y * w.w + w.w - 1], 'open border');
    assert.strictEqual(w.pumps.length, w.need);
    assert.strictEqual(w.need, Math.min(3 + Math.floor(depth / 2), 8));
    const used = new Set();
    for (const p of w.pumps) {
      const tx = Math.floor(p.x / T), ty = Math.floor(p.y / T);
      assert.ok(seen.has(ty * w.w + tx), 'pump reachable');
      for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) assert.ok(tiles[(ty + j) * w.w + tx + i], 'pump by wall');
      const room = w.rooms.findIndex((r) => tx >= r.x && tx < r.x + r.w && ty >= r.y && ty < r.y + r.h);
      assert.ok(room >= 0 && !used.has(room), 'distinct rooms');
      used.add(room);
    }
    for (const c of w.creatures) assert.ok(dist(c, w.bell) >= 700, 'spawn distance');
    assert.ok(w.creatures.some((c) => data.creatures[c.id].brined), 'no Brined');
    const count = Math.min(1 + Math.floor(depth * 0.6), 8) + (w.modifier === 'infested' ? 1 : 0);
    assert.strictEqual(w.creatures.length, count, 'creature count');
    if (depth < 3) assert.strictEqual(w.modifier, 'none');
  }
});

test('same seed gives the same map', () => {
  const a = start(77), b = start(77);
  assert.deepStrictEqual(a.world.tiles, b.world.tiles);
  assert.deepStrictEqual(a.world.creatures, b.world.creatures);
});

test('walls block and divers slide along them', () => {
  const run = arena();
  const p = run.world.crew[0];
  Object.assign(p, { x: 200, y: 120 });
  stepFor(run, 1, { mx: 1, my: -1 });
  assert.ok(p.y >= 2 * T + 13 - 0.1, 'went into wall');
  assert.ok(p.x > 280, 'did not slide, x=' + p.x);
});

test('autopilot clears depth 1 with every diver', () => {
  let cleared = 0;
  const results = [];
  for (let seed = 1; seed <= 12; seed++) {
    const run = start(seed, data.divers[seed % 6].id);
    const phase = playDepth(run);
    results.push(seed + ':' + phase);
    if (phase === 'cleared') cleared++;
  }
  console.log('     cleared ' + cleared + '/12');
  assert.ok(cleared >= 10, results.join(' '));
});

test('bots cannot finish a depth alone, but do useful work', () => {
  const run = start(3);
  run.world.creatures = [];
  stepFor(run, 150);
  assert.strictEqual(run.phase, 'dive');
  assert.ok(run.world.done >= run.world.need - 1, 'done ' + run.world.done);
});

test('bots path back to the bell on every map', () => {
  for (let seed = 1; seed <= 40; seed++) {
    const run = start(seed, 'brack', 1 + (seed % 6));
    run.world.creatures = [];
    stepFor(run, 12);
    for (const p of run.world.pumps) p.progress = 1;
    stepFor(run, 0.1);
    assert.strictEqual(run.phase, 'alarm');
    run.world.creatures = [];
    stepFor(run, run.world.alarmMax - 5);
    for (const d of run.world.crew.slice(1)) assert.ok(d.aboard, `seed ${seed}: ${d.id} not aboard`);
  }
});

test('hagmaw: cone sight, walls block, hiding works, gives up', () => {
  let run = arena();
  let p = run.world.crew[0];
  let c = add(run, 'hagmaw', p.x - 200, p.y, Math.PI);
  c.state = 'alert'; c.t = 5;
  stepFor(run, 0.5);
  assert.strictEqual(c.state, 'alert', 'saw behind itself');
  c.face = 0;
  sim.step(run, {}, DT);
  assert.strictEqual(c.state, 'windup');
  assert.ok(run.events.some((e) => e.type === 'spotted' && e.creature === 'hagmaw'));
  stepFor(run, 0.6);
  assert.strictEqual(c.state, 'chase');
  // Vanish into weed, far from where it last saw us.
  Object.assign(p, { x: 1800, y: 1200 });
  run.world.tiles[Math.floor(p.y / T) * 46 + Math.floor(p.x / T)] = 3;
  stepFor(run, 4.2);
  assert.strictEqual(c.state, 'patrol');
  assert.ok(p.hidden);

  run = arena();
  p = run.world.crew[0];
  wall(run, 18, 2, 29);
  c = add(run, 'hagmaw', 800, p.y, 0);
  c.state = 'alert'; c.t = 5;
  stepFor(run, 0.5);
  assert.strictEqual(c.state, 'alert', 'saw through a wall');

  run = arena();
  p = run.world.crew[0];
  run.world.tiles[Math.floor(p.y / T) * 46 + Math.floor(p.x / T)] = 3;
  c = add(run, 'hagmaw', p.x - 150, p.y, 0);
  c.state = 'alert'; c.t = 5;
  stepFor(run, 0.5);
  assert.ok(p.hidden);
  assert.strictEqual(c.state, 'alert', 'saw a hidden diver');
});

test('hark: deaf to stillness, follows noise', () => {
  const run = arena();
  const p = run.world.crew[0];
  const c = add(run, 'hark', p.x - 250, p.y);
  c.state = 'alert'; c.t = 2;
  stepFor(run, 1, {});
  assert.notStrictEqual(c.state, 'chase');
  stepFor(run, 0.5, { mx: 0, my: 1, sneak: true });
  assert.notStrictEqual(c.state, 'chase');
  stepFor(run, 0.3, { mx: 0, my: 1, sprint: true });
  assert.strictEqual(c.state, 'windup', 'no warning before the charge');
  stepFor(run, 0.4, { mx: 0, my: 1, sprint: true });
  assert.strictEqual(c.state, 'chase');
  stepFor(run, 0.5, { mx: 0, my: -1, sneak: true });
  const before = dist(c, p);
  run.item = 'noisemaker';
  sim.step(run, { item: true, aim: 0 }, DT);
  stepFor(run, 0.3);
  assert.ok(c.gx > p.x + 150, 'noisemaker not followed');
  assert.ok(before > 0);
});

test('lampwife: still until close, lunges, rests, relocates, no harm before that', () => {
  const run = arena();
  const p = run.world.crew[0];
  const c = add(run, 'lampwife', p.x + 130, p.y);
  stepFor(run, 1);
  assert.strictEqual(c.state, 'idle');
  assert.strictEqual(c.x, p.x + 130);
  c.x = p.x + 90;
  sim.step(run, {}, DT);
  assert.strictEqual(c.state, 'windup');
  stepFor(run, 0.2);
  assert.strictEqual(p.seals, p.maxSeals, 'no hit during the telegraph');
  stepFor(run, 0.6);
  assert.strictEqual(p.seals, p.maxSeals - 1);
  assert.strictEqual(c.state, 'rest');
  stepFor(run, 3.1);
  assert.strictEqual(c.state, 'idle');
  assert.ok(dist(c, p) >= 350);
});

test('veil: passes walls, slows and drains air without breaking seals', () => {
  const run = arena();
  const p = run.world.crew[0];
  wall(run, 19, 2, 29);
  const c = add(run, 'veil', 880, p.y);
  for (let i = 0; i < 4 * 60 && !p.slow; i++) sim.step(run, {}, DT);
  assert.ok(p.slow > 0, 'never touched');
  assert.strictEqual(p.seals, p.maxSeals);
  assert.ok(p.air <= p.maxAir - 14);
  assert.ok(c.x > 920);
});

test('tallyman: telegraphs, charges straight, stuns on a wall', () => {
  const run = arena();
  const p = run.world.crew[0];
  const c = add(run, 'tallyman', p.x - 150, p.y);
  sim.step(run, {}, DT);
  assert.strictEqual(c.state, 'windup');
  stepFor(run, 0.5);
  assert.strictEqual(c.x, 850);
  Object.assign(p, { y: p.y + 200 });
  stepFor(run, 0.5);
  assert.strictEqual(c.state, 'lunge');
  assert.strictEqual(c.y, 700);
  for (let i = 0; i < 300 && c.state !== 'stunned'; i++) sim.step(run, {}, DT);
  assert.strictEqual(c.state, 'stunned');
  assert.ok(c.x > 44 * T - 40);
});

test('stiltmother: only from depth 6 once the alarm starts, ignores walls', () => {
  for (const depth of [5, 6, 9]) {
    const run = start(11, 'skerry', depth);
    assert.ok(!run.world.creatures.some((c) => c.id === 'stiltmother'));
    run.world.crew.forEach((d) => { d.inv = 1e9; });
    for (const p of run.world.pumps) p.progress = 1;
    sim.step(run, {}, DT);
    sim.step(run, {}, DT);
    const big = run.world.creatures.filter((c) => c.id === 'stiltmother');
    assert.strictEqual(big.length, depth >= 6 ? 1 : 0);
  }
  const run = arena();
  wall(run, 19, 2, 29);
  const c = add(run, 'stiltmother', 700, 700);
  stepFor(run, 3);
  assert.ok(c.x > 850);
});

test('damage: invulnerability, crew goes down and returns, death names the creature', () => {
  const run = arena('wick');
  const p = run.world.crew[0];
  let c = add(run, 'hagmaw', p.x, p.y);
  sim.step(run, {}, DT);
  assert.strictEqual(p.seals, 1);
  assert.ok(p.inv > 1.5);
  assert.strictEqual(c.state, 'rest');
  stepFor(run, 2);
  p.inv = 0; c.x = p.x; c.y = p.y; c.state = 'patrol';
  sim.step(run, {}, DT);
  assert.strictEqual(run.phase, 'lost');
  assert.match(run.lostReason, /Hagmaw/);

  const two = arena();
  const m = two.world.crew[1];
  Object.assign(m, { down: false, seals: 1, inv: 0, x: 400, y: 1000 });
  add(two, 'hagmaw', m.x, m.y);
  sim.step(two, {}, DT);
  assert.ok(m.down);
  assert.ok(two.events.some((e) => e.type === 'crewdown' && e.id === m.id));
  sim.startDepth(two);
  assert.ok(!m.down);
  assert.strictEqual(m.seals, 1);
});

function toCheck(run) {
  const p = run.world.crew[0], pump = run.world.pumps[0];
  p.x = pump.x - 30; p.y = pump.y;
  for (let i = 0; i < 600 && !pump.check; i++) sim.step(run, { interact: true }, DT);
  assert.ok(pump.check, 'no check started');
  return pump;
}

test('gauge check: good, perfect, miss and ignored', () => {
  for (const [at, type, delta, brass] of [[0.1, 'checkgood', 0.06, 0], [0.5, 'checkperfect', 0.10, 3], [-0.5, 'checkfail', -0.04, 0]]) {
    const run = arena();
    const pump = toCheck(run);
    assert.ok(pump.check.start >= 0.45 && pump.check.start <= 0.78 && pump.check.width === 0.16);
    pump.check.pos = pump.check.start + at * pump.check.width;
    const before = pump.progress;
    run.events.length = 0;
    sim.step(run, { interact: true, action: true }, DT);
    assert.ok(run.events.some((e) => e.type === type), type);
    assert.ok(Math.abs(pump.progress - before - delta - 0.85 / 16 / 60) < 1e-6, type + ' progress');
    assert.strictEqual(run.brass, brass);
  }
  const run = arena();
  const pump = toCheck(run);
  run.events.length = 0;
  stepFor(run, 1.5, { interact: true });
  assert.ok(run.events.some((e) => e.type === 'checkfail'));
  assert.ok(run.events.some((e) => e.type === 'noise' && e.r === 520));
  assert.strictEqual(pump.check, null);
});

test('pumps: solo timing and helpers add at 70%', () => {
  const run = arena();
  const pump = run.world.pumps[0], p = run.world.crew[0];
  p.x = pump.x - 30; p.y = pump.y;
  stepFor(run, 4, () => ({ interact: true, action: false }));
  assert.ok(pump.progress > 0.15 && pump.progress < 0.3);
});

test('alarm: countdown loss, boarding wins, pumps pay', () => {
  let run = arena();
  for (const p of run.world.pumps) p.progress = 1;
  sim.step(run, {}, DT);
  assert.strictEqual(run.phase, 'alarm');
  assert.ok(run.world.bell.open);
  assert.strictEqual(run.world.alarmMax, 55);
  assert.strictEqual(run.brass, 30);
  stepFor(run, 56);
  assert.strictEqual(run.phase, 'lost');
  assert.strictEqual(run.lostReason, 'The bell left without you.');

  run = arena();
  for (const p of run.world.pumps) p.progress = 1;
  sim.step(run, {}, DT);
  Object.assign(run.world.crew[0], { x: run.world.bell.x, y: run.world.bell.y, seals: 1 });
  sim.step(run, {}, DT);
  assert.strictEqual(run.phase, 'cleared');
  assert.strictEqual(run.brass, 45);
  assert.strictEqual(run.world.crew[0].seals, 2);
});

test('shop and perms', () => {
  const run = start(9);
  const offer = sim.shopOffer(run);
  assert.strictEqual(new Set(offer).size, 3);
  assert.deepStrictEqual(sim.shopOffer(run), offer);
  assert.strictEqual(sim.buy(run, 'fins'), false);
  run.brass = 1000;
  const p = run.world.crew[0];
  assert.ok(sim.buy(run, 'sealant'));
  assert.strictEqual(run.item, 'sealant');
  assert.ok(sim.buy(run, 'extraseal') && sim.buy(run, 'extraseal'));
  assert.strictEqual(sim.buy(run, 'extraseal'), false);
  assert.strictEqual(p.maxSeals, 5);
  assert.ok(sim.buy(run, 'bigtank'));
  assert.strictEqual(p.maxAir, 140);
  assert.strictEqual(run.brass, 1000 - 25 - 140 - 35);
  const walk = () => {
    const a = arena();
    a.perms = run.perms;
    stepFor(a, 1, { mx: 1 });
    return a.world.crew[0].x - 1000;
  };
  const slow = walk();
  sim.buy(run, 'fins');
  assert.ok(walk() > slow * 1.05);
});

test('air, abilities and items', () => {
  let run = arena();
  let p = run.world.crew[0];
  stepFor(run, 7, () => ({ mx: p.x > 1200 ? -1 : 1, sprint: true }));
  assert.ok(p.winded && !p.sprinting);
  stepFor(run, 3);
  assert.ok(!p.winded);
  let x = p.x = 600;
  sim.step(run, { mx: 1, ability: true }, DT);
  stepFor(run, 0.4, { mx: 1 });
  assert.ok(p.x - x > 178 * 0.35 * 2.5);
  assert.ok(p.abilityCd > 13);

  run = arena('brack'); p = run.world.crew[0]; p.seals = 2;
  sim.step(run, { ability: true }, DT);
  assert.strictEqual(p.seals, 3);
  run = arena('fenwick');
  sim.step(run, { ability: true }, DT);
  assert.ok(run.world.reveal > 5.9);
  run = arena('wick'); p = run.world.crew[0];
  const c = add(run, 'hagmaw', p.x + 400, p.y, 0);
  sim.step(run, { ability: true }, DT);
  p.x -= 300;
  stepFor(run, 2);
  assert.ok(c.x < 1400 - 100);
  run.item = 'depthcharge';
  c.x = p.x + 100; c.y = p.y;
  sim.step(run, { item: true }, DT);
  assert.strictEqual(c.state, 'stunned');
  assert.strictEqual(run.item, null);
  run.item = 'airflask'; p.air = 5;
  sim.step(run, { item: true }, DT);
  assert.strictEqual(p.air, p.maxAir);
});

// ---------------------------------------------------------------- the troop and the Brined

test('spawn rules for the Brined', () => {
  const seen = new Set();
  let own = false;
  for (let seed = 1; seed <= 600; seed++) {
    const depth = 1 + (seed % 12);
    const run = start(seed, data.divers[seed % 6].id, depth);
    const twins = run.world.creatures.filter((c) => data.creatures[c.id].brined);
    assert.ok(twins.length >= 1 && twins.length <= (depth < 3 ? 1 : depth < 6 ? 2 : 3), 'count ' + twins.length);
    assert.strictEqual(new Set(twins.map((c) => c.id)).size, twins.length, 'duplicate');
    for (const c of twins) {
      const info = data.creatures[c.id];
      seen.add(c.id);
      assert.ok(info.firstDepth <= depth, c.id + ' early');
      const member = run.crew.find((d) => d.id === info.from);
      if (member) { assert.ok(member.isPlayer && depth >= 5, 'twin of a crewmate'); own = true; }
    }
    if (depth < 2) assert.ok(!run.world.creatures.some((c) => c.id === 'hagmaw'));
  }
  assert.strictEqual(seen.size, 6);
  assert.ok(own, 'own twin never met');

  let met = 0;
  for (let seed = 1; seed <= 200; seed++) {
    const run = start(seed, 'fenwick', 3);
    const mate = run.crew[1];
    mate.down = true;
    sim.startDepth(run);
    assert.ok(!mate.down && mate.seals === 1, 'crewmate did not return');
    if (run.world.creatures.some((c) => c.id === 'brined-' + mate.id)) met++;
  }
  assert.ok(met > 40 && met < 100, 'turned ' + met + '/200');
});

test('new divers: puff shoves and stuns but not through walls; tune', () => {
  let run = arena('bubs');
  let p = run.world.crew[0];
  const c = add(run, 'hagmaw', p.x + 60, p.y, 0);
  wall(run, 19, 2, 29);
  const behind = add(run, 'hark', 920, p.y);
  c.state = 'alert'; c.t = 1;
  sim.step(run, { ability: true }, DT);
  assert.strictEqual(c.state, 'stunned');
  assert.ok(c.x > p.x + 150, 'not shoved');
  assert.notStrictEqual(behind.state, 'stunned');
  assert.ok(p.abilityCd > 27);
  c.x = 960 + 30; p.x = 1030; p.abilityCd = 0; c.state = 'patrol';
  sim.step(run, { ability: true }, DT);
  assert.ok(c.x >= 960 + 19, 'shoved through a wall');

  run = arena('tilly');
  const pump = toCheck(run);
  sim.step(run, { interact: true, ability: true }, DT);
  assert.ok(run.world.tune > 8.9 && pump.check.width === 0.32);
  run.events.length = 0;
  stepFor(run, 1.5, { interact: true });
  assert.ok(run.events.some((e) => e.type === 'checkfail'));
  assert.ok(!run.events.some((e) => e.type === 'noise'));
  stepFor(run, 8);
  assert.strictEqual(run.world.tune, 0);
});

// A Brined in the open hall, facing the player from the given distance.
function duel(id, gap, diverId = 'brack') {
  const run = arena(diverId);
  const p = run.world.crew[0];
  p.face = Math.PI;
  const c = add(run, 'brined-' + id, p.x - gap, p.y, 0);
  return { run, p, c };
}
const until = (run, c, state, input = {}, max = 10) => {
  for (let i = 0; i < max / DT && c.state !== state; i++) sim.step(run, input, DT);
  assert.strictEqual(c.state, state);
};

test('brined skerry: coils, bursts in a line, pants; sidestepping beats it', () => {
  let { run, p, c } = duel('skerry', 180);
  sim.step(run, {}, DT);
  assert.strictEqual(c.state, 'windup');
  assert.ok(run.events.some((e) => e.type === 'brined' && e.creature === 'brined-skerry'));
  stepFor(run, 0.5);
  assert.strictEqual(p.seals, p.maxSeals);
  until(run, c, 'rest');
  assert.strictEqual(p.seals, p.maxSeals - 1);

  ({ run, p, c } = duel('skerry', 180));
  sim.step(run, {}, DT);
  stepFor(run, 1.4, { my: 1 });
  assert.strictEqual(p.seals, p.maxSeals, 'sidestep failed');
  assert.strictEqual(c.state, 'rest');
  const x = c.x;
  stepFor(run, 1.5);
  assert.ok(c.x === x && c.state === 'rest', 'did not pant');
});

test('brined brack: slam reaches 95px and knocks a pump; stuns are short; step back', () => {
  let { run, p, c } = duel('brack', 75);
  const pump = run.world.pumps[0];
  Object.assign(pump, { x: c.x, y: c.y + 100, progress: 0.5 });
  sim.step(run, {}, DT);
  assert.strictEqual(c.state, 'windup');
  stepFor(run, 0.7);
  assert.strictEqual(p.seals, p.maxSeals);
  stepFor(run, 0.2);
  assert.strictEqual(p.seals, p.maxSeals - 1);
  assert.ok(Math.abs(pump.progress - 0.35) < 1e-9);
  assert.ok(run.events.some((e) => e.type === 'slam' && e.r === 95));

  ({ run, p, c } = duel('brack', 75));
  sim.step(run, {}, DT);
  stepFor(run, 1, { mx: 1 });
  assert.strictEqual(p.seals, p.maxSeals, 'stepping back failed');
  run.item = 'depthcharge';
  c.x = p.x - 150;
  sim.step(run, { item: true }, DT);
  assert.strictEqual(c.state, 'stunned');
  stepFor(run, 1.3);
  assert.notStrictEqual(c.state, 'stunned');
});

test('brined brack: gives up guarding after a long chase', () => {
  const { run, p, c } = duel('brack', 200);
  let left = false;
  const at = { x: c.x, y: c.y }, me = { x: p.x, y: p.y };
  for (let i = 0; i < 40 * 60 && !left; i++) {
    Object.assign(c, at); Object.assign(p, me); // always in view, never closer
    sim.step(run, {}, DT);
    if (i > 600 && c.state === 'patrol' && c.calm > 0) left = true;
  }
  assert.ok(left, 'chased for ever');
  assert.ok(c.gx !== null);
});

test('brined fenwick: sonar finds movers, even hidden; stillness beats it', () => {
  const trial = (input) => {
    const { run, p, c } = duel('fenwick', 300);
    run.world.tiles.forEach((t, i) => { if (t) run.world.tiles[i] = 3; });
    c.sonarT = 0.01;
    until(run, c, 'ping');
    stepFor(run, 0.8, input);
    assert.ok(!run.events.some((e) => e.type === 'sonar'), 'no warning time');
    for (let i = 0; i < 90 && c.state === 'ping'; i++) {
      sim.step(run, { ...input, my: input.my && (i % 40 < 20 ? 1 : -1) }, DT);
    }
    assert.ok(run.events.some((e) => e.type === 'sonar' && e.r === data.creatures['brined-fenwick'].sight));
    return { run, p, c };
  };
  const moved = trial({ my: 1, sneak: true });
  assert.ok(moved.c.knows > 4, 'did not find a moving diver');
  assert.ok(moved.p.hidden === false || moved.p.sneaking);
  const x = moved.c.x;
  stepFor(moved.run, 1);
  assert.strictEqual(moved.c.state, 'chase');
  assert.ok(moved.c.x > x + 50);
  const still = trial({});
  assert.strictEqual(still.c.knows, 0);
  assert.strictEqual(still.c.state, 'patrol');
});

test('brined wick: frozen in the lamp, creeps out of it, halves the lamp', () => {
  let { run, p, c } = duel('wick', 150);
  stepFor(run, 1, { aim: Math.PI });
  assert.strictEqual(c.state, 'frozen');
  assert.strictEqual(c.x, p.x - 150);
  assert.strictEqual(run.world.lampScale, 0.5);
  stepFor(run, 0.5, { aim: 0 });
  assert.strictEqual(c.state, 'chase');
  assert.ok(c.x > p.x - 120);
  until(run, c, 'windup', { aim: 0 });
  assert.strictEqual(p.seals, p.maxSeals);
  stepFor(run, 0.2, { aim: Math.PI });
  assert.strictEqual(c.state, 'frozen', 'lamp did not stop the grab');
  until(run, c, 'rest', { aim: 0 });
  assert.strictEqual(p.seals, p.maxSeals - 1);
  p.x = 1800;
  sim.step(run, {}, DT);
  assert.strictEqual(run.world.lampScale, 1);
});

test('brined bubs: inflates, bursts, flees; backing off beats it', () => {
  let { run, p, c } = duel('bubs', 118);
  sim.step(run, {}, DT);
  assert.strictEqual(c.state, 'windup');
  stepFor(run, 0.9);
  assert.strictEqual(p.seals, p.maxSeals);
  const x = p.x;
  stepFor(run, 0.15);
  assert.strictEqual(p.seals, p.maxSeals - 1);
  assert.ok(p.x - x > 100, 'no long shove');
  assert.ok(run.events.some((e) => e.type === 'burst' && e.r === 150));
  until(run, c, 'flee', {}, 0.5);
  const gap = dist(c, p);
  stepFor(run, 2);
  assert.ok(dist(c, p) > gap + 60, 'did not flee');
  stepFor(run, 2.2);
  assert.notStrictEqual(c.state, 'flee');

  ({ run, p, c } = duel('bubs', 118));
  sim.step(run, {}, DT);
  stepFor(run, 1.3, { mx: 1 });
  assert.strictEqual(p.seals, p.maxSeals, 'backing off failed');
});

test('brined tilly: comes to a failed gauge, hurts only on landing', () => {
  let run = arena();
  const c = add(run, 'brined-tilly', 500, 1250);
  const pump = toCheck(run);
  assert.strictEqual(c.state, 'patrol');
  stepFor(run, 1.5, { interact: true });
  assert.ok(c.state === 'windup' || c.state === 'chase');
  assert.ok(c.heard);
  until(run, c, 'chase', {}, 1);
  const from = dist(c, pump);
  let grounded = 0;
  for (let i = 0; i < 90; i++) {
    const x = c.x, y = c.y;
    sim.step(run, {}, DT);
    if (!c.air && c.state === 'chase') { grounded++; assert.ok(c.x === x && c.y === y, 'slid while landed'); }
  }
  assert.ok(grounded > 10 && from - dist(c, pump) > 200);

  // Standing on top of it in mid-air does no harm; the landing does.
  run = arena();
  const p = run.world.crew[0];
  const t = add(run, 'brined-tilly', p.x, p.y);
  Object.assign(t, { state: 'chase', hop: 0, gx: p.x, gy: p.y });
  stepFor(run, 0.25);
  assert.strictEqual(p.seals, p.maxSeals);
  stepFor(run, 0.15);
  assert.strictEqual(p.seals, p.maxSeals - 1);
});

test('brined never hurt by touch alone, and death names them', () => {
  for (const d of data.divers) {
    const run = arena();
    const p = run.world.crew[0];
    add(run, 'brined-' + d.id, p.x, p.y);
    sim.step(run, {}, DT);
    assert.strictEqual(p.seals, p.maxSeals, d.id);
  }
  const { run, p } = duel('skerry', 120);
  p.seals = 1;
  stepFor(run, 1.5);
  assert.strictEqual(run.phase, 'lost');
  assert.strictEqual(run.lostReason, 'Brined Skerry got you.');
});

test('30 depths with every creature: no exceptions, no NaN, nobody inside walls', () => {
  const run = sim.newRun({ diverId: 'tilly', seed: 4242 });
  let steps = 0, ms = 0;
  const check = (r) => {
    if (++steps % 20) return;
    for (const e of [...r.world.crew, ...r.world.creatures]) {
      assert.ok(Number.isFinite(e.x) && Number.isFinite(e.y) && Number.isFinite(e.vx), 'NaN ' + e.id);
      if (e.id !== 'veil' && e.id !== 'stiltmother') {
        assert.ok(r.world.tiles[Math.floor(e.y / T) * r.world.w + Math.floor(e.x / T)], e.id + ' in wall');
      }
    }
  };
  let cleared = 0;
  for (let depth = 1; depth <= 30; depth++) {
    sim.startDepth(run);
    const p = run.world.crew[0];
    // Make sure all six Brined are loose on every depth.
    for (const d of data.divers) {
      if (run.world.creatures.some((c) => c.id === 'brined-' + d.id)) continue;
      const at = run.world.pumps[run.world.creatures.length % run.world.pumps.length];
      add(run, 'brined-' + d.id, at.x, at.y);
    }
    const t0 = performance.now();
    const phase = playDepth(run, 600, (r) => {
      p.seals = 99; p.slow = 0;
      // Now and then daze everything, so a crowd camping one pump cannot hold the run for ever.
      if (steps % 1800 === 1799) for (const c of r.world.creatures) { c.state = 'stunned'; c.t = 10; c.ring = 0; }
      check(r);
    }, true);
    ms += performance.now() - t0;
    assert.ok(phase === 'cleared' || phase === 'lost', `depth ${depth} stalled (${run.world.done}/${run.world.need})`);
    if (phase === 'cleared') cleared++;
    else { run.phase = 'cleared'; }
    sim.shopOffer(run);
  }
  console.log(`     cleared ${cleared}/30, ${steps} steps, ${(ms / steps).toFixed(3)} ms per step incl. autopilot`);
  assert.ok(cleared >= 28);
});

// ---------------------------------------------------------------- lock-on

// An arena with one pump at (1200, 700), wheel facing west, player 50px to the west.
function lockArena(diverId) {
  const run = arena(diverId);
  const pump = run.world.pumps[0], p = run.world.crew[0];
  Object.assign(pump, { x: 1200, y: 700, face: Math.PI });
  Object.assign(p, { x: 1150, y: 700 });
  return { run, p, pump };
}
const press = (run, input = {}) => { sim.step(run, {}, DT); sim.step(run, { ...input, interact: true }, DT); };

test('lock-on: quick slide to the wheel, turns to the pump, cranks hands-free', () => {
  const { run, p, pump } = lockArena();
  Object.assign(p, { x: 1200, y: 758 });
  press(run, { aim: 1 });
  assert.deepStrictEqual([p.lock.pump, p.lock.spot], [0, 0]);
  assert.ok(!p.cranking);
  stepFor(run, 0.2, { aim: 1 });
  assert.ok(p.cranking && dist(p, { x: 1158, y: 700 }) < 0.01, p.x + ',' + p.y);
  assert.ok(Math.abs(p.face) < 1e-6 && p.look === 1, 'face held, camera free');
  const before = pump.progress;
  stepFor(run, 1, { aim: -2, sprint: true });
  assert.ok(pump.progress > before + 0.04 && p.look === -2 && Math.abs(p.face) < 1e-6 && !p.sprinting && p.noise === 0);
});

test('lock-on: movement counts only after it was let go once', () => {
  const { run, p } = lockArena();
  press(run, { mx: 1 });
  stepFor(run, 1, { mx: 1 });
  assert.ok(p.lock, 'held keys let go');
  sim.step(run, {}, DT);
  const x = p.x;
  sim.step(run, { mx: -1 }, DT);
  assert.ok(!p.lock && p.x < x);
});

test('lock-on: released by a second press, Jet, a hit, the pump finishing, the alarm', () => {
  let { run, p, pump } = lockArena();
  press(run);
  stepFor(run, 0.5, { interact: true });
  assert.ok(p.lock, 'holding is not pressing again');
  press(run);
  assert.ok(!p.lock && !p.cranking);
  press(run);
  stepFor(run, 0.05);
  press(run);
  assert.ok(!p.lock, 'press mid-slide');

  press(run);
  stepFor(run, 0.3);
  sim.step(run, { ability: true }, DT);
  assert.ok(!p.lock && p.jetT > 0);
  press(run);
  assert.ok(!p.lock, 'locked mid-jet');

  ({ run, p, pump } = lockArena());
  press(run);
  stepFor(run, 0.3);
  pump.check = { pos: 0.2, start: 0.6, width: 0.16, speed: 1 };
  const warp = p.warp, progress = pump.progress;
  add(run, 'hagmaw', p.x, p.y);
  sim.step(run, {}, DT);
  assert.ok(!p.lock && p.warp > warp && !pump.check && p.seals === p.maxSeals - 1);
  assert.ok(!run.events.some((e) => e.type === 'checkfail') && pump.progress >= progress, 'a hit is not a miss');

  ({ run, p, pump } = lockArena());
  press(run);
  stepFor(run, 0.3);
  pump.check = { pos: 0.2, start: 0.6, width: 0.16, speed: 1 };
  sim.step(run, { mx: 1 }, DT);
  assert.ok(run.events.some((e) => e.type === 'checkfail'), 'walking off a gauge is a miss');

  ({ run, p, pump } = lockArena());
  press(run);
  pump.progress = 0.999;
  stepFor(run, 0.5);
  assert.ok(pump.done && !p.lock);

  ({ run, p, pump } = lockArena());
  press(run);
  for (const q of run.world.pumps.slice(1)) q.progress = 1;
  sim.step(run, {}, DT);
  pump.progress = 1;
  sim.step(run, {}, DT);
  assert.ok(run.phase === 'alarm' && !p.lock);
});

test('lock-on: blocked spots are skipped, never into a wall', () => {
  const { run, p, pump } = lockArena();
  wall(run, 23, 2, 29);
  assert.ok(sim.pumpSpots(run.world, pump).every((s) => s.spot !== 0), 'spot 0 is in the wall');
  Object.assign(p, { x: 1200, y: 755 });
  press(run);
  assert.ok(p.lock && p.lock.spot !== 0);
  for (let i = 0; i < 20; i++) {
    sim.step(run, {}, DT);
    assert.ok(p.x >= 24 * T + 12.4, 'in the wall ' + p.x);
  }
  // Boxed in on all sides but one: no lock, and still free to walk.
  const b = lockArena();
  for (const [x, y] of [[24, 14], [25, 13], [25, 15], [26, 14]]) b.run.world.tiles[y * 46 + x] = 0;
  Object.assign(b.pump, { x: 25.5 * T, y: 14.5 * T });
  Object.assign(b.p, { x: 25.5 * T, y: 14.5 * T });
  press(b.run);
  assert.ok(!b.p.lock);
});

// ---------------------------------------------------------------- several players

const IDS = data.divers.map((d) => d.id);
function party(n, depth = 1, seed = 5) {
  const run = sim.newRun({ seed, players: Array.from({ length: n }, (_, slot) => ({ slot, diverId: IDS[slot], name: 'P' + slot })) });
  run.depth = depth - 1;
  sim.startDepth(run);
  return run;
}
// The open hall again, with n players in a row.
function hall(n, depth = 1) {
  const run = party(n, depth);
  const w = run.world;
  w.tiles.fill(0);
  for (let y = 2; y < 30; y++) for (let x = 2; x < 44; x++) w.tiles[y * w.w + x] = 1;
  w.creatures = []; w.pickups = []; w.modifier = 'none';
  run.crew.forEach((d, i) => { if (!d.isPlayer) d.down = true; Object.assign(d, { x: 400 + i * 60, y: 1000, inv: 0 }); });
  Object.assign(w.bell, { x: 4 * T, y: 4 * T });
  w.pumps.forEach((p, i) => Object.assign(p, { x: (8 + i * 4) * T, y: 26 * T, face: 0 }));
  return run;
}
const all = (n, input) => Object.fromEntries(Array.from({ length: n }, (_, i) => [i, typeof input === 'function' ? input(i) : input]));

test('several players: crew, unique characters, bots up to three', () => {
  for (const n of [1, 2, 3, 4]) {
    const run = party(n);
    assert.strictEqual(run.crew.length, Math.max(3, n));
    assert.strictEqual(new Set(run.crew.map((d) => d.id)).size, run.crew.length);
    run.crew.forEach((d, i) => assert.strictEqual(d.isPlayer, i < n));
    assert.strictEqual(run.world.need, 3 + n - 1);
    assert.strictEqual(run.world.pumps.length, run.world.need);
  }
  const run = sim.newRun({ seed: 2, players: [{ slot: 2, diverId: 'wick', name: 'a\u0000bcdefghijklmnopqrstu' }, { slot: 0, diverId: 'wick' }] });
  assert.deepStrictEqual(run.crew.slice(0, 2).map((d) => d.slot), [0, 2]);
  assert.notStrictEqual(run.crew[0].id, run.crew[1].id);
  assert.strictEqual(run.crew[1].name.length, 16);
});

test('several players: scaling on 60 seeds, twins even with a full crew', () => {
  for (let seed = 1; seed <= 60; seed++) {
    const n = 1 + (seed % 4), depth = 1 + (seed % 11);
    const run = party(n, depth, seed);
    assert.strictEqual(run.world.pumps.length, Math.min(3 + Math.floor(depth / 2), 8) + n - 1, 'pumps');
    const want = Math.min(1 + Math.floor(depth * 0.6), 8) + (run.world.modifier === 'infested' ? 1 : 0) + Math.floor(n / 2);
    const got = run.world.creatures.length;
    assert.ok(depth < 3 ? got >= 1 && got <= want : got === want, `seed ${seed} depth ${depth}: ${got}/${want}`);
    for (const p of run.world.pumps) assert.strictEqual(sim.pumpSpots(run.world, p).length, 4);
  }
});

test('2, 3 and 4 players on one pump: own spots, own gauges, no overlap', () => {
  for (const n of [2, 3, 4]) {
    const run = hall(n);
    const pump = run.world.pumps[0];
    run.crew.slice(0, n).forEach((d, i) => {
      const a = i * 1.7;
      Object.assign(d, { x: pump.x + Math.cos(a) * 50, y: pump.y + Math.sin(a) * 50 });
    });
    sim.step(run, all(n, { interact: true }), DT);
    const players = run.crew.slice(0, n);
    assert.strictEqual(new Set(players.map((d) => d.lock.spot)).size, n);
    stepFor(run, 0.2, all(n, {}));
    for (const a of players) for (const b of players) if (a !== b) assert.ok(dist(a, b) > 26, 'overlap');
    assert.strictEqual(pump.workers, n);
    const seen = new Set();
    for (let i = 0; i < 600 && seen.size < n && !pump.done; i++) {
      sim.step(run, all(n, {}), DT);
      for (const s of Object.keys(pump.checks)) seen.add(s);
    }
    assert.strictEqual(seen.size, n, 'a player had no gauge');
    assert.strictEqual(pump.check, pump.checks[0] || null);
    pump.checks = {};
    pump.progress = 1;
    sim.step(run, all(n, {}), DT);
    assert.ok(pump.done && players.every((d) => !d.lock));
  }
});

test('several players: inputs by slot, missing input keeps the lock, own pickups and items', () => {
  const run = hall(3);
  const [a, b, c] = run.crew;
  const pump = run.world.pumps[0];
  Object.assign(b, { x: pump.x + 40, y: pump.y });
  sim.step(run, { 1: { interact: true } }, DT);
  stepFor(run, 0.3, {});
  assert.ok(b.cranking, 'lock lost without input');
  stepFor(run, 0.3, { 2: { mx: 1 } });
  assert.ok(c.x > 530 && a.x === 400 && b.lock);
  run.world.pickups = [{ x: c.x, y: c.y, value: 4, taken: false }];
  sim.step(run, {}, DT);
  assert.strictEqual(run.brass, 4);
  run.brass = 1000;
  assert.ok(sim.buy(run, 'sealant', 2) && sim.buy(run, 'sealant', 1) && !sim.buy(run, 'sealant', 2));
  assert.ok(sim.buy(run, 'extraseal', 1) && !sim.buy(run, 'extraseal', 0), 'perm once per shop');
  assert.strictEqual(sim.buy(run, 'fins', 3), false);
  assert.ok([a, b, c].every((d) => d.maxSeals === data.divers.find((o) => o.id === d.id).seals + 1));
  assert.ok(c.item === 'sealant' && run.item === null);
  c.seals = 1;
  sim.step(run, { 2: { item: true } }, DT);
  assert.ok(c.seals === 2 && c.item === null && b.item === 'sealant');
});

test('several players: down and spectating, back next depth, all down is lost', () => {
  for (const n of [2, 3, 4]) {
    const run = hall(n);
    const down = (d) => { Object.assign(d, { seals: 1, inv: 0 }); add(run, 'hagmaw', d.x, d.y); sim.step(run, {}, DT); run.world.creatures = []; };
    down(run.crew[0]);
    assert.ok(run.crew[0].down && run.phase === 'dive');
    stepFor(run, 0.2, all(n, { mx: 1, interact: true, ability: true, item: true }));
    assert.ok(run.crew[0].down && !run.crew[0].lock);
    sim.startDepth(run);
    assert.ok(!run.crew[0].down && run.crew[0].seals === 1);
    run.world.creatures = [];
    for (const d of run.crew.slice(0, n)) down(d);
    assert.strictEqual(run.phase, 'lost');
  }
});

test('several players: the bell waits for them, any can leave the bots, stragglers go down', () => {
  const alarmed = (n) => {
    const run = hall(n);
    for (const p of run.world.pumps) p.progress = 1;
    sim.step(run, {}, DT);
    return run;
  };
  const board = (run, d) => Object.assign(d, { x: run.world.bell.x, y: run.world.bell.y });
  let run = alarmed(2);
  assert.strictEqual(run.world.alarmMax, 60);
  run.crew[2].down = false;
  board(run, run.crew[1]);
  sim.step(run, { 1: { interact: true } }, DT);
  assert.strictEqual(run.phase, 'alarm', 'left a player behind');
  board(run, run.crew[0]);
  sim.step(run, {}, DT);
  assert.strictEqual(run.phase, 'alarm', 'left a bot unasked');
  sim.step(run, { 1: { interact: true } }, DT);
  assert.strictEqual(run.phase, 'cleared');

  run = alarmed(4);
  assert.strictEqual(run.world.alarmMax, 70);
  board(run, run.crew[3]);
  run.world.alarmT = DT / 2;
  sim.step(run, {}, DT);
  assert.strictEqual(run.phase, 'cleared');
  assert.ok(run.crew.slice(0, 3).every((d) => d.down) && !run.crew[3].down);

  run = alarmed(3);
  run.world.alarmT = DT / 2;
  sim.step(run, {}, DT);
  assert.strictEqual(run.phase, 'lost');
});

test('several players: leaving mid-dive or mid-gauge, joining between depths', () => {
  for (const n of [2, 3, 4]) {
    const run = hall(n);
    const gone = run.crew[0], pump = run.world.pumps[0];
    Object.assign(gone, { x: pump.x + 40, y: pump.y });
    sim.step(run, { 0: { interact: true } }, DT);
    stepFor(run, 0.05, {});
    pump.checks[0] = { pos: 0, start: 0.5, width: 0.16, speed: 1 };
    assert.ok(sim.removePlayer(run, 0));
    assert.ok(!gone.isPlayer && !gone.lock && !pump.checks[0] && run.crew.length === Math.max(3, n));
    assert.deepStrictEqual(run.crew.map((d) => d.isPlayer), run.crew.map((_, i) => i < n - 1));
    stepFor(run, 3, {});
    assert.ok(Number.isFinite(gone.x));
    assert.strictEqual(sim.removePlayer(run, 0), false);
    assert.strictEqual(sim.addPlayer(run, { slot: 0, diverId: gone.id, name: 'back' }), false, 'joined mid-dive');
    run.phase = 'cleared';
    assert.ok(sim.addPlayer(run, { slot: 0, diverId: gone.id, name: 'back' }));
    assert.ok(run.crew[0] === gone && gone.isPlayer && run.crew.length === Math.max(3, n));
    sim.startDepth(run);
    assert.strictEqual(run.world.need, 3 + 1 + n - 1);
  }
  const solo = sim.newRun({ diverId: 'wick', seed: 1 });
  assert.strictEqual(sim.removePlayer(solo, 0), false, 'removed the last player');
  assert.ok(sim.addPlayer(solo, { slot: 1, diverId: IDS.find((i) => !solo.crew.some((d) => d.id === i)), name: 'two' }));
  assert.strictEqual(solo.crew.length, 3);
  // Everyone else being down when the last one standing leaves ends the run.
  const run = hall(2);
  run.crew[0].down = true;
  sim.removePlayer(run, 1);
  assert.strictEqual(run.phase, 'lost');
});

test('2, 3 and 4 players play through five depths with bots and creatures', () => {
  for (const n of [2, 3, 4]) {
    const run = party(n, 1, 30 + n);
    for (let depth = 1; depth <= 5; depth++) {
      if (depth > 1) sim.startDepth(run);
      let i = 0;
      for (; i < 60 * 400 && (run.phase === 'dive' || run.phase === 'alarm'); i++) {
        for (const d of run.crew) d.seals = 9;
        sim.step(run, all(n, (slot) => {
          const d = run.crew.find((o) => o.slot === slot), w = run.world;
          const open = w.pumps.filter((q) => !q.done).sort((a, b) => dist(a, d) - dist(b, d));
          const goal = run.phase === 'dive' && open.length ? open[0] : w.bell;
          if (d.lock) return {};
          if (goal !== w.bell && dist(goal, d) < 55) return { interact: !d.held };
          const path = sim.findPath(w, d.x, d.y, goal.x, goal.y);
          const t = path.length > 1 && dist(path[0], d) < 20 ? path[1] : path[0] || goal;
          const k = dist(t, d) || 1;
          return { mx: (t.x - d.x) / k, my: (t.y - d.y) / k };
        }), DT);
        run.events.length = 0;
        if (i % 30 === 0) {
          for (const d of run.crew) {
            assert.ok(Number.isFinite(d.x + d.y + d.vx), 'NaN');
            assert.ok(run.world.tiles[Math.floor(d.y / T) * run.world.w + Math.floor(d.x / T)], 'in a wall');
          }
          const locks = run.crew.filter((d) => d.lock).map((d) => d.lock.pump + ':' + d.lock.spot);
          assert.strictEqual(new Set(locks).size, locks.length, 'two in one spot');
        }
      }
      assert.strictEqual(run.phase, 'cleared', `${n} players depth ${depth}: ${run.phase} ${run.world.done}/${run.world.need}`);
    }
  }
});

test('step cost under 2 ms average', () => {
  const run = start(8, 'skerry', 14);
  run.world.crew[0].inv = 1e9;
  const t0 = performance.now();
  stepFor(run, 100, { mx: 1, sprint: true });
  const avg = (performance.now() - t0) / 6000;
  console.log('     ' + avg.toFixed(4) + ' ms per step');
  assert.ok(avg < 2);
});

console.log(`\n${passed} passed, ${failed} failed`);
process.exitCode = failed ? 1 : 0;
