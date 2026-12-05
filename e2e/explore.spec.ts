import { expect, test } from '@playwright/test';

test('Explore shows creative workflows and opens the existing image tool', async ({ page }) => {
  const api: string[] = [];
  page.on('request', (request) => {
    if (new URL(request.url()).pathname.startsWith('/api/')) api.push(request.url());
  });
  await page.goto('/explore');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/Make the shot\s*you imagined/);
  await expect(page.getByRole('navigation', { name: 'Explore navigation' })).toBeVisible();
  await expect(page.getByRole('complementary')).toHaveCount(0);
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);
  await expect(page.getByRole('link', { name: 'Open influencer studio' })).toHaveAttribute('href', '/influencer');
  await page.getByRole('link', { name: 'Explore workflows' }).click();
  await expect(page).toHaveURL(/#workflows$/);
  expect(api).toEqual([]);

  await page.getByRole('link', { name: 'Open image studio' }).click();
  await expect(page).toHaveURL(/\?launch=text-to-image$/);
  await expect(page.getByRole('button', { name: 'Image Generation', exact: false })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('button', { name: 'Text-to-Video', exact: false })).toHaveAttribute('aria-pressed', 'false');
});

test('Direct studio entry and invalid preview launches retain the default tool', async ({ page }) => {
  await page.goto('/?launch=invalid');
  await expect(page.getByRole('button', { name: 'Text-to-Video', exact: false })).toHaveAttribute('aria-pressed', 'true');
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Text-to-Video', exact: false })).toHaveAttribute('aria-pressed', 'true');
});
