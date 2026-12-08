import { expect, test } from "@playwright/test";
import { authenticate, mockApi } from "./fixtures";

test.describe("Studio V2 foundation", () => {
  test("renders the internal application shell with empty workspace data", async ({ page }) => {
    await authenticate(page);
    await mockApi(page);

    await page.goto("/studio-v2");

    await expect(page.getByTestId("studio-v2-shell")).toBeVisible();
    await expect(page.getByRole("navigation", { name: "Primary navigation" })).toHaveCount(0);
    await expect(page.getByRole("navigation", { name: "Studio V2 sections" })).toBeVisible();
    await expect(page.getByRole("region", { name: "Studio V2 workspace" })).toBeVisible();
    const inspector = page.getByRole("complementary", { name: "Contextual inspector" });
    await expect(inspector).toBeHidden();
    const inspectorButton = page.getByRole("button", { name: "Open contextual inspector" });
    await inspectorButton.click();
    await expect(inspector).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(inspector).toBeHidden();
    await expect(inspectorButton).toBeFocused();
    await expect(page.getByRole("form", { name: "Universal composer" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Start with the creative outcome" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Create" })).toBeDisabled();
  });

  test("stores composer and workspace interaction state", async ({ page }) => {
    await authenticate(page);
    await mockApi(page);
    await page.goto("/studio-v2");
    const composer = page.getByLabel("What do you want to create?");
    await composer.fill("A calm product film in morning light");
    await expect(composer).toHaveValue("A calm product film in morning light");
    await page.getByRole("button", { name: "Grid" }).click();
    await expect(page.getByRole("button", { name: "Grid" })).toHaveAttribute("aria-pressed", "true");
  });
});
