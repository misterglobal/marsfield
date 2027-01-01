import { expect, test } from '@playwright/test';
import { authenticate, mockApi } from './fixtures';

test('creates a project and adds a scene without leaving Studio V2', async ({ page }) => {
  const scenes: Array<Record<string, unknown>> = [];
  await authenticate(page);
  await mockApi(page, {
    'POST /api/v1/projects': async (route) => {
      await route.fulfill({ json: { id: 'new-project', ...route.request().postDataJSON(), createdAt: '2026-12-30', updatedAt: '2026-12-30' } });
    },
    'POST /api/v1/projects/new-project/storyboard-scenes/append': async (route) => {
      const body = route.request().postDataJSON();
      const scene = { id: 'scene-1', index: scenes.length, title: body.title, prompt: body.prompt, durationSeconds: body.duration_seconds };
      scenes.push(scene);
      await route.fulfill({ json: scene });
    },
  });
  await page.route(/\/api\/v1\/projects\/new-project\?view=storyboard$/, async (route) => { await route.fulfill({ json: { scenes } }); });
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

test('switching projects closes the previous project edit form', async ({ page }) => {
  const projects = [
    { id: 'project-a', name: 'Project A', description: 'A direction' },
    { id: 'project-b', name: 'Project B', description: 'B direction' },
  ];
  const updates: Array<{ id: string; body: Record<string, unknown> }> = [];
  await authenticate(page);
  await mockApi(page, {
    'GET /api/v1/projects': projects,
    'PATCH /api/v1/projects/project-b': async (route) => {
      const body = route.request().postDataJSON();
      updates.push({ id: 'project-b', body });
      await route.fulfill({ json: { ...projects[1], ...body } });
    },
  });
  await page.goto('/studio-v2?view=overview&project_id=project-a');
  await page.getByRole('button', { name: 'Edit project' }).click();
  await page.getByLabel('Project name').fill('Unsaved A');
  await page.getByLabel('Description and visual direction').fill('Unsaved A direction');
  await page.getByLabel('Studio V2 navigation').getByRole('button', { name: 'Project B' }).click();
  await expect(page.getByLabel('Project name')).toHaveCount(0);
  await page.getByRole('button', { name: 'Edit project' }).click();
  await expect(page.getByLabel('Project name')).toHaveValue('Project B');
  await expect(page.getByLabel('Description and visual direction')).toHaveValue('B direction');
  await page.getByRole('button', { name: 'Save project' }).click();
  await expect.poll(() => updates.length).toBe(1);
  expect(updates[0].body).toMatchObject({ name: 'Project B', description: 'B direction' });
});

test('scene changes wait for the initial and refreshed storyboard', async ({ page }) => {
  const scenes = [{ id: 'scene-a', index: 0, title: 'Existing scene', prompt: 'Original', durationSeconds: 5 }];
  let releaseInitial!: () => void;
  let releaseRefresh!: () => void;
  const initial = new Promise<void>((resolve) => { releaseInitial = resolve; });
  const refresh = new Promise<void>((resolve) => { releaseRefresh = resolve; });
  const submissions: Array<Record<string, unknown>> = [];
  let holdRefresh = false;
  await authenticate(page);
  await mockApi(page, {
    'GET /api/v1/projects': [{ id: 'project-a', name: 'Project A' }],
    'POST /api/v1/projects/project-a/storyboard-scenes/append': async (route) => {
      const body = route.request().postDataJSON();
      submissions.push(body);
      const scene = { id: 'scene-b', index: 1, title: body.title, prompt: body.prompt, durationSeconds: body.duration_seconds };
      scenes.push(scene);
      await route.fulfill({ json: scene });
    },
  });
  await page.route(/\/api\/v1\/projects\/project-a\?view=storyboard$/, async (route) => {
    await (holdRefresh ? refresh : initial);
    await route.fulfill({ json: { scenes } });
  });
  await page.goto('/studio-v2?view=storyboard&project_id=project-a');
  const add = page.getByRole('button', { name: '+ Add scene' });
  await expect(add).toBeDisabled();
  releaseInitial();
  await expect(add).toBeEnabled();
  await add.click();
  await page.getByLabel('Scene title').fill('New scene');
  holdRefresh = true;
  await page.getByRole('button', { name: 'Save scene' }).click();
  await expect.poll(() => submissions.length).toBe(1);
  expect(submissions[0]).not.toHaveProperty('index');
  await expect(add).toBeDisabled();
  releaseRefresh();
  await expect(add).toBeEnabled();
  await expect(page.getByRole('heading', { name: 'New scene', exact: true })).toBeVisible();
});
