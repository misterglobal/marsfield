import { expect, test } from '@playwright/test';
import { authenticate, mockApi } from './fixtures';

const clip = { id: 'clip-1', type: 'video', storageObjectId: 'stored-video', url: 'https://media.example.test/source.mp4' };
const image = { id: 'frame-1', type: 'image', storageObjectId: 'stored-image', url: 'data:image/png;base64,iVBORw0KGgo=', storageObject: { mimeType: 'image/png' } };
const result = 'https://media.example.test/result.mp4';

test('transfers an owned source performance with a new target frame, then resumes the result after reload', async ({ page }) => {
  let submits = 0;
  let finish = false;
  await authenticate(page);
  await mockApi(page, {
    'GET /api/v1/assets': [clip, image],
    'GET /api/v1/projects': [{ id: 'film', name: 'Product film' }],
    'POST /api/v1/generate/quote': async (route) => {
      expect(route.request().postDataJSON()).toEqual({
        workflow: 'motion-transfer', model: 'kwaivgi/kling-v3-motion-control',
        params: { mode: 'standard', reference_video_id: 'stored-video' },
      });
      await route.fulfill({ json: { credits: 14, inspected: { duration: 5.4 } } });
    },
    'POST /api/v1/generate': async (route) => {
      submits++;
      expect(route.request().postDataJSON()).toMatchObject({
        workflow: 'motion-transfer', project_id: 'film', max_credits: 14,
        prompt: 'Keep the neon rooftop.',
        params: { reference_video_id: 'stored-video', reference_image_id: 'stored-image', keep_original_sound: false },
      });
      await route.fulfill({ json: { id: 'transform-job', status: 'processing', credits_charged: 14 } });
    },
    'GET /api/v1/predictions/transform-job': (route) => route.fulfill({ json: {
      id: 'transform-job', status: finish ? 'succeeded' : 'processing', output_url: finish ? result : null,
    } }),
  });

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/transform?project_id=film&asset=clip-1');
  await expect(page.getByLabel('Source clip', { exact: true })).toHaveValue('clip-1');
  await expect(page.getByLabel('Save to project')).toHaveValue('film');
  await page.getByLabel('Target frame', { exact: true }).selectOption('frame-1');
  await page.getByLabel('Direction (optional)').fill('Keep the neon rooftop.');
  const generate = page.getByRole('button', { name: 'Generate video' });
  await expect(generate).toBeDisabled();
  await page.getByRole('button', { name: 'Check credits' }).click();
  await expect(page.getByText('14 credits · 5.4s source')).toBeVisible();
  await expect(generate).toBeDisabled();
  expect(submits).toBe(0);
  await page.getByRole('checkbox', { name: /I have permission/ }).check();
  await generate.click();
  await expect(page.getByText(/Transforming your video/)).toBeVisible();
  finish = true;
  await page.reload();
  await expect(page.locator('video[aria-label="Transformed video"]')).toHaveAttribute('src', result);
  await expect(page.getByRole('link', { name: 'Open in Asset Library' })).toHaveAttribute('href', '/library');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(submits).toBe(1);
});

test('swaps a selected element with the edit engine and rechecks the price on quality change', async ({ page }) => {
  let submits = 0;
  await authenticate(page);
  await mockApi(page, {
    'GET /api/v1/assets': [clip, image],
    'POST /api/v1/generate/quote': (route) => route.fulfill({ json: {
      credits: route.request().postDataJSON().params.mode === 'pro' ? 105 : 75, inspected: { duration: 5.1 },
    } }),
    'POST /api/v1/generate': async (route) => {
      submits++;
      const payload = route.request().postDataJSON();
      expect(payload).toMatchObject({
        workflow: 'video-edit', model: 'kwaivgi/kling-v3-omni-video', max_credits: 105,
        params: { mode: 'pro', reference_video_id: 'stored-video', reference_image_ids: [], keep_original_sound: true },
      });
      expect(payload.prompt).toContain('Edit only the selected wardrobe');
      expect(payload.prompt).toContain('Replace the coat with a blue trench.');
      expect(payload.prompt).toContain('Preserve the original motion, camera, timing, and all other elements.');
      await route.fulfill({ json: { id: 'edit-job', status: 'succeeded', output_url: result } });
    },
  });

  await page.goto('/transform');
  await page.getByRole('button', { name: /Edit this shot/ }).click();
  await page.getByLabel('Source clip', { exact: true }).selectOption('clip-1');
  await page.getByLabel('What should change?').selectOption('Wardrobe');
  await page.getByLabel('Describe the edit').fill('Replace the coat with a blue trench.');
  await page.getByRole('checkbox', { name: 'Keep source audio' }).check();
  await page.getByRole('checkbox', { name: /I have permission/ }).check();
  await page.getByRole('button', { name: 'Check credits' }).click();
  await expect(page.getByText('75 credits · 5.1s source')).toBeVisible();
  await page.getByLabel('Quality', { exact: true }).selectOption('pro');
  await expect(page.getByRole('button', { name: 'Generate video' })).toBeDisabled();
  await page.getByRole('button', { name: 'Check credits' }).click();
  await expect(page.getByText('105 credits · 5.1s source')).toBeVisible();
  expect(submits).toBe(0);
  await page.getByRole('button', { name: 'Generate video' }).click();
  await expect(page.locator('video[aria-label="Transformed video"]')).toHaveAttribute('src', result);
  expect(submits).toBe(1);
});
