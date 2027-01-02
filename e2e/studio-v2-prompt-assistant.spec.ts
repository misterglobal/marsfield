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

test('keeps paid prompt work and pending requests during storyboard polling', async ({ page }) => {
  let polls = 0;
  let holdNextPoll = false;
  let pollStarted = false;
  let releasePoll = () => {};
  let releaseGeneration = () => {};
  let generationStarted = false;
  const scenes = [{ id: 'one', index: 0, title: 'Opening', prompt: 'City', latestAttempt: { status: 'processing' } }];
  await page.clock.install();
  await authenticate(page);
  await mockApi(page, {
    'GET /api/v1/projects': [{ id: 'film', name: 'City film' }],
    'GET /api/v1/projects/film': async (route) => {
      polls++;
      if (holdNextPoll) {
        holdNextPoll = false;
        pollStarted = true;
        await new Promise<void>((resolve) => { releasePoll = resolve; });
      }
      await route.fulfill({ json: { scenes } });
    },
    'POST /api/v1/projects/film/scene-prompts': async (route) => {
      generationStarted = true;
      await new Promise<void>((resolve) => { releaseGeneration = resolve; });
      await route.fulfill({ json: { credits_charged: 1, scenes: [{ key: 'one', prompt: 'Generated city' }] } });
    },
  });
  await page.goto('/studio-v2?project_id=film&view=storyboard');
  await page.getByRole('button', { name: 'AI prompt assistant' }).click();
  await page.getByRole('textbox', { name: 'Visual direction', exact: true }).fill('Purple night');
  await page.getByRole('button', { name: 'Generate prompts (1 credit)' }).click();
  await expect.poll(() => generationStarted).toBe(true);
  holdNextPoll = true;
  await page.clock.fastForward(5000);
  await expect.poll(() => pollStarted).toBe(true);
  await expect(page.getByRole('textbox', { name: 'Visual direction', exact: true })).toHaveValue('Purple night');
  await expect(page.getByRole('button', { name: 'Generate prompts (1 credit)' })).toBeDisabled();
  releasePoll();
  releaseGeneration();
  await expect(page.getByRole('textbox', { name: 'Opening', exact: true })).toHaveValue('Generated city');
  await expect(page.getByRole('button', { name: 'Generate prompts (1 credit)' })).toBeEnabled();
  await page.getByRole('textbox', { name: 'Opening', exact: true }).fill('Edited city');
  const previousPolls = polls;
  await page.clock.fastForward(5000);
  await expect.poll(() => polls).toBeGreaterThan(previousPolls);
  await expect(page.getByRole('textbox', { name: 'Opening', exact: true })).toHaveValue('Edited city');
});
