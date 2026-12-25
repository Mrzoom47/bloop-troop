/* Bloop Troop: boot, save data, input, screen flow and the fixed-step loop. */
(function () {
  'use strict';
  const FS = (globalThis.FS ||= {});
  const KEY = 'blooptroop.v1';
  const STEP = 1 / 60;
  const gameCanvas = document.getElementById('game');
  const motion = window.matchMedia?.('(prefers-reduced-motion: reduce)');
  const reduced = () => !!motion?.matches;

  /* ---------- save ---------- */
  const save = { bank: 0, best: 0, unlocked: [], volume: 0.7, muted: false, shake: true, seenHelp: false,
    sens: 1, invertY: false, fov: 62, quality: 'medium', met: [], name: '', key: '' };
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (raw && typeof raw === 'object') {
      for (const k of Object.keys(save)) {
        if (typeof raw[k] === typeof save[k] && Array.isArray(raw[k]) === Array.isArray(save[k])) save[k] = raw[k];
      }
    }
  } catch (_) { /* storage blocked or corrupt: play without it */ }
  const between = (v, a, b, d) => (Number.isFinite(v) ? Math.max(a, Math.min(b, v)) : d);
  save.sens = between(save.sens, 0.2, 3, 1);
  save.fov = between(save.fov, 55, 90, 62);
  save.met = save.met.filter((id) => typeof id === 'string');
  if (!['low', 'medium', 'high'].includes(save.quality)) save.quality = 'medium';
  // A made-up name to start with, so hosting takes two clicks. The key lets a host keep a removed player out.
  if (!save.name) save.name = ['Pip', 'Moss', 'Kelp', 'Sprat', 'Nori', 'Limpet', 'Dory', 'Cockle'][Math.floor(Math.random() * 8)] + ' ' + (10 + Math.floor(Math.random() * 90));
  if (!/^[0-9a-f]{24}$/.test(save.key)) save.key = FS.net?.token?.() || '';
  function persist() {
    try { localStorage.setItem(KEY, JSON.stringify(save)); } catch (_) { /* optional */ }
  }

  /* ---------- safe calls into the other modules ---------- */
  const warned = new Set();
  function safe(label, fn) {
    try { return fn(); } catch (e) {
      if (!warned.has(label)) { warned.add(label); console.error(label, e); }
      return undefined;
    }
  }

  let audioReady = false;
  function wakeAudio() {
    if (audioReady || !FS.audio) return;
    audioReady = true;
    safe('audio.init', () => FS.audio.init?.());
    applySound();
  }
  function applySound() {
    if (!audioReady) return;
    safe('audio.volume', () => FS.audio.setVolume?.(save.volume));
    safe('audio.mute', () => FS.audio.setMuted?.(save.muted || (state === 'pause' && !shared())));
  }

  /* ---------- state ---------- */
  let run = null, state = 'title', selected = 'skerry';
  let offers = [], sold = [], result = null, caughtBy = null;
  let cardT = 0, endT = 0, freeze = 0, slow = 0, acc = 0, shownAt = 0, building = 0;
  let back = 'title', pausedFrom = 'play';

  /* ---------- the room ---------- */
  // A shared shift: several people, one simulation on the host.
  const shared = () => !!run?.shared;
  const hosting = () => FS.net?.room?.role === 'host';
  const DIVING = ['card', 'play', 'pause', 'help', 'settings'];
  const online = { busy: '', error: '', code: '', copied: false, shop: null };
  let watch = null, noticeT = 0, snaps = [], history = new WeakMap(), hostAhead = null, lastSend = 0, shopLeft = 0, shopAt = 0;

  const mine = () => run?.world?.crew?.find((d) => d.isPlayer && d.slot === run.localSlot) || run?.world?.crew?.[0];
  const isMine = (ev) => ev.slot === undefined || ev.slot === (run?.localSlot ?? 0);
  function toast(text) { FS.ui.notice(text); noticeT = performance.now() + 4500; }

  /* ---------- input ---------- */
  const keys = new Set();
  const edge = { action: false, ability: false, item: false, interact: false };
  function clearInput() {
    keys.clear();
    edge.action = edge.ability = edge.item = edge.interact = false;
    dragging = false;
  }

  const GAME_KEYS = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
    'ShiftLeft', 'ShiftRight', 'KeyC', 'KeyE', 'Space', 'KeyQ', 'KeyF', 'KeyP', 'Escape']);
  const EDGE_KEYS = { Space: 'action', KeyQ: 'ability', KeyF: 'item', KeyE: 'interact' };

  window.addEventListener('keydown', (e) => {
    if (e.metaKey || e.ctrlKey) return; // leave shortcuts alone
    wakeAudio();
    const code = e.code;
    const pauseKey = code === 'Escape' || code === 'KeyP';
    if (state === 'play') {
      if (!GAME_KEYS.has(code)) return;
      e.preventDefault();
      if (pauseKey) { if (!e.repeat) goto('pause'); return; }
      // While down in a shared dive, left and right choose whom to watch.
      const turn = { ArrowLeft: -1, KeyA: -1, ArrowRight: 1, KeyD: 1 }[code];
      if (turn && shared() && mine()?.down) { if (!e.repeat) spectate(turn); return; }
      if (!e.repeat && EDGE_KEYS[code]) edge[EDGE_KEYS[code]] = true;
      keys.add(code);
      return;
    }
    // Menus: a key still held from play must not press the newly focused button.
    if (e.repeat && (code === 'Space' || code === 'Enter')) { e.preventDefault(); return; }
    if (state === 'card') {
      if (code === 'Space' || code === 'Enter') { e.preventDefault(); skipCard(); }
      else if (pauseKey && !e.repeat) { e.preventDefault(); goto('pause'); }
      return;
    }
    if (pauseKey && !e.repeat) {
      // The same Escape that released the pointer must not resume at once.
      if (state === 'pause') { e.preventDefault(); if (performance.now() - shownAt > 300) act('resume'); }
      else if (code === 'Escape' && (state === 'help' || state === 'settings' || state === 'crew' || state === 'friends')) { e.preventDefault(); act('back'); }
      else if (state === 'locker' && shared()) { e.preventDefault(); goto('pause'); }
    }
  });
  window.addEventListener('keyup', (e) => keys.delete(e.code));

  /* ---------- mouse look: pointer lock, with drag-look when it is refused ---------- */
  let dragging = false, wasLocked = false;
  const locked = () => document.pointerLockElement === gameCanvas;
  function lockPointer() {
    if (locked()) return;
    try { gameCanvas.requestPointerLock?.()?.catch?.(() => {}); } catch (_) { /* drag to look instead */ }
  }
  function releasePointer() {
    wasLocked = false;
    if (document.pointerLockElement) document.exitPointerLock();
  }
  document.addEventListener('pointerlockchange', () => {
    if (locked()) {
      // A late grant after the player has already left the game is handed straight back.
      if (state !== 'play' && state !== 'card') releasePointer(); else wasLocked = true;
      return;
    }
    const lost = wasLocked;
    wasLocked = false;
    if (lost) interrupted();
  });
  window.addEventListener('mousemove', (e) => {
    if (state !== 'play' || !(locked() || dragging)) return;
    const dx = e.movementX || 0, dy = e.movementY || 0;
    if (Math.abs(dx) > 400 || Math.abs(dy) > 400) return; // browser glitch spikes
    FS.render?.look?.(dx, dy);
  });
  window.addEventListener('mousedown', (e) => {
    wakeAudio();
    if (state === 'card' && locked()) { skipCard(); return; }
    if (state !== 'play' || e.button !== 0 || e.target.closest?.('button')) return;
    lockPointer();
    dragging = true;
  });
  window.addEventListener('mouseup', () => { dragging = false; });
  window.addEventListener('contextmenu', (e) => e.preventDefault());
  function interrupted() {
    clearInput();
    if (state === 'play' || state === 'card') goto('pause');
  }
  // A shared dive never pauses: losing focus only lets go of the controls.
  const away = () => { if (shared()) clearInput(); else interrupted(); };
  window.addEventListener('blur', away);
  document.addEventListener('visibilitychange', () => { if (document.hidden) away(); });

  function readInput() {
    const k = (a, b) => (keys.has(a) || (b && keys.has(b)) ? 1 : 0);
    const ahead = k('KeyW', 'ArrowUp') - k('KeyS', 'ArrowDown');
    const right = k('KeyD', 'ArrowRight') - k('KeyA', 'ArrowLeft');
    // Movement is relative to the camera; the sim wants world axes.
    const aim = FS.render?.yaw?.() ?? 0;
    const len = Math.hypot(ahead, right) || 1;
    const mx = (ahead * Math.cos(aim) - right * Math.sin(aim)) / len;
    const my = (ahead * Math.sin(aim) + right * Math.cos(aim)) / len;
    const out = {
      mx, my, aim, sprint: !!k('ShiftLeft', 'ShiftRight'), sneak: keys.has('KeyC'), interact: keys.has('KeyE') || edge.interact,
      action: edge.action, ability: edge.ability, item: edge.item
    };
    edge.action = edge.ability = edge.item = edge.interact = false; // each press reaches exactly one step
    return out;
  }
  // What the diver does while a menu is open over a shared dive: nothing.
  const idleInput = () => ({ mx: 0, my: 0, aim: FS.render?.yaw?.() ?? 0, sprint: false, sneak: false, interact: false, action: false, ability: false, item: false });

  function spectate(turn) {
    const others = run.world.crew.filter((d) => d !== mine() && !d.down);
    if (!others.length) { watch = null; return; }
    const at = others.indexOf(watch);
    watch = others[at < 0 ? 0 : (at + turn + others.length) % others.length];
  }

  /* ---------- flow ---------- */
  function context() { return { run, save, selected, offers, sold, result, caughtBy, net: Object.assign({ room: FS.net?.room || null }, online) }; }
  const redraw = () => FS.ui.show(state, context());

  function goto(name) {
    const needsRun = ['card', 'play', 'locker', 'over', 'pause'];
    if (needsRun.includes(name) && !run) name = 'title';
    if (name === 'over' && !result) finishRun();
    if (name === 'pause' && state !== 'pause' && (state === 'play' || state === 'card')) pausedFrom = state;
    if (name === 'pause' && state === 'locker') pausedFrom = 'locker';
    if (name === 'locker' && !offers.length && !shared()) offers = safe('shopOffer', () => FS.sim.shopOffer(run)) || [];
    state = name;
    shownAt = performance.now();
    clearInput();
    acc = 0;
    document.activeElement?.blur?.();
    if (name !== 'play' && name !== 'card') releasePointer();
    if (name === 'title' || name === 'friends' || name === 'lobby') run = null;
    if (name !== 'crew' && name !== 'lobby') safe('render.closePortraits', () => FS.render?.closePortraits?.());
    FS.ui.setPlaying(name === 'play' || name === 'pause');
    FS.ui.show(name, context());
    applySound();
  }
  const overGame = () => !!run && (['card', 'play', 'locker', 'over', 'pause'].includes(state) ||
    ((state === 'help' || state === 'settings') && back === 'pause'));

  function start(diverId, seed) {
    if (!FS.sim?.newRun) { FS.ui.notice('The station is offline: the simulation did not load.'); return null; }
    selected = diverId || selected;
    const s = seed ?? ((Math.random() * 0xffffffff) >>> 0);
    const next = safe('newRun', () => FS.sim.newRun({ diverId: selected, seed: s }));
    if (!next) { FS.ui.notice('The dive could not be started.'); return null; }
    run = next;
    result = null;
    caughtBy = null;
    descend();
    return run;
  }

  function descend() {
    if (shared()) {
      // Friends who arrived during the last depth take over a helper's suit now.
      for (const p of FS.net.room?.players || []) {
        if (!run.crew.some((d) => d.isPlayer && d.slot === p.slot)) safe('addPlayer', () => FS.sim.addPlayer(run, { slot: p.slot, diverId: p.diver, name: p.name }));
      }
    }
    const ok = safe('startDepth', () => { FS.sim.startDepth(run); return true; });
    if (!ok || !run.world) {
      if (shared()) leaveRoom('That depth could not be opened.');
      else { FS.ui.notice('That depth could not be opened.'); run = null; goto('title'); }
      return;
    }
    if (shared()) {
      FS.net.seat(run.crew.filter((d) => d.isPlayer).map((d) => d.slot));
      FS.net.setPhase('dive');
      FS.net.send({ t: 'level', d: FS.sync.level(run) });
    }
    enterDepth();
  }

  // The depth card, for whoever is looking at this screen.
  function enterDepth() {
    offers = []; sold = []; endT = 0; freeze = 0; slow = 0; acc = 0; watch = null; online.shop = null;
    FS.ui.notice('');
    FS.ui.resetHud();
    cardT = 1.6;
    building = 2; // let the card paint once before the level is built behind it
    pausedFrom = 'card';
    drain();
    goto('card');
  }

  function skipCard() {
    if (state === 'card' && !building && performance.now() - shownAt > 300) { if (shared()) cardT = 0; goto('play'); }
  }

  /* ---------- hosting, joining and leaving ---------- */
  const myDivers = () => ({ diver: selected, own: save.unlocked, key: save.key, all: (FS.data?.divers || []).every((d) => !d.cost || save.unlocked.includes(d.id)) });

  // Leave for good: bank what was earned, close the room and go to the title.
  function leaveRoom(message) {
    let banked = 0;
    if (shared() && !result) { finishRun(); banked = result?.banked || 0; }
    FS.net.leave();
    online.busy = ''; online.shop = null;
    online.error = message ? message + (banked ? ' ' + banked + ' brass banked.' : '') : '';
    goto('title');
  }

  function beginShift() {
    const room = FS.net.room;
    if (room?.role !== 'host' || room.players.some((p) => !p.ready)) return;
    const next = safe('newRun', () => FS.sim.newRun({ seed: (Math.random() * 0xffffffff) >>> 0, players: room.players.map((p) => ({ slot: p.slot, diverId: p.diver, name: p.name })) }));
    if (!next) { toast('The dive could not be started.'); return; }
    run = next; run.shared = true; run.localSlot = 0;
    result = null; caughtBy = null;
    lockPointer();
    descend();
  }

  /* ---------- the shared supply locker ---------- */
  function shopMessage() {
    const bought = {}, items = {};
    for (const b of run.bought?.depth === run.depth ? run.bought.log : []) (bought[b.slot] ||= []).push(b.id);
    for (const d of run.crew) if (d.isPlayer) items[d.slot] = d.item || null;
    return { depth: run.depth, brass: run.brass, offers, bought, items, perms: Object.assign({}, run.perms), left: Math.max(0, Math.ceil(shopLeft)) };
  }
  // Host: tell everyone what is on the shelves and who has bought what.
  function shareShop(countdownOnly) {
    online.shop = shopMessage();
    FS.net.send(Object.assign({ t: 'shop' }, online.shop));
    if (state !== 'locker') return;
    if (countdownOnly) FS.ui.tick(online.shop.left); else redraw();
  }
  function openShop() {
    offers = safe('shopOffer', () => FS.sim.shopOffer(run)) || [];
    shopLeft = 45; shopAt = 45;
    online.shop = shopMessage();
    goto('locker');
    FS.net.setPhase('shop');
    shareShop();
  }
  function takeShop(msg) {
    const fresh = !online.shop || online.shop.depth !== msg.depth;
    const shelf = (s) => JSON.stringify([s.brass, s.bought, s.items, s.offers]);
    const before = online.shop && shelf(online.shop);
    online.shop = msg;
    run.brass = msg.brass; run.perms = Object.assign({}, msg.perms);
    for (const d of run.crew) if (d.isPlayer && msg.items[d.slot] !== undefined) d.item = msg.items[d.slot];
    if (fresh) {
      run.phase = 'cleared';
      save.best = Math.max(save.best, msg.depth); save.seenHelp = true; persist();
      goto('locker');
    } else if (state === 'locker') {
      if (before !== shelf(msg)) redraw(); else FS.ui.tick(msg.left);
    }
  }

  function endShift() {
    finishRun();
    FS.net.send({ t: 'over', depth: run.depth, cleared: result.cleared, reason: String(run.lostReason || '').slice(0, 160), by: String(run.lostBy || '').slice(0, 40), stats: run.stats });
    goto('over');
    FS.net.setPhase('over');
  }

  /* ---------- what the room tells us ---------- */
  function wireRoom() {
    const net = FS.net;
    if (!net) return;
    net.on('room', (room) => {
      if (!room) return;
      if (state === 'friends' && room.role === 'host' && !room.connecting) { online.busy = ''; selected = room.players[0].diver; goto('lobby'); return; }
      if (room.role === 'guest' && room.phase === 'lobby' && (state === 'over' || state === 'locker')) { goto('lobby'); return; }
      if (state === 'lobby') redraw();
    });
    net.on('joined', (who) => {
      if (net.room.role === 'guest') {
        online.busy = '';
        selected = net.room.players.find((p) => p.slot === who.slot)?.diver || selected;
        goto('lobby');
      } else toast(who.name + ' joined' + (net.room.phase === 'lobby' ? '.' : '. They dive at the next depth.'));
    });
    net.on('left', ({ slot, name, kicked }) => {
      const gone = name + (kicked ? ' was removed.' : ' left.');
      if (shared() && safe('removePlayer', () => FS.sim.removePlayer(run, slot))) {
        toast(gone + ' A helper takes over their suit.');
        drain();
        net.seat(run.crew.filter((d) => d.isPlayer).map((d) => d.slot));
        if (net.room.phase === 'shop') shareShop();
      } else toast(gone);
    });
    net.on('error', ({ code, message }) => {
      online.busy = '';
      // Trouble while still knocking stays on the friends screen, ready for another try.
      if (state === 'friends') { online.error = message; redraw(); return; }
      leaveRoom(code === 'hostleft' ? 'The host left the room.' : message);
    });
    net.on('message', ({ type, from, msg }) => {
      if (net.room?.role === 'host') {
        if (!shared()) return;
        if (type === 'move') safe('acceptMove', () => FS.sync.acceptMove(run, from, msg.d, STEP));
        else if (type === 'buy' && net.room.phase === 'shop' && safe('buy', () => FS.sim.buy(run, msg.d.id, from))) { drain(); shareShop(); }
        return;
      }
      if (type === 'level') {
        const next = safe('applyLevel', () => FS.sync.applyLevel(msg.d, net.room.slot));
        if (!next?.world?.crew?.some((d) => d.isPlayer && d.slot === net.room.slot)) return;
        run = next; run.shared = true;
        result = null; caughtBy = null;
        snaps = []; history = new WeakMap(); hostAhead = null;
        enterDepth();
      } else if (!shared()) return;
      else if (type === 'snap') {
        snaps.push(msg.d);
        if (snaps.length > 40) snaps.shift();
      } else if (type === 'shop') takeShop(msg);
      else if (type === 'over') {
        run.phase = 'lost'; run.stats = msg.stats; run.lostReason = msg.reason; run.lostBy = msg.by;
        finishRun();
        goto('over');
      }
    });
  }

  function clearedCount() {
    return Math.max(0, run.phase === 'cleared' ? run.depth : run.depth - 1);
  }

  function finishRun() {
    if (!run || result) return;
    const earned = Math.max(0, Math.floor(run.stats?.brass ?? run.brass ?? 0));
    const banked = Math.floor(earned / 2);
    const cleared = clearedCount();
    save.bank += banked;
    save.best = Math.max(save.best, cleared);
    result = { earned, banked, cleared };
    persist();
  }

  function act(name, arg) {
    switch (name) {
      case 'crew': online.error = ''; goto('crew'); break;
      case 'title': online.error = ''; goto('title'); break;
      case 'friends': online.error = ''; online.busy = ''; wakeAudio(); goto('friends'); break;
      case 'typed': online.code = String(arg).slice(0, 12); break;
      case 'host':
        if (FS.net.room) break;
        online.error = ''; online.code = ''; online.busy = 'Opening a room...';
        redraw();
        FS.net.host(save.name, myDivers());
        break;
      case 'join': {
        if (FS.net.room) break;
        online.error = ''; online.code = String(arg || '').slice(0, 12);
        const code = FS.net.normalizeCode(online.code);
        if (!code || !FS.net.cleanName(save.name)) { online.error = FS.net.MESSAGES[code ? 'name' : 'code']; redraw(); break; }
        online.busy = 'Joining ' + FS.net.formatCode(code) + '...';
        redraw();
        FS.net.join(code, save.name, myDivers());
        break;
      }
      case 'cancel': FS.net.leave(); online.busy = ''; redraw(); break;
      case 'leave': leaveRoom(); break;
      case 'copy':
        safe('copy', () => navigator.clipboard.writeText(FS.net.formatCode(FS.net.room.code)).then(() => {
          online.copied = true;
          if (state === 'lobby') redraw();
          setTimeout(() => { online.copied = false; if (state === 'lobby') redraw(); }, 2000);
        }, () => toast('Could not copy. Read the code out instead.')));
        break;
      case 'roompick':
        selected = arg;
        safe('audio.motif', () => FS.audio?.motif?.(arg));
        FS.net.pick(arg);
        break;
      case 'ready': wakeAudio(); FS.net.ready(!FS.net.room?.players.find((p) => p.slot === FS.net.room.slot)?.ready); break;
      case 'lockroom': FS.net.lock(!FS.net.room?.locked); break;
      case 'kick': FS.net.kick(Number(arg)); break;
      case 'begin': wakeAudio(); if (hosting()) beginShift(); break;
      case 'tolobby': if (hosting()) { goto('lobby'); FS.net.setPhase('lobby'); redraw(); } break;
      case 'help':
      case 'settings': back = state === 'pause' ? 'pause' : 'title'; goto(name); break;
      case 'back':
        if (state === 'friends') { if (FS.net.room) FS.net.leave(); online.busy = online.error = ''; goto('title'); }
        else goto(state === 'crew' ? 'title' : back);
        break;
      case 'pick':
        selected = arg;
        wakeAudio();
        safe('audio.motif', () => FS.audio?.motif?.(arg));
        goto('crew');
        break;
      case 'unlock': {
        const d = FS.data?.divers?.find((x) => x.id === arg);
        if (d && !save.unlocked.includes(d.id) && save.bank >= d.cost) {
          save.bank -= d.cost;
          save.unlocked.push(d.id);
          persist();
        }
        goto('crew');
        break;
      }
      case 'dive': lockPointer(); start(arg); break;
      case 'again': lockPointer(); start(selected); break;
      case 'skipcard': skipCard(); break;
      case 'pause': if (state === 'play' || (state === 'locker' && shared())) goto('pause'); break;
      case 'resume':
        if (pausedFrom !== 'locker') lockPointer();
        // A shared dive carried on behind the menu, so its card may be long gone.
        if (shared()) goto(pausedFrom === 'card' && cardT <= 0 ? 'play' : pausedFrom);
        else { if (pausedFrom === 'card') cardT = Math.max(cardT, 0.8); goto(pausedFrom); }
        break;
      case 'quit': window.close(); break;
      case 'abandon':
        if (shared()) { leaveRoom(); break; }
        run.lostReason = 'You clocked off early. Snacks await.';
        finishRun();
        run.phase = 'lost';
        goto('over');
        break;
      case 'buy':
        if (shared()) {
          if (state !== 'locker') break;
          if (!hosting()) FS.net.send({ t: 'buy', d: { id: arg } });
          else if (safe('buy', () => FS.sim.buy(run, arg, 0))) { drain(); shareShop(); }
          break;
        }
        if (state === 'locker' && !sold.includes(arg) && safe('buy', () => FS.sim.buy(run, arg))) sold.push(arg);
        drain();
        goto('locker');
        break;
      case 'descend': if (state === 'locker' && (!shared() || hosting())) { lockPointer(); descend(); } break;
    }
  }

  function setting(key, value) {
    save[key] = value;
    persist();
    wakeAudio();
    applySound();
    applyVideo();
  }
  function applyVideo() {
    safe('render.configure', () => FS.render?.configure?.({ quality: save.quality, fov: save.fov, sens: save.sens, invertY: save.invertY }));
  }

  // Remember which Brined have noticed the player, for the crew cards.
  function meet(creature) {
    const id = String(creature?.id || creature || '').replace(/^brined-/, '');
    if (!id || save.met.includes(id)) return;
    save.met.push(id);
    persist();
  }

  function drain() {
    const events = run?.events;
    if (!events?.length) return;
    for (const ev of events) {
      safe('render.onEvent', () => FS.render?.onEvent?.(ev));
      safe('audio.onEvent', () => FS.audio?.onEvent?.(ev, run));
      // A teammate's gauge result is not yours.
      if (!String(ev.type).startsWith('check') || isMine(ev)) FS.ui.onEvent(ev);
      if (ev.type === 'brined') meet(ev.creature);
      if (ev.type === 'hit' && ev.player === true && isMine(ev)) {
        caughtBy = String(ev.creature?.id || ev.creature || '');
        if (caughtBy.startsWith('brined-')) meet(caughtBy);
      }
      // In a shared dive the slow motion is only on your own screen, and nothing ever stops the clock.
      if (ev.type === 'checkperfect' && isMine(ev) && save.shake && !reduced()) slow = 0.35;
      if (ev.type === 'hit' && ev.player !== false && !shared()) freeze = 0.06;
    }
    events.length = 0;
  }

  function simulate(dt) {
    if (freeze > 0) { freeze -= dt; return; }
    if (run.phase === 'dive' || run.phase === 'alarm') {
      if (slow > 0) { slow -= dt; dt *= 0.35; }
      acc += dt;
      while (acc >= STEP && (run.phase === 'dive' || run.phase === 'alarm') && freeze <= 0) {
        acc -= STEP;
        safe('render.snapshot', () => FS.render?.snapshot?.(run));
        if (!safe('step', () => { FS.sim.step(run, readInput(), STEP); return true; })) {
          FS.ui.notice('The simulation hit a fault. Pause to abandon the shift.');
          acc = 0;
          break;
        }
        drain();
      }
      return;
    }
    // Let the last moment play out before changing screen.
    endT += dt;
    if (run.phase === 'cleared' && endT > 0.9) {
      save.best = Math.max(save.best, run.depth);
      save.seenHelp = true; // first-dive coaching is finished
      persist();
      goto('locker');
    } else if (run.phase === 'lost' && endT > 1.3) {
      finishRun();
      goto('over');
    }
  }

  /* ---------- the shared dive ---------- */
  const playing = () => run.phase === 'dive' || run.phase === 'alarm';

  // Guests draw everyone else about 100 ms in the past, between two snapshots, so a bumpy line stays smooth.
  const BEHIND = 0.1;
  function remember(t) {
    const ahead = t - performance.now() / 1000;
    if (hostAhead === null || Math.abs(ahead - hostAhead) > 0.4) hostAhead = ahead;
    else hostAhead += (ahead - hostAhead) * 0.05;
    for (const e of [...run.world.crew, ...run.world.creatures]) {
      let h = history.get(e);
      if (!h) history.set(e, h = []);
      if (h.length && h[h.length - 1].t >= t) continue;
      h.push({ t, x: e.x, y: e.y, face: e.face });
      if (h.length > 12) h.shift();
    }
  }
  function interpolate() {
    if (hostAhead === null) return;
    const at = performance.now() / 1000 + hostAhead - BEHIND, own = mine();
    for (const e of [...run.world.crew, ...run.world.creatures]) {
      const h = history.get(e);
      if (e === own || !h?.length) continue;
      let i = h.length - 1;
      while (i > 0 && h[i - 1].t > at) i--;
      const b = h[i], a = h[i - 1] || b;
      // A long jump is a new place, not a sprint.
      const k = b.t > a.t && Math.hypot(b.x - a.x, b.y - a.y) < 160 ? Math.max(0, Math.min(1, (at - a.t) / (b.t - a.t))) : 1;
      e.x = a.x + (b.x - a.x) * k; e.y = a.y + (b.y - a.y) * k;
      e.face = a.face + Math.atan2(Math.sin(b.face - a.face), Math.cos(b.face - a.face)) * k;
    }
  }
  function takeSnaps() {
    while (snaps.length) {
      const m = snaps.shift();
      if (safe('applySnap', () => FS.sync.applySnap(run, m))) remember(m.t);
    }
  }

  function guestStep(input) {
    safe('render.snapshot', () => FS.render?.snapshot?.(run));
    const own = mine(), x = own.x, y = own.y;
    takeSnaps();
    // When the host corrects you, the picture glides there over about 0.15 s.
    const dx = own.x - x, dy = own.y - y, far = Math.hypot(dx, dy);
    if (far > 1 && far < 220) {
      FS.render?.shift?.(own, dx, dy);
      own.nudge = { x: (own.nudge?.x || 0) - dx, y: (own.nudge?.y || 0) - dy };
    }
    if (own.nudge) {
      own.nudge.x *= 0.72; own.nudge.y *= 0.72;
      if (Math.hypot(own.nudge.x, own.nudge.y) < 0.5) own.nudge = null;
    }
    safe('predict', () => FS.sync.predict(run, run.localSlot, input, STEP));
    interpolate();
    drain();
  }

  function hostStep(input) {
    if (!playing()) return;
    safe('render.snapshot', () => FS.render?.snapshot?.(run));
    if (!safe('step', () => { FS.sim.step(run, { [run.localSlot]: input }, STEP); return true; })) FS.ui.notice('The simulation hit a fault. Close the room from the menu.');
    drain();
    // The last moment of a depth goes on the reliable channel.
    if (!playing()) FS.net.send({ t: 'snap', d: FS.sync.snap(run) });
  }

  // 20 times a second: the host sends one snapshot to everyone, a guest sends its own movement.
  function transmit() {
    const now = performance.now();
    if (now - lastSend < 48) return;
    lastSend = now;
    if (!hosting()) { const d = FS.sync.move(run, run.localSlot); if (d) FS.net.send({ t: 'move', d }, { fast: true }); }
    else FS.net.send({ t: 'snap', d: FS.sync.snap(run) }, { fast: true });
  }

  function sharedDive(dt) {
    if (cardT > 0) {
      cardT -= dt;
      if (cardT <= 0 && state === 'card') goto('play');
    }
    const host = hosting();
    if (host && cardT > 0) return;
    slow = Math.max(0, slow - dt);
    acc += dt;
    for (let n = 0; acc >= STEP && n < 20; n++) {
      acc -= STEP;
      const input = state === 'play' && cardT <= 0 ? readInput() : idleInput();
      if (host) hostStep(input); else guestStep(input);
    }
    if (acc >= STEP) acc = 0;
    transmit();
    if (mine()?.down) { if (!watch || watch.down || !run.world.crew.includes(watch)) { watch = null; spectate(1); } } else watch = null;
    run.viewing = watch;
    if (!host || playing()) return;
    endT += dt;
    if (run.phase === 'cleared' && endT > 0.9) {
      save.best = Math.max(save.best, run.depth); save.seenHelp = true; persist();
      openShop();
    } else if (run.phase === 'lost' && endT > 1.3) endShift();
  }

  // Between depths the host keeps the crew's view current and shuts the locker by itself, menu or no menu.
  function sharedShop(dt) {
    if (!online.shop) return;
    if (!hosting()) { takeSnaps(); drain(); return; }
    if (FS.net.room.phase !== 'shop') return;
    transmit();
    shopLeft -= dt;
    if (shopLeft <= 0) descend();
    else if (Math.ceil(shopLeft) !== shopAt) { shopAt = Math.ceil(shopLeft); shareShop(true); }
  }

  /* ---------- the clock ---------- */
  let last = 0;
  function advance(now) {
    const dt = Math.min(shared() ? 0.25 : 0.1, Math.max(0, (now - (last || now)) / 1000));
    last = Math.max(last, now);
    if (noticeT && now > noticeT) { noticeT = 0; FS.ui.notice(''); }
    if (building && run?.world) {
      if (--building === 0) {
        safe('render.prepare', () => FS.render?.prepare?.(run));
        FS.ui.loaded();
        if (!shared()) last = performance.now();
      }
    } else if (!shared()) {
      if (state === 'card') { cardT -= dt; if (cardT <= 0) goto('play'); }
      else if (state === 'play') simulate(dt);
    } else if (state === 'locker' || pausedFrom === 'locker') sharedShop(dt);
    else if (DIVING.includes(state)) sharedDive(dt);
  }

  // A hidden or minimised window stops drawing, but a room's dive must keep running.
  let drawnAt = 0;
  setInterval(() => {
    const now = performance.now();
    if (shared() && now - drawnAt > 40) advance(now);
  }, 16);

  /* ---------- drawing ---------- */
  let shownFrame = 0;
  function frame(now) {
    requestAnimationFrame(frame);
    drawnAt = performance.now();
    advance(Math.max(last, now));
    const dt = Math.min(0.1, Math.max(0, (now - (shownFrame || now)) / 1000));
    shownFrame = now;
    const t = reduced() ? 0 : now / 1000;

    const view = { shake: save.shake && !reduced(), reducedMotion: reduced(), alpha: run?.phase === 'dive' || run?.phase === 'alarm' ? Math.min(1, acc / STEP) : 1 };
    if (overGame()) {
      const still = !shared() && (state === 'pause' || state === 'help' || state === 'settings');
      if (!building) safe('render.draw', () => FS.render?.draw?.(run, view, still ? 0 : dt * (slow > 0 ? 0.35 : 1)));
    } else safe('render.title', () => FS.render?.drawTitle?.(t));
    if ((state === 'play' || (shared() && state === 'pause')) && run?.world && !building) FS.ui.updateHud(run, dt, { alpha: view.alpha, locked: locked() || state === 'pause' });
    if (run && (state !== 'pause' || shared()) && audioReady) safe('audio.update', () => FS.audio?.update?.(run, dt));
    FS.ui.frame(t);
  }

  window.addEventListener('resize', () => {
    safe('render.resize', () => FS.render?.resize?.());
    if (state === 'crew') goto('crew'); // portraits change size
    if (state === 'lobby') redraw();
  });

  /* ---------- boot ---------- */
  FS.ui.init({
    act, setting,
    ready: () => performance.now() - shownAt > 200,
    coaching: () => !save.seenHelp && run?.depth === 1
  });
  safe('render.init', () => FS.render?.init?.(gameCanvas));
  applyVideo();

  FS.game = {
    get run() { return run; },
    get state() { return state; },
    start,
    goto,
    act
  };

  wireRoom();
  persist();

  const missing = ['data', 'sim', 'render', 'sync', 'net'].filter((m) => !FS[m]);
  if (missing.length) FS.ui.notice('Some station parts did not load: ' + missing.join(', ') + '.');
  goto('title');
  requestAnimationFrame(frame);
})();
