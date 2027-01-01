import { expect, test } from '@playwright/test';
import { authenticate, mockApi } from './fixtures';
import { getSelectedImageReferenceId } from '../frontend/src/features/studio-v2/image-reference';

test('main generator quotes all Kling variations at full price', async ({ page }) => {
  await authenticate(page);
  await mockApi(page);
  await page.goto('/');
  await page.getByRole('button', { name: /Image Generation/ }).click();
  await page.locator('label', { hasText: 'AI Engine Model' }).locator('..').locator('select').selectOption('kwaivgi/kling-v4-image');
  await page.locator('label', { hasText: 'Variations' }).locator('..').locator('select').selectOption('4');
  await expect(page.getByText('Credit estimate: 3 base + 3 variations = 12')).toBeVisible();
});

test('only stored image assets count as references', () => {
  const asset = { id: 'image', kind: 'image' as const, name: 'Image', url: '/image', createdAt: '' };
  expect(getSelectedImageReferenceId([asset], 'image')).toBeUndefined();
  expect(getSelectedImageReferenceId([{ ...asset, storageObjectId: 'stored' }], 'image')).toBe('stored');
  expect(getSelectedImageReferenceId([{ ...asset, kind: 'video', storageObjectId: 'stored' }], 'image')).toBeUndefined();
});
