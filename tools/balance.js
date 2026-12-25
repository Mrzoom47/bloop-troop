// Reuses the test file's autopilot to play mortal runs and reports how far they get.
const fs = require('fs'), path = require('path');
const src = fs.readFileSync(path.join(__dirname, '..', 'test', 'sim.test.js'), 'utf8').replace(/\r\n/g, '\n')
  .split('// ---------------------------------------------------------------- tests')[0];
const Module = require('module'), m = new Module(path.join(__dirname, '..', 'test', 'x.js'));
m.filename = path.join(__dirname, '..', 'test', 'x.js'); m.paths = [];
m._compile(src + '\nmodule.exports = { sim, autopilot, playDepth };', m.filename);
const { sim, autopilot } = m.exports;
// Basic sense: creep near a Hark that has not noticed, and use a repair when hurt.
function playDepth(run, max) {
  for (let i = 0; i < max * 60 && (run.phase === 'dive' || run.phase === 'alarm'); i++) {
    const w = run.world, p = w.crew[0], inp = autopilot(run);
    const hark = w.creatures.find((c) => c.id === 'hark' && Math.hypot(c.x - p.x, c.y - p.y) < 330);
    if (hark && hark.state !== 'chase') { inp.sprint = false; inp.sneak = true; }
    if (run.item === 'sealant' && p.seals < p.maxSeals) inp.item = true;
    // Read the tells: hold still for a sonar ring, keep the lamp on a Brined Wick.
    if (w.creatures.some((c) => c.state === 'ping' && Math.hypot(c.x - p.x, c.y - p.y) < 430)) { inp.mx = 0; inp.my = 0; }
    const stalker = w.creatures.find((c) => c.id === 'brined-wick' && Math.hypot(c.x - p.x, c.y - p.y) < 260 &&
      sim.lineOfSight(w, p.x, p.y, c.x, c.y));
    if (stalker) inp.aim = Math.atan2(stalker.y - p.y, stalker.x - p.x);
    const id = p.id;
    if (id === 'bubs' && w.creatures.some((c) => c.state !== 'rest' && c.state !== 'stunned' &&
      Math.hypot(c.x - p.x, c.y - p.y) < 110)) inp.ability = true;
    if (id === 'tilly' && p.cranking) inp.ability = true;
    sim.step(run, inp, 1 / 60); run.events.length = 0;
  }
}
const RUNS = 60, reached = {}, tried = {}, cleared = {}, time = {}, why = {}, hits = {};
for (const id of [process.argv[2]]) {
  let sum = 0;
  for (let s = 1; s <= RUNS; s++) {
    const run = sim.newRun({ diverId: id, seed: s * 7919 });
    let d = 0;
    while (d < 15) {
      sim.startDepth(run); const t0 = run.time, h0 = run.stats.hits;
      playDepth(run, 600); tried[d + 1] = (tried[d + 1] || 0) + 1;
      hits[d + 1] = (hits[d + 1] || 0) + run.stats.hits - h0;
      time[d + 1] = (time[d + 1] || 0) + run.time - t0;
      if (run.phase !== 'cleared') { why[run.lostReason || run.phase] = (why[run.lostReason || run.phase] || 0) + 1; break; }
      d++; cleared[d] = (cleared[d] || 0) + 1;
      for (const o of sim.shopOffer(run)) sim.buy(run, o);
    }
    sum += d;
  }
  console.log(id, 'mean depths cleared', (sum / RUNS).toFixed(2));
}
for (const d of Object.keys(tried)) console.log(`depth ${d}: tried ${tried[d]}, cleared ${Math.round(100 * (cleared[d] || 0) / tried[d])}%, hits ${(hits[d] / tried[d]).toFixed(1)}, ${(time[d] / tried[d]).toFixed(0)} s`);
console.log(why);
