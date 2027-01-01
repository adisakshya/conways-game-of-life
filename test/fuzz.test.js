import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LIMITS, ParseError, parse, parseRLE } from '../src/patterns.js';
import { toRLE } from '../src/serialize.js';

// Seeded fuzzing of the text parsers (issue #58). Every input comes from a
// deterministic PRNG, so a failure is reproducible from the seed it prints.
// Set FUZZ_SEED to replay or explore; the default run is fixed.

const SEED = Number(process.env.FUZZ_SEED ?? 20270101) >>> 0;
const PER_GENERATOR = 400;
const CODES = new Set(['too-large', 'dimensions', 'cells', 'rule', 'syntax']);

function seeded(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const int = (rng, n) => Math.floor(rng() * n);
const pick = (rng, s) => s[int(rng, s.length)];
const fromAlphabet = (rng, alphabet, length) => Array.from({ length }, () => pick(rng, alphabet)).join('');

const GENERATORS = {
  rle: (rng) => fromAlphabet(rng, 'bo$!.A \n0123456789', int(rng, 200)),
  plaintext: (rng) => fromAlphabet(rng, '.O*\t \n!', int(rng, 400)),
  digits: (rng) => fromAlphabet(rng, '0123456789', 1 + int(rng, 40)) + fromAlphabet(rng, 'bo$!', int(rng, 6)),
  headers: (rng) => {
    const num = () => (rng() < 0.2 ? String(int(rng, 100000)) : String(int(rng, 300)));
    const rule = pick(rng, ['B3/S23', '23/3', 'b3/s23', 'B36/S23', 'B2/S', '', 'junk']);
    const header = `x = ${num()}, y = ${num()}${rule === '' ? '' : `, rule = ${rule}`}`;
    const body = fromAlphabet(rng, 'bo$0123456789', int(rng, 60));
    return `${pick(rng, ['', '#C comment\n', '#N name\n'])}${header}\n${body}${rng() < 0.7 ? '!' : ''}\n`;
  },
  unicode: (rng) => {
    const length = int(rng, 120);
    let out = '';
    for (let i = 0; i < length; i++) out += String.fromCodePoint(int(rng, 0x2fff) + (rng() < 0.1 ? 0x10000 : 0));
    return out.replace(/[\ud800-\udfff]/g, '?');
  },
  // Valid-looking RLE with a few random edits, to reach the deeper code paths.
  mutated: (rng) => {
    const base = 'x = 3, y = 3, rule = B3/S23\nbob$2bo$3o!\n';
    const chars = [...base];
    for (let k = int(rng, 5); k >= 0; k--) {
      const i = int(rng, chars.length);
      const action = int(rng, 3);
      if (action === 0) chars.splice(i, 1);
      else if (action === 1) chars.splice(i, 0, pick(rng, 'bo$!0123456789xy=,#\n '));
      else chars[i] = pick(rng, 'bo$!0123456789xy=,#\n ');
    }
    return chars.join('');
  },
};

function check(text, label, seed) {
  const where = `${label}, seed ${seed}, input ${JSON.stringify(text.slice(0, 200))}`;
  let pattern;
  try {
    pattern = parse(text);
  } catch (e) {
    assert.ok(e instanceof ParseError, `threw a non-ParseError (${e?.name}: ${e?.message}) for ${where}`);
    assert.ok(e instanceof SyntaxError, `ParseError is not a SyntaxError for ${where}`);
    assert.ok(CODES.has(e.code), `unexpected code ${e.code} for ${where}`);
    return false;
  }
  // 2. Returned patterns respect the limits and sit at the origin.
  assert.ok(pattern.width <= LIMITS.maxWidth && pattern.height <= LIMITS.maxHeight, `over the size limit for ${where}`);
  assert.ok(pattern.cells.length <= LIMITS.maxCells, `over the cell limit for ${where}`);
  let minX = Infinity;
  let minY = Infinity;
  for (const [x, y] of pattern.cells) {
    assert.ok(Number.isInteger(x) && Number.isInteger(y), `non-integer cell for ${where}`);
    assert.ok(x >= 0 && y >= 0 && x < pattern.width && y < pattern.height, `cell outside width x height for ${where}`);
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
  }
  if (pattern.cells.length) assert.ok(minX === 0 && minY === 0, `bounding box not at the origin for ${where}`);
  // A zero-count token such as `0$` or `0o` hits a known parser bug (duplicate
  // cells; see the todo test below). Those inputs skip the uniqueness and
  // round-trip checks so the rest of the contract is still enforced.
  const zeroCount = /(?<!\d)0+(?=\D)/.test(text.replace(/^[#!].*$/gm, '').replace(/^\s*x\s*=.*$/gim, ''));
  if (!zeroCount) {
    const keys = new Set(pattern.cells.map(([x, y]) => `${x},${y}`));
    assert.equal(keys.size, pattern.cells.length, `duplicate cells for ${where}`);
  }
  // 3. Round trip through RLE export.
  if (pattern.cells.length && !zeroCount) {
    const back = parseRLE(toRLE(pattern));
    assert.equal(back.width, pattern.width, `round-trip width for ${where}`);
    assert.equal(back.height, pattern.height, `round-trip height for ${where}`);
    assert.deepEqual(back.cells, pattern.cells, `round-trip cells for ${where}`);
  }
  return true;
}

for (const [name, generate] of Object.entries(GENERATORS)) {
  test(`fuzz: ${name} inputs never break the parser contract (seed ${SEED})`, () => {
    const rng = seeded(SEED ^ [...name].reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, 7));
    for (let i = 0; i < PER_GENERATOR; i++) check(generate(rng), `${name} #${i}`, SEED);
  });
}

test('fuzz: oversized input is refused with too-large', () => {
  const rng = seeded(SEED);
  const text = fromAlphabet(rng, 'bo$', LIMITS.maxChars + 1 + int(rng, 50));
  assert.throws(() => parse(text), (e) => e instanceof ParseError && e.code === 'too-large');
});

test('fuzz: non-string input is a ParseError', () => {
  for (const value of [undefined, null, 5, {}, []]) {
    assert.throws(() => parse(value), (e) => e instanceof ParseError && e.code === 'syntax');
  }
});

test('fuzz: the mutated generator reaches the accepting paths', () => {
  const rng = seeded(SEED + 1);
  let accepted = 0;
  for (let i = 0; i < PER_GENERATOR; i++) if (check(GENERATORS.mutated(rng), `mutated #${i}`, SEED + 1)) accepted++;
  assert.ok(accepted > 0, 'no mutated input parsed; the fuzz test is not reaching the accepting paths');
});

// Found by the fuzz run above and deliberately not fixed here (the issue scopes
// this PR to tests): a zero-count row end rewinds x without advancing y, so the
// same row is written twice and the pattern holds duplicate cells.
test('fuzz finding: a zero-count row end (0$) must not produce duplicate cells', { todo: 'parser bug found by fuzzing; see PR description' }, () => {
  const { cells } = parse('x = 2, y = 1\no0$o!');
  assert.equal(new Set(cells.map(([x, y]) => `${x},${y}`)).size, cells.length);
});
