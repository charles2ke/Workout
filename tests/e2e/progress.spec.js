// @ts-check
const { test, expect } = require("@playwright/test");
const fs = require("fs");

const shot = (page, name, options = {}) => page.screenshot({ path: `playwright-screenshots/${name}.png`, fullPage: true, ...options });

// Local calendar day, matching how the app keys its log.
const dateKey = (daysAgo) => {
  const date = new Date();
  date.setDate(date.getDate() - daysAgo);
  return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, "0"), String(date.getDate()).padStart(2, "0")].join("-");
};

const bench = (daysAgo, weight, reps = 8) => [
  dateKey(daysAgo),
  { dayId: "mon", entries: { "bench-press-push-ups": { done: true, sets: 3, reps, weight } } }
];

async function open(page, path, data = {}) {
  await page.goto(path);
  await page.evaluate((entries) => {
    for (const [key, value] of Object.entries(entries)) localStorage.setItem(key, JSON.stringify(value));
  }, data);
  await page.reload();
  await page.waitForLoadState("networkidle");
}

test.describe("Program editing", () => {
  test("swapping and adding a custom exercise persists offline and can be restored", async ({ page, context }) => {
    page.on("dialog", (dialog) => dialog.accept());
    await open(page, "/workout.html");
    await page.evaluate(() => navigator.serviceWorker.ready);
    await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller));
    await page.locator("#tab-mon").click();
    const original = await page.locator("#panel-mon .exercise-card h3").allTextContents();

    await page.getByText("Edit this day’s program").click();
    await page.getByLabel("Replacement for Bench Press / Push-ups").selectOption({ label: "Dumbbell Bench Press (dumbbell)" });
    await page.getByRole("button", { name: "Swap Bench Press / Push-ups" }).click();
    await page.getByText("Custom exercises", { exact: true }).click();
    await page.locator("[data-custom-form] [name=name]").fill("Ring Rows");
    await page.getByRole("button", { name: "Create and add" }).click();

    const titles = page.locator("#panel-mon .exercise-card h3");
    await expect(titles.first()).toHaveText("Dumbbell Bench Press");
    await expect(titles.last()).toHaveText("Ring Rows");
    await shot(page, "29-program-edited");

    await context.setOffline(true);
    try {
      await page.reload();
      await expect(titles.first()).toHaveText("Dumbbell Bench Press");
      await expect(titles.last()).toHaveText("Ring Rows");

      await page.getByText("Edit this day’s program").click();
      await page.getByRole("button", { name: "Restore original program" }).click();
      await expect(titles).toHaveText(original);
      await page.goto("/progress.html");
      await expect(page.locator("h1")).toHaveText("Training Progress");
    } finally {
      await context.setOffline(false);
    }
  });

  test("sets can be logged one by one with type and RPE", async ({ page }) => {
    await open(page, "/workout.html");
    const card = page.locator(".day-section.active .exercise-card").first();
    await card.getByText("Log each set").click();
    await card.getByRole("button", { name: /^Add a set/ }).click();
    await card.getByLabel(/^Type of set 1/).selectOption("warmup");
    await card.getByLabel(/^Reps for set 1/).fill("10");
    await card.getByRole("button", { name: /^Add a set/ }).click();
    await card.getByLabel(/^Type of set 2/).selectOption("working");
    await card.getByLabel(/^kg for set 2/).fill("60");
    await card.getByLabel(/^RPE for set 2/).fill("8.5");
    await card.getByLabel(/^RPE for set 2/).blur();

    await expect(card.locator("[data-log-field=sets]")).toHaveValue("1");
    await expect(card.locator("[data-log-field=weight]")).toHaveValue("60");
    await card.screenshot({ path: "playwright-screenshots/30-set-details.png" });
    await page.reload();
    await expect(card.locator(".log-set")).toHaveCount(2);
    await expect(card.getByLabel(/^RPE for set 2/)).toHaveValue("8.5");
  });

  test("the calculator lists plates per side and a warm-up ramp", async ({ page }) => {
    await open(page, "/workout.html");
    await page.locator("#plate-target").fill("100");
    await expect(page.locator("#plate-result")).toHaveText("100 kg: 25 + 15 per side");
    await expect(page.locator("#warmup-list li")).toHaveCount(4);
    await page.locator(".controls-panel").screenshot({ path: "playwright-screenshots/31-calculator.png" });
  });
});

test.describe("Progress page", () => {
  test("correcting a past session updates the chart, records and last-time line", async ({ page }) => {
    const log = Object.fromEntries([bench(21, 50), bench(14, 55), bench(7, 600)]);
    await open(page, "/progress.html", { workoutLog: log });
    await expect(page.locator("#record-list")).toContainText("Heaviest weight: 600 kg");

    await page.goto("/workout.html");
    await page.getByRole("link", { name: `Edit the session of ${dateKey(7)}` }).click();
    await expect(page.locator("#session-heading")).toHaveText(`Session of ${dateKey(7)}`);
    await page.getByLabel("kg performed for Bench Press / Push-ups").fill("60");
    await page.getByLabel("kg performed for Bench Press / Push-ups").blur();
    await expect(page.locator("#record-list")).toContainText("Heaviest weight: 60 kg");
    await expect(page.locator("#record-list")).toContainText("Estimated 1RM: 76 kg");
    await expect(page.locator("#exercise-chart circle")).toHaveCount(3);
    await shot(page, "32-progress-charts");
    await page.locator("#session-editor").screenshot({ path: "playwright-screenshots/33-session-editor.png" });

    // Going back must not show (or save) the data from before the correction.
    await page.goBack();
    await page.locator("#tab-mon").click();
    await expect(page.locator("#panel-mon .log-last").first()).toContainText("3×8 @ 60 kg");
  });

  test("body measurements are charted", async ({ page }) => {
    await open(page, "/progress.html", { bodyMeasurements: { [dateKey(30)]: { weight: 80, bodyFat: 20 } } });
    await page.locator("#body-weight").fill("78.5");
    await page.locator("#body-fat").fill("19");
    await page.getByRole("button", { name: "Save measurement" }).click();
    await expect(page.locator("#weight-chart circle")).toHaveCount(2);
    await expect(page.locator("#body-list li")).toHaveCount(2);
    await page.locator("[aria-labelledby=body-heading]").screenshot({ path: "playwright-screenshots/34-body-measurements.png" });
  });

  test("the page fits a phone without scrolling sideways", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 740 });
    await open(page, `/progress.html#${dateKey(14)}`, { workoutLog: Object.fromEntries([bench(14, 55), bench(7, 60)]) });
    const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(await overflow()).toBeLessThanOrEqual(0);
    await shot(page, "37-progress-phone");
    await page.goto("/workout.html");
    await page.getByText("Edit this day’s program").click();
    await page.getByText("Custom exercises", { exact: true }).click();
    expect(await overflow()).toBeLessThanOrEqual(0);
    await page.goto("/settings.html");
    expect(await overflow()).toBeLessThanOrEqual(0);
  });
});

test.describe("Units and backup", () => {
  test("a backup restores everything into a fresh browser profile", async ({ page, browser }) => {
    const data = {
      profile: { name: "Asha", age: "35", ethnicity: "Indian", height: "5'6\"", weight: "62" },
      workoutLog: Object.fromEntries([bench(1, 40), bench(0, 42.5)]),
      prefs: { showNotes: false, showDifficulty: true, animate: false },
      units: "lb",
      bodyMeasurements: { [dateKey(3)]: { weight: 62, bodyFat: null } },
      program: {
        days: { mon: [{ id: "custom-ring-rows", rounds: 4, target: "8–12 Reps", restSeconds: 90, group: "" }] },
        customExercises: [{ id: "custom-ring-rows", name: "Ring Rows", muscle: "back", equipment: "other" }]
      }
    };
    await open(page, "/settings.html", { ...data, fitnessAuthTokens: { google: { accessToken: "not-exported" } } });
    const downloadPromise = page.waitForEvent("download");
    await page.getByRole("button", { name: "Export backup (JSON)" }).click();
    const file = await (await downloadPromise).path();
    expect(fs.readFileSync(file, "utf8")).not.toContain("not-exported");

    const fresh = await browser.newContext();
    try {
      const restored = await fresh.newPage();
      restored.on("dialog", (dialog) => dialog.accept());
      await restored.goto("http://localhost:8080/settings.html");
      await restored.locator("#import-backup").setInputFiles(file);
      await expect(restored.locator("#backup-status")).toContainText("Backup restored: 2 logged day(s).");
      await shot(restored, "35-backup-restored");
      const stored = await restored.evaluate((keys) => Object.fromEntries(keys.map((key) => [key, JSON.parse(localStorage.getItem(key))])), Object.keys(data));
      expect(stored).toEqual(data);

      await restored.goto("http://localhost:8080/workout.html");
      await expect(restored.locator("#name-input")).toHaveValue("Asha");
      await expect(restored.locator("#streak-display")).toContainText("2");
      await expect(restored.locator("#panel-mon h3").first()).toHaveText("Ring Rows");
    } finally {
      await fresh.close();
    }
  });

  test("pounds apply to logging, progression and the profile", async ({ page }) => {
    await open(page, "/settings.html", { workoutLog: Object.fromEntries([bench(7, 20)]) });
    await page.locator("#unit-select").selectOption("lb");
    await page.goto("/workout.html");
    await page.locator("#tab-mon").click();
    await expect(page.locator("#weight-input")).toHaveValue("169.8");
    const card = page.locator("#panel-mon .exercise-card").first();
    await expect(card.locator(".log-last")).toContainText("3×8 @ 44.1 lb");
    await card.locator("[data-log-field=weight]").fill("45");
    await card.locator("[data-log-field=weight]").blur();
    await page.reload();
    await page.locator("#tab-mon").click();
    await expect(card.locator("[data-log-field=weight]")).toHaveValue("45");
    await shot(page, "36-pounds");
  });
});
