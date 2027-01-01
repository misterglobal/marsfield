const test = require('node:test');
const assert = require('node:assert/strict');
const { Prisma } = require('@prisma/client');
const { appendStoryboardScene, StoryboardAppendConflictError } = require('../dist/services/append-storyboard-scene.service');

const input = { projectId: 'project', userId: 'owner', title: 'New scene', prompt: 'City', durationSeconds: 5 };

test('appends after the current maximum and retries a concurrent insert', async () => {
  let attempts = 0;
  const created = [];
  const prisma = { $transaction: async (fn, options) => {
    assert.equal(options.isolationLevel, 'Serializable');
    attempts++;
    return fn({
      project: { findFirst: async ({ where }) => {
        assert.deepEqual(where, { id: 'project', userId: 'owner' });
        return { id: 'project' };
      } },
      storyboardScene: {
        aggregate: async () => ({ _max: { index: attempts === 1 ? 2 : 3 } }),
        create: async ({ data }) => {
          if (attempts === 1) throw new Prisma.PrismaClientKnownRequestError('conflict', { code: 'P2002', clientVersion: 'test' });
          created.push(data);
          return data;
        },
      },
    });
  } };
  const scene = await appendStoryboardScene(prisma, input);
  assert.equal(attempts, 2);
  assert.equal(scene.index, 4);
  assert.deepEqual(created, [{ projectId: 'project', index: 4, title: 'New scene', prompt: 'City', durationSeconds: 5 }]);
});

test('does not append to an unowned project', async () => {
  const prisma = { $transaction: async (fn) => fn({ project: { findFirst: async () => null } }) };
  assert.equal(await appendStoryboardScene(prisma, input), null);
});

test('reports repeated write conflicts', async () => {
  const prisma = { $transaction: async () => {
    throw new Prisma.PrismaClientKnownRequestError('conflict', { code: 'P2034', clientVersion: 'test' });
  } };
  await assert.rejects(appendStoryboardScene(prisma, input), StoryboardAppendConflictError);
});
