# Bloop Troop

An original third-person 3D survival game for Windows. You and your crew of sea critters ride a diving bell into a drowned pumping station, crank the dead pumps back to life, and get out before the bell leaves without you.

![The Bloop Troop title screen](docs/title.png)

## Play

1. Download the zip from the [latest release](../../releases/latest).
2. Unzip the whole folder. The game needs the files next to it.
3. Open `Bloop Troop.exe`.

Windows may show a warning because the game is not code-signed.

## The troop and the Brined

Stay down too long and the sea moves in. Every character has a Brined version that remembers how they move.

![The six characters, with their Brined versions below](docs/pairs.png)

| Character | Ability | Brined version |
|---|---|---|
| Juno Skerry, flying fish | Quick burst of speed | Coils, then sprints on all fours |
| Odile Brack, manatee | Patches up the crew | Slow and stubborn, with an anchor slam |
| Old Fenwick, cuttlefish | Reveals creatures and pumps | Sonar that finds anyone moving |
| Wick Amadi, sea bunny | Drops a flare as a lure | Shrinks your lamp and creeps in the dark |
| Bubs Pomfrey, pufferfish | Shoves creatures away | Swells up and bursts |
| Tilly Marl, seahorse | Makes pump gauges easier | Comes hopping when you miss a gauge |

## Controls

| Action | Key |
|---|---|
| Move, look | WASD, mouse |
| Sprint, sneak | Shift, C |
| Lock on to a pump, board the bell | E |
| Gauge check | Space |
| Ability, item | Q, F |
| Pause, fullscreen | P or Esc, F11 |

## Play with friends

Choose **Play with friends**, then **Host a room**, and share the 6-character code. Up to 4 people can play, and everyone needs the same version.

Rooms use the public PeerJS service to find each other, then connect directly where possible, so players can usually see each other's IP address. Only share codes with people you trust. Solo play works offline.

## Build from source

Needs Node.js 22 or newer.

```
npm install
npm start
npm test
npm run package
```

`npm run package` writes the game to `dist/`. The design notes are in `docs/`.

## Credits

Built with [Three.js](https://threejs.org) (MIT), [PeerJS](https://peerjs.com) (MIT) and [Electron](https://www.electronjs.org) (MIT). Fonts: Big Shoulders Stencil Display and Barlow (SIL Open Font License). Their licences are in `vendor/`.
