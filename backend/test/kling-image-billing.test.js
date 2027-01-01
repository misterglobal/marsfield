const test = require('node:test');
const assert = require('node:assert/strict');
const { quoteGeneration } = require('../dist/services/billing.service');

test('Kling charges the full base price for every variation', () => {
  const quote = quoteGeneration({
    workflow: 'text-to-image', model: 'kwaivgi/kling-v4-image',
    params: { resolution: '2k', variations: 4 },
  });
  assert.equal(quote.baseCredits, 3);
  assert.equal(quote.totalCredits, 12);
});

test('Kling includes only submitted references in each variation price', () => {
  const quote = quoteGeneration({
    workflow: 'text-to-image', model: 'kwaivgi/kling-v4-image',
    params: { resolution: '4k', variations: 2, reference_image_ids: ['a', 'b'] },
  });
  assert.equal(quote.baseCredits, 8);
  assert.equal(quote.totalCredits, 16);
});
