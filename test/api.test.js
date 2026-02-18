const assert = require('assert');

// Import helpers from the server (this will also start the server when tests run)
// In a larger system these helpers would live in their own module.
// eslint-disable-next-line global-require
const { parseAmountToCents, formatAmountFromCents } = require('../src/server');

function testParseAmountToCents() {
  assert.strictEqual(parseAmountToCents(0), 0, '0 should be 0 cents');
  assert.strictEqual(parseAmountToCents('10'), 1000, '"10" should be 1000 cents');
  assert.strictEqual(
    parseAmountToCents('10.50'),
    1050,
    '"10.50" should be 1050 cents (rounded)'
  );
  assert.strictEqual(
    parseAmountToCents(' 99.999 '),
    10000,
    '"99.999" should round to 10000 cents'
  );
  assert.strictEqual(
    parseAmountToCents(-1),
    null,
    'Negative amounts should be rejected as null'
  );
}

function testFormatAmountFromCents() {
  assert.strictEqual(
    formatAmountFromCents(0),
    0,
    '0 cents should format to 0 rupees'
  );
  assert.strictEqual(
    formatAmountFromCents(1050),
    10.5,
    '1050 cents should format to 10.5 rupees'
  );
  assert.strictEqual(
    formatAmountFromCents(1),
    0.01,
    '1 cent should format to 0.01 rupees'
  );
}

function run() {
  try {
    testParseAmountToCents();
    testFormatAmountFromCents();
    // eslint-disable-next-line no-console
    console.log('All money helper tests passed.');
    process.exit(0);
  } catch (err) {
    // eslint-disable-next-line no-console
    console.error('Test failed:', err.message);
    process.exit(1);
  }
}

run();

