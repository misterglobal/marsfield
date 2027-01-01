import { expect, test } from '@playwright/test';
import { authenticate, mockApi } from './fixtures';

test('switches image provider after a failed generation', async ({ page }) => {
  const models: string[] = [];
  await authenticate(page);
  await mockApi(page, {
    'POST /api/v1/generate': async (route) => {
      const payload = route.request().postDataJSON();
      models.push(payload.model);
      if (payload.model === 'google/nano-banana-2') {
        await route.fulfill({ json: { id: 'failed', status: 'failed', error: 'Provider failed' } });
      } else {
        expect(payload.params).toMatchObject({ resolution: '2k', aspect_ratio: '16:9' });
        await route.fulfill({ json: { id: 'kling', status: 'succeeded', output_url: 'https://example.com/image.png', credits_charged: 3 } });
      }
    },
  });
  await page.goto('/studio-v2');
  await page.getByLabel('What do you want to create?').fill('A cinematic city street');
  await page.getByRole('button', { name: 'Create image' }).click();
  await expect(page.getByText('Provider failed')).toBeVisible();
  await page.getByRole('button', { name: 'Use Kling Image 4.0' }).click();
  await expect(page.getByLabel('Image model')).toHaveValue('kwaivgi/kling-v4-image');
  await expect(page.getByLabel('What do you want to create?')).toHaveValue('A cinematic city street');
  expect(models).toEqual(['google/nano-banana-2']);
  await page.getByLabel('Aspect ratio').selectOption('16:9');
  await page.getByRole('button', { name: 'Create image' }).click();
  await expect(page.getByRole('heading', { name: 'Image ready' })).toBeVisible();
  expect(models).toEqual(['google/nano-banana-2', 'kwaivgi/kling-v4-image']);
});
