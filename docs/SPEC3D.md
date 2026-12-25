# BLOOP TROOP 3D: art, camera and desktop spec

Bloop Troop becomes a third-person 3D Windows game. `SPEC.md` still defines the rules, characters, creatures, items,
events and sim state (`src/data.js`, `src/sim.js`: finished, do not change). This file replaces SPEC.md's "Render"
section and its 2D camera and controls. The old 2D renderer is in `the old 2D renderer (not kept)` for reference on character identity.

**Tone (decided by the user):** the name, title screen and menus are playful; the levels stay dark and the creatures a
little spooky. **Originality:** every design comes from these specs or your own invention. Do not imitate characters,
creatures, props, layouts or styles from any existing game, film or cartoon. No toy, mascot or living-object characters.

## Tech

- `vendor/three.bundle.js` gives a global `THREE` (r188) that also holds: EffectComposer, RenderPass, ShaderPass, SMAAPass,
  UnrealBloomPass, OutputPass, RoundedBoxGeometry, BufferGeometryUtils. Plain IIFE scripts attach to `window.FS`; no modules.
- Script order: vendor/three.bundle.js, src/data.js, src/sim.js, src/art.js, src/render3d.js, src/audio.js, src/ui.js, src/main.js.
- No external assets or network. All geometry, textures (canvas or DataTexture) and animation are made in code.
- Target: 60 fps at 1920x1080 on a mid-range GPU. At most 250 draw calls and 6 real-time lights in view, 1 or 2 shadow casters.
- See your work: `npx electron tools/shot.js <page.html> <out.png> [w] [h] [waitMs] "[js to run after load]"` prints the page
  console and saves a PNG that you can Read. Save shots in `shots/`. Put test pages in `tools/` with names starting `test-`.

| Owner | Files |
|---|---|
| Art (Opus) | `src/art.js` (may split into `src/art-*.js`, loaded before art.js; report the names) |
| Engine (Sonnet) | `src/render3d.js`, `src/main.js`, `src/ui.js`, `src/style.css`, `index.html`, `desktop/main.js`, `tools/package.js` |

## Space

1 tile (48 sim px) = 2 world units, so `S = 1/24`. Sim (x, y) becomes world (x*S, 0, y*S), Y up, floor at 0. Walls are 3.4 units
high. A diver is about 1.7 units tall. Every model has its origin on the floor at its centre and faces **+X**; the engine sets
`root.rotation.y = -face`.

## Art contract: `FS.art`

Each factory returns `{root: THREE.Object3D, update(dt, state), dispose()}`. Animation is procedural inside `update`.

- `init(renderer)`: shared materials and textures.
- `diver(id)`: state `{speed 0..1.6, sprint, sneak, crank, down, hidden, hurt 0..1, t}`. Idle, walk, sprint, sneak (crouched), crank,
  hurt and downed poses, with smooth blends. Expose `lampAnchor` (Object3D at the helmet lamp).
- `creature(id)`: state `{state (sim state name), speed 0..1.6, noise 0..1, t}`. Distinct idle, patrol, chase, windup, lunge, rest and
  stunned motion. Glow comes from emissive parts plus at most one light, exposed as `glow`.
- `pump()`: state `{progress, done, cranking, t}`: flywheel turns with cranking, pilot lamp coral when dead and cyan when done.
- `bell()`: state `{open, alarm, t}`: chain rising out of sight, hatch opens, warm light spills out during the alarm.
- `pickup()`, `flare()`: the Lampwife's lure must look exactly like `pickup()` until she lunges.
- `station(world)`: builds the whole level from the tile grid: floor, walls with thickness and trim, corridors, flooded patches with a
  water surface, weed that sways (tall enough to hide a crouched diver), ceiling pipes and girders that never block the camera, and props
  against walls (gauges, valves, crates, hoses, lockers, signs with invented text). Merged or instanced. Also `{root, update(dt, t), dispose()}`.
  Props never stand on walkable tiles where they would look like obstacles.
- `environment(scene, modifierId)`: fog, ambient and hemisphere light, drifting particles, caustics. Variants for brownout, silt and cold.
- `lamp()`: `{root, setRange(units), update}`: the player's warm spotlight with a soft visible beam and shadows.
- `titleScene()`: `{scene, camera, update(t, aspect), dispose()}`: the four divers as a lively crew on the right two thirds, the bell behind them,
  lots of bubbles, and a Hagmaw sneaking up. The left third stays calm for the title text; when aspect < 0.9 the crew fills the upper half.
- `portraitScene(diverId)`: `{scene, camera, update(t)}`: a lit three-quarter studio view for crew select.

**Art direction:** a hand-inked storybook brought into 3D: chunky, readable, tactile shapes with stepped (toon) shading, ink-dark outlines on
characters and pumps, and painterly texture on the metal. Petrol-black water, bone trim, coral accents, brass machinery; creature glow in hot pink,
cold cyan or acid yellow. Not navy and gold, not purple haze. Silhouette first: each diver and creature must be recognisable as a black shape at
12 units. Divers: Skerry slim with fins and a helmet crest, Brack broad with a flat-topped helmet and welding tank, Fenwick in a long skirted
suit with a beard behind the glass, Wick small with an antenna light and a flare bandolier. Creatures as in SPEC.md, eerie rather than
gory: Hagmaw (jaw wider than its head), The Hark (eyeless ribbon eel with ear fans that flare on noise), Lampwife (nearly invisible until the lunge),
Veil (translucent bell with trailing threads), Tallyman (crab with old helmets on its back), Stiltmother (legs taller than the walls, small body high above).

## Engine: `FS.render` (render3d.js)

Same entry points as before: `init(canvas)`, `resize()`, `draw(run, ui, dt)`, `portrait(ctx, diverId, size, t)`, `itemIcon(ctx, itemId, size)` (keep the 2D
icons from the old 2D renderer (not kept)), `onEvent(ev)`, `lampRange(run)`, plus `drawTitle(t)` in place of `poster`, and `look(dx, dy)`, `yaw()`.

- **Camera:** third person, behind and slightly above the right shoulder, about 4.6 units back, FOV 62 (setting 55 to 90), +8 when sprinting, lower when sneaking. Smooth
  follow. It never goes through walls: march the tile grid from the player and pull in quickly, ease out slowly. Pitch -35 to +40 degrees. The player fades if the
  camera is closer than 1.2 units.
- **Controls:** mouse look with pointer lock (click to capture; losing the lock pauses), sensitivity and invert-Y settings. WASD is relative to the camera; `aim` sent to the sim is the
  camera yaw converted to a sim angle. Other keys as in SPEC.md (Shift, C, hold E, Space, Q, F, Esc or P). Fall back to drag-look when pointer lock is refused.
- **Sync:** create and dispose models as the world changes; interpolate positions and turn smoothly; one lamp for the player, cheap glow for crew. Creatures farther than the fog do not render.
- **Gauge check:** large HUD dial (canvas or SVG) just below screen centre: needle, band, perfect band, with clear good, perfect and miss feedback.
- **Direction help in 3D:** a compass strip at the top with the bell and unfinished pumps within 30 units, edge arrows during the alarm, ping reveals creatures and pumps as glowing outlines
  through walls, and a soft directional warning at the screen edge when a creature is chasing from outside the view.
- **Post:** bloom restrained, SMAA, vignette, red pulse on low seals. Quality setting: Low (no bloom or shadows, 0.75 scale), Medium, High. Hit shake, brief slow-motion on a perfect check;
  both off with reduced motion.
- If `FS.art` or one of its factories is missing or throws, use plain placeholder shapes, so the game always runs.
- Settings and save data keep the key `blooptroop.v1`; add `{sens, invertY, fov, quality}` with defaults. Old saves must load.
- Show loading progress if building a level takes longer than 300 ms.

## Desktop

`desktop/main.js`: Electron window titled Bloop Troop, 1280x720 minimum 960x540, F11 fullscreen, no menu bar, `contextIsolation` on, `nodeIntegration` off, sandbox on, navigation and
new windows blocked. Bundle nothing remote: replace the Google Fonts links with local fallbacks unless the fonts are vendored. A Quit button on the title in desktop only.
`tools/package.js`: builds `dist/Bloop Troop-win32-x64/Bloop Troop.exe` with @electron/packager, including only index.html, src, vendor and desktop.

## Working rules

Touch only your own files. No git, servers or sub-agents. Look at real screenshots and fix what looks weak before finishing. Final report: at most 150 words with deviations, contract changes and known problems.
