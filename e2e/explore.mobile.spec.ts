import { expect, test } from '@playwright/test';

test('Explore works at phone width without horizontal page scrolling', async ({ page }) => {
  await page.goto('/explore');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  const width = await page.locator('main').evaluate((main) => ({
    visible: main.clientWidth,
    full: main.scrollWidth,
  }));
  expect(width.full).toBeLessThanOrEqual(width.visible);
  await expect(page.getByRole('link', { name: 'Open studio', exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'Start creating' }).click();
  await expect(page).toHaveURL(/\?launch=text-to-video$/);
  await expect(page.getByRole('button', { name: 'Text-to-Video', exact: false })).toHaveAttribute('aria-pressed', 'true');
});
