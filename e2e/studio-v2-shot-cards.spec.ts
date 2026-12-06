import { expect, test } from '@playwright/test';
import { authenticate, mockApi } from './fixtures';

const path = '/studio-v2?project_id=film&view=storyboard';
const older = '2026-11-01T10:00:00Z';
const poster = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';

test('shows shot images and status, saves prompts without generation, and updates the ready count', async ({ page }) => {
  let prompt = 'Rain gathers over the rooftops.';
  let requests = 0;
  let payload: unknown;
  await authenticate(page);
  await mockApi(page, {
    'GET /api/v1/projects': [{ id: 'film', name: 'City film' }],
    'GET /api/v1/projects/film': (route) => route.fulfill({ json: { scenes: [
      { id: 'shot-1', index: 0, title: 'Arrival', image: { url: poster, createdAt: older }, latestAttempt: { status: 'succeeded', createdAt: older } },
      { id: 'shot-2', index: 1, title: 'Weather', prompt, latestAttempt: { status: 'failed', createdAt: older } },
      { id: 'shot-3', index: 2, title: 'Departure', prompt: 'An empty platform.' },
    ] } }),
    'PATCH /api/v1/projects/film/storyboard-scenes/shot-2/prompt': async (route) => {
      prompt = route.request().postDataJSON().prompt;
      await route.fulfill({ json: { prompt } });
    },
    'POST /api/v1/generate': async (route) => {
      requests++;
      payload = route.request().postDataJSON();
      await route.fulfill({ json: { id: 'new-image', status: 'succeeded', output_url: poster, credits_charged: 1 } });
    },
  });

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(path);
  const card = (title: string) => page.getByRole('listitem').filter({ has: page.getByRole('heading', { name: title }) });
  await expect(card('Arrival').getByRole('img', { name: 'Generated image for Arrival' })).toBeVisible();
  await expect(card('Weather').getByText('Failed', { exact: true })).toBeVisible();
  await expect(card('Weather').getByText('Shot 2')).toBeVisible();
  await expect(card('Weather').getByText(prompt)).toBeVisible();
  await expect(card('Departure').getByText('Not started')).toBeVisible();
  await expect(page.getByText('1 of 3 shots ready')).toBeVisible();
  await page.getByRole('button', { name: 'Needs image' }).click();
  await expect(card('Arrival')).toHaveCount(0);
  await expect(card('Weather')).toBeVisible();
  await expect(card('Departure').getByText('Shot 3')).toBeVisible();
  await card('Weather').getByRole('button', { name: 'Edit prompt' }).click();
  await card('Weather').getByRole('textbox').fill('Clear dawn over the rooftops.');
  await card('Weather').getByRole('button', { name: 'Save prompt' }).click();
  await expect(card('Weather').getByText('Prompt saved. No image was generated.')).toBeVisible();
  expect(requests).toBe(0);
  await page.reload();
  await expect(card('Weather').getByText('Clear dawn over the rooftops.')).toBeVisible();
  await card('Weather').getByRole('button', { name: 'Use shot prompt' }).click();
  await expect(page.locator('#studio-v2-prompt')).toHaveValue('Clear dawn over the rooftops.');
  await page.getByRole('button', { name: 'Create image' }).click();
  await expect(card('Weather').getByRole('img', { name: 'Generated image for Weather' })).toBeVisible();
  await expect(page.getByText('2 of 3 shots ready')).toBeVisible();
  expect(requests).toBe(1);
  expect(payload).toMatchObject({ project_id: 'film', storyboard_scene_id: 'shot-2', prompt: 'Clear dawn over the rooftops.' });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});
