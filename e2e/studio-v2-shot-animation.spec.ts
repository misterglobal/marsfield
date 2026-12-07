import { expect, test } from '@playwright/test';
import { authenticate, mockApi } from './fixtures';

const poster = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
// Three frames of solid purple, encoded as WebM for browser playback without a network or provider.
const clip = 'data:video/webm;base64,GkXfo59ChoEBQveBAULygQRC84EIQoKEd2VibUKHgQJChYECGFOAZwEAAAAAAAIeEU2bdLpNu4tTq4QVSalmU6yBoU27i1OrhBZUrmtTrIHWTbuMU6uEElTDZ1OsggEjTbuMU6uEHFO7a1OsggII7AEAAAAAAABZAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAVSalmsCrXsYMPQkBNgIxMYXZmNjEuNy4xMDNXQYxMYXZmNjEuNy4xMDNEiYhAcsAAAAAAABZUrmvIrgEAAAAAAAA/14EBc8WIrMZh+N2kktGcgQAitZyDdW5kiIEAhoVWX1ZQOYOBASPjg4QF9eEA4JCwgSC6gRiagQJVsIRVuYEBElTDZ0B/c3OfY8CAZ8iZRaOHRU5DT0RFUkSHjExhdmY2MS43LjEwM3Nz2mPAi2PFiKzGYfjdpJLRZ8ilRaOHRU5DT0RFUkSHmExhdmM2MS4xOS4xMDEgbGlidnB4LXZwOWfIoUWjiERVUkFUSU9ORIeTMDA6MDA6MDAuMzAwMDAwMDAwAB9DtnXb54EAo6yBAACAgkmDQgAB8AF2ADgkHBhKAAAwYAAAEN//+2kB/////k2z/////cRQAKOTgQBkAIYAQJKcAFAAAAMgAABDQKOTgQDIAIYAQJKcAE7gAAMgAABDQBxTu2uRu4+zgQC3iveBAfGCAajwgQM=';

test('animates a saved starting frame, resumes after reload and keeps media through a failed retry', async ({ page }) => {
  let requests = 0;
  let hasVideo = false;
  let attempt: { id: string; status: string; createdAt: string } | null = null;
  const first = '2026-12-06T03:01:00Z';
  const retry = '2026-12-06T03:02:00Z';
  const motion = 'Camera slowly pushes toward the rooftops.';
  const suggestion = 'Hold the rooftops in a wide frame while rain drifts past.';
  await authenticate(page);
  await mockApi(page, {
    'GET /api/v1/projects': [{ id: 'film', name: 'City film' }],
    'GET /api/v1/account/usage': (route) => route.fulfill({ json: { credits_remaining: 40 - 10 * requests } }),
    'GET /api/v1/projects/film': (route) => route.fulfill({ json: { scenes: [
      { id: 'shot-1', index: 0, title: 'Arrival', prompt: 'Wide view at dawn.',
        image: { url: poster, createdAt: first, predictionId: 'saved-frame' },
        suggestedMotion: suggestion, latestVideoAttempt: attempt, video: hasVideo ? { url: clip } : null },
      { id: 'shot-2', index: 1, title: 'Departure', prompt: 'An empty platform.' },
    ] } }),
    'POST /api/v1/generate': async (route) => {
      requests++;
      expect(route.request().postDataJSON()).toEqual({
        workflow: 'image-to-video', model: 'xai/grok-imagine-video-1.5',
        project_id: 'film', storyboard_scene_id: 'shot-1',
        storyboard_image_prediction_id: 'saved-frame', prompt: motion,
        params: { duration: 5, resolution: '720p', aspect_ratio: 'auto' },
      });
      attempt = requests === 1 ? { id: 'video-1', status: 'processing', createdAt: first }
        : { id: 'video-2', status: 'failed', createdAt: retry };
      await route.fulfill({ json: { id: attempt.id, status: attempt.status, created_at: attempt.createdAt, credits_charged: 10 } });
    },
  });

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/studio-v2?project_id=film&view=storyboard');
  const shot = page.getByRole('listitem').filter({ has: page.getByRole('heading', { name: 'Arrival' }) });
  const other = page.getByRole('listitem').filter({ has: page.getByRole('heading', { name: 'Departure' }) });
  const posterImage = shot.getByRole('img', { name: 'Generated image for Arrival' });
  const player = shot.locator('video[aria-label="Latest video for Arrival"]');

  await expect(page.getByRole('link', { name: '40 credits left' })).toBeVisible();
  await expect(other.getByRole('button', { name: 'Animate image' })).toHaveCount(0);
  await shot.getByRole('button', { name: 'Animate image' }).click();
  const prompt = shot.getByRole('textbox', { name: 'Motion prompt for Arrival' });
  await expect(prompt).toHaveValue(suggestion);
  await prompt.clear();
  await expect(shot.getByRole('button', { name: 'Generate video' })).toBeDisabled();
  await prompt.fill(motion);
  await shot.getByRole('button', { name: 'Close video form' }).click();
  await shot.getByRole('button', { name: 'Animate image' }).click();
  await expect(prompt).toHaveValue(motion);
  await shot.getByRole('button', { name: 'Reset to suggestion' }).click();
  await expect(prompt).toHaveValue(suggestion);
  await prompt.fill(motion);
  expect(requests).toBe(0);
  await shot.getByRole('button', { name: 'Generate video' }).click();
  await expect(shot.getByText('Video generating', { exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: '30 credits left' })).toBeVisible();
  await expect(shot.getByRole('button', { name: 'Animate image' })).toBeDisabled();

  await page.reload();
  await expect(shot.getByText('Video generating', { exact: true })).toBeVisible();
  expect(requests).toBe(1);
  attempt = { id: 'video-1', status: 'succeeded', createdAt: first };
  hasVideo = true;
  await expect(shot.getByText('Video ready', { exact: true })).toBeVisible({ timeout: 10_000 });
  await expect(posterImage).toBeVisible();
  await expect(player).toBeVisible();
  await player.evaluate(async (node: HTMLVideoElement) => {
    node.muted = true;
    await node.play();
  });
  await expect.poll(() => player.evaluate((node: HTMLVideoElement) => node.currentTime)).toBeGreaterThan(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

  await shot.getByRole('button', { name: 'Animate image' }).click();
  await shot.getByRole('textbox', { name: 'Motion prompt for Arrival' }).fill(motion);
  await shot.getByRole('button', { name: 'Generate video' }).click();
  await expect(shot.getByText('Latest video attempt failed')).toBeVisible();
  await page.reload();
  await expect(shot.getByText('Latest video attempt failed')).toBeVisible();
  await expect(posterImage).toBeVisible();
  await expect(player).toBeVisible();
  expect(requests).toBe(2);
});


test('gives legacy shots a starter and resets the draft when the frame changes', async ({ page }) => {
  let frame = 'old-frame';
  let requests = 0;
  await authenticate(page);
  await mockApi(page, {
    'GET /api/v1/projects': [{ id: 'film', name: 'City film' }],
    'GET /api/v1/projects/film': (route) => route.fulfill({ json: { scenes: [
      { id: 'shot-1', index: 0, title: 'Arrival',
        image: { url: poster, createdAt: '2026-12-06T03:01:00Z', predictionId: frame } },
    ] } }),
    'POST /api/v1/generate': (route) => {
      requests++;
      return route.fulfill({ status: 400, json: { error: 'Unexpected video request' } });
    },
  });
  await page.goto('/studio-v2?project_id=film&view=storyboard');
  const animate = page.getByRole('button', { name: 'Animate image' });
  const prompt = page.getByRole('textbox', { name: 'Motion prompt for Arrival' });
  await animate.click();
  await expect(prompt).toHaveValue(/slow, steady camera push/);
  await prompt.fill('Custom motion for the first frame');
  frame = 'new-frame';
  await page.getByRole('button', { name: 'Refresh shots' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'The starting image changed' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Generate video' })).toBeDisabled();
  await page.getByRole('button', { name: 'Close video form' }).click();
  await animate.click();
  await expect(prompt).toHaveValue(/slow, steady camera push/);
  expect(requests).toBe(0);
});
