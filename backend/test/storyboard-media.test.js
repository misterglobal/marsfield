const assert = require('node:assert/strict');
const test = require('node:test');
const { resolveStoryboardFrame } = require('../dist/services/storyboard-media.service.js');

const context = { userId: 'owner', projectId: 'project', sceneId: 'shot' };
const providerUrl = 'https://provider.example/original.jpg';

test('resolves the original owned image only from a successful prediction on the requested shot', async () => {
  const prisma = { prediction: { findFirst: async ({ where, select }) => {
    assert.deepEqual(where, {
      id: 'frame',
      userId: 'owner',
      OR: [{ projectId: 'project' }, { projectId: null }],
      storyboardSceneId: 'shot',
      storyboardScene: { projectId: 'project', project: { userId: 'owner' } },
      workflow: { in: ['text-to-image', 'image-upscale'] },
      status: 'succeeded',
      outputUrl: { not: null },
    });
    assert.deepEqual(select.assets.where, { type: 'image', userId: 'owner', storageObjectId: { not: null } });
    assert.deepEqual(select.assets.select, { url: true });
    return { outputUrl: providerUrl, assets: [{ url: 'https://storage.example/original.jpg' }] };
  } } };
  assert.equal(await resolveStoryboardFrame(prisma, 'frame', context), 'https://storage.example/original.jpg');
});

test('uses the persisted provider original when no durable storage is configured', async () => {
  const prisma = { prediction: { findFirst: async () => ({ outputUrl: providerUrl, assets: [] }) } };
  assert.equal(await resolveStoryboardFrame(prisma, 'frame', context), providerUrl);
});

test('rejects inaccessible predictions, non-HTTP media and requests missing shot context', async () => {
  for (const result of [null, { outputUrl: 'file:///unavailable.jpg', assets: [] }]) {
    const prisma = { prediction: { findFirst: async () => result } };
    await assert.rejects(resolveStoryboardFrame(prisma, 'frame', context), /unavailable for this shot/);
  }
  const prisma = { prediction: { findFirst: async () => assert.fail('No query without a shot') } };
  await assert.rejects(resolveStoryboardFrame(prisma, 'frame', { ...context, sceneId: undefined }), /shot are required/);
});
