(function () {
  'use strict';
  const FS = (globalThis.FS ||= {});

  const diver = (id, name, animal, role, blurb, seals, speed, crank, air, quiet, ability, cost, color, trim) =>
    ({ id, name, animal, role, blurb, seals, speed, crank, air, quiet, ability, cost, color, trim });

  const divers = [
    diver('skerry', 'Juno Skerry', 'flying fish', 'Runner', 'Flaps her fin sleeves and is already round the corner.',
      3, 178, 0.85, 120, 1.0,
      { id: 'jet', name: 'Jet', desc: 'A short burst of speed from the back tank.', cd: 14 },
      0, '#ff5a3c', '#efe3c8'),
    diver('brack', 'Odile Brack', 'manatee', 'Welder', 'Big mitts, soft heart, and a patch for every leak.',
      4, 150, 1.25, 90, 1.15,
      { id: 'patch', name: 'Patch', desc: 'Mends one seal for you and any crew close by.', cd: 60 },
      0, '#d9a441', '#5b2b1e'),
    diver('fenwick', 'Old Fenwick', 'cuttlefish', 'Navigator', 'Has a chart for everywhere, and a story to go with each.',
      3, 160, 1.0, 100, 0.8,
      { id: 'ping', name: 'Ping', desc: 'Shows every creature and pump for six seconds.', cd: 25 },
      120, '#efe3c8', '#2f7f86'),
    diver('wick', 'Wick Amadi', 'sea bunny', 'Signaller', 'Tiny, freckled, and never short of something bright.',
      2, 170, 1.1, 100, 0.7,
      { id: 'flare', name: 'Flare', desc: 'Drops a flare that draws nearby creatures for six seconds.', cd: 30 },
      200, '#c86bd6', '#f6d7ff'),
    diver('bubs', 'Bubs Pomfrey', 'pufferfish', 'Bouncer', 'Round, cheerful, and very hard to push around.',
      4, 156, 0.95, 95, 1.05,
      { id: 'puff', name: 'Puff', desc: 'Swells up, shoving nearby creatures back and dazing them.', cd: 28 },
      160, '#8fe0b0', '#2b5a48'),
    diver('tilly', 'Tilly Marl', 'seahorse', 'Tuner', 'Hums along with the pumps until they behave.',
      2, 166, 1.05, 105, 0.85,
      { id: 'tune', name: 'Fine tune', desc: 'For nine seconds the gauge band doubles and misses are silent.', cd: 34 },
      260, '#5aa9ff', '#ffe08a'),
  ];

  const creature = (id, name, hint, radius, speed, chase, sight, firstDepth, color) =>
    ({ id, name, hint, radius, speed, chase, sight, firstDepth, color });

  const creatures = {
    hagmaw: creature('hagmaw', 'Hagmaw', 'It hunts by sight. Break its view or hide in the weed.',
      20, 70, 158, 280, 2, '#ff3d8b'),
    hark: creature('hark', 'The Hark', 'Blind, and listening. Creep, or stand still.',
      16, 55, 200, 0, 2, '#7df9ff'),
    lampwife: creature('lampwife', 'Lampwife', 'Not every glint on the floor is brass.',
      18, 0, 360, 95, 2, '#e8ff5a'),
    veil: creature('veil', 'Veil', 'Walls mean nothing to it. Its touch chills and empties your tank.',
      24, 38, 38, 0, 3, '#7df9ff'),
    tallyman: creature('tallyman', 'Tallyman', 'When it rears up, step out of its line.',
      22, 60, 330, 190, 4, '#e8ff5a'),
    stiltmother: creature('stiltmother', 'Stiltmother', 'The alarm wakes her. Do not linger.',
      40, 62, 62, 0, 6, '#ff3d8b'),
  };

  // The Brined: each diver's twin, overgrown by the sea.
  const brined = (from, name, hint, radius, speed, chase, sight, firstDepth, color) => {
    creatures['brined-' + from] =
      Object.assign(creature('brined-' + from, name, hint, radius, speed, chase, sight, firstDepth, color), { from, brined: true });
  };
  brined('skerry', 'Brined Skerry', 'When she coils, step sideways. After a burst she has to pant.',
    18, 76, 142, 300, 1, '#ff5a3c');
  brined('brack', 'Brined Brack', 'Slow and stubborn. Back away when the anchor goes up.',
    22, 56, 130, 280, 1, '#d9a441');
  brined('fenwick', 'Brined Fenwick', 'When the ring comes, hold perfectly still.',
    18, 52, 158, 440, 3, '#7df9ff');
  brined('wick', 'Brined Wick', 'Keep your lamp on it. It only moves in the dark.',
    16, 46, 168, 460, 3, '#f6d7ff');
  brined('bubs', 'Brined Bubs', 'If it starts to swell, get well away.',
    22, 58, 112, 230, 2, '#8fe0b0');
  brined('tilly', 'Brined Tilly', 'It hears a botched gauge. Do not be where it lands.',
    16, 60, 205, 130, 2, '#5aa9ff');

  const item = (id, name, desc, cost, kind) => ({ id, name, desc, cost, kind });
  const items = [
    item('sealant', 'Sealant', 'Mends one broken seal.', 25, 'use'),
    item('airflask', 'Air flask', 'Refills your air and stops it draining for eight seconds.', 15, 'use'),
    item('noisemaker', 'Noisemaker', 'Throws a loud clatter the way you are facing.', 20, 'use'),
    item('depthcharge', 'Depth charge', 'Stuns every creature close to you for five seconds.', 40, 'use'),
    item('fins', 'Fins', 'Move 6% faster.', 45, 'perm'),
    item('bigtank', 'Big tank', 'Carry 20 more air.', 35, 'perm'),
    item('greased', 'Greased gloves', 'Crank pumps 12% faster.', 40, 'perm'),
    item('softboots', 'Soft boots', 'Make 15% less noise.', 40, 'perm'),
    item('lens', 'Polished lens', 'Your lamp reaches 15% further.', 45, 'perm'),
    item('extraseal', 'Extra seal', 'One more seal on your suit. Can be bought twice.', 70, 'perm'),
  ];

  const modifiers = [
    { id: 'none', name: 'Still water', desc: 'Nothing unusual down here.' },
    { id: 'brownout', name: 'Brownout', desc: 'Your lamp reaches much less far.' },
    { id: 'silt', name: 'Silt', desc: 'Murky water: lamps and creatures see less.' },
    { id: 'cold', name: 'Cold current', desc: 'Air drains faster.' },
    { id: 'rich', name: 'Rich seam', desc: 'Twice as much loose brass.' },
    { id: 'infested', name: 'Infested', desc: 'One more creature than usual.' },
  ];

  FS.data = { divers, creatures, items, modifiers };
})();
