const assert = require('node:assert/strict');
const test = require('node:test');
const { parseLook, characterFramePrompt, characterSheetPrompt, resolveCharacterFrame } = require('../dist/services/character-look.service');

test('saved looks require a separate bounded name and wardrobe', () => {
  assert.deepEqual(parseLook({ name: ' Denim ', wardrobe: ' Boots and a watch ' }), { name: 'Denim', wardrobe: 'Boots and a watch' });
  assert.throws(() => parseLook({ name: 'Denim', wardrobe: ' ' }), /wardrobe/);
  assert.throws(() => parseLook({ name: 'a'.repeat(81), wardrobe: 'Boots' }), /look name/);
  assert.throws(() => parseLook({ name: 'Denim', wardrobe: 'a'.repeat(601) }), /wardrobe/);
});

test('frame and sheet preserve identity and describe different outputs', () => {
  const frame = characterFramePrompt('Red coat', 'On a rooftop');
  assert.match(frame, /same adult/);
  assert.match(frame, /Red coat/);
  assert.match(frame, /On a rooftop/);
  const sheet = characterSheetPrompt('Coat with a silver watch');
  assert.match(sheet, /front, back, left profile and right profile/);
  assert.match(sheet, /face close-up/);
  assert.match(sheet, /accessories actually present/);
  assert.match(sheet, /silver watch/);
  assert.doesNotMatch(sheet, /On a rooftop/);
});

test('generation resolves only an owned approved portrait version and snapshots wardrobe', async () => {
  const look = { id: 'look', name: 'Set A', wardrobe: 'Red coat', influencer: {
    id: 'char', name: 'Nia', versions: [{ id: 'version-1', version: 1, assetId: 'portrait' }],
  } };
  const db = {
    characterLook: { findFirst: async ({ where, select }) => {
      assert.deepEqual(where, { id: 'look', influencer: { userId: 'owner', status: 'approved' } });
      return select.influencer.select.versions.where.id === 'version-1' ? look : null;
    } },
    asset: { findFirst: async ({ where }) => {
      assert.deepEqual(where, { id: 'portrait', userId: 'owner', type: 'image', storageObject: { userId: 'owner', mimeType: { startsWith: 'image/' } } });
      return { storageObject: { id: 'stored-portrait', url: 'https://static.example.test/portrait.jpg' } };
    } },
  };
  const result = await resolveCharacterFrame(db, 'owner', 'look', 'version-1');
  look.wardrobe = 'New outfit';
  assert.equal(result.snapshot.wardrobe, 'Red coat');
  assert.equal(result.snapshot.characterVersion, 1);
  assert.equal(result.snapshot.portraitAssetId, 'portrait');
  assert.equal(result.portrait.id, 'stored-portrait');
  await assert.rejects(resolveCharacterFrame(db, 'owner', 'look', 'different-version'), /unavailable/);
  db.asset.findFirst = async () => null;
  await assert.rejects(resolveCharacterFrame(db, 'owner', 'look', 'version-1'), /no longer available/);
});
