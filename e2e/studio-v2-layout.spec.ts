import { expect, test } from "@playwright/test";
import { authenticate, mockApi } from "./fixtures";

const image = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='48' height='36'%3E%3Crect width='48' height='36' fill='%237b4ab2'/%3E%3C/svg%3E";
const projects = [{ id: "city", name: "Midnight City Campaign" }, { id: "desert", name: "Desert Campaign" }];
const media = [
  { id: "ref", type: "image", storageObjectId: "ref-file", url: image, prediction: { prompt: "Neon rooftop" } },
  { id: "clip", type: "video", thumbnailUrl: image, prediction: { prompt: "Rooftop pan" } },
];

test("keeps project tools, assets and composer usable through a generation", async ({ page }) => {
  await authenticate(page);
  await mockApi(page, {
    "GET /api/v1/projects": projects,
    "GET /api/v1/assets": media,
    "GET /api/v1/projects/city": { scenes: [{ id: "opening", index: 0, title: "Opening frame", prompt: "Rainy rooftop" }] },
    "GET /api/v1/account/usage": { credits_remaining: 12 },
    "POST /api/v1/generate": (route) => {
      expect(route.request().postDataJSON()).toMatchObject({
        project_id: "city", storyboard_scene_id: "opening", prompt: "Rainy rooftop",
      });
      return route.fulfill({ json: { id: "job", status: "succeeded", output_url: image, credits_charged: 1 } });
    },
  });
  await page.goto("/studio-v2?project_id=city");
  await expect(page.getByRole("heading", { name: projects[0].name })).toBeVisible();
  const tools = page.getByRole("group", { name: "Creative tools" });
  await expect(tools.getByRole("link", { name: "Cast & wardrobe" })).toHaveAttribute("href", "/characters?project_id=city");
  await expect(tools.getByRole("link", { name: "Transform a clip" })).toHaveAttribute("href", "/transform?project_id=city");

  const tile = page.getByRole("button", { name: "Neon rooftop" });
  const boardWidth = (await tile.boundingBox())!.width;
  await page.getByRole("button", { name: "Grid", exact: true }).click();
  expect((await tile.boundingBox())!.width).toBeLessThan(boardWidth);
  await tile.click();
  await page.getByRole("button", { name: "Remove image reference" }).click();
  await expect(tile).toHaveAttribute("aria-pressed", "false");
  await expect(page.getByText("Saving to Midnight City Campaign")).toBeVisible();

  await tools.getByRole("button", { name: "Show storyboard" }).click();
  await page.getByRole("button", { name: "Use shot prompt" }).click();
  await expect(page.getByLabel("What do you want to create?")).toBeFocused();
  await page.getByRole("button", { name: "Create image" }).click();
  await tools.getByRole("button", { name: "Show workspace" }).click();
  await expect(page.getByRole("heading", { name: "Image ready" })).toBeVisible();
  await expect(tile).toBeVisible();

  await page.getByRole("button", { name: "Desert Campaign" }).click();
  await expect(page.getByRole("heading", { name: "Desert Campaign" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Image ready" })).toHaveCount(0);
  await expect(tools.getByRole("link", { name: "Cast & wardrobe" })).toHaveAttribute("href", "/characters?project_id=desert");
});

test("compact mobile keeps project actions and asset layout reachable without horizontal scrolling", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 760 });
  await authenticate(page);
  await mockApi(page, {
    "GET /api/v1/projects": [{ id: "city", name: "A very long title for a project that should truncate cleanly" }],
    "GET /api/v1/assets": media,
    "GET /api/v1/account/usage": { credits_remaining: 12 },
  });
  await page.goto("/studio-v2?project_id=city");
  await expect(page.getByRole("link", { name: "12 credits left" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Transform a clip" })).toBeVisible();
  await page.getByRole("button", { name: "Grid", exact: true }).click();
  await expect(page.locator('[data-layout="grid"]')).toBeVisible();
  const inspector = await page.getByRole("button", { name: "Open contextual inspector" }).boundingBox();
  expect(inspector!.x + inspector!.width).toBeLessThanOrEqual(360);
  const composer = await page.getByRole("button", { name: "Create image" }).boundingBox();
  expect(composer!.x + composer!.width).toBeLessThanOrEqual(360);
  expect(await page.getByRole("region", { name: "Creative workspace" }).evaluate((node) => node.scrollWidth <= node.clientWidth + 1)).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
});
