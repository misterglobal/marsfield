import { expect, test } from "@playwright/test";
import { authenticate, mockApi } from "./fixtures";

test("Studio shows the account balance and opens the project, asset library and account", async ({ page }) => {
  await authenticate(page);
  await mockApi(page, {
    "GET /api/v1/projects": [{ id: "project-1", name: "Film", _count: { scenes: 0, assets: 0, predictions: 0 } }],
    "GET /api/v1/projects/project-1": { id: "project-1", name: "Film", scenes: [], _count: { scenes: 0, assets: 0, predictions: 0 } },
    "GET /api/v1/account/usage": {
      credits_remaining: 12, credits_limit: 15, credits_used: 3, credits_unlimited: false,
      plan: "free", storage_usage_bytes: 0, storage_limit_bytes: "1000000", recent_usage: [],
    },
  });

  await page.goto("/studio-v2?project_id=project-1");
  const nav = page.getByRole("navigation", { name: "Studio V2 sections" });
  await expect(page.getByRole("link", { name: "12 credits left" })).toHaveAttribute("href", "/studio-v2?view=account");
  await expect(nav.getByRole("button", { name: "Account", exact: true })).toBeVisible();
  await nav.getByRole("button", { name: "Projects", exact: true }).click();
  await expect(page).toHaveURL(/view=overview/);
  await expect(page.getByRole("heading", { name: "Project Workspace" })).toBeVisible();

  await nav.getByRole("button", { name: "Assets", exact: true }).click();
  await expect(page).toHaveURL(/view=assets/);

  await page.getByRole("link", { name: "12 credits left" }).click();
  await expect(page).toHaveURL(/view=account/);
  await expect(page.getByText("Credits Remaining")).toBeVisible();
});

test("Studio distinguishes unlimited, zero credits and unavailable usage", async ({ page }) => {
  let balance: "unlimited" | "empty" | "unavailable" = "unlimited";
  await authenticate(page);
  await mockApi(page, {
    "GET /api/v1/account/usage": (route) => {
      if (balance === "unavailable") return route.fulfill({ status: 503, json: { error: "Unavailable" } });
      return route.fulfill({ json: { credits_unlimited: balance === "unlimited", credits_remaining: 0 } });
    },
  });
  await page.goto("/studio-v2");
  await expect(page.getByRole("link", { name: "Unlimited credits" })).toBeVisible();

  balance = "empty";
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect(page.getByRole("link", { name: "0 credits left" })).toBeVisible();

  balance = "unavailable";
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect(page.getByRole("link", { name: "Credits unavailable" })).toBeVisible();
  await expect(page.getByRole("link", { name: "0 credits left" })).toHaveCount(0);
});
