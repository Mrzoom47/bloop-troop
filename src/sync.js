/* Bloop Troop: what a host and its guests say to each other. Pure logic, runs in Node.
 * The host runs the only real simulation; a guest holds a viewer run and moves its own diver ahead of it.
 * Everything that arrives is hostile until check() has passed it. */
(function () {
  'use strict';
  const FS = (globalThis.FS ||= {});

  const DIVER_R = 13, LOCK_T = 0.18;
  const PHASES = ['dive', 'alarm', 'cleared', 'lost'];
  const STATES = ['patrol', 'idle', 'chase', 'windup', 'lunge', 'rest', 'stunned', 'alert', 'ping', 'flee', 'frozen'];
  const EVENTS = ['step', 'sprintstep', 'crank', 'checkstart', 'checkgood', 'checkperfect', 'checkfail', 'pumpdone', 'brass',
    'spotted', 'windup', 'lunge', 'hit', 'crewdown', 'alarm', 'bellopen', 'aboard', 'cleared', 'lost', 'ability', 'item',
    'noise', 'stun', 'brined', 'sonar', 'slam', 'burst'];
  const FLAGS = ['down', 'aboard', 'hidden', 'moving', 'sprinting', 'sneaking', 'cranking', 'winded', 'isPlayer'];

  const data = () => FS.data;
  const diverIds = () => data().divers.map((d) => d.id);
  const itemIds = () => data().items.map((d) => d.id);
  const creatureIds = () => Object.keys(data().creatures);
  const modifierIds = () => data().modifiers.map((m) => m.id);
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const humanAt = (run, slot) => run.crew.find((d) => d.isPlayer && d.slot === slot);
  const playing = (run) => run.phase === 'dive' || run.phase === 'alarm';

  // ---------------------------------------------------------------- validation

  const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  const plain = (o) => {
    if (!o || typeof o !== 'object') return false;
    const p = Object.getPrototypeOf(o);
    return p === Object.prototype || p === null;
  };
  const num = (a, b) => (v) => typeof v === 'number' && Number.isFinite(v) && v >= a && v <= b;
  const int = (a, b) => (v) => Number.isInteger(v) && v >= a && v <= b;
  const bool = (v) => typeof v === 'boolean';
  const str = (max) => (v) => typeof v === 'string' && v.length <= max;
  const match = (re) => (v) => typeof v === 'string' && re.test(v);
  const id = (list) => (v) => typeof v === 'string' && list().includes(v);
  const index = (list) => (v) => int(0, list().length - 1)(v);
  const name = (v) => typeof v === 'string' && v.length >= 1 && v.length <= 16 && FS.sim.cleanName(v) === v;
  function list(item, max, min = 0) {
    return (v) => {
      if (!Array.isArray(v) || v.length < min || v.length > max) return false;
      for (let i = 0; i < v.length; i++) if (!item(v[i])) return false;
      return true;
    };
  }
  const tuple = (...items) => (v) => Array.isArray(v) && v.length === items.length && items.every((f, i) => f(v[i]));
  // Exactly these keys, no others. A key ending in ? may be left out.
  function shape(spec) {
    const rules = new Map(Object.entries(spec).map(([k, f]) => [k.replace('?', ''), { f, optional: k.endsWith('?') }]));
    return (v) => {
      if (!plain(v)) return false;
      for (const k of Object.keys(v)) if (!rules.has(k)) return false;
      for (const [k, r] of rules) if (has(v, k) ? !r.f(v[k]) : !r.optional) return false;
      return true;
    };
  }
  const either = (a, b) => (v) => a(v) || b(v);
  const zero = (v) => v === 0;

  const pos = num(-200, 3000), vel = num(-5000, 5000), angle = num(-1000, 1000), secs = num(0, 1000), count = int(0, 1e9);
  const slot = int(0, 3), pumpIndex = int(0, 15), room = tuple(int(0, 46), int(0, 34), int(1, 46), int(1, 34));

  const diverRow = tuple(index(diverIds), int(-1, 3), pos, pos, vel, vel, angle, angle, int(0, 20), int(1, 20),
    num(0, 1000), num(1, 1000), int(0, (1 << FLAGS.length) - 1), secs, secs, secs, secs, secs, num(0, 5000), count,
    int(-1, 63), either(zero, tuple(pumpIndex, int(0, 3), num(0, LOCK_T))));
  const creatureRow = tuple(index(creatureIds), pos, pos, vel, vel, angle, index(() => STATES), num(-1000, 1000),
    num(0, 10), int(0, 1), num(0, 5000), int(0, 1));
  const checkRow = tuple(slot, num(0, 2), num(0, 1), num(0, 1), num(0, 10));
  const pumpRow = tuple(num(0, 1), int(0, 8), int(0, 1), list(checkRow, 4));

  const EXTRA = shape({
    'creature?': id(creatureIds), 'id?': either(id(diverIds), either(id(itemIds), id(() => data().divers.map((d) => d.ability.id)))),
    'player?': bool, 'slot?': slot, 'value?': int(0, 1000), 'r?': num(0, 5000),
  });
  const eventRow = tuple(count, index(() => EVENTS), pos, pos, EXTRA);

  const perms = (v) => plain(v) && Object.keys(v).every((k) => itemIds().includes(k) && int(0, 100)(v[k]));

  const state = shape({
    d: int(1, 1e6), sn: count, ph: index(() => PHASES), t: num(0, 1e9), br: count, st: tuple(count, count, count, count),
    why: str(80), done: int(0, 16), al: secs, am: secs, rv: secs, tu: secs, bo: int(0, 1), perms,
    offer: list(index(itemIds), 3), bought: list(tuple(slot, index(itemIds)), 64),
    crew: list(diverRow, 4, 1), cr: list(creatureRow, 24), pu: list(pumpRow, 16), pk: match(/^[01]{0,64}$/),
    fl: list(tuple(pos, pos, secs), 8), no: list(tuple(pos, pos, num(0, 5000), num(-1, 100)), 12), 'ev?': list(eventRow, 80),
  });

  const KINDS = {
    level: shape({
      seed: int(0, 4294967295), tiles: match(/^[0-3]{1564}$/), rooms: list(room, 16, 1), bell: tuple(pos, pos),
      pumps: list(tuple(pos, pos, angle), 16, 1), loot: list(tuple(pos, pos, int(0, 100)), 64), mod: id(modifierIds),
      need: int(1, 16), seq: count, names: list(either((v) => v === '', name), 4, 1), s: state,
    }),
    snap: state,
    move: shape({
      d: int(1, 1e6), n: count, w: count, x: pos, y: pos, aim: angle, mx: num(-1, 1), my: num(-1, 1),
      s: bool, c: bool, e: bool, pr: count, st: count, ac: count, ab: count, it: count, cp: num(-1, 2),
    }),
    // Lobby and shop.
    hello: shape({ v: int(0, 1000), name }),
    pick: shape({ diverId: id(diverIds) }),
    ready: shape({ ready: bool }),
    buy: shape({ id: id(itemIds) }),
    lobby: shape({
      locked: bool, 'you?': slot,
      players: list(shape({ slot, name, diverId: either((v) => v === null, id(diverIds)), ready: bool, 'ping?': num(0, 60000) }), 4),
    }),
  };

  // True only for a well formed message of a known kind. Never throws.
  function check(kind, msg) {
    try {
      return typeof kind === 'string' && has(KINDS, kind) && KINDS[kind](msg) === true;
    } catch (_) {
      return false;
    }
  }

  // ---------------------------------------------------------------- host: level and snapshots

  const round = (v, k = 1) => Math.round((Number.isFinite(v) ? v : 0) * k) / k;
  const pt = (v) => clamp(round(v), -200, 3000);
  const ang = (v) => round(Math.atan2(Math.sin(v), Math.cos(v)), 100);
  const sec = (v) => clamp(round(v, 100), 0, 1000);

  function hostState(run) {
    run.outbox ||= [];
    return (run.net ||= { sn: 0, seq: 0, prev: [] });
  }

  function body(run) {
    const w = run.world, items = itemIds(), divers = diverIds(), kinds = creatureIds();
    return {
      d: run.depth, sn: ++run.net.sn, ph: PHASES.indexOf(run.phase), t: round(run.time, 100), br: run.brass,
      st: [run.stats.pumps, run.stats.brass, run.stats.perfect, run.stats.hits], why: run.lostReason.slice(0, 80),
      done: w.done, al: sec(w.alarmT), am: sec(w.alarmMax), rv: sec(w.reveal), tu: sec(w.tune), bo: w.bell.open ? 1 : 0,
      perms: Object.assign({}, run.perms),
      offer: run.offer?.depth === run.depth ? run.offer.ids.map((i) => items.indexOf(i)) : [],
      bought: run.bought?.depth === run.depth ? run.bought.log.slice(-64).map((b) => [b.slot, items.indexOf(b.id)]) : [],
      crew: run.crew.map((d) => [
        divers.indexOf(d.id), d.isPlayer ? d.slot : -1, pt(d.x), pt(d.y), round(d.vx), round(d.vy), ang(d.face), ang(d.look),
        d.seals, d.maxSeals, round(d.air, 10), d.maxAir, FLAGS.reduce((n, f, i) => n | (d[f] ? 1 << i : 0), 0),
        sec(d.inv), sec(d.slow), sec(d.abilityCd), sec(d.jetT), sec(d.airFree), round(d.noise), d.warp,
        d.item ? items.indexOf(d.item) : -1, d.lock ? [d.lock.pump, d.lock.spot, sec(d.lock.t)] : 0,
      ]),
      cr: w.creatures.slice(0, 24).map((c) => [
        kinds.indexOf(c.id), pt(c.x), pt(c.y), round(c.vx), round(c.vy), ang(c.face), STATES.indexOf(c.state),
        clamp(round(c.t, 100), -1000, 1000), round(c.hop, 100), c.air ? 1 : 0, round(c.ring), c.noticed ? 1 : 0,
      ]),
      pu: w.pumps.map((p) => [clamp(round(p.progress, 1000), 0, 1), p.workers, p.done ? 1 : 0,
        Object.keys(p.checks).map((s) => {
          const c = p.checks[s];
          return [+s, round(c.pos, 1000), round(c.start, 1000), round(c.width, 1000), round(c.speed, 1000)];
        })]),
      pk: w.pickups.map((p) => (p.taken ? '1' : '0')).join(''),
      fl: w.flares.slice(-8).map((f) => [pt(f.x), pt(f.y), sec(f.t)]),
      no: w.noises.slice(-12).map((n) => [pt(n.x), pt(n.y), round(n.r), clamp(round(n.t, 100), -1, 100)]),
    };
  }

  // The full description of the current depth. Send it once per depth, on the reliable channel.
  function level(run) {
    const net = hostState(run), w = run.world;
    run.outbox.length = 0;
    net.prev = [];
    return {
      seed: run.seed, tiles: Array.from(w.tiles).join(''), rooms: w.rooms.map((r) => [r.x, r.y, r.w, r.h]),
      bell: [w.bell.x, w.bell.y], pumps: w.pumps.map((p) => [p.x, p.y, p.face]),
      loot: w.pickups.map((p) => [p.x, p.y, p.value]), mod: w.modifier, need: w.need, seq: net.seq,
      names: run.crew.map((d) => d.name), s: body(run),
    };
  }

  // Call once per tick and send the same object to every guest: it carries the events since the last call.
  // Each event goes out twice, so one lost packet costs nothing.
  function snap(run) {
    const net = hostState(run);
    let fresh = run.outbox.splice(0);
    // Footsteps and ratchets are the first to go when a lot happens at once.
    if (fresh.length > 30) fresh = fresh.filter((e) => e.type !== 'step' && e.type !== 'sprintstep' && e.type !== 'crank').slice(-30);
    fresh = fresh.filter((e) => EVENTS.includes(e.type)).map((e) => {
      const { type, x, y, ...extra } = e;
      for (const k of Object.keys(extra)) if (extra[k] === undefined || extra[k] === null) delete extra[k];
      return [++net.seq, EVENTS.indexOf(type), pt(x), pt(y), extra];
    });
    const out = Object.assign(body(run), { ev: net.prev.concat(fresh) });
    net.prev = fresh;
    return out;
  }

  // ---------------------------------------------------------------- guest: apply

  // A viewer run for one depth. Pass your slot, or set run.localSlot, before predict or applySnap.
  function applyLevel(msg, mySlot) {
    if (!check('level', msg) || msg.names.length !== msg.s.crew.length) return null;
    const sim = FS.sim, s = msg.s;
    const run = sim.baseRun(msg.seed);
    run.depth = s.d;
    run.crew = s.crew.map((row, i) => Object.assign(sim.makeDiver(data().divers[row[0]].id, row[1] >= 0),
      { slot: row[1] >= 0 ? row[1] : null, name: msg.names[i] }));
    run.localSlot = slot(mySlot) ? mySlot : run.crew[0].slot ?? 0;
    run.world = {
      w: 46, h: 34, tile: 48, tiles: Uint8Array.from(msg.tiles, Number), rooms: msg.rooms.map(([x, y, w, h]) => ({ x, y, w, h })),
      bell: { x: msg.bell[0], y: msg.bell[1], r: 70, open: false },
      pumps: msg.pumps.map(([x, y, face]) => sim.makePump(run, x, y, face)),
      pickups: msg.loot.map(([x, y, value]) => ({ x, y, value, taken: false })),
      crew: run.crew, creatures: [], flares: [], noises: [], tune: 0, lampScale: 1, modifier: msg.mod, need: msg.need,
      done: 0, alarmT: 0, alarmMax: 0, reveal: 0,
    };
    run.guest = { sn: -1, seq: msg.seq, age: 0 };
    apply(run, s, true);
    return run;
  }

  // Returns false for a bad, stale or out of order snapshot, which changes nothing.
  function applySnap(run, msg) {
    if (!run?.guest || !check('snap', msg) || msg.d !== run.depth || msg.sn <= run.guest.sn) return false;
    apply(run, msg, false);
    for (const [seq, type, x, y, extra] of msg.ev || []) {
      if (seq <= run.guest.seq) continue;
      run.guest.seq = seq;
      run.events.push(Object.assign({ type: EVENTS[type], x, y }, extra));
    }
    if (run.events.length > 500) run.events.splice(0, run.events.length - 500);
    return true;
  }

  const lockFrom = (d, row) => (row ? { pump: row[0], spot: row[1], t: row[2], x0: d.x, y0: d.y, arc: false, free: false } : null);

  function apply(run, s, first) {
    const w = run.world, items = itemIds();
    run.guest.sn = s.sn;
    run.guest.age = 0;
    run.phase = PHASES[s.ph];
    run.time = s.t;
    run.brass = s.br;
    const [pumps, brass, perfect, hits] = s.st;
    run.stats = { pumps, brass, perfect, hits };
    run.lostReason = s.why;
    run.perms = Object.assign({}, s.perms);
    run.offer = s.offer.length ? { depth: s.d, ids: s.offer.map((i) => items[i]) } : null;
    run.bought = { depth: s.d, log: s.bought.map(([who, i]) => ({ slot: who, id: items[i] })) };
    Object.assign(w, { done: s.done, alarmT: s.al, alarmMax: s.am, reveal: s.rv, tune: s.tu });
    w.bell.open = !!s.bo;

    // Match divers by character: the host may reorder the crew when someone leaves.
    const order = [];
    for (const row of s.crew) {
      const d = run.crew.find((o) => o.id === data().divers[row[0]].id);
      if (!d || order.includes(d)) continue;
      order.push(d);
      applyDiver(run, d, row, first);
    }
    if (order.length === run.crew.length) run.crew.splice(0, run.crew.length, ...order);

    s.cr.forEach(([type, x, y, vx, vy, face, st, t, hop, air, ring, noticed], i) => {
      const kind = creatureIds()[type];
      let c = w.creatures[i];
      if (!c || c.id !== kind) c = w.creatures[i] = FS.sim.makeCreature(run, kind, x, y);
      Object.assign(c, { x, y, vx, vy, face, state: STATES[st], t, hop, air: !!air, ring, noticed: !!noticed });
    });
    w.creatures.length = s.cr.length;

    const mine = humanAt(run, run.localSlot);
    w.pumps.forEach((p, i) => {
      const row = s.pu[i];
      if (!row) return;
      const [progress, workers, done, checks] = row;
      const old = p.checks[run.localSlot];
      Object.assign(p, { progress, workers, done: !!done });
      p.checks = {};
      for (const [who, at, start, width, speed] of checks) {
        const c = { pos: at, start, width, speed };
        if (who === run.localSlot) {
          // Let go already: do not bring the gauge back. Same gauge: do not rewind the needle.
          if (!first && mine?.lock?.pump !== i) continue;
          if (old && old.start === start && old.pos > at && old.pos - at < 0.4) c.pos = old.pos;
        }
        p.checks[who] = c;
      }
    });
    w.pickups.forEach((p, i) => { p.taken = s.pk[i] === '1'; });
    w.flares = s.fl.map(([x, y, t]) => ({ x, y, t }));
    w.noises = s.no.map(([x, y, r, t]) => ({ x, y, r, t }));
    if (mine) {
      mine.lampScale = w.creatures.some((c) => c.id === 'brined-wick' && Math.hypot(c.x - mine.x, c.y - mine.y) <= 260) ? 0.5 : 1;
      w.lampScale = mine.lampScale;
    }
  }

  function applyDiver(run, d, row, first) {
    const [, who, x, y, vx, vy, face, look, seals, maxSeals, air, maxAir, flags, inv, slow, abilityCd, jetT, airFree,
      noise, warp, item, lockRow] = row;
    const flag = (f) => !!(flags & (1 << FLAGS.indexOf(f)));
    const lockRec = lockRow && lockRow[0] < run.world.pumps.length ? lockRow : 0;
    const own = !first && flag('isPlayer') && who === run.localSlot;
    const moved = warp !== d.warp;
    Object.assign(d, {
      isPlayer: flag('isPlayer'), slot: who >= 0 ? who : null, seals, maxSeals, air, maxAir, down: flag('down'),
      aboard: flag('aboard'), inv, slow, winded: flag('winded'), airFree, noise, item: item >= 0 ? itemIds()[item] ?? null : null,
      warp,
    });
    if (!d.isPlayer) d.name = '';
    if (!own) {
      Object.assign(d, {
        x, y, vx, vy, face, look, hidden: flag('hidden'), moving: flag('moving'), sprinting: flag('sprinting'),
        sneaking: flag('sneaking'), abilityCd, jetT, lock: null,
      });
      d.lock = lockFrom(d, lockRec);
      d.cranking = flag('cranking');
      d.pump = d.lock ? run.world.pumps[d.lock.pump] : null;
      return;
    }
    // Your own diver: the guest's movement stands unless the host moved you, or the two disagree for a while.
    const full = data().divers.find((o) => o.id === d.id).ability.cd;
    if (!(d.abilityCd > full - 0.5 && abilityCd < d.abilityCd)) d.abilityCd = abilityCd;
    const same = !!d.lock === !!lockRec && (!d.lock || (d.lock.pump === lockRec[0] && d.lock.spot === lockRec[1]));
    d.mismatch = same ? 0 : (d.mismatch || 0) + 1;
    if (moved || d.down || d.mismatch >= 8) {
      d.mismatch = 0;
      if (!lockRec || !same) {
        d.x = x; d.y = y; d.face = face;
        d.lock = lockFrom(d, lockRec);
      }
    }
    d.cranking = !!d.lock && d.lock.t >= LOCK_T;
    d.pump = d.lock ? run.world.pumps[d.lock.pump] : null;
  }

  // ---------------------------------------------------------------- guest: prediction and moves

  const outbox = (d) => (d.out ||= { n: 0, pr: 0, st: 0, ac: 0, ab: 0, it: 0, cp: -1, moving: false, input: {} });

  // Call every guest frame (fixed step), spectating or not: it also glides everyone else between snapshots.
  function predict(run, mySlot, input, dt) {
    if (!run?.world || !run.guest) return;
    dt = clamp(+dt || 0, 0, 0.05);
    if (!dt) return;
    const d = humanAt(run, mySlot);
    // A lock slide is finished here, toward its spot: carrying its speed on would overshoot.
    for (const o of run.crew) {
      if (o === d || !o.lock || o.lock.t >= LOCK_T) continue;
      const to = FS.sim.pumpSpots(run.world, run.world.pumps[o.lock.pump]).find((q) => q.spot === o.lock.spot);
      if (!to) continue;
      // At double speed, to make up for the time the news took to get here.
      const k = Math.min(1, (2 * dt) / (LOCK_T - o.lock.t));
      o.x += (to.x - o.x) * k; o.y += (to.y - o.y) * k; o.face = to.face;
      o.lock.t = Math.min(LOCK_T, o.lock.t + 2 * dt);
    }
    if (run.guest.age < 0.15) {
      for (const o of run.crew) if (o !== d && !o.down && !o.lock) { o.x += o.vx * dt; o.y += o.vy * dt; }
      for (const c of run.world.creatures) { c.x += c.vx * dt; c.y += c.vy * dt; }
    }
    run.guest.age += dt;
    if (!d) return;
    const check_ = run.world.pumps.map((p) => p.checks[mySlot]).find(Boolean);
    if (check_) check_.pos = Math.min(1, check_.pos + check_.speed * dt);
    const out = outbox(d);
    if (!input) return;
    out.input = Object.assign({}, input);
    if (!playing(run) || d.down) { d.held = !!input.interact; return; }
    const moving = Math.hypot(+input.mx || 0, +input.my || 0) > 0.05;
    if (out.moving && !moving) out.st++;
    out.moving = moving;
    if (input.interact && !d.held) out.pr++;
    if (input.action) { out.ac++; out.cp = check_ ? check_.pos : -1; }
    if (input.ability) out.ab++;
    if (input.item) out.it++;
    FS.sim.predict(run, d, input, dt);
  }

  // The message to send about 20 times a second. One-off presses travel as counters, so lost packets lose nothing.
  function move(run, mySlot) {
    const d = run && humanAt(run, mySlot);
    if (!d) return null;
    const out = outbox(d), i = out.input;
    const axis = (v) => clamp(round(+v, 1000), -1, 1);
    return {
      d: run.depth, n: ++out.n, w: d.warp, x: pt(d.x), y: pt(d.y), aim: ang(Number.isFinite(i.aim) ? i.aim : d.look),
      mx: axis(i.mx), my: axis(i.my), s: !!i.sprint, c: !!i.sneak, e: !!i.interact,
      pr: out.pr, st: out.st, ac: out.ac, ab: out.ab, it: out.it, cp: clamp(round(out.cp, 1000), -1, 2),
    };
  }

  // ---------------------------------------------------------------- host: moves

  // Take a guest's message for the slot its connection owns. Returns the input to step with (also remembered for
  // half a second), or null if the message was dropped. dt is unused: the host's own clock limits speed.
  function acceptMove(run, guestSlot, msg, dt) {
    if (!run?.world || !check('move', msg) || msg.d !== run.depth) return null;
    const d = humanAt(run, guestSlot);
    if (!d || guestSlot === run.localSlot) return null;
    const base = data().divers.find((o) => o.id === d.id);
    const walk = base.speed * (1 + 0.06 * (run.perms.fins || 0));
    const reach = (speed) => speed * 1.3;
    let net = d.net;
    if (!net || net.d !== run.depth) {
      net = d.net = { d: run.depth, n: -1, pr: 0, st: 0, ac: 0, ab: 0, it: 0, t: run.time, moveT: run.time,
        credit: reach(walk * 1.55) * 0.4 + 8, jet: -1, vx: 0, vy: 0, stir: 0 };
      d.netIn = { press: false, still: false, action: false, ability: false, item: false };
    }
    if (msg.n <= net.n) return null;
    net.n = msg.n;
    d.remote = true;

    const fired = (k) => {
      const yes = msg[k] > net[k];
      if (yes) net[k] = msg[k];
      return yes;
    };
    const inp = d.netIn;
    Object.assign(inp, { mx: msg.mx, my: msg.my, aim: msg.aim, sprint: msg.s, sneak: msg.c, interact: msg.e });
    if (fired('pr')) inp.press = true;
    if (fired('st')) inp.still = true;
    if (fired('ac')) { inp.action = true; inp.cp = msg.cp; }
    const ability = fired('ab');
    if (ability) inp.ability = true;
    if (fired('it')) inp.item = true;

    if (base.ability.id === 'jet' && (d.jetT > 0 || (ability && d.abilityCd <= 0))) net.jet = run.time + 0.7;
    const rate = reach(run.time < net.jet ? base.speed * 3.2 : walk * 1.55);
    net.credit = Math.min(rate * 0.4 + 8, net.credit + Math.max(0, run.time - net.t) * rate);
    net.t = run.time;

    // A position from before the host last moved this diver is out of date.
    if (msg.w !== d.warp || d.lock || d.down || !playing(run)) return inp;
    const dx = msg.x - d.x, dy = msg.y - d.y, far = Math.hypot(dx, dy);
    const to = { x: d.x, y: d.y };
    let ok = far <= net.credit + 1 && !FS.sim.circleBlocked(run.world, msg.x, msg.y, DIVER_R - 1);
    if (ok) {
      // Walk there, so a wall in between stops it.
      FS.sim.moveCircle(run.world, to, dx, dy, DIVER_R);
      ok = Math.hypot(to.x - msg.x, to.y - msg.y) <= 6;
    }
    if (!ok) { d.warp++; return inp; }
    net.credit = Math.max(0, net.credit - far);
    if (far > 0.5) {
      const gap = clamp(run.time - net.moveT, 1 / 60, 0.2);
      net.vx = (to.x - d.x) / gap; net.vy = (to.y - d.y) / gap; net.stir = 0.12;
    }
    net.moveT = run.time;
    d.x = to.x; d.y = to.y;
    return inp;
  }

  FS.sync = { level, applyLevel, snap, applySnap, move, acceptMove, predict, check, VERSION: 1 };
})();
