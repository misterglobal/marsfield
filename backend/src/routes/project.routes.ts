import { Router, Response } from 'express';
import { PrismaClient } from '@prisma/client';
import { authMiddleware, AuthenticatedRequest, requireScope } from '../middleware/auth.middleware';
import { planStoryboard } from '../services/storyboard-planner.service';
import { queueService } from '../services/queue.service';
import { normalizeTimelineClip } from '../services/timeline-export.service';
import { rateLimit } from '../middleware/rate-limit.middleware';
import { finalizeGenerationReservation, GenerationGateError, reserveGeneration, refundUnacceptedCredits } from '../services/free-tier-risk.service';
import { getRemoteVideoDuration } from '../services/media-probe.service';
import { STORYBOARD_IMAGE_WORKFLOWS } from '../services/storyboard-media.service';
import { suggestShotMotion } from '../services/storyboard-motion.service';
import { analyzeAudio } from '../services/audio-analysis.service';
import { appendStoryboardScene, StoryboardAppendConflictError } from '../services/append-storyboard-scene.service';
import { generateScenePrompts, SCENE_PROMPT_CREDITS, validateScenePromptInputs } from '../services/scene-prompt-assist.service';

const router = Router();
const prisma = new PrismaClient();

type TimelineExportRequestClip = {
  asset_id?: unknown;
  start_seconds?: unknown;
  end_seconds?: unknown;
};

// GET /api/v1/projects
router.get('/', authMiddleware, requireScope('projects:read'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const user = req.user;
    if (!user) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }

    const projects = await prisma.project.findMany({
      where: { userId: user.id },
      include: {
        _count: {
          select: { assets: true, predictions: true, scenes: true },
        },
      },
      orderBy: { updatedAt: 'desc' },
    });

    res.json(projects);
  } catch (error) {
    console.error('Fetch projects error:', error);
    res.status(500).json({ error: 'Failed retrieving projects' });
  }
});

// GET /api/v1/projects/:id
router.get('/:id', authMiddleware, requireScope('projects:read'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const user = req.user;
    if (!user) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }

    if (req.query.view === 'storyboard') {
      const projectFilter = { id: req.params.id, userId: user.id };
      const attemptByWorkflow = (workflows: string[]) => ({
        where: { workflow: { in: workflows }, userId: user.id, OR: [{ projectId: req.params.id }, { projectId: null }] },
        orderBy: [{ createdAt: 'desc' as const }, { id: 'desc' as const }],
        take: 1,
        select: { id: true, status: true, createdAt: true },
      });
      const getLatestMedia = (workflows: string[], type: 'image' | 'video') => {
        const attempt = attemptByWorkflow(workflows);
        return prisma.storyboardScene.findMany({
          where: { project: projectFilter },
          select: { id: true, predictions: {
            ...attempt,
            where: { ...attempt.where, status: 'succeeded', outputUrl: { not: null } },
            select: {
              id: true,
              outputUrl: true,
              inputParams: true,
              createdAt: true,
              assets: {
                where: { type, userId: user.id },
                orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
                take: 1,
                select: { url: true, thumbnailUrl: true },
              },
            },
          } },
        });
      };
      const videoWorkflows = ['image-to-video', 'multimodal-video'];
      const [project, imageResults, videoAttempts, videoResults] = await Promise.all([
        prisma.project.findFirst({
          where: projectFilter,
          select: { scenes: {
            orderBy: { index: 'asc' },
            select: {
              id: true, index: true, title: true, prompt: true, notes: true, durationSeconds: true,
              predictions: attemptByWorkflow(STORYBOARD_IMAGE_WORKFLOWS),
            },
          } },
        }),
        getLatestMedia(STORYBOARD_IMAGE_WORKFLOWS, 'image'),
        prisma.storyboardScene.findMany({
          where: { project: projectFilter },
          select: { id: true, predictions: attemptByWorkflow(videoWorkflows) },
        }),
        getLatestMedia(videoWorkflows, 'video'),
      ]);
      if (!project) {
        res.status(404).json({ error: 'Project not found' });
        return;
      }
      const images = new Map(imageResults.map((scene) => [scene.id, scene.predictions[0]]));
      const videos = new Map(videoResults.map((scene) => [scene.id, scene.predictions[0]]));
      const latestVideoAttempts = new Map(videoAttempts.map((scene) => [scene.id, scene.predictions[0]]));
      res.json({ scenes: project.scenes.map(({ predictions, notes, ...scene }) => {
        const image = images.get(scene.id);
        const imageUrl = image?.assets[0]?.thumbnailUrl || image?.assets[0]?.url || image?.outputUrl;
        const input = image?.inputParams as { character_context?: { characterName?: unknown; lookName?: unknown; characterVersion?: unknown; output?: unknown } } | null;
        const context = input?.character_context;
        const cast = context?.output === 'frame' && typeof context.characterName === 'string'
          && typeof context.lookName === 'string' && typeof context.characterVersion === 'number'
          ? { name: context.characterName, look: context.lookName, version: context.characterVersion } : undefined;
        const video = videos.get(scene.id);
        const videoUrl = video?.assets[0]?.url || video?.outputUrl;
        return {
          ...scene,
          latestAttempt: predictions[0] ?? null,
          image: image && imageUrl ? { url: imageUrl, createdAt: image.createdAt, predictionId: image.id, cast } : null,
          suggestedMotion: suggestShotMotion({ ...scene, notes }),
          latestVideoAttempt: latestVideoAttempts.get(scene.id) ?? null,
          video: videoUrl ? { url: videoUrl } : null,
        };
      }) });
      return;
    }

    const project = await prisma.project.findFirst({
      where: { id: req.params.id, userId: user.id },
      include: {
        kitAssignments: {
          include: {
            brandKit: {
              include: {
                kitAssets: {
                  include: {
                    asset: {
                      select: { id: true, url: true, thumbnailUrl: true, type: true, storageObjectId: true },
                    },
                  },
                },
              },
            },
          },
        },
        scenes: {
          orderBy: { index: 'asc' },
          include: {
            predictions: {
              orderBy: { createdAt: 'desc' },
              take: 5,
              select: {
                id: true,
                status: true,
                outputUrl: true,
                model: true,
                workflow: true,
                prompt: true,
                createdAt: true,
                assets: {
                  where: { type: { in: ['image', 'video'] } },
                  take: 1,
                  select: {
                    id: true,
                    url: true,
                    type: true,
                    storageObjectId: true,
                    thumbnailUrl: true,
                  },
                },
              },
            },
          },
        },
        _count: {
          select: { assets: true, predictions: true, scenes: true },
        },
      },
    });

    if (!project) {
      res.status(404).json({ error: 'Project not found' });
      return;
    }

    res.json(project);
  } catch (error) {
    console.error('Fetch project error:', error);
    res.status(500).json({ error: 'Failed retrieving project' });
  }
});

// POST /api/v1/projects
router.post('/', authMiddleware, requireScope('projects:write'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const user = req.user;
    if (!user) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }

    const name = typeof req.body.name === 'string' ? req.body.name.trim() : '';
    const description = typeof req.body.description === 'string' ? req.body.description.trim() : null;

    if (!name || name.length > 120 || (description?.length ?? 0) > 8000) {
      res.status(400).json({ error: 'Project name is required and must be under 120 characters' });
      return;
    }

    const project = await prisma.project.create({
      data: {
        userId: user.id,
        name,
        description,
      },
    });

    res.status(201).json(project);
  } catch (error) {
    console.error('Create project error:', error);
    res.status(500).json({ error: 'Failed creating project' });
  }
});

router.patch('/:id', authMiddleware, requireScope('projects:write'), async (req: AuthenticatedRequest, res: Response) => {
  if (!req.user) { res.status(401).json({ error: 'Unauthorized' }); return; }
  const name = typeof req.body.name === 'string' ? req.body.name.trim() : '';
  const description = typeof req.body.description === 'string' ? req.body.description.trim() : null;
  if (!name || name.length > 120 || (description?.length ?? 0) > 8000) {
    res.status(400).json({ error: 'Enter a project name up to 120 characters and a description up to 8000 characters.' }); return;
  }
  try {
    const changed = await prisma.project.updateMany({ where: { id: req.params.id, userId: req.user.id }, data: { name, description } });
    if (!changed.count) { res.status(404).json({ error: 'Project not found' }); return; }
    res.json(await prisma.project.findUnique({ where: { id: req.params.id } }));
  } catch { res.status(500).json({ error: 'Could not update project' }); }
});

router.post('/:id/duplicate', authMiddleware, requireScope('projects:write'), async (req: AuthenticatedRequest, res: Response) => {
  if (!req.user) { res.status(401).json({ error: 'Unauthorized' }); return; }
  try {
    const source = await prisma.project.findFirst({ where: { id: req.params.id, userId: req.user.id }, include: { scenes: { orderBy: { index: 'asc' } } } });
    if (!source) { res.status(404).json({ error: 'Project not found' }); return; }
    const copy = await prisma.project.create({ data: { userId: req.user.id, name: `${source.name.slice(0, 113)} (copy)`, description: source.description,
      scenes: { create: source.scenes.map((scene) => ({ index: scene.index, title: scene.title, prompt: scene.prompt, notes: scene.notes, durationSeconds: scene.durationSeconds })) } } });
    res.status(201).json(copy);
  } catch { res.status(500).json({ error: 'Could not duplicate project' }); }
});

router.patch('/:id/storyboard-scenes/:sceneId', authMiddleware, requireScope('projects:write'), async (req: AuthenticatedRequest, res: Response) => {
  if (!req.user) { res.status(401).json({ error: 'Unauthorized' }); return; }
  const title = typeof req.body.title === 'string' ? req.body.title.trim() : '';
  const prompt = typeof req.body.prompt === 'string' ? req.body.prompt.trim() : '';
  const duration = req.body.duration_seconds == null ? null : Number(req.body.duration_seconds);
  if (!title || title.length > 160 || prompt.length > 8000 || (duration !== null && (!Number.isInteger(duration) || duration < 1 || duration > 1800))) {
    res.status(400).json({ error: 'Invalid scene title, prompt or duration.' }); return;
  }
  try {
    const result = await prisma.storyboardScene.updateMany({ where: { id: req.params.sceneId, projectId: req.params.id, project: { userId: req.user.id } },
      data: { title, prompt, durationSeconds: duration, notes: typeof req.body.notes === 'string' ? req.body.notes.slice(0, 8000) : undefined } });
    if (!result.count) { res.status(404).json({ error: 'Scene not found' }); return; }
    res.json({ ok: true });
  } catch { res.status(500).json({ error: 'Could not update scene' }); }
});

router.delete('/:id/storyboard-scenes/:sceneId', authMiddleware, requireScope('projects:write'), async (req: AuthenticatedRequest, res: Response) => {
  if (!req.user) { res.status(401).json({ error: 'Unauthorized' }); return; }
  try {
    const removed = await prisma.$transaction(async (tx) => {
      const scene = await tx.storyboardScene.findFirst({ where: { id: req.params.sceneId, projectId: req.params.id, project: { userId: req.user!.id } } });
      if (!scene) return false;
      const pending = await tx.prediction.count({ where: { storyboardSceneId: scene.id, status: { in: ['pending', 'processing', 'starting', 'queued'] } } });
      if (pending) throw new Error('Wait for this scene’s generation to finish before deleting it.');
      await tx.prediction.updateMany({ where: { storyboardSceneId: scene.id }, data: { storyboardSceneId: null } });
      await tx.storyboardScene.delete({ where: { id: scene.id } });
      return true;
    });
    if (!removed) { res.status(404).json({ error: 'Scene not found' }); return; }
    res.json({ ok: true });
  } catch (error) { res.status(400).json({ error: error instanceof Error ? error.message : 'Could not delete scene' }); }
});

router.post('/:id/storyboard-reorder', authMiddleware, requireScope('projects:write'), async (req: AuthenticatedRequest, res: Response) => {
  if (!req.user) { res.status(401).json({ error: 'Unauthorized' }); return; }
  const ids: unknown = req.body.scene_ids;
  if (!Array.isArray(ids) || ids.some((id) => typeof id !== 'string') || new Set(ids).size !== ids.length) {
    res.status(400).json({ error: 'Provide unique scene IDs.' }); return;
  }
  try {
    await prisma.$transaction(async (tx) => {
      const scenes = await tx.storyboardScene.findMany({ where: { projectId: req.params.id, project: { userId: req.user!.id } }, select: { id: true } });
      if (!scenes.length || scenes.length !== ids.length || scenes.some((scene) => !ids.includes(scene.id))) throw new Error('Scene list changed. Refresh and try again.');
      for (let i = 0; i < ids.length; i++) await tx.storyboardScene.update({ where: { id: ids[i] }, data: { index: -i - 1 } });
      for (let i = 0; i < ids.length; i++) await tx.storyboardScene.update({ where: { id: ids[i] }, data: { index: i } });
    }, { isolationLevel: 'Serializable' });
    res.json({ ok: true });
  } catch (error) { res.status(400).json({ error: error instanceof Error ? error.message : 'Could not reorder scenes' }); }
});

// PATCH /api/v1/projects/:id/storyboard-scenes/:sceneId/prompt
router.patch('/:id/storyboard-scenes/:sceneId/prompt', authMiddleware, requireScope('projects:write'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    if (!req.user) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }
    const prompt = typeof req.body?.prompt === 'string' ? req.body.prompt.trim() : null;
    if (prompt === null || prompt.length > 8000) {
      res.status(400).json({ error: 'Use a text prompt no longer than 8,000 characters.' });
      return;
    }
    const updated = await prisma.storyboardScene.updateMany({
      where: { id: req.params.sceneId, project: { id: req.params.id, userId: req.user.id } },
      data: { prompt },
    });
    if (updated.count !== 1) {
      res.status(404).json({ error: 'Storyboard shot not found' });
      return;
    }
    res.json({ prompt });
  } catch (error) {
    console.error('Update storyboard shot prompt error:', error);
    res.status(500).json({ error: 'Failed saving shot prompt' });
  }
});

// Append a new scene without updating any existing scene at an index.
router.post('/:id/storyboard-scenes/append', authMiddleware, requireScope('projects:write'), async (req: AuthenticatedRequest, res: Response) => {
  const user = req.user;
  if (!user) { res.status(401).json({ error: 'Unauthorized' }); return; }
  const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
  const prompt = typeof req.body?.prompt === 'string' ? req.body.prompt.trim() : '';
  const duration = req.body?.duration_seconds == null ? null : Number(req.body.duration_seconds);
  const notes = typeof req.body?.notes === 'string' ? req.body.notes.trim() : undefined;
  if (notes && notes.length > 2000) { res.status(400).json({ error: 'Scene notes are too long.' }); return; }
  if (!title || title.length > 160 || prompt.length > 8000 ||
      (duration !== null && (!Number.isInteger(duration) || duration < 1 || duration > 1800))) {
    res.status(400).json({ error: 'Invalid scene title, prompt or duration.' }); return;
  }
  try {
    const scene = await appendStoryboardScene(prisma, { projectId: req.params.id, userId: user.id, title, prompt, durationSeconds: duration, notes });
    if (!scene) { res.status(404).json({ error: 'Project not found' }); return; }
    res.status(201).json(scene);
  } catch (error) {
    if (error instanceof StoryboardAppendConflictError) {
      res.status(409).json({ error: 'Storyboard changed. Refresh and try again.' }); return;
    }
    console.error('Append storyboard scene error:', error);
    res.status(500).json({ error: 'Could not add scene' });
  }
});

// POST /api/v1/projects/:id/storyboard-scenes
router.post('/:id/storyboard-scenes', authMiddleware, requireScope('projects:write'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const user = req.user;
    if (!user) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }

    const project = await prisma.project.findFirst({
      where: { id: req.params.id, userId: user.id },
      select: { id: true },
    });

    if (!project) {
      res.status(404).json({ error: 'Project not found' });
      return;
    }

    const index = Number(req.body.index);
    if (!Number.isInteger(index) || index < 0) {
      res.status(400).json({ error: 'Storyboard scene index must be a non-negative integer' });
      return;
    }

    const scene = await prisma.storyboardScene.upsert({
      where: {
        projectId_index: {
          projectId: project.id,
          index,
        },
      },
      create: {
        projectId: project.id,
        index,
        title: typeof req.body.title === 'string' ? req.body.title : null,
        prompt: typeof req.body.prompt === 'string' ? req.body.prompt : null,
        notes: typeof req.body.notes === 'string' ? req.body.notes : null,
        durationSeconds: Number.isInteger(req.body.duration_seconds) ? req.body.duration_seconds : null,
      },
      update: {
        title: typeof req.body.title === 'string' ? req.body.title : undefined,
        prompt: typeof req.body.prompt === 'string' ? req.body.prompt : undefined,
        notes: typeof req.body.notes === 'string' ? req.body.notes : undefined,
        durationSeconds: Number.isInteger(req.body.duration_seconds) ? req.body.duration_seconds : undefined,
      },
    });

    res.status(201).json(scene);
  } catch (error) {
    console.error('Upsert storyboard scene error:', error);
    res.status(500).json({ error: 'Failed saving storyboard scene' });
  }
});

// Generate editable prompt suggestions. The caller explicitly accepts the displayed cost.
router.post('/:id/scene-prompts', authMiddleware, requireScope('projects:write'), rateLimit('generation'), async (req: AuthenticatedRequest, res: Response) => {
  const user = req.user;
  if (!user) { res.status(401).json({ error: 'Unauthorized' }); return; }
  if (req.body.confirm_credits !== SCENE_PROMPT_CREDITS) {
    res.status(400).json({ error: 'Confirm the 1 credit cost before generating prompts.' }); return;
  }
  let scenes;
  try {
    scenes = validateScenePromptInputs(req.body.scenes);
  } catch (error) {
    res.status(400).json({ error: error instanceof Error ? error.message : 'Invalid scenes.' }); return;
  }
  const direction = typeof req.body.direction === 'string' ? req.body.direction.trim() : '';
  if (direction.length > 2000) { res.status(400).json({ error: 'Visual direction is too long.' }); return; }
  if (!process.env.OPENAI_API_KEY) { res.status(503).json({ error: 'AI prompt generation is currently unavailable.' }); return; }
  try {
    const project = await prisma.project.findFirst({ where: { id: req.params.id, userId: user.id }, select: { id: true } });
    if (!project) { res.status(404).json({ error: 'Project not found' }); return; }
    const reservation = await reserveGeneration({
      user, req, workflow: 'scene-prompt-assist', model: 'openai/gpt-4o-mini',
      prompt: scenes.map((scene) => scene.lyric || scene.prompt || '').join(' '),
      credits: SCENE_PROMPT_CREDITS, variationCount: 1,
    });
    let results;
    try {
      results = await generateScenePrompts(scenes, direction);
      await prisma.prediction.create({ data: {
        userId: user.id, projectId: project.id, workflow: 'scene-prompt-assist', model: 'openai/gpt-4o-mini',
        prompt: 'Music video scene prompt suggestions', inputParams: { sceneCount: scenes.length },
        creditCost: SCENE_PROMPT_CREDITS, status: 'succeeded',
      } });
    } catch (error) {
      await refundUnacceptedCredits(user.id, reservation.isFree, SCENE_PROMPT_CREDITS);
      await finalizeGenerationReservation(reservation, 0);
      throw error;
    }
    await finalizeGenerationReservation(reservation, SCENE_PROMPT_CREDITS);
    res.status(200).json({ scenes: results, credits_charged: SCENE_PROMPT_CREDITS });
  } catch (error) {
    if (error instanceof GenerationGateError) {
      res.status(error.status).json({ error: error.message, code: error.code, ...error.details }); return;
    }
    console.error('Scene prompt generation failed:', error);
    res.status(502).json({ error: 'Could not generate prompts. Please try again.' });
  }
});

// POST /api/v1/projects/:id/storyboard-plan
router.post('/:id/storyboard-plan', authMiddleware, requireScope('projects:write'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const user = req.user;
    if (!user) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }

    const project = await prisma.project.findFirst({
      where: { id: req.params.id, userId: user.id },
      select: { id: true },
    });
    if (!project) {
      res.status(404).json({ error: 'Project not found' });
      return;
    }

    const script = typeof req.body.script === 'string' ? req.body.script.trim() : '';
    const sceneCount = Number(req.body.scene_count);
    const totalDurationSeconds = Number(req.body.total_duration_seconds);
    if (script.length < 20 || script.length > 20_000) {
      res.status(400).json({ error: 'Script must be between 20 and 20,000 characters' });
      return;
    }
    if (!Number.isInteger(sceneCount) || sceneCount < 2 || sceneCount > 20) {
      res.status(400).json({ error: 'Scene count must be between 2 and 20' });
      return;
    }
    if (!Number.isInteger(totalDurationSeconds) || totalDurationSeconds < sceneCount || totalDurationSeconds > 300) {
      res.status(400).json({ error: 'Total duration must fit the scene count and be no more than 300 seconds' });
      return;
    }

    const plan = planStoryboard(script, {
      sceneCount,
      totalDurationSeconds,
      visualStyle: typeof req.body.visual_style === 'string' ? req.body.visual_style : undefined,
      aspectRatio: typeof req.body.aspect_ratio === 'string' ? req.body.aspect_ratio : undefined,
      continuity: typeof req.body.continuity === 'string' ? req.body.continuity : undefined,
    });

    const existing = await prisma.storyboardScene.count({ where: { projectId: project.id } });
    if (existing > 0 && req.body.replace_existing !== true) {
      res.status(409).json({ error: 'This project already has scenes. Confirm replacement to create a new plan.' });
      return;
    }

    await prisma.$transaction(async (transaction) => {
      if (existing > 0) {
        await transaction.prediction.updateMany({
          where: { projectId: project.id, storyboardSceneId: { not: null } },
          data: { storyboardSceneId: null },
        });
        await transaction.storyboardScene.deleteMany({ where: { projectId: project.id } });
      }
      await transaction.storyboardScene.createMany({
        data: plan.map((scene) => ({
          projectId: project.id,
          index: scene.index,
          title: scene.title,
          prompt: scene.prompt,
          notes: scene.notes,
          durationSeconds: scene.durationSeconds,
        })),
      });
    });

    const scenes = await prisma.storyboardScene.findMany({
      where: { projectId: project.id },
      orderBy: { index: 'asc' },
    });
    res.status(201).json({ scenes, credits_charged: 0 });
  } catch (error) {
    console.error('Create storyboard plan error:', error);
    res.status(500).json({ error: 'Failed creating storyboard plan' });
  }
});

// Analyze an owned library track for timeline editing.
router.post('/:id/audio-analysis', authMiddleware, requireScope('projects:write'), requireScope('assets:read'), rateLimit('quote'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    if (!req.user) { res.status(401).json({ error: 'Unauthorized' }); return; }
    const project = await prisma.project.findFirst({ where: { id: req.params.id, userId: req.user.id }, select: { id: true } });
    if (!project) { res.status(404).json({ error: 'Project not found' }); return; }
    const assetId = req.body.asset_id;
    if (typeof assetId !== 'string') { res.status(400).json({ error: 'Audio asset ID required' }); return; }
    const asset = await prisma.asset.findFirst({
      where: { id: assetId, userId: req.user.id, type: 'audio' },
      include: { storageObject: { select: { url: true, mimeType: true } } },
    });
    if (!asset?.storageObject?.url || !asset.storageObject.mimeType?.startsWith('audio/')) {
      res.status(404).json({ error: 'Audio asset not found' }); return;
    }
    res.json(await analyzeAudio(asset.storageObject.url));
  } catch (error) {
    console.error('Audio analysis failed:', error);
    res.status(400).json({ error: 'Could not analyze audio. Use a supported track under 10 minutes.' });
  }
});

// POST /api/v1/projects/:id/timeline-export
router.post('/:id/timeline-export', authMiddleware, requireScope('projects:write'), rateLimit('generation'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const user = req.user;
    if (!user) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }

    const project = await prisma.project.findFirst({
      where: { id: req.params.id, userId: user.id },
      select: { id: true },
    });
    if (!project) {
      res.status(404).json({ error: 'Project not found' });
      return;
    }

    const requestedClips: TimelineExportRequestClip[] = Array.isArray(req.body.clips) ? req.body.clips : [];
    if (requestedClips.length < 1 || requestedClips.length > 20) {
      res.status(400).json({ error: 'Timeline export requires 1 to 20 clips' });
      return;
    }

    const assetIds = requestedClips.map((clip: TimelineExportRequestClip) => String(clip.asset_id || ''));
    if (assetIds.some((id: string) => !id)) {
      res.status(400).json({ error: 'Every timeline clip requires an asset_id' });
      return;
    }

    const assets = await prisma.asset.findMany({
      where: { id: { in: assetIds }, userId: user.id, type: 'video' },
      include: { storageObject: { select: { url: true, mimeType: true } } },
    });
    const assetsById = new Map(assets.map((asset) => [asset.id, asset]));
    let soundtrackUrl: string | null = null;
    const soundtrackId = req.body.soundtrack_asset_id;
    if (soundtrackId !== undefined && soundtrackId !== null && soundtrackId !== '') {
      if (typeof soundtrackId !== 'string') throw new Error('Invalid soundtrack asset ID');
      const soundtrack = await prisma.asset.findFirst({
        where: { id: soundtrackId, userId: user.id, type: 'audio' },
        include: { storageObject: { select: { url: true, mimeType: true } } },
      });
      if (!soundtrack?.storageObject?.url || !soundtrack.storageObject.mimeType?.startsWith('audio/')) {
        throw new Error('Soundtrack is missing, unauthorized, or invalid');
      }
      soundtrackUrl = soundtrack.storageObject.url;
    }
    const clips = requestedClips.map((clip: TimelineExportRequestClip) => {
      const asset = assetsById.get(String(clip.asset_id || ''));
      if (!asset?.storageObject?.url || !asset.storageObject.mimeType?.startsWith('video/')) {
        throw new Error('Timeline contains a missing, unauthorized, or invalid video asset');
      }
      return normalizeTimelineClip({
        sourceUrl: asset.storageObject.url,
        startSeconds: clip.start_seconds,
        endSeconds: clip.end_seconds,
      });
    });
    const sourceDurations = new Map<string, number>();
    for (const clip of clips) {
      if (!sourceDurations.has(clip.sourceUrl)) {
        sourceDurations.set(clip.sourceUrl, await getRemoteVideoDuration(clip.sourceUrl));
      }
    }
    const renderDuration = clips.reduce((total, clip) => {
      const sourceDuration = sourceDurations.get(clip.sourceUrl) || 0;
      return total + Math.max(0, (clip.endSeconds ?? sourceDuration) - clip.startSeconds);
    }, 0);
    const exportPrompt = typeof req.body.title === 'string' && req.body.title.trim() ? req.body.title.trim().slice(0, 160) : 'Timeline export';
    const reservation = await reserveGeneration({
      user,
      req,
      workflow: 'timeline-export',
      model: 'local/ffmpeg-timeline',
      prompt: exportPrompt,
      params: { duration: renderDuration },
      credits: 0,
      variationCount: 1,
    });

    const prediction = await prisma.prediction.create({
      data: {
        userId: user.id,
        projectId: project.id,
        workflow: 'timeline-export',
        model: 'local/ffmpeg-timeline',
        prompt: exportPrompt,
        inputParams: {
          clip_count: clips.length,
          clips: requestedClips.map((clip: TimelineExportRequestClip, index: number) => ({
            asset_id: String(clip.asset_id || ''),
            index,
            source_url: clips[index].sourceUrl,
            start_seconds: clips[index].startSeconds,
            end_seconds: clips[index].endSeconds ?? null,
          })),
          soundtrack_asset_id: soundtrackId || null,
          soundtrack_url: soundtrackUrl,
        },
        variationIndex: 0,
        variationCount: 1,
        creditCost: 0,
        status: 'processing',
      },
    });

    await queueService.addLocalProcessingJob({ kind: 'local', predictionId: prediction.id });
    await finalizeGenerationReservation(reservation, 0);
    res.status(202).json({
      id: prediction.id,
      status: prediction.status,
      output_url: prediction.outputUrl,
      credits_charged: 0,
    });
  } catch (error) {
    if (error instanceof GenerationGateError) {
      res.status(error.status).json({ error: error.message, code: error.code, ...error.details });
      return;
    }
    console.error('Timeline export error:', error);
    res.status(400).json({ error: error instanceof Error ? error.message : 'Failed exporting timeline' });
  }
});

export default router;
