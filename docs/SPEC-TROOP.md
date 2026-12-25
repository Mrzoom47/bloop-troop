# BLOOP TROOP: the troop and the Brined

Requested by the user: cute original playable characters, and a scary version of each one. This file overrides SPEC.md and
SPEC3D.md where they differ. The six deep-sea creatures and the dark levels stay as they are.

**Originality:** all designs are our own. Do not imitate the characters, corrupted characters, monsters, names or style of any existing
game, film or cartoon. The troop are sea animals in dive gear, not living objects, toys or stage mascots. The Brined are
overgrown by the sea (barnacle, coral, weed, salt, cracked glass): no black ooze, ink or dripping goo, and no gore.

## The troop (cute, playable)

Big head, small body, large expressive eyes, short limbs, one clear shape each. All wear dive gear made for their body: the helmet glass shows the
whole face. They blink, look around, wobble, and react (worried near a creature, delighted at a finished pump).

| id | name | animal | role | shape and look | suit / trim |
|---|---|---|---|---|---|
| skerry | Juno Skerry | flying fish | Runner | teardrop; long fin sleeves that flap when running, one crooked tooth, crest fin | #ff5a3c / #efe3c8 |
| brack | Odile Brack | manatee | Welder | big soft bean; round snout, tiny eyes, huge mitts, flat-topped helmet, welding tank | #d9a441 / #5b2b1e |
| fenwick | Old Fenwick | cuttlefish | Navigator | bell shape; beard of short tentacles, wavy pupils, bushy brows, long skirted suit, rolled chart | #efe3c8 / #2f7f86 |
| wick | Wick Amadi | sea bunny (sea slug) | Signaller | tiny egg; two tall soft ear-stalks with glowing tips, freckles, flare bandolier | #c86bd6 / #f6d7ff |
| bubs | Bubs Pomfrey | pufferfish | Bouncer | round ball; stubby fins, puffed cheeks, soft nubs for spines, suit laced too tight | #8fe0b0 / #2b5a48 |
| tilly | Tilly Marl | seahorse | Tuner | tall question mark; long snout, curled tail she balances on, tool belt, little coronet | #5aa9ff / #ffe08a |

New divers in `FS.data.divers`, after wick, with the same fields:
- bubs: seals 4, speed 156, crank 0.95, air 95, quiet 1.05, cost 160. Ability `puff`, "Puff": swells up and shoves creatures within 140px back 110px (never through walls) and stuns them 1.3 s, cd 28.
- tilly: seals 2, speed 166, crank 1.05, air 105, quiet 0.85, cost 260. Ability `tune`, "Fine tune": for 9 s the gauge band is twice as wide and misses make no noise, cd 34. `world.tune` = seconds left.

Every diver gets `animal` and a new cheerful one-line `blurb`. The crew is the player plus 2 random others.

## The Brined (scary, one per character)

Story, one line in How to play: "Stay down too long and the sea moves in. Those divers are Brined now. They remember how you move."
They keep one recognisable thing from the cute version, wrong in scale, posture or motion. Slow dread, sudden speed, unnatural stillness. Salt-pale
light in the eyes, cracked visor, coral and barnacle growing through the suit, colours drained to bone and bruise with one glowing accent.

Creature ids are `brined-<diverId>` in `FS.data.creatures`, with the usual fields plus `from: '<diverId>'` and `brined: true`. Names are "Brined Skerry" and so on.

| id | body | rule (its twin's ability, turned on you) |
|---|---|---|
| brined-skerry | runs on all fours, sleeves grown into long torn fin blades, helmet split into a grin of coral | hunts by sight; after 0.6 s of coiling, a burst at 340 for 0.7 s, then 2 s panting |
| brined-brack | door-wide, suit burst by barnacle plate, helmet sunk into the chest, one arm fused to an anchor | slow (chase 118) and never gives up while it can see you; stuns last a quarter as long; its slam (0.8 s windup, 95px) also knocks 15% off a nearby unfinished pump |
| brined-fenwick | beard grown to the floor, walks on it with the body dangling, one vast eye against the glass | every 7 s sends a visible sonar ring (420px, 0.9 s warning): if you are moving when it passes, hidden or not, it knows where you are for 5 s; stand still and it misses |
| brined-wick | very tall and thin, ears stretched into bent stalks of tiny lights, no face behind the glass | its light looks like a crewmate's glow from afar; within 260px your lamp shrinks to half; stands still while your lamp is on it, creeps at 120 when it is not |
| brined-bubs | swollen huge, spines through the suit, stretched smile, drifts just off the floor | patrols slowly; within 170px it inflates for 1 s, then bursts outward 150px: 1 seal and a long shove; then it is small and flees for 4 s |
| brined-tilly | neck unwound to twice its length, head hanging upside down, tail moves it like a spring | listens for gauges: any failed check within 900px brings it at 205; hops, so it is only dangerous on landing (0.45 s rhythm, visible shadow) |

- **Spawning:** every depth has at least one Brined and takes the slot that Hagmaw always had. Hagmaw now joins the normal unlocked pool from depth 2. Pick from characters who are not in the current crew;
  from depth 5 the player's own Brined can appear, and a crewmate who goes down has a 35% chance to be met as its Brined at the next depth (that crewmate still returns). Max 1 below depth 3, 2 below depth 6, then 3. (Speeds and ranges were tuned after this was written; src/data.js is the source.)
  First depths by type: skerry 1, brack 1, bubs 2, tilly 2, fenwick 3, wick 3.
- Total creature count is unchanged. All existing fairness rules apply: telegraphs, no hits near spawn, 4 s of calm after a bite, no early duplicates.
- New `creature.state` values used by the art: `windup, lunge, rest, stunned, chase, patrol, alert`, plus `frozen` (Wick in your lamp), `ping` (Fenwick) and `flee` (Bubs).
- New events: `ability{id:'puff'|'tune'}`, `sonar{creature,r}`, `burst{r}`, `slam{r}`, `brined{creature}` (first time one notices the player in a depth).

## Art contract additions

- `FS.art.diver(id)` for all six, redesigned as the animals above. State adds `mood: 'calm'|'worried'|'happy'`.
- `FS.art.creature('brined-<id>')` for all six, with the same interface as other creatures.
- `titleScene()`: the whole troop of six being cute up front, and one Brined, very still, in the dark at the back, noticed on second look. `portraitScene(id)`: all six; also `portraitScene('brined-<id>')`.
- Skerry and Brined Skerry (and each other pair) must be recognisable as the same character when shown side by side.
