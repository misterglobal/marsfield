import { expect, test } from '@playwright/test';
import { authenticate, mockApi } from './fixtures';

test('plans lyrics first, generates prompts with consent, and adds shots', async ({ page }) => {
  const scenes: Array<{ title: string; prompt: string; notes: string }> = [];
  const requests: Array<{ scenes: Array<{ key: string }>; confirm_credits: number }> = [];
  await authenticate(page);
  await mockApi(page, {
    'GET /api/v1/projects': [{ id: 'film', name: 'City film' }],
    'POST /api/v1/projects/film/scene-prompts': async (route) => {
      const body = route.request().postDataJSON();
      requests.push(body);
      await route.fulfill({ json: { credits_charged: 1, scenes: body.scenes.map((s: { key: string }) => ({ key: s.key, prompt: 'Cinematic city at dawn' })) } });
    },
    'POST /api/v1/projects/film/storyboard-scenes/append': async (route) => {
      scenes.push(route.request().postDataJSON());
      await route.fulfill({ json: { id: `scene-${scenes.length}` } });
    },
  });
  await page.goto('/studio-v2?project_id=film');
  await page.getByRole('button', { name: 'Plan from lyrics' }).click();
  await page.getByRole('textbox', { name: 'Lyrics', exact: true }).fill('0:00 | City lights\n0:05 | Morning comes');
  await page.getByRole('button', { name: 'Preview shots' }).click();
  expect(requests).toHaveLength(0);
  await page.getByRole('button', { name: 'Generate prompt', exact: false }).first().click();
  await expect(page.getByText('Prompts ready.', { exact: false })).toBeVisible();
  expect(requests[0].scenes).toHaveLength(1);
  expect(requests[0].confirm_credits).toBe(1);
  await page.getByRole('button', { name: 'Generate all prompts', exact: false }).click();
  await expect.poll(() => requests.length).toBe(2);
  expect(requests[1].scenes).toHaveLength(2);
  await page.getByRole('button', { name: 'Add shots to storyboard' }).click();
  await expect(page.getByText('Added 2 shots to the storyboard.')).toBeVisible();
  expect(scenes).toHaveLength(2);
  expect(scenes[0].notes).toContain('City lights');
  await page.getByRole('button', { name: 'Open storyboard' }).click();
  await expect(page.getByRole('heading', { name: 'Storyboard', exact: true })).toBeVisible();
});

test('retains lyric drafts and paid suggestions across Studio views', async ({ page }) => {
  let requests = 0;
  await authenticate(page);
  await mockApi(page, {
    'GET /api/v1/projects': [{ id: 'film', name: 'City film' }],
    'POST /api/v1/projects/film/scene-prompts': async (route) => {
      requests++;
      await route.fulfill({ json: { credits_charged: 1, scenes: [{ key: '0', prompt: 'A city at dawn' }] } });
    },
  });
  await page.goto('/studio-v2?project_id=film');
  await page.getByRole('button', { name: 'Plan from lyrics' }).click();
  await page.getByRole('textbox', { name: 'Lyrics', exact: true }).fill('Morning lights');
  await page.getByLabel('Visual direction').fill('Purple night');
  await page.getByRole('button', { name: 'Preview shots' }).click();
  await page.getByRole('button', { name: 'Generate all prompts', exact: false }).click();
  await expect(page.getByText('Prompts ready.', { exact: false })).toBeVisible();
  await page.getByLabel('Shot prompt').fill('Edited city at dawn');
  await page.getByRole('button', { name: 'Video editor' }).click();
  await page.getByRole('navigation', { name: 'Studio V2 sections' }).getByRole('button', { name: 'Assets' }).click();
  await page.getByRole('navigation', { name: 'Studio V2 sections' }).getByRole('button', { name: 'Workspace' }).click();
  await page.getByRole('button', { name: 'Plan from lyrics' }).click();
  await expect(page.getByRole('textbox', { name: 'Lyrics', exact: true })).toHaveValue('Morning lights');
  await expect(page.getByLabel('Visual direction')).toHaveValue('Purple night');
  await expect(page.getByLabel('Shot prompt')).toHaveValue('Edited city at dawn');
  expect(requests).toBe(1);
});
