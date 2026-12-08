import type { PrismaClient } from '@prisma/client';

export const CHARACTER_FRAME_MODEL = 'google/nano-banana-2';

export function parseLook(value: unknown) {
  const body = value && typeof value === 'object' ? value as Record<string, unknown> : {};
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  const wardrobe = typeof body.wardrobe === 'string' ? body.wardrobe.trim() : '';
  if (!name || name.length > 80 || !wardrobe || wardrobe.length > 600) {
    throw new Error('Enter a look name (up to 80 characters) and wardrobe details (up to 600 characters).');
  }
  return { name, wardrobe };
}

export function characterFramePrompt(wardrobe: string, scene: string) {
  return [
    'Create one production reference frame, not a collage. Use the supplied approved portrait as the identity reference for the same adult. Preserve facial identity, complexion, age, hair and distinguishing features; do not copy the original outfit.',
    `Dress the subject in this saved wardrobe: ${wardrobe}`,
    `Scene and framing: ${scene.trim() || 'Full-body shot with a clear, unobstructed face, natural lighting, and a simple background.'}`,
    'Show only one person. The saved wardrobe takes precedence over any conflicting scene directions or project styling. No text or watermarks.',
  ].join('\n\n');
}

export function characterSheetPrompt(wardrobe: string) {
  return [
    'Create one clean 16:9 professional character turnaround reference board. Use the supplied approved portrait solely as the identity reference for the same adult. Preserve the face, age, hair, complexion and proportions across every view. Do not copy the original outfit.',
    `Repeat this exact wardrobe in every view: ${wardrobe}`,
    'Composition: distinct, equal-scale full-body front, back, left profile and right profile views along the top, standing neutrally with space between silhouettes and the feet visible. Below, show a large front-facing face close-up and separate close-ups of the accessories actually present in the saved outfit (leave room blank if none).',
    'Use a neutral background, clean dividers and even studio light. Keep jewelry placement, fabric details, clothing fit and shoes consistent. No extra people, duplicate limbs, logos, invented accessories or watermark.',
  ].join('\n\n');
}

export async function resolveCharacterFrame(
  db: PrismaClient, userId: string, lookId: unknown, versionId: unknown,
) {
  if (typeof lookId !== 'string' || typeof versionId !== 'string') {
    throw new Error('Choose a saved look and an approved character portrait.');
  }
  const look = await db.characterLook.findFirst({
    where: { id: lookId, influencer: { userId, status: 'approved' } },
    select: {
      id: true, name: true, wardrobe: true,
      influencer: { select: { id: true, name: true, versions: {
        where: { id: versionId },
        select: { id: true, version: true, assetId: true },
        take: 1,
      } } },
    },
  });
  const version = look?.influencer.versions[0];
  if (!look || !version?.assetId) throw new Error('That saved look or approved portrait is unavailable.');
  const portrait = await db.asset.findFirst({
    where: { id: version.assetId, userId, type: 'image', storageObject: { userId, mimeType: { startsWith: 'image/' } } },
    select: { storageObject: { select: { id: true, url: true } } },
  });
  if (!portrait?.storageObject) throw new Error('The approved portrait is no longer available in your library.');
  return {
    portrait: portrait.storageObject,
    snapshot: {
      characterId: look.influencer.id,
      characterName: look.influencer.name,
      characterVersionId: version.id,
      characterVersion: version.version,
      portraitAssetId: version.assetId,
      lookId: look.id,
      lookName: look.name,
      wardrobe: look.wardrobe,
    },
  };
}
