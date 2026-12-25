import { expect, test, type Page } from "@playwright/test";

const sizes = [
  { name: "desktop", width: 1280, height: 800 },
  { name: "portrait", width: 390, height: 844 },
  { name: "landscape", width: 844, height: 390 },
] as const;

async function openGame(page: Page, width: number, height: number) {
  await page.setViewportSize({ width, height });
  await page.goto("/?seed=11&e2e=1");
  await expect(page.getByRole("heading", { name: "Midnight Pool" })).toBeVisible();
  await page.getByTestId("play").click();
  await expect(page.getByTestId("start-screen")).toBeHidden();
  await expect(page.locator("#table")).toBeVisible();
}

async function openMenu(page: Page) {
  await page.getByTestId("menu-toggle").click();
  await expect(page.getByTestId("menu-panel")).toBeVisible();
}

test("loads the table and the opening prompt", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Midnight Pool" })).toBeVisible();
  await page.getByTestId("play").click();
  await expect(page.getByTestId("status")).toContainText("Break from the head string");
  await expect(page.getByTestId("shoot")).toBeEnabled();
  await openMenu(page);
  await expect(page.getByTestId("mode-select")).toHaveValue("computer");
  await expect(page.getByTestId("level-select")).toHaveValue("medium");
  await expect(page.locator("#no-webgl")).toBeHidden();
});

test("toggles the physics view", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("play").click();
  await openMenu(page);
  const toggle = page.getByTestId("physics-toggle");
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("physics-panel")).toBeVisible();
  await expect(page.getByTestId("physics-panel")).toContainText("Cue");
  await expect(page.getByTestId("physics-panel")).not.toContainText("-0");
});

for (const size of sizes) {
  test(`plays a human shot and a computer turn on ${size.name}`, async ({ page }) => {
    test.setTimeout(90_000);
    await openGame(page, size.width, size.height);
    await expect(page.getByTestId("scoreboard")).toBeVisible();
    await expect(page.getByTestId("turn-label")).toContainText("You to break");

    await page.getByTestId("shoot").click();
    await expect(page.getByTestId("shoot")).toBeDisabled();
    await expect(page.getByTestId("status")).toContainText("Balls are moving");

    await expect
      .poll(async () => {
        const turn = await page.getByTestId("turn-label").innerText();
        const shoot = page.getByTestId("shoot");
        if (turn.includes("Computer") || turn.includes("Rack over")) return "handed";
        if (await shoot.isEnabled()) {
          await page.getByTestId("power").fill("24");
          await shoot.click();
        }
        return "waiting";
      }, { timeout: 70_000 })
      .toBe("handed");

    await expect(page.getByTestId("status")).toContainText(/Computer/, { timeout: 15_000 });
    await expect(page.getByTestId("shoot")).toBeDisabled();
    await expect
      .poll(async () => page.getByTestId("status").innerText(), { timeout: 40_000 })
      .toMatch(/thinking|lining up|practice stroke|placed the cue ball|looking at the table/);
    await expect
      .poll(async () => {
        const turn = await page.getByTestId("turn-label").innerText();
        const status = await page.getByTestId("status").innerText();
        if (turn.includes("You to shoot") || turn.includes("Rack over")) return "done";
        if (status.includes("ball in hand") || status.includes("Cue ball placed")) return "done";
        return `${turn} | ${status}`;
      }, { timeout: 50_000 })
      .toBe("done");
    await expect(page.getByTestId("scoreboard")).toContainText("You");
    await expect(page.getByTestId("scoreboard")).toContainText("Computer");
  });

  test(`keeps the scoreboard off the table on ${size.name}`, async ({ page }) => {
    await openGame(page, size.width, size.height);
    await expect(page.getByTestId("camera-toggle")).toHaveText("Top view");
    await page.getByTestId("camera-toggle").click();
    await expect(page.locator("#table")).toHaveAttribute("data-camera", "top");
    await expect(page.locator("#table")).toHaveAttribute("data-table-inside", "true");
    await expect(page.locator("#table")).toHaveAttribute("data-lamp-clear", "true");
    const scoreBottom = await page.evaluate(() => {
      const boxes = [...document.querySelectorAll("#scoreboard, .score-side, #turn-label")]
        .map((node) => node.getBoundingClientRect())
        .filter((box) => box.height > 0 && box.width > 0);
      return Math.max(0, ...boxes.map((box) => box.bottom));
    });
    expect(scoreBottom).toBeGreaterThan(8);
    expect(scoreBottom).toBeLessThan(size.height * 0.55);
  });
}

test("switches to solo practice and starts a rematch from the result screen", async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/?e2e=1&seed=3");
  await page.getByTestId("play").click();
  await openMenu(page);
  await page.getByTestId("level-select").selectOption("hard");
  await expect(page.getByTestId("level-select")).toHaveValue("hard");
  await page.getByTestId("mode-select").selectOption("solo");
  await expect(page.getByTestId("level-select")).toBeHidden();
  await page.getByRole("button", { name: "Close menu" }).click();
  await expect(page.getByTestId("status")).toContainText("Break from the head string");
  await page.getByTestId("shoot").click();
  await expect(page.getByTestId("shoot")).toBeEnabled({ timeout: 40_000 });

  await page.goto("/?e2e=1&seed=3");
  await page.getByTestId("play").click();
  await page.evaluate(() => {
    const api = (window as unknown as { __midnightPool: { forceResult(winner: 0 | 1): void } }).__midnightPool;
    api.forceResult(0);
  });
  await expect(page.getByTestId("result-panel")).toBeVisible();
  await expect(page.getByTestId("result-text")).toContainText("won");
  await page.getByTestId("rematch").click();
  await expect(page.getByTestId("result-panel")).toBeHidden();
  await expect(page.getByTestId("rack-score")).toContainText("You 1");
  await expect(page.getByTestId("turn-label")).toContainText("Computer to break");
});

for (const size of sizes) {
  test(`starts a rematch from the result screen on ${size.name}`, async ({ page }) => {
    await openGame(page, size.width, size.height);
    await page.evaluate(() => {
      const api = (window as unknown as { __midnightPool: { forceResult(winner: 0 | 1): void } }).__midnightPool;
      api.forceResult(0);
    });
    await expect(page.getByTestId("result-panel")).toBeVisible();
    await expect(page.getByTestId("rematch")).toBeVisible();
    await page.getByTestId("rematch").click();
    await expect(page.getByTestId("result-panel")).toBeHidden();
    await expect(page.getByTestId("rack-score")).toContainText("You 1");
    await expect(page.getByTestId("turn-label")).toContainText("Computer to break");
  });
}

for (const size of sizes) {
  test(`switches views and shoots in each on ${size.name}`, async ({ page }) => {
    test.setTimeout(90_000);
    await openGame(page, size.width, size.height);
    await openMenu(page);
    await page.getByTestId("mode-select").selectOption("solo");
    await page.getByRole("button", { name: "Close menu" }).click();
    await expect(page.locator("#table")).toHaveAttribute("data-camera", "behind");
    await expect(page.getByTestId("camera-toggle")).toBeVisible();
    await expect(page.getByTestId("camera-toggle")).toHaveText("Top view");

    await page.getByTestId("shoot").click();
    await expect(page.getByTestId("status")).toContainText("Balls are moving");
    await page.getByTestId("camera-toggle").click();
    await expect(page.locator("#table")).toHaveAttribute("data-camera", "top");
    await expect(page.getByTestId("camera-toggle")).toHaveText("Behind ball");
    await expect(page.locator("#table")).toHaveAttribute("data-table-inside", "true");
    await expect(page.locator("#table")).toHaveAttribute("data-lamp-clear", "true");

    await expect(page.getByTestId("shoot")).toBeEnabled({ timeout: 40_000 });
    await page.getByTestId("shoot").click();
    await expect(page.getByTestId("status")).toContainText("Balls are moving");
    await expect(page.locator("#table")).toHaveAttribute("data-camera", "top");

    await expect(page.getByTestId("shoot")).toBeEnabled({ timeout: 40_000 });
    await page.getByTestId("camera-toggle").click();
    await expect(page.locator("#table")).toHaveAttribute("data-camera", "behind");
    await expect(page.getByTestId("camera-toggle")).toHaveText("Top view");
    await page.getByTestId("shoot").click();
    await expect(page.getByTestId("status")).toContainText("Balls are moving");
    await expect(page.locator("#table")).toHaveAttribute("data-camera", "behind");
  });
}

for (const size of sizes) {
  test(`computer shoots within six seconds on ${size.name}`, async ({ page }) => {
    test.setTimeout(45_000);
    await openGame(page, size.width, size.height);
    await page.getByTestId("shoot").click();
    await expect
      .poll(async () => {
        const turn = await page.getByTestId("turn-label").innerText();
        const status = await page.getByTestId("status").innerText();
        if (/Balls are moving/.test(status)) return "moving";
        if (turn.includes("Computer") || turn.includes("Rack over")) return "ready";
        if (await page.getByTestId("shoot").isEnabled()) {
          await page.getByTestId("shoot").click();
          return "moving";
        }
        return status;
      }, { timeout: 25_000 })
      .toBe("ready");

    if ((await page.getByTestId("turn-label").innerText()).includes("Rack over")) return;

    const started = Date.now();
    await expect(page.getByTestId("status")).toContainText(/thinking|lining up|Balls are moving|placed/i);
    await expect
      .poll(async () => page.getByTestId("status").innerText(), { timeout: 7_000 })
      .toMatch(/lining up|practice stroke|Balls are moving/);
    await expect
      .poll(async () => page.getByTestId("status").innerText(), { timeout: 7_000 })
      .toMatch(/Balls are moving/);
    expect(Date.now() - started).toBeLessThan(6500);
  });
}

test("keeps the controls usable on a phone-width screen", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.getByTestId("play").click();
  await expect(page.getByTestId("shoot")).toBeVisible();
  await expect(page.getByTestId("power")).toBeVisible();
  await page.getByTestId("spin-toggle").click();
  await expect(page.getByTestId("spin-pad")).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(1);
});
