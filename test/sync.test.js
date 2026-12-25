'use strict';
const assert = require('node:assert');
require('../src/data.js');
require('../src/sim.js');
require('../src/sync.js');
const { sim, sync, data } = globalThis.FS;

const DT = 1 / 60, T = 48;
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
let failed = 0, passed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log('ok   ' + name); }
  catch (e) { failed++; console.log('FAIL ' + name + '\n     ' + (e.stack || e).split('\n').slice(0, 5).join('\n     ')); }
}
const wire = (msg) => JSON.parse(JSON.stringify(msg));
const IDS = data.divers.map((d) => d.id);
const party = (n, seed = 5) => {
  const run = sim.newRun({ seed, players: Array.from({ length: n }, (_, slot) => ({ slot, diverId: IDS[slot], name: 'P' + slot })) });
  sim.startDepth(run);
  return run;
};
const mine = (run, slot) => run.crew.find((d) => d.slot === slot);
// Seeded so that loss and jitter repeat.
let seed = 12345;
const random = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);

// Walk to the nearest pump and lock on, tap the gauge, board when the alarm goes.
function pilot(run, slot) {
  const w = run.world, p = mine(run, slot);
  const input = { mx: 0, my: 0, aim: 0, sprint: false, sneak: false, interact: false, action: false, ability: false, item: false };
  if (p.down) return input;
  const open = w.pumps.filter((q) => !q.done).sort((a, b) => dist(a, p) - dist(b, p));
  const goal = run.phase === 'dive' && open.length ? open[slot % open.length] : w.bell;
  if (p.lock) {
    const c = w.pumps[p.lock.pump].checks[slot];
    if (c && c.pos >= c.start + c.width * 0.4 && !p.acted) input.action = p.acted = true;
    if (!c) p.acted = false;
    return input;
  }
  if (goal !== w.bell && dist(goal, p) < 55) { input.interact = !p.held; return input; }
  if (dist(goal, p) < 20) return input;
  const path = sim.findPath(w, p.x, p.y, goal.x, goal.y);
  const open2 = (q) => {
    const len = dist(p, q) || 1, ox = (-(q.y - p.y) / len) * 13, oy = ((q.x - p.x) / len) * 13;
    return [-1, 0, 1].every((k) => sim.lineOfSight(w, p.x + ox * k, p.y + oy * k, q.x + ox * k, q.y + oy * k));
  };
  const here = { x: (Math.floor(p.x / T) + 0.5) * T, y: (Math.floor(p.y / T) + 0.5) * T };
  let t = goal;
  if (path.length) {
    t = path[0];
    if (path.length > 1 && (open2(path[1]) || dist(t, p) < 4)) t = path[1];
    else if (!open2(t) && dist(here, p) > 2) t = here;
  }
  const d = dist(t, p) || 1;
  input.mx = (t.x - p.x) / d; input.my = (t.y - p.y) / d;
  input.aim = Math.atan2(input.my, input.mx);
  return input;
}

test('a loopback host and 3 guests play two depths over a bad line', () => {
  const host = party(4, 21);
  const slots = [1, 2, 3], guests = {}, queue = [];
  let tick = 0, worst = 0, sum = 0, samples = 0, biggest = 0, events = 0;
  // Each side's last quarter second. A view that lags (or, for your own diver, leads) is not one that disagrees.
  const past = new Map(), seen = new Map(), keep = (map, key, p) => map.set(key, [...(map.get(key) || []), { x: p.x, y: p.y }].slice(-15));
  // While a host correction is still in the air (warp differs) the two may differ, but not for long.
  const pending = new Map();
  let instant = 0;
  const send = (to, kind, msg, lossy) => {
    if (lossy && random() < 0.05) return;
    queue.push({ at: tick + 5 + Math.floor(random() * 3), to, kind, msg: JSON.stringify(msg) });
  };
  const start = () => {
    const msg = sync.level(host);
    assert.ok(sync.check('level', wire(msg)), 'level rejected');
    assert.ok(JSON.stringify(msg).length < 16000);
    for (const s of slots) guests[s] = sync.applyLevel(wire(msg), s);
  };
  start();
  for (let depth = 1; depth <= 2; depth++) {
    for (let n = 0; n < 60 * 600 && (host.phase === 'dive' || host.phase === 'alarm'); n++, tick++) {
      for (const d of host.crew) d.seals = 9;
      for (let i = 0; i < queue.length; i++) {
        const q = queue[i];
        if (q.at > tick) continue;
        queue.splice(i--, 1);
        const msg = JSON.parse(q.msg);
        if (q.to === 'host') sync.acceptMove(host, q.kind, msg, 0.05);
        else {
          const g = guests[q.to];
          if (sync.applySnap(g, msg)) events += g.events.length;
          g.events.length = 0;
        }
      }
      for (const s of slots) {
        const g = guests[s];
        if (g.depth !== host.depth) continue;
        sync.predict(g, s, pilot(g, s), DT);
        if (tick % 3 === 0) {
          const m = sync.move(g, s);
          assert.ok(sync.check('move', wire(m)), 'move rejected ' + JSON.stringify(m));
          send('host', s, m, true);
        }
      }
      sim.step(host, { 0: pilot(host, 0) }, DT);
      host.events.length = 0;
      for (const h of host.crew) keep(past, h.id, h);
      if (tick % 3 === 0) {
        const msg = sync.snap(host);
        assert.ok(sync.check('snap', wire(msg)), 'snap rejected');
        biggest = Math.max(biggest, JSON.stringify(msg).length);
        for (const s of slots) send(s, null, msg, true);
      }
      for (const s of slots) {
        const g = guests[s];
        for (const d of g.crew) {
          const h = host.crew.find((o) => o.id === d.id);
          assert.ok(Number.isFinite(d.x + d.y + d.vx + d.vy + d.face + d.look), 'NaN');
          keep(seen, s + d.id, d);
          if (n > 60) {
            instant = Math.max(instant, dist(d, h));
            const wait = d.warp === h.warp ? 0 : (pending.get(s + d.id) || 0) + 1;
            pending.set(s + d.id, wait);
            assert.ok(wait < 30, 'correction never arrived');
            if (wait) continue;
            const gap = Math.min(...past.get(d.id).map((q) => dist(d, q)), ...seen.get(s + d.id).map((q) => dist(h, q)));
            worst = Math.max(worst, gap); sum += gap; samples++;
          }
        }
      }
    }
    assert.strictEqual(host.phase, 'cleared', 'depth ' + depth + ' ' + host.phase + ' ' + host.world.done + '/' + host.world.need);
    // The last snapshot goes on the reliable channel.
    const last = sync.snap(host);
    queue.length = 0;
    for (const s of slots) { assert.ok(sync.applySnap(guests[s], wire(last))); assert.strictEqual(guests[s].phase, 'cleared'); }
    for (const s of slots) for (const d of guests[s].crew) assert.ok(dist(d, host.crew.find((o) => o.id === d.id)) < 40);
    if (depth === 1) { sim.startDepth(host); start(); }
  }
  console.log(`     apart: mean ${(sum / samples).toFixed(1)}px, worst ${worst.toFixed(0)}px (${instant.toFixed(0)}px ignoring lag); snapshot up to ${biggest} B; ${events} events`);
  assert.ok(worst < 40, 'worst ' + worst);
  assert.ok(events > 100);
});

test('snapshot stays under 3 KB for 4 players and 9 creatures', () => {
  const run = party(4, 3);
  run.depth = 14;
  sim.startDepth(run);
  sync.level(run);
  const w = run.world;
  while (w.creatures.length < 9) w.creatures.push(sim.makeCreature(run, 'hagmaw', 1000.5, 900.5));
  w.creatures.length = 9;
  for (const d of run.crew) d.inv = 1e9;
  let biggest = 0;
  for (let i = 0; i < 1800; i++) {
    sim.step(run, Object.fromEntries([0, 1, 2, 3].map((s) => [s, { mx: 1, my: 0.3, sprint: true, ability: i % 600 === 0 }])), DT);
    run.events.length = 0;
    if (i % 3 === 0) biggest = Math.max(biggest, JSON.stringify(sync.snap(run)).length);
  }
  console.log('     largest ' + biggest + ' B');
  assert.ok(biggest < 3072, String(biggest));
});

test('events arrive once even when a snapshot is lost', () => {
  const host = party(2);
  const g = sync.applyLevel(wire(sync.level(host)), 1);
  const see = () => { sim.step(host, {}, DT); };
  host.outbox.push({ type: 'brass', x: 1, y: 2, value: 3, slot: 1 });
  see();
  const a = wire(sync.snap(host)), b = wire(sync.snap(host));
  assert.ok(sync.applySnap(g, b));
  assert.strictEqual(sync.applySnap(g, a), false, 'stale applied');
  assert.strictEqual(g.events.filter((e) => e.type === 'brass').length, 1);
  sync.applySnap(g, wire(sync.snap(host)));
  assert.strictEqual(g.events.filter((e) => e.type === 'brass').length, 1);
});

test('host clamps moves: speed, walls, stale warp, duplicates, own slot', () => {
  const host = party(2);
  host.world.creatures.length = 0;
  sim.step(host, {}, DT);
  const g = sync.applyLevel(wire(sync.level(host)), 1);
  const d = mine(host, 1);
  sync.predict(g, 1, {}, DT);
  const base = sync.move(g, 1);
  const m = (more) => Object.assign({}, base, more);
  const at = { x: d.x, y: d.y };
  assert.strictEqual(sync.acceptMove(host, 0, m({ n: 1 }), 0.05), null, 'moved the host');
  assert.strictEqual(sync.acceptMove(host, 3, m({ n: 1 }), 0.05), null);
  assert.strictEqual(sync.acceptMove(host, 1, m({ n: 1, d: 9 }), 0.05), null);
  assert.ok(sync.acceptMove(host, 1, m({ n: 2, x: at.x + 20 }), 0.05));
  assert.ok(Math.abs(d.x - at.x - 20) < 1);
  assert.strictEqual(sync.acceptMove(host, 1, m({ n: 2, x: at.x + 40 }), 0.05), null, 'duplicate');
  let warp = d.warp;
  sync.acceptMove(host, 1, m({ n: 3, x: d.x + 900 }), 0.05);
  assert.ok(Math.abs(d.x - at.x - 20) < 1 && d.warp === warp + 1, 'teleported');
  warp = d.warp;
  sync.acceptMove(host, 1, m({ n: 4, w: warp - 1, x: d.x + 5 }), 0.05);
  assert.ok(Math.abs(d.x - at.x - 20) < 1 && d.warp === warp, 'stale position taken');
  // A wall a step away.
  const w = host.world;
  w.tiles.fill(1);
  for (let y = 0; y < w.h; y++) w.tiles[y * w.w + 10] = 0;
  Object.assign(d, { x: 10 * T - 20, y: 500 });
  sync.acceptMove(host, 1, m({ n: 5, w: d.warp, x: 11 * T + 20, y: 500 }), 0.05);
  assert.strictEqual(d.x, 10 * T - 20, 'through a wall');
  // Many messages in one instant cannot add up to more than the allowance.
  Object.assign(d, { x: 1000, y: 500 });
  for (let n = 10; n < 200; n++) sync.acceptMove(host, 1, m({ n, w: d.warp, x: d.x + 10, y: 500 }), 0.05);
  assert.ok(d.x - 1000 < 200, 'outran: ' + (d.x - 1000));
});

test('a guest press survives lost packets and is used once', () => {
  const host = party(2);
  host.world.creatures.length = 0;
  const w = host.world, pump = w.pumps[0], d = mine(host, 1);
  Object.assign(d, { x: pump.x + 50, y: pump.y });
  const g = sync.applyLevel(wire(sync.level(host)), 1);
  sync.predict(g, 1, { interact: true }, DT);
  assert.ok(mine(g, 1).lock, 'guest did not lock at once');
  sync.move(g, 1); // lost
  sync.predict(g, 1, {}, DT);
  sync.acceptMove(host, 1, wire(sync.move(g, 1)), 0.05);
  sim.step(host, {}, DT);
  assert.ok(d.lock, 'press lost');
  for (let i = 0; i < 20; i++) {
    sync.predict(g, 1, {}, DT);
    sync.acceptMove(host, 1, wire(sync.move(g, 1)), 0.05);
    sim.step(host, {}, DT);
  }
  assert.ok(d.lock && d.cranking, 'pressed twice');
  // Let go by walking off.
  const from = d.x;
  sync.applySnap(g, wire(sync.snap(host)));
  for (let i = 0; i < 30; i++) {
    sync.predict(g, 1, { mx: 1 }, DT);
    if (i % 3 === 0) sync.acceptMove(host, 1, wire(sync.move(g, 1)), 0.05);
    sim.step(host, {}, DT);
    if (i % 3 === 0) sync.applySnap(g, wire(sync.snap(host)));
  }
  assert.ok(!d.lock && !mine(g, 1).lock);
  assert.ok(d.x > from + 50 && dist(d, mine(g, 1)) < 40);
});

test('a guest gauge press counts where the guest saw the needle', () => {
  const host = party(2);
  host.world.creatures.length = 0;
  const pump = host.world.pumps[0], d = mine(host, 1);
  Object.assign(d, { x: pump.x + 40, y: pump.y });
  const g = sync.applyLevel(wire(sync.level(host)), 1);
  const send = (input) => { sync.predict(g, 1, input, DT); sync.acceptMove(host, 1, wire(sync.move(g, 1)), 0.05); sim.step(host, {}, DT); };
  send({ interact: true });
  for (let i = 0; i < 400 && !pump.checks[1]; i++) send({});
  const c = pump.checks[1];
  sync.applySnap(g, wire(sync.snap(host)));
  g.world.pumps[0].checks[1].pos = c.start + c.width / 2;
  sync.predict(g, 1, { action: true }, 0);
  c.pos = c.start + c.width / 2 + 0.2;
  host.events.length = 0;
  send({ action: true });
  assert.ok(host.events.some((e) => e.type === 'checkperfect' && e.slot === 1), host.events.map((e) => e.type).join());
});

test('a guest Jet is not rubber-banded', () => {
  const host = party(2, 9);
  const d = mine(host, 1);
  host.world.creatures.length = 0;
  host.world.tiles.fill(1);
  d.id = 'skerry'; mine(host, 0).id = 'brack';
  Object.assign(d, { x: 600, y: 600 });
  const g = sync.applyLevel(wire(sync.level(host)), 1);
  let warps = d.warp;
  for (let i = 0; i < 60; i++) {
    sync.predict(g, 1, { mx: 1, sprint: true, ability: i === 10 }, DT);
    if (i % 3 === 0) sync.acceptMove(host, 1, wire(sync.move(g, 1)), 0.05);
    sim.step(host, {}, DT);
  }
  sync.acceptMove(host, 1, wire(sync.move(g, 1)), 0.05);
  assert.strictEqual(d.warp, warps);
  assert.ok(dist(d, mine(g, 1)) < 2 && d.x > 950, d.x + ' ' + mine(g, 1).x);
});

test('fuzzed messages are all rejected and nothing throws', () => {
  const host = party(4);
  const level = wire(sync.level(host)), snap = wire(sync.snap(host));
  const g = sync.applyLevel(level, 1);
  sync.predict(g, 1, {}, DT);
  const move = wire(sync.move(g, 1));
  const good = { level, snap, move, hello: { v: 1, name: 'Ann' }, pick: { diverId: 'wick' }, ready: { ready: true }, buy: { id: 'fins' },
    lobby: { locked: false, you: 1, players: [{ slot: 0, name: 'Ann', diverId: null, ready: false, ping: 20 }] } };
  for (const [kind, msg] of Object.entries(good)) assert.ok(sync.check(kind, msg), kind);
  const bad = [undefined, null, 0, 1e400, NaN, -1e12, 1.5e300, '', 'x'.repeat(70000), 'brined-__proto__', '__proto__', 'constructor',
    'toString', true, {}, [], [[]], new Array(5000).fill(1), () => 1, { length: 1 }, Symbol.iterator, 10n];
  let tried = 0;
  const same = (a, b) => typeof a === typeof b && JSON.stringify(a) === JSON.stringify(b);
  // Replace every node in turn with rubbish.
  for (const [kind, msg] of Object.entries(good)) {
    const walk = (node, path) => {
      for (const v of bad) {
        const copy = wire(msg);
        let at = copy;
        for (const k of path.slice(0, -1)) at = at[k];
        if (path.length) at[path[path.length - 1]] = v;
        const out = path.length ? copy : v;
        const verdict = sync.check(kind, out);
        assert.strictEqual(typeof verdict, 'boolean');
        tried++;
        // Whatever passes must be safe to use.
        if (verdict && kind === 'snap') { const t = sync.applyLevel(level, 1); sync.applySnap(t, out); sync.predict(t, 1, { mx: 1 }, DT); }
        if (verdict && kind === 'level') { const t = sync.applyLevel(out, 1); if (t) sync.predict(t, 1, { mx: 1 }, DT); }
        if (verdict && kind === 'move') { sync.acceptMove(host, 1, out, 0.05); sim.step(host, {}, DT); }
      }
      if (node && typeof node === 'object') {
        const keys = Object.keys(node);
        for (const k of Array.isArray(node) ? keys.slice(0, 6) : keys) walk(node[k], path.concat(k));
      }
    };
    walk(msg, []);
  }
  for (const [kind, msg] of Object.entries(good)) {
    for (const key of ['__proto__', 'constructor', 'extra', 'hasOwnProperty']) {
      const text = JSON.stringify(msg).replace('{', `{"${key}":{"polluted":1},`);
      assert.strictEqual(sync.check(kind, JSON.parse(text)), false, kind + ' took ' + key);
    }
    assert.ok(!same(msg, undefined));
  }
  for (const kind of ['__proto__', 'constructor', 'toString', 'nope', null, {}]) assert.strictEqual(sync.check(kind, {}), false);
  for (const [k, v] of [['mx', 2], ['x', NaN], ['n', -1], ['s', 1], ['aim', '0'], ['cp', 9]]) {
    assert.strictEqual(sync.check('move', Object.assign({}, move, { [k]: v })), false, k);
  }
  for (const n of ['', 'a'.repeat(17), 'a\nb', 'a\u0000', 5]) assert.strictEqual(sync.check('hello', { v: 1, name: n }), false);
  assert.strictEqual(sync.check('snap', Object.assign({}, snap, { perms: JSON.parse('{"__proto__":1}') })), false);
  assert.strictEqual(sync.check('buy', { id: '__proto__' }), false);
  const trap = { get v() { throw new Error('boom'); }, name: 'a' };
  assert.strictEqual(sync.check('hello', trap), false);
  assert.strictEqual(sync.applySnap(g, null), false);
  assert.strictEqual(sync.applyLevel({}), null);
  assert.strictEqual(sync.acceptMove(host, 1, null), null);
  assert.strictEqual({}.polluted, undefined);
  console.log('     ' + tried + ' mutations');
});

console.log(`\n${passed} passed, ${failed} failed`);
process.exitCode = failed ? 1 : 0;
