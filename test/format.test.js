import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { formatNumber } from '../src/format.js';

// Make every bare toLocaleString() behave like a German (or French) browser.
function withBrowserLocale(locale, fn) {
  const original = Number.prototype.toLocaleString;
  Number.prototype.toLocaleString = function (loc, opts) { return original.call(this, loc ?? locale, opts); };
  try { return fn(); } finally { Number.prototype.toLocaleString = original; }
}

test('formatNumber uses English separators', () => {
  assert.equal(formatNumber(0), '0');
  assert.equal(formatNumber(999), '999');
  assert.equal(formatNumber(1234567), '1,234,567');
});

test('formatNumber ignores the browser language', () => {
  for (const locale of ['de-DE', 'fr-FR', 'hi-IN', 'ar-EG']) {
    withBrowserLocale(locale, () => {
      assert.notEqual((1234567).toLocaleString(), '1,234,567', `${locale} should differ from en-US`);
      assert.equal(formatNumber(1234567), '1,234,567');
    });
  }
});

test('numbers in src/ go through formatNumber, not toLocaleString', () => {
  for (const file of readdirSync(new URL('../src/', import.meta.url)).filter((f) => f.endsWith('.js'))) {
    const lines = readFileSync(new URL(`../src/${file}`, import.meta.url), 'utf8').split('\n');
    lines.forEach((line, i) => {
      if (!line.includes('toLocaleString')) return;
      // A saved-at date legitimately follows the browser's locale; nothing else may.
      assert.ok(line.includes('new Date('), `${file}:${i + 1} formats a number with toLocaleString`);
    });
  }
});
