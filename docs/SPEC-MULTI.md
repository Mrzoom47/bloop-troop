# BLOOP TROOP: pump lock-on and private rooms

Requested by the user. Overrides the other specs where they differ. Solo play must feel the same as now apart from lock-on.
All names, text and visuals stay original to this game.

| Owner | Files |
|---|---|
| Rules agent | `src/sim.js`, `src/sync.js` (new), `test/sim.test.js`, `test/sync.test.js` (new), `tools/balance.js` |
| App agent | `src/net.js` (new), `src/main.js`, `src/ui.js`, `src/render3d.js`, `src/audio.js`, `src/style.css`, `index.html`, `desktop/main.js`, `tools/vendor*.js` |

Script order: vendor/three.bundle.js, vendor/peer.bundle.js, data, sim, sync, art files, render3d, audio, net, ui, main.

## 1. Pump lock-on

- Pressing interact within 62px of an unfinished pump **locks** the diver on: over 0.18 s they slide to a standing spot, turn to the pump and start cranking. They keep cranking hands-free.
- Let go by: moving (a fresh press: movement must have been released once since locking), pressing interact again, using Jet, being hit or shoved, or the pump finishing. Letting go during a gauge check is a miss, as now; being hit is not.
- `pump.face` (radians, chosen at map time so spot 0 is open floor). `FS.sim.pumpSpots(world, pump)` gives up to 4 standing points 42px out, spot 0 straight in front of the wheel, then right, left, back;
  blocked ones are skipped. A locking diver takes the best free spot, so nobody overlaps. Bots lock on in the same way.
- Diver fields: `lock: null | {pump: index, spot, t}`; `cranking` is true once in place. While locked, position and `face` are held by the sim; `aim` only turns the camera and the lamp (`diver.look`, used wherever lamp direction matters, such as Brined Wick).
- The camera eases to a view that shows the pump and the diver's side, and mouse look stays free, so players can watch their back. Hands reach the wheel handle. The engine rotates the pump model so its wheel (local +Z) faces spot 0.
- Prompts: "E: lock on" near a pump, "Move or press E to let go" while locked.

## 2. Rules for several players

- `newRun({seed, players:[{slot, diverId, name}]})`; the old `{seed, diverId}` form still means one player. 1 to 4 players. Characters are unique per room. Bots fill the crew up to 3 members in total (none with 3 or 4 players).
- `diver.isPlayer` is true for every human, with `slot` and `name`. Keep humans first in `crew`, ordered by slot. `run.localSlot` is only for the viewer.
- `step(run, input, dt)`: `input` is one input (solo) or a map `{[slot]: input}`. A missing input means standing still (a lock is kept).
- Replace every `crew[0]` assumption: gauge checks, `checkIn`, pickups, items, lamp and sight rules, notices, perms and the alarm work for each human. Several humans on one pump: each gets their own gauge checks (`pump.checks[slot]`; keep `pump.check` as the solo or local alias).
- Items are held per diver (`diver.item`; keep `run.item` as an alias of the first player). Brass is shared. `perm` supplies help every human and can be bought once per shop; `use` items can be bought once by each player. `buy(run, itemId, slot = 0)`.
- A human with 0 seals goes down and spectates; they return with 1 seal at the next depth. All humans down: lost. Alarm runs out: lost if no human is aboard, otherwise cleared, and anyone outside goes down.
- Leaving early: when all living humans are aboard, any of them can press interact to go without the bots.
- Scaling with humans n: pumps +(n - 1), creatures +floor(n / 2), alarm +5 s per extra human. If all six twins are excluded by the crew, allow a crew member's twin.
- `removePlayer(run, slot)`: that diver becomes a bot at once. `addPlayer` is only allowed between depths.
- Solo tests and solo balance numbers must stay as they are (depth 1 at 93% or more, depth 2 at 65%, depth 3 at 55%).

## 3. Sync: `FS.sync` (sync.js, pure, runs in Node)

The host runs the only real simulation. Each guest moves its own diver locally so it feels instant; the host decides everything else.
- `level(run)`: the full static description of a depth, sent once per depth. `applyLevel(msg) -> run` builds a viewer run on the guest.
- `snap(run)`: compact dynamic state (rounded numbers, short keys, under 3 KB of JSON for 4 players and 9 creatures) plus events since the last one. `applySnap(run, msg)`.
- `move(run, slot)` / `acceptMove(run, slot, msg, dt)`: the guest's position and input. The host clamps it: finite numbers, at most 1.3x the diver's possible speed, only open floor. Otherwise the host's position stands.
- `diver.warp` goes up whenever the host moves a diver (hit, shove, lock, new depth); the guest then takes the host's position.
- `predict(run, slot, input, dt)`: guest-side movement for its own diver with the same collision and lock rules.
- `check(kind, msg)`: strict validation of every message in both directions: known kind, exact types, finite and bounded numbers, bounded array and string lengths, known ids. Invalid messages are dropped and never throw. Names: 1 to 16 characters, control characters removed.
- Tests: a loopback host with 3 guests, 80 ms delay, jitter and 5% loss on snapshots plays two depths; guests agree with the host within 40px, nothing throws, no NaN; fuzzed messages are all rejected; snapshot size is asserted.

## 4. Rooms: `FS.net` (net.js) on PeerJS (WebRTC)

- Vendor PeerJS as `vendor/peer.bundle.js` (`globalThis.Peer`) with its licence. Use its public matchmaking server and default ICE settings. The room id is `blooptroop1-` plus the code.
- **Code:** 6 characters from `23456789ABCDEFGHJKMNPQRSTUVWXYZ` using crypto.getRandomValues, shown as `ABC DEF`. Entry ignores case, spaces and dashes. If the id is taken, make a new one.
- `host(name)`, `join(code, name)`, `leave()`, `kick(slot)`, `lock(bool)`; events for room, joined, left, error, message. Reliable channel for lobby, level and shop; unordered unreliable channel for snapshots and moves (20 per second).
- Limits: 3 guests, 64 KB per message, 60 messages per second per guest, handshake with protocol version within 8 s; anything else disconnects. Guests can only affect their own slot. Host-only actions are checked on the host. The host can lock the room and kick; a kicked peer cannot rejoin that room.
- No contact with any server until the player presses Host or Join. Everything received is untrusted: text goes through textContent or `esc`, ids are checked against known lists.

## 5. Screens

- Title: Start shift (solo), **Play with friends**, How to play, Settings, Quit.
- Play with friends: name (saved), **Host a room** and **Join with a code** (one large input that accepts paste). One small line: "Friends connect directly to each other, so only share your code with people you trust."
- Lobby: the code very large with a Copy button, up to 4 player plates with portrait, name, ready state and ping; pick a character (taken ones greyed; anyone may use all six in a friend's room if the host owns them, otherwise their own unlocks); host sees Start, Kick, Lock room; guests see Ready.
- In a dive: name tags above teammates, crew list with names, spectate view when down (follow a living teammate; left and right to switch), "waiting for" text at the bell. Pause opens the menu but does not stop a shared game, and says so. The shop shows everyone's choices; the host presses Descend, or it starts after 45 s.
- Clear, friendly messages for: wrong code, room full, room locked, version mismatch, no internet, host left (guests return to the title with their brass banked), guest left (their diver becomes a crewmate), connection failed because of a strict network.
- Every player banks half of the shared brass, as in solo.

## 6. Desktop

- Keep the lock-down. Allow only `https://0.peerjs.com` and `wss://0.peerjs.com`, in both the request filter and the page's CSP `connect-src`. Clipboard write is allowed for the Copy button.
- The host must keep simulating when its window is unfocused or minimised: `backgroundThrottling: false` and a timer or worker tick instead of relying only on requestAnimationFrame. Losing focus in a room releases input but never pauses the room.
- `FS.net` accepts an injected transport (`FS.net.useTransport(factory)`) so tests can run a room without the internet.
