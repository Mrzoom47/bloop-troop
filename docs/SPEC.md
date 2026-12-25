# BLOOP TROOP: build spec

An original top-down 2D survival game for the browser. You are a salvage diver in Undertow Station, a
drowned pumping station on the sea floor. At each depth: leave the diving bell, crank dead pumps back to
life, avoid the things living there, get back to the bell before it leaves, spend brass on supplies, go deeper.
Runs are endless; the score is the deepest depth cleared.

**Originality rule:** everything (names, characters, creatures, art, text, sound) comes from this spec or your
own invention. Do not borrow names, characters, designs, wording or music from any existing game. No
toy/mascot/cartoon-object characters. These are divers in pressure suits and deep-sea animals.

## Tech

Plain browser scripts, no build step, no bundler, no libraries, no external images or audio. Each file is an IIFE
that attaches to `window.FS` (`const FS = (globalThis.FS ||= {})`). Load order in index.html:
`src/data.js`, `src/sim.js`, `src/render.js`, `src/audio.js`, `src/ui.js`, `src/main.js`.
Must run from file:// and in a sandboxed iframe (no alert/confirm, localStorage only in try/catch).
60 fps on a normal laptop; `devicePixelRatio` capped at 2.

| Owner | Files |
|---|---|
| Agent A | `src/data.js`, `src/sim.js`, `test/sim.test.js` |
| Agent B | `src/render.js`, `src/audio.js` |
| Agent C | `index.html`, `src/style.css`, `src/ui.js`, `src/main.js` |

Touch only your own files. If the contract is missing something you need, handle it defensively (`?.`, defaults).

## Data (`FS.data`, data.js)

`FS.data.divers`: array, in this order. `{id,name,role,blurb,seals,speed,crank,air,quiet,ability:{id,name,desc,cd},cost,color,trim}`
| id | name | role | seals | speed | crank | air | quiet | ability | cost |
|---|---|---|---|---|---|---|---|---|---|
| skerry | Juno Skerry | Runner | 3 | 178 | 0.85 | 120 | 1.0 | jet: 0.35 s burst at 3.2x speed, cd 14 | 0 |
| brack | Odile Brack | Welder | 4 | 150 | 1.25 | 90 | 1.15 | patch: +1 seal to self and to crew within 160px, cd 60 | 0 |
| fenwick | Old Fenwick | Navigator | 3 | 160 | 1.0 | 100 | 0.8 | ping: reveal all creatures and pumps for 6 s, cd 25 | 120 |
| wick | Wick Amadi | Signaller | 2 | 170 | 1.1 | 100 | 0.7 | flare: drop a flare that lures creatures within 520px for 6 s, cd 30 | 200 |

Colors (suit / trim): skerry #ff5a3c/#efe3c8, brack #d9a441/#5b2b1e, fenwick #efe3c8/#2f7f86, wick #c86bd6/#f6d7ff.

`FS.data.creatures`: keyed by id, `{id,name,hint,radius,speed,chase,sight,firstDepth,color}`
- `hagmaw` Hagmaw: patrols between rooms, sight cone 70 degrees / 300px, chases, gives up after 4 s without sight. Patrol 70, chase 172. Depth 1.
- `hark` The Hark: blind eel. Ignores sight. Goes to noises (see Noise) at 200 and searches there for 3 s; otherwise wanders at 55. Depth 2.
- `lampwife` Lampwife: sits still in a room showing a lure that looks exactly like a brass pickup. Lunges at 360 for 0.6 s if a diver comes within 95px, then rests 3 s, then relocates. Depth 2.
- `veil` Veil: jellyfish drifting slowly (38) toward the nearest diver, passes through walls. Touch halves speed for 3 s and drains 30 air instead of breaking a seal. Depth 3.
- `tallyman` Tallyman: crab wearing old dive helmets. Walks from pump to pump (60). If it sees a diver within 190px it telegraphs 0.6 s, then charges in a straight line at 330 until it hits a wall, then is stunned 1.5 s. Depth 4.
- `stiltmother` Stiltmother: enormous, slow (62, no chase boost), passes over walls, always walks toward the nearest diver. At most one. Depth 6, and only appears once the bell alarm starts.

`FS.data.items`: shop supplies `{id,name,desc,cost,kind}`; kind `use` goes in the single item slot, kind `perm` applies for the run and may stack:
`sealant` use 25 (+1 seal) · `airflask` use 15 (refill air, 8 s without air drain) · `noisemaker` use 20 (loud noise thrown 260px in the aim direction) · `depthcharge` use 40 (stuns creatures within 220px for 5 s) · `fins` perm 45 (+6% speed) · `bigtank` perm 35 (+20 air) · `greased` perm 40 (+12% crank) · `softboots` perm 40 (-15% noise) · `lens` perm 45 (+15% lamp range) · `extraseal` perm 70 (+1 max seal, max 2).

`FS.data.modifiers`: `{id,name,desc}`: `none`; `brownout` lamp range -35%; `silt` creature sight -30% and lamp -15%; `cold` air drains 40% faster; `rich` double brass pickups; `infested` one extra creature. From depth 3, 60% chance of one non-none modifier.

## Sim (`FS.sim`, sim.js): pure logic, no DOM, runs in Node, all randomness from a seeded rng on the run

- `newRun({diverId, seed}) -> run`
- `startDepth(run)`: run.depth += 1, builds `run.world`, sets `run.phase='dive'`. Seals carry over between depths; +1 seal on each clear.
- `step(run, input, dt)`: dt clamped to 0.05. `input = {mx,my (-1..1), aim (radians), sprint, sneak, interact (held), action (edge: gauge check), ability (edge), item (edge)}`
- `shopOffer(run) -> [3 distinct item ids]`, `buy(run, itemId) -> bool`
- `run.events`: array the sim pushes to and main.js drains every frame: `{type,x,y,...}`.

```
run = { seed, depth, phase:'dive'|'alarm'|'cleared'|'lost', time, brass, item:null|id, perms:{id:count},
        stats:{pumps,brass,perfect,hits}, lostReason, world, events }
world = { w:46, h:34, tile:48, tiles:Uint8Array(w*h) 0 wall/1 floor/2 flooded floor (speed x0.72)/3 weed (hides you),
          rooms:[{x,y,w,h}] in tiles, bell:{x,y,r:70,open:bool}, pumps:[pump], pickups:[{x,y,value,taken}],
          crew:[diver...] (index 0 is the player), creatures:[creature], flares:[{x,y,t}], modifier,
          need, done, alarmT, alarmMax, reveal (seconds left of ping) }
pump = { x,y, progress:0..1, done, workers, check:null|{pos,start,width,speed} }
diver = { id,isPlayer,x,y,vx,vy,face, seals,maxSeals, air,maxAir, down:bool, aboard:bool, inv (invulnerable s),
          slow, hidden, moving, sprinting, sneaking, cranking, abilityCd, noise, bot:{...} }
creature = { id,x,y,vx,vy,face,state:'idle'|'patrol'|'alert'|'chase'|'windup'|'lunge'|'rest'|'stunned', t, target }
```
All x/y are world pixels.

**Map:** 9 to 12 non-overlapping rooms joined by corridors 2 tiles wide, spanning tree plus 3 to 5 extra links so there are always loops. All floor reachable from the bell. Bell in a room near an edge; pumps in distinct other rooms, against no wall corner; creatures spawn at least 700px from the bell. Some flooded and weed patches.

**Pumps:** need = min(3 + floor(depth/2), 8). A solo diver at crank 1.0 takes 16 s, +0.5 s per depth, max 24 s; several workers add up (extra workers at 70%). The player cranks by holding interact within 62px, standing still. Every 2.5 to 4.5 s while the player cranks, a gauge check starts: a needle sweeps pos 0→1 once in 1.25 s (faster with depth, min 0.8 s); pressing action while pos is inside [start,start+width] (width 0.16, start between 0.45 and 0.78) gives +6% progress; hitting the middle third is perfect, +10% and +3 brass. A miss or no press: -4% progress and a loud noise. Bots never trigger checks. Finished pump: +10 brass.

**Alarm:** when done == need, phase='alarm', bell.open=true, alarmMax = 45 s + 2 s per depth, max 70. Creatures get +8% speed. A diver inside the bell radius is aboard and safe. When the player is aboard and either every living crewmate is aboard or the player presses interact, phase='cleared' (+15 brass, +5 per living crewmate). Timer hits 0 with the player outside: phase='lost', lostReason='The bell left without you.'

**Damage:** touching a creature breaks 1 seal, 1.6 s invulnerability, knockback; that creature rests 1.2 s. 0 seals: a crewmate goes down (back with 1 seal at the next depth); the player: phase='lost', lostReason naming the creature.

**Air:** stamina. Sprint x1.55 speed, drains 22/s, regenerates 14/s when not sprinting; empty means no sprint until 25%. Sneak x0.5.

**Noise:** radius walking 130, sprinting 340, sneaking 25, failed check 520, noisemaker 600, all x quiet and perms. The Hark reacts to all of it; Hagmaw turns to look at noises above 300. In weed and sneaking or still: `hidden=true`, sight creatures cannot see you.

**Bots:** 2 crewmates from the other divers. A* or BFS on the tile grid. Go to an unfinished pump that has no bot (not the player's), crank; flee from creatures within 190px; return to the bell when the alarm starts. They crank at 55% so the player matters. Never stuck: repath every 0.5 s, and unstick if there is no movement for 1.5 s.

**Creature count:** min(1 + floor(depth*0.7), 8), chosen from unlocked types, hagmaw always included. Creatures use BFS pathing (cached, repath at most every 0.3 s). Speeds +2% per depth, max +25%. Collision is circle vs tile for everybody except veil and stiltmother.

**Events:** `step, sprintstep, crank, checkstart, checkgood, checkperfect, checkfail, pumpdone, brass, spotted{creature}, windup, lunge, hit{creature,player}, crewdown{id}, alarm, bellopen, aboard, cleared, lost, ability{id}, item{id}, noise{r}, stun`.

**Balance goal:** a careful new player clears depths 1 to 3; depth 8 is an achievement.

**Tests (`node test/sim.test.js`, plain assert):** 200 seeds of map generation (connectivity, pumps reachable, spawn distance), a scripted autopilot player clearing depth 1, each creature's core rule, gauge check good/perfect/miss, alarm timeout loss, shop and perms, 30 full simulated depths without exceptions or NaN positions, step cost under 2 ms average.

## Render (`FS.render`, render.js): Canvas 2D

- `init(canvas)`, `resize()`, `draw(run, ui, dt)`: ui = `{shake:bool, reducedMotion:bool}`; the camera follows crew[0], slightly ahead of the facing; `screenToWorld(px,py) -> {x,y}` in CSS pixels
- `poster(ctx,w,h,t)`: animated title illustration, any aspect ratio, including phones in portrait
- `portrait(ctx,diverId,size,t)`: diver drawn large, for the crew select; `itemIcon(ctx,itemId,size)`
- `onEvent(ev)`: particles, shake, rings, floating text

**Art direction:** hand-inked storybook of a drowned machine hall. Petrol-black water `#04191d`, station floor `#0d3a40` with tile seams, rivets and stains, walls as thick bone-lined blocks `#1b5a5f` with a lit top edge, bone `#efe3c8`, coral-red accent `#ff5a3c`; creatures glow hot pink `#ff3d8b`, cold cyan `#7df9ff` or acid yellow `#e8ff5a`. Not navy and gold, not purple gradients. Thick dark outlines, flat fills with one shadow tone, wobbly organic shapes.

- **Light:** the world is dark. Darkness layer on an offscreen canvas at half resolution, cut by a warm lamp cone (about 95 degrees, 380px x lamp perms/modifiers) plus a small glow around each diver, blocked by walls with raycast visibility. Pumps have a dim pilot light, coral when dead, cyan when done. Creature glow and eyes show faintly in the dark. Export `lampRange(run)`.
- **Divers:** top-down three-quarter, chunky suit, big round helmet with a glowing visor, air hose, swinging arms, bubbles; each diver's silhouette differs (Skerry slim with fins, Brack broad with a welding tank, Fenwick with a long coat-like skirt and a beard behind the glass, Wick small with a flare bandolier). Down divers lie with a slow bubble trail.
- **Creatures:** each must be recognisable by silhouette alone and unsettling: Hagmaw (long finned body, jaw wider than its head), The Hark (ribbon eel, no eyes, frilled ear fans that flare on noise), Lampwife (nearly invisible, only the lure, until the lunge reveals the teeth), Veil (translucent bell, trailing threads), Tallyman (crab with 3 cracked helmets on its back), Stiltmother (tall thin legs around the view, small hanging body high above, big shadow).
- **Pumps:** big flywheel that spins as it is cranked, progress ring, jet of bubbles when done. **Bell:** ribbed dome with a chain going up out of view, open hatch with warm light during the alarm.
- **Gauge check:** drawn above the pump, large and readable, needle, band and perfect band.
- **Atmosphere:** drifting particulate, caustic shimmer, bubbles, vignette that reddens on low seals, pulse during the alarm, an arrow at the screen edge pointing to the bell during the alarm and to the nearest unfinished pump after 20 s without cranking.
- Cache static map art to an offscreen canvas per depth. No per-frame gradients for tiles.

## Audio (`FS.audio`, audio.js): WebAudio, everything synthesised

`init()` (from a click), `setVolume(0..1)`, `setMuted(b)`, `onEvent(ev, run)`, `update(run, dt)`. Low station drone with creaks and distant metal groans, muffled footsteps, ratchet cranking, gauge ticks, good/perfect/fail tones, pump start-up, a heartbeat that quickens with the nearest creature's distance, a chase layer (low pulsing strings) that fades in when any creature chases the player, an alarm bell, a short original 4-note motif on clear and on loss. Compressor on the master; nothing harsh.

## UI (`FS.ui`, ui.js + main.js + index.html + style.css)

Screens as DOM over the canvas: **Title** (poster full-bleed, name, Start shift, How to play, Settings) → **Crew select** (4 portraits, stats as bars, ability, unlock with banked brass) → **Depth card** (1.6 s: "Depth 3", modifier, new creature name and its one-line hint) → **Play HUD** → **Supply locker** between depths (3 offers, brass, item slot, Descend) → **Shift over** (depth, stats, brass banked, best, Dive again) → **Pause** (Esc/P, also on blur).

- HUD: seals, air bar, pumps done/need, brass, item slot, ability with cooldown sweep, crew status, alarm countdown (big). It must not cover the centre. Prompt text near the bottom when crank/board is possible.
- Controls: WASD/arrows, mouse aim (without mouse movement, aim follows movement), Shift sprint, C sneak (not Ctrl: Ctrl+W closes the tab), E hold crank/board, Space gauge check, Q ability, F item. Touch: left stick, right-side buttons (Crank, Check, Sprint, Ability, Item), only on touch devices; 44px+ targets. Gamepad is not needed.
- Save in localStorage key `blooptroop.v1`: `{bank, best, unlocked:[ids], volume, muted, shake, seenHelp}`. Half of a run's earned brass goes to the bank at the end.
- main.js: fixed loop with requestAnimationFrame; drain run.events to render, audio and ui; hit-stop of 60 ms on player damage. Expose `FS.game = {run, state, start(diverId, seed), goto(screen)}` for testing.
- Type: Google Fonts "Big Shoulders Stencil Display" (titles, numbers) and "Barlow" (body), with fallbacks. Palette above. Styled like enamel station signage and stamped plates; no rounded generic cards, no emoji, no gradients on text, sentence case, nothing under 13px. Works at 360px wide and at 1920px. Respect prefers-reduced-motion. Visible focus, screens usable by keyboard.
- index.html: `<!DOCTYPE html>`, `<title>Bloop Troop</title>`, right after it a `<meta name="claude:search" content="...">` (2 to 4 plain sentences describing the game), viewport width=device-width. Scripts last in body, relative paths.

## Working rules

Write each file in one go, then fix. Don't build demos, READMEs or extra docs. Check your work (`node --check`, and tests for A). Final report: at most 120 words, listing only deviations from this spec, contract additions and known problems.
