import { expect, test } from '@playwright/test';
import { authenticate, mockApi } from './fixtures';

test('reviews and saves AI prompts on an existing storyboard', async ({ page }) => {
  const saved: string[] = [];
  const scenes = [
    { id: 'one', index: 0, title: 'Opening', prompt: 'City' },
    { id: 'two', index: 1, title: 'Closing', prompt: 'Sunrise' },
  ];
  await authenticate(page);
  await mockApi(page, {
    'GET /api/v1/projects': [{ id: 'film', name: 'City film' }],
    'GET /api/v1/projects/film': { scenes },
    'POST /api/v1/projects/film/scene-prompts': async (route) => {
      const body = route.request().postDataJSON();
      expect(body.confirm_credits).toBe(1);
      expect(body.scenes).toHaveLength(2);
      await route.fulfill({ json: { credits_charged: 1, scenes: body.scenes.map((scene: { key: string }) => ({ key: scene.key, prompt: 'A cinematic ' + scene.key })) } });
    },
    'PATCH /api/v1/projects/film/storyboard-scenes/one/prompt': async (route) => {
      const { prompt } = route.request().postDataJSON();
      saved.push(prompt);
      await route.fulfill({ json: { prompt } });
    },
    'PATCH /api/v1/projects/film/storyboard-scenes/two/prompt': async (route) => {
      const { prompt } = route.request().postDataJSON();
      saved.push(prompt);
      await route.fulfill({ json: { prompt } });
    },
  });
  await page.goto('/studio-v2?project_id=film&view=storyboard');
  await page.getByRole('button', { name: 'AI prompt assistant' }).click();
  await page.getByRole('button', { name: 'Generate prompts (1 credit)' }).click();
  await expect(page.getByText('Prompts ready.', { exact: false })).toBeVisible();
  expect(saved).toHaveLength(0);
  await page.getByRole('button', { name: 'Save reviewed prompts' }).click();
  await expect(page.getByText('Saved 2 prompts.')).toBeVisible();
  expect(saved).toEqual(['A cinematic one', 'A cinematic two']);
});

test('signs in from the creative studio', async ({ page }) => {
  await mockApi(page);
  await page.goto('/studio-v2');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Sign In to Marsfield' })).toBeVisible();
});
