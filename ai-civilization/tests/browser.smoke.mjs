import assert from "node:assert/strict";
import { mkdir, readFile } from "node:fs/promises";
import { chromium as playwright } from "playwright";
import chromium from "@sparticuz/chromium";
import { inflate } from "../node_modules/@sparticuz/chromium/build/lambdafs.js";

// The bundled browser is test-only. No browser binary is shipped with the game.
const libraryPath = await inflate(
  new URL(
    "../node_modules/@sparticuz/chromium/bin/al2023.tar.br",
    import.meta.url,
  ).pathname,
);
const browser = await playwright.launch({
  executablePath: process.env.CHROME_PATH || (await chromium.executablePath()),
  args: [...chromium.args, "--enable-unsafe-swiftshader"],
  env: {
    ...process.env,
    LD_LIBRARY_PATH: `${libraryPath}/lib:${process.env.LD_LIBRARY_PATH ?? ""}`,
  },
  headless: true,
});
const url = process.env.TEST_URL || "http://localhost:5173";
const errors = [];
const context = await browser.newContext({
  viewport: { width: 1440, height: 960 },
  acceptDownloads: true,
});
const page = await context.newPage();
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (m) => {
  if (m.type() === "error") errors.push(m.text());
});
await mkdir("test-results", { recursive: true });
async function exportWorld() {
  const download = page.waitForEvent("download");
  await page.locator('[data-action="export"]').click();
  const file = await download;
  return JSON.parse(await readFile(await file.path(), "utf8"));
}
try {
  await page.goto(url);
  await page.waitForSelector("#loading", { state: "detached", timeout: 45000 });
  await page.locator('[data-action="pause"]').click();
  await page.waitForFunction(
    () =>
      document.querySelector(".play-toggle")?.getAttribute("aria-label") ===
      "Reprendre la simulation",
  );
  await page.screenshot({ path: "test-results/desktop.png" });
  assert.match(await page.locator("#metrics").innerText(), /100/);
  assert.equal(await page.locator(".clan-card").count(), 4);
  await page.locator('[data-action="inventory"]').click();
  await page.locator('[data-tab="people"]').click();
  assert.equal(await page.locator(".person-row").count(), 25);
  await page.locator('[data-person="p-0-1"]').click();
  assert.match(await page.locator("#person-panel").innerText(), /Astra/);
  await page.locator('[data-action="close-person"]').click();
  await page.locator('[data-action="god"]').first().click();
  await page
    .locator('#resource-form select[name="resource"]')
    .selectOption("wood");
  await page.locator('#resource-form input[name="quantity"]').fill("50");
  await page.locator("#resource-form button").click();
  await page.waitForFunction(() =>
    document
      .querySelector("#chronicle")
      ?.textContent?.includes("Don de 50 wood"),
  );
  await page.locator('[data-weather="snow"]').click();
  await page.waitForFunction(
    () => document.querySelector("#weather-label")?.textContent === "Neige",
  );
  await page.locator("#time-form input").fill("18");
  await page.locator("#time-form button").click();
  await page.waitForFunction(
    () => document.querySelector("#world-hour")?.textContent === "18:00",
  );
  await page.locator('#god-panel [data-action="god"]').click();
  await page.locator('[data-action="files"]').click();
  const first = await exportWorld();
  assert.equal(
    first.inventories.find((i) => i.id === "depot-0").stock.wood,
    68,
  );
  assert.equal(first.weather, "snow");
  assert.equal(first.hour, 18);
  await page.locator('.modal [data-action="save"]').click();
  await page.waitForFunction(
    () =>
      document.querySelector("#toast")?.textContent ===
      "Monde sauvegardé sur cet appareil.",
  );
  await page.reload();
  await page.waitForSelector("#loading", { state: "detached" });
  assert.equal(
    await page.locator(".play-toggle").getAttribute("aria-label"),
    "Reprendre la simulation",
  );
  await page.locator('[data-action="files"]').click();
  const restored = await exportWorld();
  assert.deepEqual(restored, first);
  // Import a previously exported world, then verify a corrupt file cannot replace it.
  await page.locator("#import-file").setInputFiles({
    name: "valid-world.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(first)),
  });
  await page.waitForSelector(".modal", { state: "detached" });
  await page.locator('[data-action="files"]').click();
  await page.locator("#import-file").setInputFiles({
    name: "invalid-world.json",
    mimeType: "application/json",
    buffer: Buffer.from('{"version":99}'),
  });
  await page.waitForFunction(() =>
    document.querySelector("#toast")?.textContent?.includes("Action refusée"),
  );
  const afterRejected = await exportWorld();
  assert.deepEqual(afterRejected, first);
  await page.locator('[data-action="close-modal"]').click();
  await page.locator('[data-speed="10"]').click();
  await page.waitForTimeout(3500);
  await page.locator('[data-action="pause"]').click();
  await page.waitForFunction(
    () =>
      document.querySelector(".play-toggle")?.getAttribute("aria-label") ===
      "Reprendre la simulation",
  );
  await page.locator('[data-action="files"]').click();
  const later = await exportWorld();
  assert.ok(later.time > first.time);
  assert.ok(later.transactions.some((t) => t.kind === "harvest"));
  await page.locator('[data-action="close-modal"]').click();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: "test-results/mobile.png" });
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollWidth > innerWidth,
    ),
    false,
  );
  await page.locator('[data-action="clans"]').click();
  await page.locator('[data-clan="2"]').click();
  await page.locator('[data-action="god"]').first().click();
  assert.equal(await page.locator("#god-panel").isVisible(), true);
  await page.screenshot({ path: "test-results/mobile-god.png" });
  await page.locator('#god-panel [data-action="god"]').click();
  assert.deepEqual(errors, []);
  console.log(
    "PASS · WebGL, 100 habitants, fiches, pouvoirs, export/import, rejet de corruption, IndexedDB après rechargement, simulation accélérée et interface 390px. Aucune erreur console/page détectée.",
  );
} finally {
  await browser.close();
}
