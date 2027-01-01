import { expect, test } from '@playwright/test';
import { authenticate, mockApi } from './fixtures';

test('creates a project and adds a scene without leaving Studio V2', async ({ page }) => {
  const scenes: Array<Record<string, unknown>> = [];
  await authenticate(page);
  await mockApi(page, {
    'POST /api/v1/projects': async (route) => {
      await route.fulfill({ json: { id: 'new-project', ...route.request().postDataJSON(), createdAt: '2026-12-30', updatedAt: '2026-12-30' } });
    },
    'POST /api/v1/projects/new-project/storyboard-scenes': async (route) => {
      const body = route.request().postDataJSON();
      const scene = { id: 'scene-1', index: body.index, title: body.title, prompt: body.prompt, durationSeconds: body.duration_seconds };
      scenes.push(scene);
      await route.fulfill({ json: scene });
    },
  });
  await page.route('**/api/v1/projects/new-project*', async (route) => { await route.fulfill({ json: { scenes } }); });
  await page.goto('/studio-v2?view=overview');
  await page.getByRole('button', { name: '+ New project' }).click();
  await page.getByLabel('Project name').fill('City Music Video');
  await page.getByLabel('Description and visual direction').fill('Night city performance');
  await page.getByRole('button', { name: 'Save project' }).click();
  await expect(page.getByRole('heading', { name: 'City Music Video', exact: true }).first()).toBeVisible();
  await page.getByRole('button', { name: 'Open storyboard' }).click();
  await page.getByRole('button', { name: '+ Add scene' }).click();
  await page.getByLabel('Scene title').fill('Opening');
  await page.getByLabel('Scene prompt').fill('Wide shot of the city');
  await page.getByRole('button', { name: 'Save scene' }).click();
  await expect(page.getByRole('heading', { name: 'Opening', exact: true })).toBeVisible();
  await expect(page).toHaveURL(/studio-v2\?[^#]*project_id=new-project/);
});
