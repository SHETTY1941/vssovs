'use strict';
/** Unit checks for the PHP-compatible helpers. */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { parseCsv } = require('../services/csvService');
const { phpInt, phpRound, randomCode, initial } = require('../utils/helpers');
const { normaliseChoices } = require('../services/votingService');

test('parseCsv behaves like fgetcsv', () => {
  assert.deepEqual(parseCsv('a,b\r\nc,"d, e"\n'), [['a', 'b'], ['c', 'd, e']]);
  assert.deepEqual(parseCsv('"say ""hi""",x'), [['say "hi"', 'x']]);
  assert.deepEqual(parseCsv('"multi\nline",z\n'), [['multi\nline', 'z']]);
  assert.deepEqual(parseCsv('\n'), [['']]);
  assert.deepEqual(parseCsv('  "q",r'), [['q', 'r']]);
});

test('phpInt matches PHP (int) casts', () => {
  assert.equal(phpInt('3'), 3);
  assert.equal(phpInt('3.9'), 3);
  assert.equal(phpInt('1e2'), 100);
  assert.equal(phpInt('abc'), 0);
  assert.equal(phpInt(' 7 apples'), 7);
  assert.equal(phpInt(undefined), 0);
});

test('phpRound rounds half away from zero', () => {
  assert.equal(phpRound(2.5), 3);
  assert.equal(phpRound(33.35, 1), 33.4);
  assert.equal(phpRound(66.666, 1), 66.7);
});

test('access codes use the read-aloud alphabet', () => {
  for (let i = 0; i < 200; i++) assert.match(randomCode(10), /^[2-9A-HJ-NP-Z]{10}$/);
});

test('initial handles empty and non-Latin names', () => {
  assert.equal(initial(''), '?');
  assert.equal(initial('  Ravi'), 'R');
  assert.equal(initial('ராமன்'), 'ர');
});

test('ballot marks are normalised like the PHP code', () => {
  assert.deepEqual(normaliseChoices(['3', '3', 'x', '-1', 5]), [3, 5]);
  assert.deepEqual(normaliseChoices('7'), [7]);
  assert.deepEqual(normaliseChoices(undefined), []);
});
