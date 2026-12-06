import type { PrismaClient } from '@prisma/client';

export const STORYBOARD_IMAGE_WORKFLOWS = ['text-to-image', 'image-upscale'];

export async function resolveStoryboardFrame(
  prisma: Pick<PrismaClient, 'prediction'>,
  frameId: unknown,
  context: { userId: string; projectId?: string; sceneId?: string },
): Promise<string> {
  const { userId, projectId, sceneId } = context;
  if (typeof frameId !== 'string' || !frameId || !projectId || !sceneId) {
    throw new Error('A saved starting image, project and storyboard shot are required');
  }
  const prediction = await prisma.prediction.findFirst({
    where: {
      id: frameId,
      userId,
      OR: [{ projectId }, { projectId: null }],
      storyboardSceneId: sceneId,
      storyboardScene: { projectId, project: { userId } },
      workflow: { in: STORYBOARD_IMAGE_WORKFLOWS },
      status: 'succeeded',
      outputUrl: { not: null },
    },
    select: {
      outputUrl: true,
      assets: {
        where: { type: 'image', userId, storageObjectId: { not: null } },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        take: 1,
        select: { url: true },
      },
    },
  });
  const url = prediction?.assets[0]?.url || prediction?.outputUrl;
  if (!url || !URL.canParse(url) || !['https:', 'http:'].includes(new URL(url).protocol)) {
    throw new Error('This starting image is unavailable for this shot');
  }
  return url;
}
