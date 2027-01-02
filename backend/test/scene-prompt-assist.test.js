const test = require('node:test');
const assert = require('node:assert/strict');
const { validateScenePromptInputs, validateScenePromptResults, generateScenePrompts } = require('../dist/services/scene-prompt-assist.service');

test('validates scene counts, identifiers and text', () => {
  const scenes = validateScenePromptInputs([{ key: 'scene-1', lyric: '  City lights  ', duration: 5 }]);
  assert.deepEqual(scenes, [{ key: 'scene-1', lyric: 'City lights', duration: 5 }]);
  assert.throws(() => validateScenePromptInputs([]));
  assert.throws(() => validateScenePromptInputs(Array(21).fill({ key: 'x', lyric: 'a' })));
  assert.throws(() => validateScenePromptInputs([{ key: 'x', lyric: 'a' }, { key: 'x', lyric: 'b' }]));
  assert.throws(() => validateScenePromptInputs([{ key: 'x', lyric: 'a'.repeat(1201) }]));
  assert.throws(() => validateScenePromptInputs([{ key: 'x', lyric: '' }]));
});

test('rejects missing or mismatched results', () => {
  const scenes = [{ key: 'one', lyric: 'a' }];
  assert.deepEqual(validateScenePromptResults([{ key: 'one', prompt: ' City ' }], scenes), [{ key: 'one', prompt: 'City' }]);
  assert.throws(() => validateScenePromptResults([], scenes));
  assert.throws(() => validateScenePromptResults([{ key: 'other', prompt: 'City' }], scenes));
  assert.throws(() => validateScenePromptResults([{ key: 'one', prompt: '' }], scenes));
});

test('generates structured prompts with the supplied scene keys', async () => {
  const originalFetch = global.fetch;
  const originalKey = process.env.OPENAI_API_KEY;
  process.env.OPENAI_API_KEY = 'test-key';
  global.fetch = async (_url, options) => {
    const body = JSON.parse(options.body);
    assert.equal(body.text.format.strict, true);
    return { ok: true, json: async () => ({ output: [{ content: [{ type: 'output_text', text: JSON.stringify({ scenes: [{ key: 'one', prompt: 'City at dawn' }] }) }] }] }) };
  };
  try {
    assert.deepEqual(await generateScenePrompts([{ key: 'one', lyric: 'Dawn' }], ''), [{ key: 'one', prompt: 'City at dawn' }]);
  } finally {
    global.fetch = originalFetch;
    if (originalKey === undefined) delete process.env.OPENAI_API_KEY; else process.env.OPENAI_API_KEY = originalKey;
  }
});
