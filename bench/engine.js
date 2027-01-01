// Engine benchmark: node bench/engine.js
// Times Engine.step() on seeded 25% random toroidal boards. Boards and the
// step sequence are deterministic (mulberry32 seed); only the timings vary.
// Kept outside test/ so `node --test` never runs it.

import os from 'node:os';
import { performance } from 'node:perf_hooks';
import { Engine } from '../src/engine.js';

const SEED = 60;
const DENSITY = 0.25;
const WARMUP = 200;
const SIZES = [
  { width: 128, height: 80, generations: 3000 },
  { width: 256, height: 160, generations: 2000 }, // default board
  { width: 512, height: 320, generations: 500 },
];

// Deterministic PRNG (mulberry32), same generator as test/serialize.test.js.
function seeded(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function run({ width, height, generations }) {
  const engine = new Engine(width, height);
  engine.randomize(DENSITY, seeded(SEED));
  for (let i = 0; i < WARMUP; i++) engine.step();
  const start = performance.now();
  for (let i = 0; i < generations; i++) engine.step();
  const ms = performance.now() - start;
  const perGen = ms / generations;
  return {
    size: `${width} x ${height}`,
    generations,
    'ms/gen': perGen.toFixed(3),
    'gen/s': Math.round(1000 / perGen),
    'Mcell/s': ((width * height) / perGen / 1000).toFixed(1),
    population: engine.population,
  };
}

const cpus = os.cpus();
console.log(`Node ${process.version} on ${process.platform} ${process.arch}`);
console.log(`CPU: ${cpus[0]?.model ?? 'unknown'} (${cpus.length} logical cores)`);
console.log(`Seed ${SEED}, density ${DENSITY}, warm-up ${WARMUP} generations\n`);
console.table(SIZES.map(run));
