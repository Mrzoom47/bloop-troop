/* Bloop Troop: DOM screens and play HUD. Flow and state live in main.js. */
(function () {
  'use strict';
  const FS = (globalThis.FS ||= {});

  const $ = (sel, el) => (el || document).querySelector(sel);
  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const dpr = () => Math.min(2, window.devicePixelRatio || 1);

  // Data collections may be arrays or keyed objects.
  function lookup(coll, id) {
    if (!coll || id == null) return null;
    if (typeof id === 'object') return id;
    return Array.isArray(coll) ? coll.find((x) => x.id === id) || null : coll[id] || null;
  }
  const list = (coll) => (!coll ? [] : Array.isArray(coll) ? coll : Object.values(coll));
  const diverData = (id) => lookup(FS.data?.divers, id);
  const itemData = (id) => lookup(FS.data?.items, id) || (id ? { id, name: id, desc: '', cost: 0 } : null);

  let api, root, hud, els = {}, live = [], cache = {};
  let hints = {}, hintT = 0, winded = false, idle = 0, verdict = null, lastCheck = null;
  const DESKTOP = /Electron/.test(navigator.userAgent);
  const S = 1 / 24, TAU = Math.PI * 2;
  const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

  // Your own diver, and the one the camera is on (a teammate while you are down).
  const own = (run) => run.world?.crew?.find((d) => d.isPlayer && d.slot === run.localSlot) || run.world?.crew?.[0];
  const viewed = (run) => run.viewing || own(run);
  const nameOf = (d) => (d.isPlayer && d.name) || diverData(d.id)?.name || cap(d.id);
  const andList = (names) => (names.length < 2 ? names[0] || '' : names.slice(0, -1).join(', ') + ' and ' + names[names.length - 1]);
  const ownsDiver = (save, d) => !d.cost || save.unlocked.includes(d.id);

  function set(key, el, prop, val) {
    if (cache[key] === val) return;
    cache[key] = val;
    if (prop === 'text') el.textContent = val;
    else if (prop === 'html') el.innerHTML = val;
    else if (prop === 'hidden') el.hidden = val;
    else if (prop === 'class') el.className = val;
    else el.style.setProperty(prop, val);
  }

  /* ---------- small canvases (portraits, item icons) ---------- */
  function miniCanvas(canvas, size, paint) {
    canvas.width = canvas.height = Math.round(size * dpr());
    const ctx = canvas.getContext('2d');
    const render = (t) => {
      ctx.setTransform(dpr(), 0, 0, dpr(), 0, 0);
      ctx.clearRect(0, 0, size, size);
      ctx.save();
      try { paint(ctx, size, t); } catch (e) { console.warn(e); }
      ctx.restore();
    };
    render(0);
    return render;
  }

  const ANIMALS = { skerry: 'flying fish', brack: 'manatee', fenwick: 'cuttlefish', wick: 'sea bunny', bubs: 'pufferfish', tilly: 'seahorse' };
  const flipped = new Set();
  let flipFocus = null;
  const twinData = (id) => lookup(FS.data?.creatures, 'brined-' + id);
  function brinedHere(run) {
    const ids = new Set((run.world?.creatures || []).map((c) => c.id).filter((id) => String(id).startsWith('brined-')));
    return [...ids].map((id) => lookup(FS.data?.creatures, id) || { name: id, hint: '' });
  }
  // Portrait canvases are sized by the stylesheet, so read their laid-out size.
  function paintPortraits(el) {
    el.querySelectorAll('canvas[data-diver]').forEach((c) => {
      const size = c.clientWidth || 120;
      live.push(miniCanvas(c, size, (ctx, s, t) => {
        const shadow = !!c.dataset.shadow;
        FS.render?.portrait?.(ctx, c.dataset.diver, s, t, shadow);
        if (shadow) { ctx.globalCompositeOperation = 'source-in'; ctx.fillStyle = '#02090b'; ctx.fillRect(0, 0, s, s); }
      }));
    });
  }

  /* ---------- screens ---------- */
  function screen(cls, html) {
    live = [];
    lobbyKey = '';
    root.innerHTML = html ? '<section class="screen ' + cls + '">' + html + '</section>' : '';
    root.scrollTop = 0;
    const el = root.firstElementChild;
    if (el) {
      el.addEventListener('click', (e) => {
        const b = e.target.closest('[data-act]');
        if (b && !b.disabled && api.ready()) api.act(b.dataset.act, b.dataset.arg);
      });
      $('[data-focus]', el)?.focus({ preventScroll: true });
    }
    return el;
  }

  const btn = (act, label, cls, extra) =>
    '<button type="button" data-act="' + act + '" class="' + (cls || '') + '" ' + (extra || '') + '>' + label + '</button>';

  // One span per letter so each can sit on its own wobbly baseline.
  const bouncy = (word) => '<span class="word" aria-hidden="true">' +
    [...word].map((c, i) => '<span style="--i:' + i + '">' + c + '</span>').join('') + '</span>';

  /* ---------- friends and the room ---------- */
  let lobbyKey = '';
  function friends({ save, net }) {
    const busy = net.busy;
    const el = screen('shade friends',
      '<h2>Play with friends</h2>' +
      (net.error ? '<p class="trouble" role="alert">' + esc(net.error) + '</p>' : '') +
      (busy
        ? '<p class="busy" role="status">' + esc(busy) + '</p>' + btn('cancel', 'Cancel', 'dark', 'data-focus')
        : '<div class="plate dark joinbox"><label>Your name<input id="f-name" type="text" maxlength="16" autocomplete="off" spellcheck="false" value="' + esc(save.name) + '"></label>' +
          btn('host', 'Host a room', 'primary', 'data-focus') +
          '<div class="or"><span>or join a friend</span></div>' +
          '<label>Join with a code<input id="f-code" class="codein" type="text" maxlength="12" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="ABC DEF" value="' + esc(net.code || '') + '"></label>' +
          btn('join', 'Join', '') + '</div>' +
          '<p class="small">Friends connect directly to each other, so only share your code with people you trust.</p>' +
          btn('title', 'Back', 'dark')));
    if (busy) return;
    const name = $('#f-name', el), code = $('#f-code', el), join = $('[data-act="join"]', el);
    join.dataset.arg = code.value;
    name.addEventListener('input', () => api.setting('name', name.value));
    code.addEventListener('input', () => { join.dataset.arg = code.value; api.act('typed', code.value); });
    code.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.repeat) api.act('join', code.value); });
    name.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.repeat) code.focus(); });
    // After a bad code the field is ready for another try.
    if (net.error && net.code) { code.focus(); code.select(); }
  }

  function lobby({ save, net }) {
    const room = net.room;
    if (!room) return;
    const host = room.role === 'host';
    const me = room.players.find((p) => p.slot === room.slot);
    const divers = list(FS.data?.divers);
    const used = new Set(room.players.filter((p) => p !== me).map((p) => p.diver));
    const open = divers.filter((d) => !used.has(d.id));
    const mine = open.filter((d) => room.all || ownsDiver(save, d));
    const may = new Set((mine.length ? mine : open).map((d) => d.id));
    const waiting = room.players.filter((p) => !p.ready);
    const key = JSON.stringify([room.code, room.slot, room.locked, room.phase, room.all, net.copied, room.players.map((p) => [p.slot, p.name, p.diver, p.ready])]);
    if (key === lobbyKey && $('.lobby', root)) {
      for (const p of room.players) {
        const el = $('[data-ping="' + p.slot + '"]', root);
        if (el) el.textContent = pingText(p);
      }
      return;
    }
    const focused = document.activeElement?.dataset?.act ? [document.activeElement.dataset.act, document.activeElement.dataset.arg] : null;
    const plates = [0, 1, 2, 3].map((slot) => {
      const p = room.players.find((x) => x.slot === slot);
      if (!p) return '<div class="seat empty"><span>' + (room.locked ? 'Room locked' : 'Waiting for a friend') + '</span></div>';
      const d = diverData(p.diver);
      return '<div class="seat plate' + (p === me ? ' you' : '') + '"><canvas data-diver="' + esc(p.diver || 'skerry') + '" aria-hidden="true"></canvas>' +
        '<b>' + esc(p.name) + '</b><span>' + esc(d?.name || 'Choosing') + '</span>' +
        '<span class="state' + (p.ready ? ' ok' : '') + '">' + (slot === 0 ? 'Host' : p.ready ? 'Ready' : 'Not ready') + (p === me ? ' (you)' : '') + '</span>' +
        '<span class="ping" data-ping="' + slot + '">' + pingText(p) + '</span>' +
        (host && slot ? btn('kick', 'Kick', 'dark', 'data-arg="' + slot + '"') : '') + '</div>';
    }).join('');
    const picks = divers.map((d) => {
      const taken = used.has(d.id), can = may.has(d.id);
      return '<button type="button" class="choice" data-act="roompick" data-arg="' + esc(d.id) + '" aria-pressed="' + (me?.diver === d.id) + '"' + (can && room.phase !== 'dive' ? '' : ' disabled') + '>' +
        '<canvas data-diver="' + esc(d.id) + '" aria-hidden="true"></canvas><b>' + esc(d.name.split(' ').pop()) + '</b><span>' + (taken ? 'Taken' : can ? esc(d.role) : 'Locked') + '</span></button>';
    }).join('');
    const ability = diverData(me?.diver);
    const status = room.phase !== 'lobby' ? 'The crew is mid-shift. You join them at the next depth.'
      : host ? (room.players.length < 2 ? 'Send the code to your friends. You can also start now with a crew of helpers.' : waiting.length ? 'Waiting for ' + andList(waiting.map((p) => p.name)) + ' to ready up.' : 'Everyone is ready.')
        : me?.ready ? 'Waiting for the host to start.' : 'Pick your diver, then press Ready.';
    const el = screen('shade lobby',
      '<div class="codebar"><span class="small">Room code</span><strong class="code">' + esc(FS.net.formatCode(room.code)) + '</strong>' +
      btn('copy', net.copied ? 'Copied' : 'Copy', '', 'data-focus') + '</div>' +
      '<div class="seats">' + plates + '</div>' +
      '<div class="picks" role="group" aria-label="Pick your diver">' + picks + '</div>' +
      (ability?.ability ? '<p class="small"><strong>' + esc(cap(ability.ability.name)) + '.</strong> ' + esc(ability.ability.desc) + '</p>' : '') +
      '<p role="status">' + esc(status) + '</p>' +
      '<div class="row">' + btn('leave', host ? 'Close room' : 'Leave', 'dark') +
      (host ? btn('lockroom', room.locked ? 'Unlock room' : 'Lock room', 'dark') + btn('begin', 'Start', 'primary', room.players.length > 1 && waiting.length ? 'disabled' : '')
        : btn('ready', me?.ready ? 'Not ready' : 'Ready', 'primary', room.phase === 'lobby' ? '' : 'disabled')) +
      '</div>');
    lobbyKey = key;
    paintPortraits(el);
    if (focused) $('[data-act="' + focused[0] + '"]' + (focused[1] !== undefined ? '[data-arg="' + focused[1] + '"]' : ''), el)?.focus({ preventScroll: true });
  }
  const pingText = (p) => (p.slot ? (p.ping ? p.ping + ' ms' : 'connecting') : 'hosting');

  /* The shared supply locker: one pot of brass, everyone's choices in view. */
  function sharedLocker({ run, net }) {
    const shop = net.shop, room = net.room;
    if (!shop || !room) return;
    const host = room.role === 'host', slot = room.slot;
    const names = new Map(run.world.crew.filter((d) => d.isPlayer).map((d) => [d.slot, d.name]));
    const perms = new Set(list(FS.data?.items).filter((i) => i.kind === 'perm').map((i) => i.id));
    const boughtBy = (id) => Object.keys(shop.bought).filter((s) => shop.bought[s].includes(id)).map(Number);
    const held = shop.items[slot];
    const cards = shop.offers.map((id) => {
      const it = itemData(id), perm = perms.has(id), who = boughtBy(id);
      // Alone in the room, the shop sells as it does solo.
      const done = names.size > 1 && (perm ? who.length > 0 : who.includes(slot));
      const maxed = id === 'extraseal' && (shop.perms.extraseal || 0) >= 2;
      const poor = shop.brass < it.cost, same = !perm && held === id;
      const label = done ? 'Bought' : maxed ? 'Fully fitted' : same ? 'Already holding' : poor ? it.cost + ' brass, short' : 'Buy for ' + it.cost;
      const note = perm ? 'For the whole crew, all shift.' : held && held !== id ? 'Replaces your ' + itemData(held).name + '.' : 'One use, for you.';
      return '<div class="plate offer"><canvas data-item="' + esc(id) + '" aria-hidden="true"></canvas><h3>' + esc(it.name) + '</h3><p>' + esc(it.desc) + '</p><small>' + esc(note) + '</small>' +
        '<small class="who">' + (who.length ? 'Bought by ' + esc(andList(who.map((s) => names.get(s) || 'a diver'))) : '&nbsp;') + '</small>' +
        btn('buy', label, done ? 'dark' : '', 'data-arg="' + esc(id) + '"' + (done || maxed || same || poor ? ' disabled' : '')) + '</div>';
    }).join('');
    const crew = [...names].map(([s, n]) => '<li><b>' + esc(n) + (s === slot ? ' (you)' : '') + '</b> ' +
      esc(shop.items[s] ? 'holds ' + itemData(shop.items[s]).name : 'holds nothing') + '</li>').join('');
    const focused = document.activeElement?.dataset?.act ? [document.activeElement.dataset.act, document.activeElement.dataset.arg] : null;
    const el = screen('shade locker',
      '<h2>Supply locker</h2>' +
      '<div class="tally"><span>Depth cleared<span class="num">' + run.depth + '</span></span><span>Shared brass<span class="num">' + shop.brass + '</span></span></div>' +
      '<div class="offers">' + cards + '</div><ul class="choices">' + crew + '</ul>' +
      (host ? btn('descend', 'Descend to depth ' + (run.depth + 1), 'primary', 'data-focus') : '') +
      '<p class="countdown" role="status">' + (host ? 'Leaves by itself in ' : 'The host leads the way. Leaving in ') + '<span class="num">' + shop.left + '</span> s</p>' +
      btn('pause', 'Menu', 'dark'));
    el.querySelectorAll('canvas[data-item]').forEach((c) => miniCanvas(c, 72, (ctx, s) => FS.render?.itemIcon?.(ctx, c.dataset.item, s)));
    if (focused) $('[data-act="' + focused[0] + '"]' + (focused[1] !== undefined ? '[data-arg="' + focused[1] + '"]' : ''), el)?.focus({ preventScroll: true });
  }

  const screens = {
    friends, lobby,

    title({ save, net }) {
      screen('title',
        '<p class="sign">Undertow Station: cheerful divers wanted</p>' +
        '<h1 aria-label="Bloop Troop">' + bouncy('Bloop') + ' ' + bouncy('Troop') + '</h1>' +
        (net?.error ? '<p class="trouble" role="alert">' + esc(net.error) + '</p>' : '') +
        '<div class="row">' + btn('crew', 'Start shift', 'primary', 'data-focus') + btn('friends', 'Play with friends') + btn('help', 'How to play') + btn('settings', 'Settings', 'dark') + (DESKTOP ? btn('quit', 'Quit', 'dark') : '') + '</div>' +
        (save.best ? '<p class="best">Deepest depth cleared: ' + save.best + '</p>' : ''));
    },

    crew({ save, selected }) {
      const divers = list(FS.data?.divers);
      const owned = (d) => !d.cost || save.unlocked.includes(d.id);
      const sel = diverData(selected) || divers[0];
      const bar = (label, v) => '<span class="stat"><span>' + label + '</span><i style="--v:' + Math.round(clamp(v, 0.08, 1) * 100) + '%"></i></span>';
      const cards = divers.map((d) => {
        const met = (save.met || []).includes(d.id), twin = twinData(d.id), back = flipped.has(d.id);
        const role = (d.animal || ANIMALS[d.id] || '');
        const face = back
          ? '<canvas data-diver="brined-' + esc(d.id) + '"' + (met ? '' : ' data-shadow="1"') + ' class="' + (met ? 'dark' : 'shadow') + '" aria-hidden="true"></canvas>' +
            '<span class="info">' + (met
              ? '<b>' + esc(twin?.name || 'Brined ' + d.name.split(' ').pop()) + '</b><span class="warn">' + esc(twin?.hint || 'It remembers how you move.') + '</span>'
              : '<b>Not met yet</b><span>Something down there remembers ' + esc(d.name) + '.</span>') + '</span>'
          : '<canvas data-diver="' + esc(d.id) + '" aria-hidden="true"></canvas><span class="info">' +
            '<b>' + esc(d.name) + '</b><span class="kind">' + esc(cap(role)) + (role ? ', ' : '') + esc(role ? d.role.toLowerCase() : d.role) + '</span>' +
            (d.blurb ? '<span class="blurb">' + esc(d.blurb) + '</span>' : '') +
            '<span class="stats5">' + bar('Seals', d.seals / 4) + bar('Speed', (d.speed - 120) / 60) + bar('Crank', d.crank / 1.3) + bar('Air', d.air / 120) + bar('Quiet', (1.35 - d.quiet) / 0.7) + '</span>' +
            '<span class="ability"><strong>' + esc(cap(d.ability?.name || d.ability?.id)) + '.</strong> ' + esc(d.ability?.desc) + '</span>' +
            '<span class="' + (owned(d) ? 'free' : 'lock') + '">' + (owned(d) ? (d.cost ? 'Unlocked' : 'On the crew') : 'Locked, ' + d.cost + ' brass') + '</span></span>';
        return '<div class="card6' + (back ? ' back' : '') + (d === sel ? ' on' : '') + '">' +
          '<button type="button" class="diver" data-act="pick" data-arg="' + esc(d.id) + '" aria-pressed="' + (d === sel) + '"' + (d === sel && !flipFocus ? ' data-focus' : '') + '>' + face + '</button>' +
          '<button type="button" class="flip" data-flip="' + esc(d.id) + '" aria-label="' + (back ? 'Show ' + esc(d.name) : 'Show the Brined twin of ' + esc(d.name)) + '"' + (flipFocus === d.id ? ' data-focus' : '') + '>' + (back ? 'Diver' : 'Twin') + '</button></div>';
      }).join('');
      flipFocus = null;
      let go = '';
      if (sel) {
        go = owned(sel)
          ? btn('dive', 'Dive as ' + esc(sel.name), 'primary', 'data-arg="' + esc(sel.id) + '"')
          : btn('unlock', save.bank >= sel.cost ? 'Unlock for ' + sel.cost + ' brass' : 'Need ' + (sel.cost - save.bank) + ' more brass', 'primary',
            'data-arg="' + esc(sel.id) + '"' + (save.bank >= sel.cost ? '' : ' disabled'));
      }
      const el = screen('shade crew',
        '<h2>Who is getting wet?</h2><div class="roster">' + (cards || '<p>The troop has wandered off.</p>') + '</div>' +
        '<div class="crewfoot">' + btn('back', 'Back', 'dark') + '<p>Banked brass: <strong>' + save.bank + '</strong></p>' + go + '</div>');
      el.querySelectorAll('[data-flip]').forEach((b) => b.addEventListener('click', () => {
        const id = b.dataset.flip;
        if (!flipped.delete(id)) flipped.add(id);
        flipFocus = id;
        screens.crew({ save, selected });
      }));
      paintPortraits(el);
    },

    card({ run }) {
      const depth = run.depth;
      const mod = lookup(FS.data?.modifiers, run.world?.modifier);
      const fresh = list(FS.data?.creatures).filter((c) => c.firstDepth === depth && !c.brined && !String(c.id).startsWith('brined-'));
      const brined = brinedHere(run);
      screen('card',
        '<h2>Depth ' + depth + '</h2>' +
        '<p>Crank ' + (run.world?.need ?? 'the') + ' pumps, then get back to the bell.</p>' +
        '<div class="notes">' +
        brined.map((c) => '<div class="plate dark brined"><h3>' + esc(c.name) + ' is down here</h3><p>' + esc(c.hint) + '</p></div>').join('') +
        (mod && mod.id !== 'none' ? '<div class="plate dark"><h3>' + esc(mod.name) + '</h3><p>' + esc(mod.desc) + '</p></div>' : '') +
        fresh.map((c) => '<div class="plate"><h3>New neighbour: ' + esc(c.name) + '</h3><p>' + esc(c.hint) + '</p></div>').join('') +
        '</div><p class="loading" role="status">Flooding the corridors</p>')
        .addEventListener('click', () => api.act('skipcard'));
    },

    locker(ctx) {
      const { run, offers, sold, net } = ctx;
      if (net?.room) return sharedLocker(ctx);
      const slot = run.item ? itemData(run.item) : null;
      const player = run.world?.crew?.[0];
      const cards = offers.map((id) => {
        const it = itemData(id);
        const maxed = id === 'extraseal' && (run.perms?.extraseal || 0) >= 2;
        const done = sold.includes(id);
        const poor = run.brass < it.cost;
        const label = done ? 'Bought' : maxed ? 'Fully fitted' : poor ? it.cost + ' brass, short' : 'Buy for ' + it.cost;
        const note = it.kind === 'perm' ? 'Lasts the whole shift.' + (run.perms?.[id] ? ' Owned: ' + run.perms[id] + '.' : '')
          : slot && slot.id !== id ? 'Replaces your ' + slot.name + '.' : 'One use, fills the item slot.';
        return '<div class="plate offer"><canvas data-item="' + esc(id) + '" aria-hidden="true"></canvas><h3>' + esc(it.name) + '</h3><p>' + esc(it.desc) + '</p><small>' + esc(note) + '</small>' +
          btn('buy', label, done ? 'dark' : '', 'data-arg="' + esc(id) + '"' + (done || maxed || poor ? ' disabled' : '')) + '</div>';
      }).join('');
      const el = screen('shade',
        '<h2>Supply locker</h2>' +
        '<div class="tally"><span>Depth cleared<span class="num">' + run.depth + '</span></span><span>Brass<span class="num">' + run.brass + '</span></span>' +
        (player ? '<span>Seals<span class="num">' + player.seals + '/' + player.maxSeals + '</span></span>' : '') + '</div>' +
        '<p>Item slot: <strong>' + esc(slot ? slot.name : 'empty') + '</strong></p>' +
        '<div class="offers">' + cards + '</div>' +
        btn('descend', 'Descend to depth ' + (run.depth + 1), 'primary', 'data-focus'));
      el.querySelectorAll('canvas[data-item]').forEach((c) => miniCanvas(c, 72, (ctx, s) => FS.render?.itemIcon?.(ctx, c.dataset.item, s)));
    },

    over({ run, save, result, caughtBy, net }) {
      const s = run.stats || {};
      // Only name a catcher when a catch is what ended the shift.
      const caught = String(run.lostBy || caughtBy || '');
      const twin = caught.startsWith('brined-') && own(run)?.seals <= 0 ? lookup(FS.data?.creatures, caught) || { name: 'A Brined diver', hint: '' } : null;
      const row = (k, v) => '<dt>' + k + '</dt><dd>' + v + '</dd>';
      const el = screen('shade over',
        '<h2>Shift over!</h2><p class="lede">' + esc(twin ? twin.name + ' caught you.' : run.lostReason || 'That is a wrap.') + '</p>' +
        (twin ? '<div class="caught"><canvas data-diver="' + esc(caught) + '" class="dark" aria-hidden="true"></canvas><p>' + esc(twin.hint) + '</p></div>' : '') +
        '<dl class="plate stats">' + row('Depth reached', run.depth) + row('Depths cleared', result.cleared) + row('Pumps cranked', s.pumps || 0) +
        row('Perfect checks', s.perfect || 0) + row('Seals broken', s.hits || 0) + row('Brass earned', result.earned) +
        row('Brass banked', '+' + result.banked) + row('Bank total', save.bank) + row('Best depth', save.best) + '</dl>' +
        (net?.room
          ? '<div class="row">' + (net.room.role === 'host' ? btn('tolobby', 'Back to the room', 'primary', 'data-focus') : '<p>Waiting for the host to reopen the room.</p>') + btn('leave', net.room.role === 'host' ? 'Close room' : 'Leave', 'dark') + '</div>'
          : '<div class="row">' + btn('again', 'Dive again', 'primary', 'data-focus') + btn('crew', 'Change diver') + btn('title', 'Title', 'dark') + '</div>'));
      paintPortraits(el);
    },

    pause({ run, net }) {
      if (net?.room) {
        const host = net.room.role === 'host';
        screen('shade',
          '<h2>Menu</h2><p><strong>The dive keeps going while this is open.</strong></p>' +
          '<p>Room ' + esc(FS.net.formatCode(net.room.code)) + ', depth ' + (run?.depth ?? 1) + '.</p>' +
          btn('resume', 'Back to the dive', 'primary', 'data-focus') +
          '<div class="row">' + btn('help', 'How to play') + btn('settings', 'Settings') + btn('leave', host ? 'Close room' : 'Leave room', 'dark') + '</div>' +
          (host ? '<p class="small">Closing the room ends the shift for everyone. Each diver keeps their share of the brass.</p>' : ''));
        return;
      }
      screen('shade',
        '<h2>Paused</h2><p>Depth ' + (run?.depth ?? 1) + '. The pumps can wait.</p>' +
        btn('resume', 'Resume', 'primary', 'data-focus') +
        '<div class="row">' + btn('help', 'How to play') + btn('settings', 'Settings') + btn('abandon', 'Call it a day', 'dark') + '</div>');
    },

    help() {
      const sec = (h, p) => '<div class="plate"><h3>' + h + '</h3><p>' + p + '</p></div>';
      const keys = [['Move', 'WASD or arrows'], ['Look and aim lamp', 'Mouse'], ['Sprint', 'Shift'], ['Sneak', 'C'], ['Lock on to a pump', 'E'], ['Leave the bell early', 'E'], ['Gauge check', 'Space'], ['Ability', 'Q'], ['Use item', 'F'], ['Pause', 'Esc or P']];
      screen('shade howto',
        '<h2>How to play</h2><div class="help">' +
        sec('The job', 'Sidle up to a sleepy pump and lock on; you crank hands-free while you watch your back. Get enough going and the alarm rings: hop in the diving bell before it leaves.') +
        sec('Gauge checks', 'While you crank, a needle sweeps a dial. Press check inside the band for a boost, dead centre for brass. A miss loses progress and makes noise.') +
        sec('Staying dry-ish', 'A bump usually pops a seal. Run out and your shift is done. Sprinting is loud and burns air. Sneak to stay quiet; sneak or hold still in weed to hide.') +
        '<div class="plate"><h3>Controls</h3><table>' + keys.map((k) => '<tr><th>' + k[0] + '</th><td>' + k[1] + '</td></tr>').join('') +
        '</table><p>Click the view to capture the mouse, or drag to look around.</p></div>' +
        sec('The Brined', 'Stay down too long and the sea moves in. Those divers are Brined now. They remember how you move.') + '</div>' +
        btn('back', 'Back', 'primary', 'data-focus'));
    },

    settings({ save }) {
      const range = (label, key, min, max, step, value, extra) =>
        '<label>' + label + '<input type="range" min="' + min + '" max="' + max + '" step="' + step + '" value="' + value + '" data-set="' + key + '"' + (extra || '') + '></label>';
      const box = (label, key) => '<label>' + label + '<input type="checkbox" data-set="' + key + '"' + (save[key] ? ' checked' : '') + '></label>';
      const el = screen('shade',
        '<h2>Settings</h2><div class="plate settings">' +
        range('Volume', 'volume', 0, 100, 1, Math.round(save.volume * 100), ' data-focus') +
        box('Mute sound', 'muted') + box('Screen shake and slow motion', 'shake') +
        range('Mouse sensitivity', 'sens', 0.2, 3, 0.1, save.sens) +
        box('Invert up and down', 'invertY') +
        range('Field of view', 'fov', 55, 90, 1, save.fov) +
        '<label>Picture quality<select data-set="quality">' +
        ['low', 'medium', 'high'].map((q) => '<option value="' + q + '"' + (q === save.quality ? ' selected' : '') + '>' + cap(q) + '</option>').join('') +
        '</select></label></div>' + btn('back', 'Back', 'primary'));
      el.addEventListener('input', (e) => {
        const t = e.target, k = t.dataset.set;
        if (!k) return;
        api.setting(k, t.type === 'checkbox' ? t.checked : k === 'volume' ? t.value / 100 : k === 'quality' ? t.value : Number(t.value));
      });
    },

    play() { screen('', ''); }
  };

  function cap(s) { s = String(s ?? ''); return s ? s[0].toUpperCase() + s.slice(1) : s; }

  /* ---------- HUD ---------- */
  function buildHud() {
    hud.innerHTML =
      '<canvas class="h-overlay" aria-hidden="true"></canvas>' +
      '<div class="h-vitals tag"><div class="h-seals"></div><div class="h-air"><b></b></div><div class="h-airlabel">Air</div></div>' +
      '<div class="h-top"><div class="h-pumps tag">Pumps <span class="num"></span></div><div class="h-alarm" hidden><span class="num"></span><span></span></div></div>' +
      '<div class="h-right"><div class="h-brass tag">Brass <span class="num"></span></div><button type="button" class="dark h-pause">Pause (P)</button></div>' +
      '<div class="h-crew"></div>' +
      '<div class="h-tune tag" hidden></div><div class="h-gear"><div class="h-slot h-item tag"><kbd>F</kbd><canvas aria-hidden="true"></canvas><span></span></div>' +
      '<div class="h-slot h-ability tag"><kbd>Q</kbd><span class="num"></span><span></span></div></div>' +
      '<div class="h-lock tag" hidden>Click to look around</div><div class="h-say"><div class="h-hint" role="status" hidden></div><div class="h-prompt tag" hidden></div></div>';
    els = {
      overlay: $('.h-overlay', hud), lock: $('.h-lock', hud),
      seals: $('.h-seals', hud), air: $('.h-air', hud), airFill: $('.h-air b', hud), airLabel: $('.h-airlabel', hud),
      pumps: $('.h-pumps .num', hud), alarm: $('.h-alarm', hud), alarmNum: $('.h-alarm .num', hud), alarmText: $('.h-alarm span+span', hud),
      brass: $('.h-brass .num', hud), crew: $('.h-crew', hud), itemIcon: $('.h-item canvas', hud), itemName: $('.h-item span', hud),
      ability: $('.h-ability', hud), abilityNum: $('.h-ability .num', hud), abilityName: $('.h-ability .num+span', hud),
      hint: $('.h-hint', hud), prompt: $('.h-prompt', hud), tune: $('.h-tune', hud)
    };
    $('.h-pause', hud).addEventListener('click', (e) => { e.currentTarget.blur(); api.act('pause'); });
  }

  function resetHud() {
    cache = {}; hints = {}; hintT = 0; winded = false; idle = 0; verdict = null;
    if (els.hint) { els.hint.hidden = true; els.prompt.hidden = true; els.alarm.hidden = true; }
  }

  function hint(key, text, secs) {
    if (!api.coaching() || hints[key]) return;
    hints[key] = true;
    els.hint.textContent = text;
    cache.hintHidden = undefined;
    els.hint.hidden = false;
    hintT = secs || 6;
  }

  /* ---------- overlay: compass, gauge dial, arrows and warnings ---------- */
  const BONE = '#efe3c8', CORAL = '#ff5a3c', INK = '#021013', CYAN = '#7df9ff', ACID = '#e8ff5a';
  const FONT = '"Bahnschrift Condensed","Bahnschrift","Arial Narrow",sans-serif';

  function label(g, text, x, y, size, color) {
    g.font = '700 ' + size + 'px ' + FONT;
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.lineWidth = 4; g.strokeStyle = INK; g.strokeText(text, x, y);
    g.fillStyle = color; g.fillText(text, x, y);
  }
  function marker(g, x, y, kind) {
    g.beginPath();
    if (kind === 'bell') { g.arc(x, y + 2, 8, Math.PI, 0); g.lineTo(x + 9, y + 7); g.lineTo(x - 9, y + 7); }
    else { g.moveTo(x, y - 8); g.lineTo(x + 7, y); g.lineTo(x, y + 8); g.lineTo(x - 7, y); }
    g.closePath();
    g.lineWidth = 3; g.strokeStyle = INK; g.stroke();
    g.fillStyle = kind === 'bell' ? ACID : CORAL; g.fill();
  }

  // Who is who. People are named through walls; helpers only when in view and close.
  function nameTags(g, run, p) {
    for (const d of run.world.crew) {
      if (d === p || (d.aboard && run.phase !== 'alarm')) continue;
      const at = FS.render.overhead?.(d);
      if (!at) continue;
      if (!d.isPlayer && (Math.hypot(d.x - p.x, d.y - p.y) > 420 || !FS.sim.lineOfSight(run.world, p.x, p.y, d.x, d.y))) continue;
      label(g, String(nameOf(d)) + (d.down ? ' (down)' : ''), at.x, at.y, d.isPlayer ? 18 : 14, d.down ? CORAL : d.isPlayer ? CYAN : BONE);
    }
  }

  function compass(g, W, run, p, yaw) {
    const w = Math.min(480, W - 24), x0 = (W - w) / 2, y = 10, h = 46, span = Math.PI / 2;
    g.fillStyle = 'rgba(2,16,19,.84)'; g.fillRect(x0, y, w, h);
    g.lineWidth = 3; g.strokeStyle = BONE; g.strokeRect(x0, y, w, h);
    const xAt = (rel) => W / 2 + (rel / span) * (w / 2 - 16);
    g.fillStyle = 'rgba(239,227,200,.45)';
    for (let i = 0; i < 24; i++) {
      const rel = wrap(i * TAU / 24 - yaw);
      if (Math.abs(rel) <= span) g.fillRect(xAt(rel) - 1, y + 4, 2, i % 6 ? 6 : 11);
    }
    g.fillStyle = BONE; g.beginPath(); g.moveTo(W / 2 - 6, y + h); g.lineTo(W / 2 + 6, y + h); g.lineTo(W / 2, y + h - 7); g.fill();
    const open = run.world.pumps.filter((m) => !m.done).map((m) => ({ m, d: Math.hypot(m.x - p.x, m.y - p.y) * S })).sort((a, b) => a.d - b.d);
    // Pumps within 30 units, and always the nearest one so there is somewhere to go.
    const shown = run.phase === 'alarm' ? [] : open.filter((o, i) => i === 0 || o.d <= 30).map((o) => ({ x: o.m.x, y: o.m.y, d: o.d, kind: 'pump', near: o === open[0] }));
    const b = run.world.bell;
    if (Math.hypot(b.x - p.x, b.y - p.y) * S > 3) shown.push({ x: b.x, y: b.y, d: Math.hypot(b.x - p.x, b.y - p.y) * S, kind: 'bell', near: run.phase === 'alarm' });
    for (const s of shown.reverse()) {
      const rel = wrap(Math.atan2(s.y - p.y, s.x - p.x) - yaw);
      const off = Math.abs(rel) > span;
      const x = xAt(Math.max(-span, Math.min(span, rel)));
      marker(g, x, y + 20, s.kind);
      if (off) label(g, rel < 0 ? '<' : '>', x + (rel < 0 ? -11 : 11), y + 20, 16, BONE);
      if (s.near) label(g, (s.kind === 'bell' ? 'Bell ' : '') + Math.round(s.d) + ' m', Math.max(x0 + 28, Math.min(x0 + w - 28, x)), y + 36, 14, BONE);
    }
  }

  // Point from the screen centre toward something that is off screen.
  function edgeAt(W, H, rel, inset) {
    const sx = Math.sin(rel), sy = -Math.cos(rel);
    const room = H / 2 - inset - (sy > 0 ? Math.min(70, inset) : 0); // prompts live along the bottom
    const k = Math.min((W / 2 - inset) / Math.max(0.001, Math.abs(sx)), room / Math.max(0.001, Math.abs(sy)));
    return { x: W / 2 + sx * k, y: H / 2 + sy * k };
  }
  function arrow(g, W, H, rel, color, text) {
    const at = edgeAt(W, H, rel, 120);
    g.save(); g.translate(at.x, at.y); g.rotate(rel);
    g.beginPath(); g.moveTo(0, -24); g.lineTo(17, 4); g.lineTo(7, 4); g.lineTo(7, 18); g.lineTo(-7, 18); g.lineTo(-7, 4); g.lineTo(-17, 4); g.closePath();
    g.lineWidth = 6; g.strokeStyle = INK; g.stroke(); g.fillStyle = color; g.fill();
    g.restore();
    label(g, text, at.x, at.y + 36, 18, BONE);
  }

  function warnings(g, W, H, run, p, yaw, time) {
    for (const c of run.world.creatures) {
      if (c.state !== 'chase' && c.state !== 'windup' && c.state !== 'lunge') continue;
      const d = Math.hypot(c.x - p.x, c.y - p.y);
      if (d > 620 || (c.target && c.target !== p.id && d > 300)) continue;
      const s = FS.render.project(c.x, c.y, 1.2);
      if (s.onScreen && FS.sim.lineOfSight(run.world, p.x, p.y, c.x, c.y)) continue;
      const at = edgeAt(W, H, wrap(Math.atan2(c.y - p.y, c.x - p.x) - yaw), 8);
      const pulse = 0.65 + 0.35 * Math.sin(time / 110);
      const r = Math.min(W, H) * 0.3;
      const glow = g.createRadialGradient(at.x, at.y, 0, at.x, at.y, r);
      glow.addColorStop(0, 'rgba(255,61,70,' + 0.8 * pulse + ')');
      glow.addColorStop(1, 'rgba(255,61,70,0)');
      g.fillStyle = glow; g.fillRect(at.x - r, at.y - r, r * 2, r * 2);
      const tag = edgeAt(W, H, wrap(Math.atan2(c.y - p.y, c.x - p.x) - yaw), 56);
      label(g, '!', tag.x, tag.y, 44, BONE);
    }
  }

  function dial(g, W, H, check, alpha, tuned) {
    const now = performance.now();
    let c = null;
    if (check) c = { pos: FS.render.checkPos(check, alpha), start: check.start, width: check.width };
    else if (verdict && now - verdict.at < 800) c = verdict.check;
    if (!c) return;
    const R = Math.max(56, Math.min(92, H * 0.11)), x = W / 2, y = Math.min(H - 150, H * 0.5 + R + 110);
    const ang = (v) => Math.PI + v * Math.PI;
    g.lineCap = 'butt';
    g.beginPath(); g.arc(x, y, R + 17, Math.PI, 0); g.closePath();
    g.save();
    if (tuned) { g.shadowColor = '#ffe08a'; g.shadowBlur = 34; }
    g.fillStyle = 'rgba(2,16,19,.9)'; g.fill(); g.lineWidth = tuned ? 5 : 3; g.strokeStyle = tuned ? '#ffe08a' : BONE; g.stroke();
    g.restore();
    const arc = (a, b, color, width) => { g.beginPath(); g.arc(x, y, R, ang(a), ang(b)); g.lineWidth = width; g.strokeStyle = color; g.stroke(); };
    arc(0, 1, '#1b5a5f', 14);
    arc(c.start, c.start + c.width, BONE, 18);
    arc(c.start + c.width / 3, c.start + c.width * 2 / 3, ACID, 22);
    const a = ang(Math.min(1, c.pos));
    g.lineCap = 'round';
    for (const [w, color] of [[9, INK], [4, CORAL]]) {
      g.beginPath(); g.moveTo(x, y - 4); g.lineTo(x + Math.cos(a) * (R + 10), y - 4 + Math.sin(a) * (R + 10));
      g.lineWidth = w; g.strokeStyle = color; g.stroke();
    }
    g.beginPath(); g.arc(x, y - 4, 7, 0, TAU); g.fillStyle = BONE; g.fill();
    if (check) label(g, 'Space', x, y - R * 0.42, 18, BONE);
    else label(g, verdict.text, x, y - R * 0.42, 30, verdict.color);
  }

  function drawOverlay(run, p, view) {
    const cv = els.overlay, W = window.innerWidth, H = window.innerHeight, d = dpr();
    if (cv.width !== Math.round(W * d) || cv.height !== Math.round(H * d)) { cv.width = Math.round(W * d); cv.height = Math.round(H * d); }
    const g = cv.getContext('2d');
    g.setTransform(d, 0, 0, d, 0, 0);
    g.clearRect(0, 0, W, H);
    if (!FS.render?.project) return;
    const yaw = FS.render.yaw();
    if (run.shared) nameTags(g, run, p);
    warnings(g, W, H, run, p, yaw, performance.now());
    compass(g, W, run, p, yaw);
    const to = (t, color, text) => {
      if (FS.render.project(t.x, t.y, 1.5).onScreen) return;
      arrow(g, W, H, wrap(Math.atan2(t.y - p.y, t.x - p.x) - yaw), color, text);
    };
    if (run.phase === 'alarm' && !p.aboard) to(run.world.bell, ACID, 'Bell');
    else if (run.phase === 'dive' && idle > 20) {
      const near = run.world.pumps.filter((m) => !m.done).sort((a, b) => Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(b.x - p.x, b.y - p.y))[0];
      if (near) to(near, CORAL, 'Pump');
    }
    dial(g, W, H, ownCheck(run), view.alpha, run.world.tune > 0);
  }

  // Your own gauge check; in a shared dive every cranker has their own.
  function ownCheck(run) {
    const slot = run.localSlot ?? 0;
    for (const m of run.world.pumps) {
      const c = m.checks ? m.checks[slot] : m.check;
      if (c) return c;
    }
    return null;
  }

  function updateHud(run, dt, view) {
    const w = run.world, me = w && own(run);
    if (!me) return;
    const p = viewed(run), watching = p !== me;
    idle = p.cranking ? 0 : idle + dt;
    drawOverlay(run, p, view);
    set('lockHidden', els.lock, 'hidden', !!view.locked);

    // The suit readouts are always your own, also while watching a teammate.
    const max = Math.max(me.maxSeals || 0, me.seals || 0);
    set('seals', els.seals, 'html', Array.from({ length: max }, (_, i) => '<i class="' + (i < me.seals ? 'on' : '') + '"></i>').join(''));
    els.seals.setAttribute('aria-label', me.seals + ' of ' + max + ' seals');
    const air = clamp((me.air || 0) / (me.maxAir || 1), 0, 1);
    if (air <= 0.005) winded = true; else if (air >= 0.25) winded = false;
    set('air', els.airFill, 'width', Math.round(air * 100) + '%');
    set('winded', els.air, 'class', winded ? 'h-air winded' : 'h-air');
    set('airl', els.airLabel, 'text', winded ? 'Winded, catch your breath' : me.slow > 0 ? 'Air, stung and slowed' : me.hidden ? 'Air, hidden' : 'Air');

    set('pumps', els.pumps, 'text', (w.done ?? 0) + '/' + (w.need ?? 0));
    set('brass', els.brass, 'text', String(run.brass ?? 0));

    const alarm = run.phase === 'alarm';
    set('alarmHidden', els.alarm, 'hidden', !alarm);
    if (alarm) {
      const left = Math.max(0, Math.ceil(w.alarmT));
      set('alarmNum', els.alarmNum, 'text', String(left));
      set('alarmText', els.alarmText, 'text', me.aboard ? 'You are aboard' : 'Bell leaves soon');
      set('urgent', els.alarm, 'class', left <= 10 ? 'h-alarm urgent' : 'h-alarm');
    }

    set('crew', els.crew, 'html', w.crew.filter((c) => c !== me).map((c) => {
      const name = nameOf(c);
      const state = c.down ? 'down' : c.aboard ? 'aboard' : c.cranking ? 'cranking' : c.seals + (c.seals === 1 ? ' seal' : ' seals');
      return '<div class="tag ' + (c.down ? 'down' : c.aboard ? 'aboard' : '') + '">' + esc(name) + ': ' + state + '</div>';
    }).join(''));

    const held = (me.item !== undefined ? me.item : run.item) || '';
    const item = held ? itemData(held) : null;
    if (cache.item !== held) {
      cache.item = held;
      els.itemName.textContent = item ? item.name : 'No item';
      miniCanvas(els.itemIcon, 34, (ctx, s) => { if (item) FS.render?.itemIcon?.(ctx, held, s); });
    }
    const tune = Math.max(0, w.tune || 0);
    set('tuneHidden', els.tune, 'hidden', !(tune > 0));
    if (tune > 0) set('tune', els.tune, 'text', 'Fine tune: ' + Math.ceil(tune) + ' s');

    const ab = diverData(me.id)?.ability;
    const cd = Math.max(0, me.abilityCd || 0);
    set('abName', els.abilityName, 'text', cap(ab?.name || ab?.id || 'Ability'));
    set('abNum', els.abilityNum, 'text', cd > 0 ? String(Math.ceil(cd)) : 'Ready');
    set('abCd', els.ability, '--cd', Math.round(clamp(cd / (ab?.cd || 1), 0, 1) * 360) + 'deg');

    // bottom prompt
    const pumps = w.pumps || [];
    const near = pumps.find((pm) => !pm.done && Math.hypot(pm.x - p.x, pm.y - p.y) <= 62);
    const locked = p.lock ? pumps[p.lock.pump] : null;
    const live = ownCheck(run);
    if (live) lastCheck = { pos: live.pos, start: live.start, width: live.width };
    const checking = !!live;
    const sonar = (w.creatures || []).some((c) => c.id === 'brined-fenwick' && c.state === 'ping' && Math.hypot(c.x - p.x, c.y - p.y) < 560);
    let say = '';
    const out = w.crew.filter((c) => c !== me && !c.down && !c.aboard);
    if (me.down) {
      say = 'You are down. ' + (watching ? 'Watching ' + nameOf(p) + '. Left and right to switch. ' : '') + 'You return at the next depth.';
    } else if (sonar) say = 'Sonar ring. Stand still!';
    else if (checking) say = hintT > 0 ? '' : 'Press Space when the needle is in the band'; // the first-dive tip already says it
    else if (alarm && p.aboard) {
      const people = out.filter((c) => c.isPlayer);
      say = people.length ? 'Waiting for ' + andList(people.map(nameOf)) : out.length ? 'Press E to leave now, or wait for your crew' : 'All aboard';
    } else if (locked) say = (p.cranking ? 'Cranking ' + Math.floor((locked.progress || 0) * 100) + '%. ' : '') + 'Move or press E to let go';
    else if (alarm) say = 'Get back to the bell';
    else if (near) say = 'E: lock on';
    set('promptHidden', els.prompt, 'hidden', !say);
    set('promptWarn', els.prompt, 'class', sonar ? 'h-prompt tag warn' : 'h-prompt tag');
    set('prompt', els.prompt, 'text', say);

    // first-dive coaching
    if (hintT > 0) { hintT -= dt; if (hintT <= 0) els.hint.hidden = true; }
    if (hintT <= 0) hint('crank', 'Follow the coral diamond on the compass. Stand beside the pump and press E to lock on and wake it up.', 8);
    if (hints.crank && hintT <= 0 && (w.creatures || []).some((c) => Math.hypot(c.x - p.x, c.y - p.y) < 340)) sneakHint();
  }

  function sneakHint() {
    hint('sneak', 'You have company. Hold C to sneak. Sneaking in weed hides you.', 7);
  }

  function onEvent(ev) {
    if (!ev) return;
    const result = { checkperfect: ['Perfect!', ACID], checkgood: ['Good', CYAN], checkfail: ['Missed', CORAL] }[ev.type];
    if (result && lastCheck) verdict = { text: result[0], color: result[1], check: lastCheck, at: performance.now() };
    if (ev.type === 'checkstart') hint('check', 'Gauge check: press Space while the needle is in the band.', 5);
    else if (ev.type === 'spotted') sneakHint();
    else if (ev.type === 'alarm' || ev.type === 'bellopen') hint('bell', 'The bell is open. Follow the arrow and get inside before the count runs out.', 7);
  }

  FS.ui = {
    init(hooks) {
      api = hooks;
      root = $('#screens'); hud = $('#hud');
      buildHud();
    },
    show(name, ctx) { (screens[name] || screens.title)(ctx); },
    // Countdown in the shared locker, without rebuilding the screen.
    tick(left) { const n = $('.countdown .num', root); if (n) n.textContent = left; },
    setPlaying(showHud) { hud.hidden = !showHud; },
    loaded() { const l = $('.loading', root); if (l) l.textContent = 'Click or press Space to dive'; },
    resetHud, updateHud, onEvent,
    frame(t) { for (const f of live) f(t); },
    notice(text) { $('#notice').textContent = text || ''; }
  };
})();
