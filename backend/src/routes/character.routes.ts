import { Router, Response } from 'express';
import { PrismaClient } from '@prisma/client';
import { authMiddleware, AuthenticatedRequest, requireScope } from '../middleware/auth.middleware';
import { parseLook } from '../services/character-look.service';

const prisma = new PrismaClient();
const router = Router();

router.get('/', authMiddleware, requireScope('projects:read'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userId = req.user!.id;
    const characters = await prisma.influencer.findMany({
      where: { userId, status: 'approved' },
      select: {
        id: true, name: true,
        versions: { orderBy: { version: 'desc' }, take: 1, select: { id: true, version: true, assetId: true } },
        looks: { orderBy: { createdAt: 'asc' }, select: { id: true, name: true, wardrobe: true } },
      },
      orderBy: { updatedAt: 'desc' },
    });
    const assets = await prisma.asset.findMany({
      where: {
        userId, type: 'image',
        id: { in: characters.flatMap(({ versions }) => versions[0]?.assetId ? [versions[0].assetId] : []) },
        storageObject: { userId, mimeType: { startsWith: 'image/' } },
      },
      select: { id: true, url: true, thumbnailUrl: true },
    });
    const byId = new Map(assets.map((asset) => [asset.id, asset]));
    res.json(characters.map(({ versions, ...character }) => {
      const version = versions[0];
      const asset = version?.assetId ? byId.get(version.assetId) : undefined;
      return { ...character, portrait: version && asset ? { id: version.id, version: version.version, url: asset.thumbnailUrl || asset.url } : null };
    }));
  } catch {
    res.status(500).json({ error: 'Could not load characters and looks.' });
  }
});

router.post('/:id/looks', authMiddleware, requireScope('projects:write'), async (req: AuthenticatedRequest, res: Response) => {
  let data;
  try { data = parseLook(req.body); }
  catch (error) { return void res.status(400).json({ error: (error as Error).message }); }

  try {
    const character = await prisma.influencer.findFirst({
      where: { id: req.params.id, userId: req.user!.id, status: 'approved' },
      select: { id: true },
    });
    if (!character) return void res.status(404).json({ error: 'Approved character not found.' });
    const look = await prisma.characterLook.create({
      data: { ...data, influencerId: character.id },
      select: { id: true, name: true, wardrobe: true },
    });
    res.status(201).json(look);
  } catch {
    res.status(500).json({ error: 'Could not save this look.' });
  }
});

router.patch('/:id/looks/:lookId', authMiddleware, requireScope('projects:write'), async (req: AuthenticatedRequest, res: Response) => {
  let data;
  try { data = parseLook(req.body); }
  catch (error) { return void res.status(400).json({ error: (error as Error).message }); }

  try {
    const result = await prisma.characterLook.updateMany({
      where: { id: req.params.lookId, influencerId: req.params.id, influencer: { userId: req.user!.id, status: 'approved' } },
      data,
    });
    if (!result.count) return void res.status(404).json({ error: 'Saved look not found.' });
    res.json({ id: req.params.lookId, ...data });
  } catch {
    res.status(500).json({ error: 'Could not update this look.' });
  }
});

export default router;
