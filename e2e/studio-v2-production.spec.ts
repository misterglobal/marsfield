import { expect, test } from '@playwright/test';
import { authenticate, mockApi } from './fixtures';

test('plans lyric scenes and switches to the editor within Studio V2', async ({ page }) => {
  const scenes: Array<{ index: number; prompt: string }> = [];
  await authenticate(page);
  await mockApi(page, {
    'GET /api/v1/projects': [{ id: 'film', name: 'City film' }],
    'GET /api/v1/assets': [{ id: 'song', type: 'audio', storageObjectId: 'audio-id', url: 'data:audio/wav;base64,' }],
    'POST /api/v1/projects/film/audio-analysis': { duration: 30, bpm: 120, waveform: Array(240).fill(0.5), beats: [0, 0.5, 1] },
    'POST /api/v1/projects/film/storyboard-scenes': async (route) => {
      scenes.push(route.request().postDataJSON());
      await route.fulfill({ json: { id: `scene-${scenes.length}` } });
    },
  });
  await page.route('**/api/v1/projects/film', async (route) => { await route.fulfill({ json: { scenes } }); });
  await page.goto('/studio-v2?project_id=film');
  await page.getByRole('button', { name: 'Music Video', exact: true }).click();
  await page.getByLabel('Library track').selectOption('song');
  await expect(page.getByText('Estimated 120 BPM')).toBeVisible();
  await page.getByLabel('Timestamped lyrics').fill('0:00 | City lights\n0:05 | Morning comes');
  await page.getByRole('button', { name: 'Preview scenes' }).click();
  await page.getByRole('button', { name: 'Append storyboard scenes' }).click();
  await expect(page.getByText('Created 2 scenes. Open Storyboard to generate them.')).toBeVisible();
  expect(scenes).toHaveLength(2);
  expect(scenes[0].prompt).toContain('City lights');
  await page.getByRole('button', { name: 'Open editor' }).click();
  await expect(page.getByRole('heading', { name: 'Video Editor' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Export MP4' })).toBeDisabled();
});
