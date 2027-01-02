import { expect, test } from '@playwright/test';
import { authenticate, mockApi } from './fixtures';

const image = 'data:image/png;base64,iVBORw0KGgo=';
const portrait = { id: 'v2', version: 2, url: image };
const character = { id: 'nia', name: 'Nia', portrait, looks: [{ id: 'denim', name: 'Denim', wardrobe: 'Denim jacket and black boots' }] };
const sources = [1, 2].map((n) => ({ id: `clip-${n}`, type: 'video', storageObjectId: `video-${n}`, url: `https://media.example.test/source-${n}.mp4` }));
const frames = [1, 2].map((n) => ({ id: `frame-${n}`, type: 'image', storageObjectId: `image-${n}`, url: image }));

test('reuses one approved character in two outfits and two motion clips without uploading again', async ({ page }) => {
  let looks = [...character.looks];
  let framesMade = 0;
  let transformsMade = 0;
  await authenticate(page);
  await mockApi(page, {
    'GET /api/v1/characters': (route) => route.fulfill({ json: [{ ...character, looks }] }),
    'GET /api/v1/projects': [{ id: 'film', name: 'Campaign' }],
    'GET /api/v1/assets': [...sources, ...frames],
    'POST /api/v1/characters/nia/looks': async (route) => {
      expect(route.request().postDataJSON()).toEqual({ name: 'Evening', wardrobe: 'Black coat, silver watch' });
      const look = { id: 'evening', name: 'Evening', wardrobe: 'Black coat, silver watch' };
      looks = [...looks, look];
      await route.fulfill({ status: 201, json: look });
    },
    'POST /api/v1/generate/quote': (route) => route.fulfill({ json: {
      credits: route.request().postDataJSON().workflow === 'text-to-image' ? 4 : 14, inspected: { duration: 5.4 },
    } }),
    'POST /api/v1/generate': async (route) => {
      const body = route.request().postDataJSON();
      if (body.workflow === 'text-to-image') {
        framesMade += 1;
        expect(body).toMatchObject({
          project_id: 'film', character_look_id: framesMade === 1 ? 'denim' : 'evening',
          character_version_id: 'v2', character_output: 'frame', max_credits: 4,
          params: { aspect_ratio: '9:16', output_format: 'jpg' },
        });
        await route.fulfill({ json: { id: `frame-job-${framesMade}`, status: 'processing' } });
      } else {
        transformsMade += 1;
        expect(body).toMatchObject({
          workflow: 'motion-transfer', project_id: 'film', max_credits: 14,
          params: { reference_video_id: `video-${transformsMade}`, reference_image_id: `image-${transformsMade}` },
        });
        await route.fulfill({ json: { id: `motion-${transformsMade}`, status: 'succeeded', output_url: 'https://media.example.test/result.mp4' } });
      }
    },
    ...Object.fromEntries([1, 2].map((n) => [`GET /api/v1/predictions/frame-job-${n}`, {
      id: `frame-job-${n}`, status: 'succeeded', output_url: image, asset_id: `frame-${n}`,
    }])),
  });
  await page.goto('/studio-v2?project_id=film');
  await page.getByRole('navigation', { name: 'Studio V2 sections' }).getByRole('button', { name: 'Characters & Looks' }).click();
  await expect(page.getByLabel('Character', { exact: true })).toHaveValue('nia');
  await expect(page.getByText(/Approved portrait · Version 2/)).toBeVisible();

  for (const n of [1, 2]) {
    if (n === 2) {
      await page.getByRole('navigation', { name: 'Studio V2 sections' }).getByRole('button', { name: 'Characters & Looks' }).click();
      await page.getByRole('button', { name: 'New look' }).click();
      await page.getByLabel('Look name').fill('Evening');
      await page.getByLabel('Wardrobe and accessories').fill('Black coat, silver watch');
      await page.getByRole('button', { name: 'Save look' }).click();
      await expect(page.getByText('Look saved. No credits used.')).toBeVisible();
      expect(framesMade).toBe(1);
      await page.reload();
      await page.getByLabel('Look', { exact: true }).selectOption('evening');
    }
    await page.getByRole('button', { name: 'Check credits' }).click();
    await expect(page.getByText('4 credits')).toBeVisible();
    await page.getByRole('button', { name: 'Generate reference frame' }).click();
    const toTransform = page.getByRole('button', { name: 'Use in Video Transform' });
    await toTransform.click();
    await expect(page).toHaveURL(new RegExp(`view=transform.*target=frame-${n}`));
    await expect(page.getByLabel('Target frame', { exact: true })).toHaveValue(`frame-${n}`);
    await page.getByLabel('Source clip', { exact: true }).selectOption(`clip-${n}`);
    await page.getByRole('checkbox', { name: /I have permission/ }).check();
    await page.getByRole('button', { name: 'Check credits' }).click();
    await page.getByRole('button', { name: 'Generate video' }).click();
    await expect(page.locator('video[aria-label="Transformed video"]')).toHaveAttribute('src', 'https://media.example.test/result.mp4');
  }
  expect(framesMade).toBe(2);
  expect(transformsMade).toBe(2);
});

test('makes a standalone wide character sheet and resumes its preview on a phone', async ({ page }) => {
  let finished = false;
  let submits = 0;
  await authenticate(page);
  await mockApi(page, {
    'GET /api/v1/characters': [character],
    'GET /api/v1/projects/film': { scenes: [{ id: 'shot-1', index: 0, title: 'Hero shot', prompt: 'Street at night' }] },
    'POST /api/v1/generate/quote': (route) => route.fulfill({ json: { credits: 8 } }),
    'POST /api/v1/generate': async (route) => {
      submits += 1;
      const payload = route.request().postDataJSON();
      expect(payload).toMatchObject({
        character_look_id: 'denim', character_version_id: 'v2', character_output: 'sheet',
        project_id: 'film', prompt: '', max_credits: 8,
        params: { resolution: '2K', aspect_ratio: '16:9', variations: 1 },
      });
      expect(payload).not.toHaveProperty('storyboard_scene_id');
      await route.fulfill({ json: { id: 'sheet-job', status: 'processing' } });
    },
    'GET /api/v1/predictions/sheet-job': (route) => route.fulfill({ json: {
      id: 'sheet-job', status: finished ? 'succeeded' : 'processing',
      ...(finished ? { output_url: image, asset_id: 'sheet' } : {}),
    } }),
  });
  await page.setViewportSize({ width: 360, height: 780 });
  await page.goto('/characters?project_id=film&shot=shot-1');
  await expect(page.getByLabel(/Scene and framing/)).toHaveValue('Street at night');
  await page.getByRole('button', { name: /Character sheet/ }).click();
  await expect(page.getByText(/both side views/)).toBeVisible();
  await page.getByRole('button', { name: 'Check credits' }).click();
  expect(submits).toBe(0);
  await page.getByRole('button', { name: 'Generate character sheet' }).click();
  await expect(page.getByText(/Creating your reference/)).toBeVisible();
  finished = true;
  await page.reload();
  await expect(page.getByRole('img', { name: 'Character turnaround sheet for Nia in Denim' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Open full image' })).toHaveAttribute('href', image);
  await expect(page.getByRole('link', { name: 'Use in Video Transform' })).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(submits).toBe(1);
});

test('sends a shot-specific reference frame to the storyboard and gives an empty-state way to create a character', async ({ page }) => {
  let hasCharacter = false;
  await authenticate(page);
  await mockApi(page, {
    'GET /api/v1/projects': [{ id: 'film', name: 'Campaign' }],
    'GET /api/v1/characters': (route) => route.fulfill({ json: hasCharacter ? [character] : [] }),
    'GET /api/v1/projects/film': { scenes: [{ id: 'shot-1', index: 0, title: 'Hero shot', prompt: 'Street at night' }] },
    'POST /api/v1/generate/quote': { credits: 4 },
    'POST /api/v1/generate': async (route) => {
      expect(route.request().postDataJSON()).toMatchObject({
        project_id: 'film', storyboard_scene_id: 'shot-1', character_output: 'frame', prompt: 'Street at night',
      });
      await route.fulfill({ json: { id: 'cast-shot', status: 'succeeded', output_url: image, asset_id: 'frame-1' } });
    },
  });
  await page.goto('/characters');
  await expect(page.getByRole('link', { name: 'Create a character and approve a portrait.' })).toHaveAttribute('href', '/influencer');
  hasCharacter = true;
  await page.goto('/studio-v2?project_id=film&view=storyboard');
  await page.getByRole('button', { name: 'Cast character' }).click();
  await expect(page.getByText('Saves to storyboard: Hero shot')).toBeVisible();
  await page.getByRole('button', { name: 'Check credits' }).click();
  await page.getByRole('button', { name: 'Generate reference frame' }).click();
  await expect(page.getByRole('img', { name: 'Reference frame for Nia in Denim' })).toBeVisible();
});
