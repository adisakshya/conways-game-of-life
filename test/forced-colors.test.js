import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const css = await readFile(new URL('../styles.css', import.meta.url), 'utf8');
const start = css.indexOf('@media (forced-colors: active)');

test('styles.css has a forced-colors section', () => {
  assert.ok(start > 0);
});

const block = css.slice(start);
const tokenBlock = block.match(/:root,\s*:root\[data-theme="dark"\]\s*{([^}]*)}/)[1];
const tokens = Object.fromEntries([...tokenBlock.matchAll(/--([\w-]+):\s*([^;]+);/g)].map(([, k, v]) => [k, v.trim()]));

const SYSTEM = /^(Canvas|CanvasText|ButtonText|ButtonFace|Highlight|HighlightText|GrayText|color-mix\(in srgb, CanvasText \d+%, transparent\))$/;

test('every canvas and UI token is a system colour under forced colors', () => {
  for (const name of ['bg', 'panel', 'fg', 'accent', 'accent-ink', 'focus', 'board', 'board-background', 'cell', 'grid-minor', 'grid-major', 'hover', 'ghost', 'cursor', 'cursor-halo']) {
    assert.match(tokens[name] ?? '', SYSTEM, `--${name}`);
  }
});

test('cells, board, ghost and keyboard cursor are mutually distinguishable', () => {
  assert.notEqual(tokens.cell, tokens.board);
  assert.notEqual(tokens.ghost, tokens.board);
  assert.notEqual(tokens.cursor, tokens.board);
  assert.notEqual(tokens.cursor, tokens['cursor-halo']);
});

test('selected tool and theme use a border, not only a background', () => {
  assert.match(block, /input:checked \+ \.tool-face[^{]*{[^}]*border: 2px solid ButtonText/);
});

test('no light or dark token is changed outside the media query', () => {
  assert.ok(!css.slice(0, start).includes('Highlight'));
});
