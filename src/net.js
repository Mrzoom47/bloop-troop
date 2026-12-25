/* Bloop Troop: private rooms. A host and up to three guests over WebRTC (PeerJS).
   Nothing here contacts a server until host() or join() is called. Everything received is untrusted. */
(function () {
  'use strict';
  const FS = (globalThis.FS ||= {});

  const PROTO = 1, PREFIX = 'blooptroop1-', ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
  const MAX_BYTES = 65536, RATE = 60, HANDSHAKE_MS = 8000, SILENT_MS = 12000, MAX_PLAYERS = 4;
  const PHASES = ['lobby', 'dive', 'shop', 'over'];

  const MESSAGES = {
    badcode: 'No room has that code. Check it with your host.',
    code: 'A room code has 6 letters and numbers, like ABC DEF.',
    name: 'Type a name first.',
    full: 'That room is full. Four divers is the limit.',
    locked: 'The host has locked that room.',
    version: 'Your game and the host\'s are different versions. Both of you need the same one.',
    offline: 'No internet connection. Solo shifts still work.',
    server: 'The matchmaking service did not answer. Check your internet connection and try again.',
    strict: 'Could not connect. A strict network (school, work or some routers) is blocking the direct connection. Try another network.',
    banned: 'The host removed you from that room, so you cannot rejoin it.',
    kicked: 'The host removed you from the room.',
    hostleft: 'The host left the room.',
    lost: 'The connection to the host was lost.',
    protocol: 'The connection sent something unexpected, so it was closed.',
    failed: 'The connection could not be made. Please try again.'
  };

  /* ---------- codes and names ---------- */
  function makeCode() {
    let out = '';
    const limit = 256 - (256 % ALPHABET.length), one = new Uint8Array(1);
    while (out.length < 6) {
      crypto.getRandomValues(one);
      if (one[0] < limit) out += ALPHABET[one[0] % ALPHABET.length];
    }
    return out;
  }
  function normalizeCode(text) {
    const code = String(text ?? '').toUpperCase().replace(/[\s\-_–—]/g, '');
    return code.length === 6 && [...code].every((c) => ALPHABET.includes(c)) ? code : null;
  }
  const formatCode = (code) => (code ? code.slice(0, 3) + ' ' + code.slice(3) : '');
  // Control, zero-width and direction-override characters are removed; 1 to 16 characters remain
  // (counted as JavaScript counts them, so FS.sim leaves the result as it is).
  function cleanName(name) {
    let out = '';
    for (const c of String(name ?? '').replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}\p{Cs}]/gu, '').replace(/\s+/g, ' ').trim()) {
      if (out.length + c.length > 16) break;
      out += c;
    }
    return out.trim();
  }
  const token = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join('');

  /* ---------- message validation ---------- */
  const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
  const int = (v, a, b) => Number.isInteger(v) && v >= a && v <= b;
  const str = (v, max) => typeof v === 'string' && v.length <= max;
  const bool = (v) => typeof v === 'boolean';
  const diverIds = () => (FS.data?.divers || []).map((d) => d.id);
  const itemIds = () => (FS.data?.items || []).map((i) => i.id);
  const diverId = (v) => diverIds().includes(v);
  const itemId = (v) => itemIds().includes(v);
  const listOf = (v, max, ok) => Array.isArray(v) && v.length <= max && v.every(ok);
  const exact = (m, keys) => {
    const have = Object.keys(m);
    return have.length === keys.length + 1 && keys.every((k) => Object.prototype.hasOwnProperty.call(m, k));
  };
  const synced = (kind) => (m) => exact(m, ['d']) && !!FS.sync?.check?.(kind, m.d);
  const counts = (v) => isObj(v) && Object.keys(v).every((k) => itemId(k) && int(v[k], 0, 9));
  const perSlot = (v, ok) => isObj(v) && Object.keys(v).every((k) => /^[0-3]$/.test(k) && ok(v[k]));
  const num = (v) => int(v, 0, 1e9);

  // Everything FS.sync knows about (level, snap, move, hello, pick, ready, buy, lobby) goes through its check;
  // the connection's own messages, the shop and the result are checked here.
  const FROM_GUEST = {
    hello: (m) => exact(m, ['d', 'key', 'diver', 'own']) && !!FS.sync?.check?.('hello', m.d) && str(m.key, 40) &&
      (m.diver === null || diverId(m.diver)) && listOf(m.own, 12, diverId),
    pick: synced('pick'),
    ready: synced('ready'),
    buy: synced('buy'),
    move: synced('move'),
    pong: (m) => exact(m, ['n']) && int(m.n, 0, 1e9),
    bye: (m) => exact(m, [])
  };
  const FROM_HOST = {
    welcome: (m) => exact(m, ['v', 'slot']) && m.v === PROTO && int(m.slot, 1, 3),
    refuse: (m) => exact(m, ['why']) && ['full', 'locked', 'banned', 'version'].includes(m.why),
    kicked: (m) => exact(m, []),
    bye: (m) => exact(m, []),
    ping: (m) => exact(m, ['n']) && int(m.n, 0, 1e9),
    lobby: (m) => exact(m, ['d', 'phase', 'all']) && !!FS.sync?.check?.('lobby', m.d) &&
      new Set(m.d.players.map((p) => p.slot)).size === m.d.players.length && bool(m.all) && PHASES.includes(m.phase),
    level: synced('level'),
    snap: synced('snap'),
    shop: (m) => exact(m, ['depth', 'brass', 'offers', 'bought', 'items', 'perms', 'left']) && num(m.depth) && num(m.brass) &&
      listOf(m.offers, 3, itemId) && perSlot(m.bought, (v) => listOf(v, 8, itemId)) &&
      perSlot(m.items, (v) => v === null || itemId(v)) && counts(m.perms) && int(m.left, 0, 600),
    over: (m) => exact(m, ['depth', 'cleared', 'reason', 'by', 'stats']) && num(m.depth) && num(m.cleared) &&
      str(m.reason, 160) && str(m.by, 40) && isObj(m.stats) && ['pumps', 'brass', 'perfect', 'hits'].every((k) => num(m.stats[k]))
  };

  function parse(text, table) {
    if (typeof text !== 'string' || text.length > MAX_BYTES) return null;
    try {
      const m = JSON.parse(text);
      if (!isObj(m) || typeof m.t !== 'string' || !Object.prototype.hasOwnProperty.call(table, m.t)) return null;
      return table[m.t](m) ? m : null;
    } catch (_) { return null; }
  }
  const tooBig = (text) => text.length > MAX_BYTES || (text.length > MAX_BYTES / 3 && new TextEncoder().encode(text).length > MAX_BYTES);

  /* ---------- the real transport: PeerJS ----------
     A transport is {listen(id, on), dial(id, on), close()}; a link is {peer, send(text, fast), close()} with
     link.data(text, fast) and link.closed() filled in by the room code. */
  function peerTransport() {
    let peer = null, gone = false;
    const timers = new Set();
    const after = (ms, fn) => { const t = setTimeout(() => { timers.delete(t); if (!gone) fn(); }, ms); timers.add(t); return t; };
    const offline = () => typeof navigator !== 'undefined' && navigator.onLine === false;
    const reason = (type) => {
      if (type === 'unavailable-id') return 'taken';
      if (type === 'peer-unavailable') return 'badcode';
      if (type === 'webrtc') return 'strict';
      if (['network', 'server-error', 'socket-error', 'socket-closed', 'disconnected', 'ssl-unavailable'].includes(type)) return offline() ? 'offline' : 'server';
      return 'failed';
    };

    function wrap(conn) {
      let fast = null, dead = false;
      const link = {
        peer: String(conn.peer), data: null, closed: null,
        send(text, unreliable) {
          if (dead) return false;
          try {
            if (unreliable) {
              // Stale positions are worthless: drop them rather than queue.
              if (fast?.readyState !== 'open' || fast.bufferedAmount > MAX_BYTES) return false;
              fast.send(text);
            } else conn.send(text);
            return true;
          } catch (_) { return false; }
        },
        close() { dead = true; try { fast?.close(); } catch (_) { /* closed */ } try { conn.close(); } catch (_) { /* closed */ } }
      };
      const shut = () => { if (dead) return; dead = true; link.closed?.(); };
      conn.on('data', (d) => link.data?.(d, false));
      conn.on('close', shut);
      conn.on('error', shut);
      conn.on('iceStateChanged', (s) => { if (s === 'failed' || s === 'closed') shut(); });
      conn.on('open', () => {
        // A second channel that both ends declare: unordered and never retransmitted.
        try {
          fast = conn.peerConnection.createDataChannel('bt-fast', { negotiated: true, id: 100, ordered: false, maxRetransmits: 0 });
          fast.onmessage = (e) => link.data?.(e.data, true);
        } catch (e) { console.warn('net: no fast channel', e); }
      });
      return link;
    }

    function start(id, on, ready) {
      if (offline() || typeof globalThis.Peer !== 'function') { after(0, () => on.fail(offline() ? 'offline' : 'failed')); return; }
      let opened = false;
      try { peer = new globalThis.Peer(id, { debug: 0 }); } catch (_) { after(0, () => on.fail('failed')); return; }
      const limit = after(12000, () => { if (!opened) on.fail(offline() ? 'offline' : 'server'); });
      peer.on('open', () => { if (opened || gone) return; opened = true; clearTimeout(limit); ready(); });
      peer.on('error', (e) => {
        if (gone) return;
        clearTimeout(limit);
        const why = reason(e?.type);
        // A lost matchmaking socket does not end rooms that are already connected.
        if (opened && why !== 'badcode' && why !== 'strict') return;
        on.fail(why);
      });
      peer.on('disconnected', () => { if (opened && !gone) after(2000, () => { try { if (peer && !peer.destroyed && peer.disconnected) peer.reconnect(); } catch (_) { /* next time */ } }); });
    }

    return {
      listen(id, on) {
        start(id, on, on.open);
        peer?.on('connection', (conn) => {
          if (conn.serialization !== 'raw') { conn.on('open', () => conn.close()); return; }
          const link = wrap(conn);
          conn.on('open', () => on.link(link));
        });
      },
      dial(id, on) {
        start('bt-guest-' + token(), on, () => {
          const conn = peer.connect(id, { reliable: true, serialization: 'raw' });
          const link = wrap(conn);
          let open = false;
          const fail = () => { if (!open) on.fail('strict'); };
          conn.on('open', () => { open = true; on.open(link); });
          conn.on('iceStateChanged', (s) => { if (s === 'failed') fail(); });
          after(15000, fail);
        });
      },
      close() {
        gone = true;
        timers.forEach(clearTimeout);
        try { peer?.destroy(); } catch (_) { /* already gone */ }
        peer = null;
      }
    };
  }

  /* ---------- a room ---------- */
  function create() {
    let factory = peerTransport;
    let transport = null, room = null, ticker = null, session = 0;
    // host
    let guests = new Map(), banned = new Set(), pingN = 0, pingAt = 0;
    // guest
    let hostLink = null, heard = 0, joinedRoom = false, seated = new Set();
    const listeners = {};

    const emit = (name, arg) => { for (const fn of listeners[name] || []) { try { fn(arg); } catch (e) { console.error('net ' + name, e); } } };
    const on = (name, fn) => { (listeners[name] ||= new Set()).add(fn); return () => listeners[name].delete(fn); };
    const view = () => emit('room', room);

    function reset() {
      session++;
      clearInterval(ticker); ticker = null;
      const t = transport;
      transport = null; room = null; hostLink = null; joinedRoom = false;
      guests = new Map(); banned = new Set(); seated = new Set();
      return t;
    }
    // Let a last message (bye, kicked) leave before the channels are torn down.
    const closeLater = (t, links) => setTimeout(() => { links.forEach((l) => l.close()); t?.close(); }, 250);

    function fail(code) {
      if (!room) return;
      const role = room.role, links = hostLink ? [hostLink] : [...guests.keys()];
      const t = reset();
      links.forEach((l) => l.close());
      t?.close();
      emit('error', { code, message: MESSAGES[code] || MESSAGES.failed, role });
    }

    function leave() {
      if (!room) return;
      const links = hostLink ? [hostLink] : [...guests.keys()];
      for (const l of links) l.send(JSON.stringify({ t: 'bye' }), false);
      closeLater(reset(), links);
    }

    /* ----- host ----- */
    const joined = () => [...guests.values()].filter((g) => g.slot !== null);
    const taken = (except) => new Set(room.players.filter((p) => p.slot !== except).map((p) => p.diver));
    // Divers this player may pick: the free ones and their own unlocks, or everything if the host owns everything.
    function allowed(slot, own) {
      const used = taken(slot);
      const free = (FS.data?.divers || []).filter((d) => !used.has(d.id));
      const mine = free.filter((d) => room.all || !d.cost || own.includes(d.id));
      return (mine.length ? mine : free).map((d) => d.id);
    }
    function uniqueName(name) {
      const used = new Set(room.players.map((p) => p.name.toLowerCase()));
      let out = name;
      for (let i = 2; used.has(out.toLowerCase()); i++) out = [...name].slice(0, 13).join('') + ' ' + i;
      return out;
    }
    function publish() {
      if (!room || room.role !== 'host') return;
      room.players.sort((a, b) => a.slot - b.slot);
      const players = room.players.map((p) => ({ slot: p.slot, name: p.name, diverId: p.diver, ready: p.ready, ping: p.ping }));
      const text = JSON.stringify({ t: 'lobby', d: { locked: room.locked, players }, phase: room.phase, all: room.all });
      for (const g of joined()) g.link.send(text, false);
      view();
    }
    function drop(g, kicked) {
      if (!guests.delete(g.link)) return;
      g.link.closed = null; g.link.data = null;
      g.link.close();
      if (g.slot === null || !room) return;
      const i = room.players.findIndex((p) => p.slot === g.slot);
      const gone = i >= 0 ? room.players.splice(i, 1)[0] : null;
      publish();
      emit('left', { slot: g.slot, name: gone?.name || '', kicked: !!kicked });
    }
    function refuse(g, why) {
      guests.delete(g.link);
      g.link.data = null; g.link.closed = null;
      g.link.send(JSON.stringify({ t: 'refuse', why }), false);
      setTimeout(() => g.link.close(), 1000);
    }

    function admit(g, m) {
      const name = cleanName(m.d.name);
      if (m.d.v !== PROTO) return refuse(g, 'version');
      if (banned.has(m.key) || banned.has(g.link.peer)) return refuse(g, 'banned');
      if (room.locked) return refuse(g, 'locked');
      const slot = [1, 2, 3].find((s) => !room.players.some((p) => p.slot === s));
      if (slot === undefined) return refuse(g, 'full');
      if (!name) return drop(g);
      g.slot = slot; g.key = m.key; g.own = m.own;
      const may = allowed(slot, g.own);
      const who = { slot, name: uniqueName(name), diver: may.includes(m.diver) ? m.diver : may[0] ?? null, ready: false, ping: 0 };
      room.players.push(who);
      g.link.send(JSON.stringify({ t: 'welcome', v: PROTO, slot }), false);
      publish();
      emit('joined', { slot, name: who.name });
    }

    function fromGuest(g, text, fast) {
      const now = Date.now();
      g.budget = Math.min(RATE, g.budget + (now - g.at) / 1000 * RATE);
      g.at = now;
      if (--g.budget < 0 || typeof text !== 'string' || tooBig(text)) return drop(g);
      const m = parse(text, FROM_GUEST);
      if (!m) {
        // A damaged or unknown message ends a connection that has not introduced itself. Afterwards
        // the sync layer's strictness must not throw people out: bad ones are dropped, a flood disconnects.
        let version = null;
        try { const raw = JSON.parse(text); if (raw?.t === 'hello' && (raw.d?.v ?? raw.v) !== PROTO) version = true; } catch (_) { /* not ours */ }
        if (g.slot === null) return version ? refuse(g, 'version') : drop(g);
        if (++g.bad > 20) drop(g);
        return;
      }
      g.seen = now;
      if (g.slot === null) return m.t === 'hello' ? admit(g, m) : drop(g);
      if (fast && m.t !== 'move' && m.t !== 'pong') return;
      const who = room.players.find((p) => p.slot === g.slot);
      if (!who) return;
      // Everything below acts on the sender's own slot only: no message carries another one.
      switch (m.t) {
        case 'pick':
          // A diver who is part of the running shift keeps their suit.
          if (!seated.has(g.slot) && allowed(g.slot, g.own).includes(m.d.diverId)) { who.diver = m.d.diverId; who.ready = false; publish(); }
          break;
        case 'ready': who.ready = m.d.ready; publish(); break;
        case 'pong': if (m.n === pingN) who.ping = Math.min(9999, now - pingAt); break;
        case 'bye': drop(g); break;
        case 'hello': break;
        default: emit('message', { type: m.t, from: g.slot, msg: m });
      }
    }

    function accept(link) {
      // Room for three, plus a few knocking at once who are about to be refused.
      if (guests.size >= 8) { link.close(); return; }
      const g = { link, slot: null, key: '', own: [], budget: RATE, at: Date.now(), seen: Date.now(), bad: 0 };
      guests.set(link, g);
      link.data = (text, fast) => fromGuest(g, text, fast);
      link.closed = () => drop(g);
      setTimeout(() => { if (guests.get(link) === g && g.slot === null) drop(g); }, HANDSHAKE_MS);
    }

    function host(name, opts = {}) {
      leaveNow();
      const who = cleanName(name);
      if (!who) { emit('error', { code: 'name', message: MESSAGES.name, role: 'host' }); return; }
      const mine = ++session;
      room = {
        code: null, role: 'host', slot: 0, locked: false, phase: 'lobby', all: !!opts.all, connecting: true,
        players: [{ slot: 0, name: who, diver: diverIds().includes(opts.diver) ? opts.diver : diverIds()[0], ready: true, ping: 0 }]
      };
      view();
      let tries = 0;
      const open = () => {
        const code = makeCode();
        transport?.close();
        transport = factory();
        transport.listen(PREFIX + code, {
          open() {
            if (session !== mine) return;
            room.code = code; room.connecting = false;
            ticker = setInterval(hostTick, 1000);
            view();
          },
          fail(why) {
            if (session !== mine) return;
            if (why === 'taken' && ++tries < 5) return open();
            fail(why === 'taken' ? 'failed' : why);
          },
          link(link) { if (session === mine) accept(link); else link.close(); }
        });
      };
      open();
    }

    function hostTick() {
      const now = Date.now();
      for (const g of [...guests.values()]) if (g.slot !== null && now - g.seen > SILENT_MS) drop(g);
      pingN++; pingAt = now;
      const text = JSON.stringify({ t: 'ping', n: pingN });
      for (const g of joined()) g.link.send(text, false);
      publish();
    }

    /* ----- guest ----- */
    function fromHost(text, fast) {
      if (!room) return;
      if (typeof text !== 'string' || tooBig(text)) return fail('protocol');
      const m = parse(text, FROM_HOST);
      if (!m) return;
      heard = Date.now();
      if (!joinedRoom) {
        if (m.t === 'welcome') { joinedRoom = true; room.slot = m.slot; room.connecting = false; return; }
        if (m.t === 'refuse') return fail(m.why);
        return;
      }
      if (fast && m.t !== 'snap') return;
      switch (m.t) {
        case 'ping': hostLink.send(JSON.stringify({ t: 'pong', n: m.n }), false); break;
        case 'lobby': {
          const first = !room.players.length;
          room.players = m.d.players.map((p) => ({ slot: p.slot, name: cleanName(p.name), diver: p.diverId, ready: p.ready, ping: p.ping || 0 }));
          room.locked = m.d.locked; room.phase = m.phase; room.all = m.all;
          if (first) emit('joined', { slot: room.slot, name: room.players.find((p) => p.slot === room.slot)?.name || '' });
          view();
          break;
        }
        case 'kicked': fail('kicked'); break;
        case 'bye': fail('hostleft'); break;
        case 'welcome': case 'refuse': break;
        default: emit('message', { type: m.t, from: 0, msg: m });
      }
    }

    function join(text, name, opts = {}) {
      leaveNow();
      const code = normalizeCode(text), who = cleanName(name);
      if (!who) { emit('error', { code: 'name', message: MESSAGES.name, role: 'guest' }); return; }
      if (!code) { emit('error', { code: 'code', message: MESSAGES.code, role: 'guest' }); return; }
      const mine = ++session;
      room = { code, role: 'guest', slot: null, locked: false, phase: 'lobby', all: false, connecting: true, players: [] };
      view();
      transport = factory();
      transport.dial(PREFIX + code, {
        open(link) {
          if (session !== mine) { link.close(); return; }
          hostLink = link;
          link.data = (t, fast) => { if (session === mine) fromHost(t, fast); };
          link.closed = () => { if (session === mine) fail(joinedRoom ? 'lost' : 'failed'); };
          heard = Date.now();
          link.send(JSON.stringify({ t: 'hello', d: { v: PROTO, name: who }, key: opts.key || token(), diver: diverIds().includes(opts.diver) ? opts.diver : null, own: (opts.own || []).filter((d) => diverIds().includes(d)).slice(0, 12) }), false);
          setTimeout(() => { if (session === mine && !joinedRoom) fail('failed'); }, HANDSHAKE_MS);
          ticker = setInterval(() => { if (joinedRoom && Date.now() - heard > SILENT_MS) fail('lost'); }, 1000);
        },
        fail(why) { if (session === mine) fail(why); }
      });
    }

    // Switching rooms: the old one is told goodbye and closed, without waiting.
    function leaveNow() { if (room) leave(); }

    /* ----- shared ----- */
    function send(msg, opts = {}) {
      if (!room) return false;
      const text = JSON.stringify(msg);
      if (tooBig(text)) { console.error('net: message too large', msg.t, text.length); return false; }
      if (room.role === 'guest') return !!hostLink && joinedRoom && hostLink.send(text, !!opts.fast);
      let ok = true;
      for (const g of joined()) if (opts.to === undefined || opts.to === g.slot) ok = g.link.send(text, !!opts.fast) && ok;
      return ok;
    }
    function pick(diver) {
      if (!room) return;
      if (room.role === 'guest') { send({ t: 'pick', d: { diverId: diver } }); return; }
      if (!seated.has(0) && allowed(0, []).includes(diver)) { room.players[0].diver = diver; publish(); }
    }
    function ready(state) { if (room?.role === 'guest') send({ t: 'ready', d: { ready: !!state } }); }
    // The slots that belong to the shift being played.
    function seat(slots) { seated = new Set(slots); }
    // The rest are host only; on a guest they do nothing.
    function lock(state) { if (room?.role === 'host') { room.locked = !!state; publish(); } }
    function kick(slot) {
      if (room?.role !== 'host') return;
      const g = joined().find((x) => x.slot === slot);
      if (!g) return;
      banned.add(g.key); banned.add(g.link.peer);
      const link = g.link;
      link.send(JSON.stringify({ t: 'kicked' }), false);
      const close = link.close.bind(link);
      link.close = () => setTimeout(close, 400);
      drop(g, true);
    }
    function setPhase(phase) {
      if (room?.role !== 'host' || !PHASES.includes(phase)) return;
      if (room.phase !== phase && phase === 'lobby') for (const p of room.players) p.ready = p.slot === 0;
      room.phase = phase;
      if (phase === 'lobby') seated = new Set();
      publish();
    }

    return {
      host, join, leave, kick, lock, pick, ready, send, setPhase, seat, on,
      useTransport(next) { factory = next || peerTransport; },
      get room() { return room; }
    };
  }

  FS.net = Object.assign(create(), { create, makeCode, normalizeCode, formatCode, cleanName, token, PROTO, MESSAGES });
})();
