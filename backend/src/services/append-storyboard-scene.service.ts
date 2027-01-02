import { Prisma, PrismaClient } from '@prisma/client';

export class StoryboardAppendConflictError extends Error {}

export async function appendStoryboardScene(prisma: PrismaClient, input: {
  projectId: string; userId: string; title: string; prompt: string; durationSeconds: number | null; notes?: string;
}) {
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      return await prisma.$transaction(async (tx) => {
        const project = await tx.project.findFirst({
          where: { id: input.projectId, userId: input.userId }, select: { id: true },
        });
        if (!project) return null;
        const last = await tx.storyboardScene.aggregate({ where: { projectId: project.id }, _max: { index: true } });
        return tx.storyboardScene.create({ data: {
          projectId: project.id, index: (last._max.index ?? -1) + 1,
          title: input.title, prompt: input.prompt, durationSeconds: input.durationSeconds, ...(input.notes ? { notes: input.notes } : {}),
        } });
      }, { isolationLevel: 'Serializable' });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && ['P2034', 'P2002'].includes(error.code)) continue;
      throw error;
    }
  }
  throw new StoryboardAppendConflictError('Storyboard changed during append');
}
