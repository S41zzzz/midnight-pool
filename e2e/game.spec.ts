import { expect, test } from "@playwright/test";

test("loads the table and the opening prompt", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Midnight Pool" })).toBeVisible();
  await expect(page.getByTestId("status")).toContainText("Break from the head string");
  await expect(page.getByTestId("shoot")).toBeEnabled();
  await expect(page.locator("#table")).toBeVisible();
  await expect(page.locator("#no-webgl")).toBeHidden();
});

test("takes a shot and returns to aiming", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("shoot").click();
  await expect(page.getByTestId("shoot")).toBeDisabled();
  await expect(page.getByTestId("shoot")).toBeEnabled({ timeout: 30_000 });
  await expect(page.getByTestId("status")).not.toHaveText(/Break from the head string/);
});

test("toggles the physics view", async ({ page }) => {
  await page.goto("/");
  const toggle = page.getByTestId("physics-toggle");
  await expect(toggle).toHaveAttribute("aria-pressed", "false");
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("physics-panel")).toBeVisible();
  await expect(page.getByTestId("physics-panel")).toContainText("Cue");
  await expect(page.getByTestId("physics-panel")).not.toContainText("0.00 m/s");
});

test("keeps the table clear of the chrome and the lamp", async ({ page }) => {
  for (const size of [
    { width: 1280, height: 800 },
    { width: 390, height: 844 },
    { width: 844, height: 390 },
  ]) {
    await page.setViewportSize(size);
    await page.goto("/");
    const canvas = page.locator("#table");
    await expect(canvas).toHaveAttribute("data-table-inside", "true");
    await expect(canvas).toHaveAttribute("data-lamp-clear", "true");
  }
});

test("keeps the controls usable on a phone-width screen", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await expect(page.getByTestId("shoot")).toBeVisible();
  await expect(page.getByTestId("power")).toBeVisible();
  await expect(page.getByTestId("spin-pad")).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(1);
});
