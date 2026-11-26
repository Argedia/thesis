import { expect, test, type Page } from "@playwright/test";
import { centerOf, createFinger } from "./support/touch";

const LEVEL_ROUTE = "/#/play/campaign-w2-l1-stack-top-transfer";

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("visual-data-structures-language", "en");
    const seen = ["app-home-basics", "campaign-level-basics", "campaign-world-basics", "community-basics", "editor-basics", "editor-drafts-basics", "settings-basics"];
    localStorage.setItem(
      "visual-data-structures-tutorial-progress",
      JSON.stringify({ completedTutorialsById: Object.fromEntries(seen.map((id) => [id, true])) })
    );
  });
});

const openLevel = async (page: Page) => {
  await page.goto(LEVEL_ROUTE);
  await page.waitForLoadState("networkidle");
  await expect(paletteBlock(page)).toBeAttached();
};

const paletteBlock = (page: Page, index = 0) =>
  page.locator(".scratch-palette-right .palette-list .editor-block").nth(index);
const programBlocks = (page: Page) => page.locator(".editor-program-row .editor-block-instance");

test("phones show one work pane at a time and running reveals the board", async ({ page }) => {
  await openLevel(page);
  const switcher = page.getByRole("tablist", { name: "Work area" });
  await expect(switcher).toBeVisible();
  await expect(page.locator(".terminal-device")).toBeVisible();
  await expect(page.locator(".board-device")).toBeHidden();

  await switcher.getByRole("tab", { name: "Board" }).click();
  await expect(page.locator(".board-device")).toBeVisible();
  await expect(page.locator(".terminal-device")).toBeHidden();

  await switcher.getByRole("tab", { name: "Code" }).click();
  await page.getByRole("button", { name: "Play" }).click();
  await expect(switcher.getByRole("tab", { name: "Board" })).toHaveAttribute("aria-selected", "true");
});

test("touch: tap adds a block, hold drags it, swipe only scrolls", async ({ page }) => {
  await openLevel(page);
  const finger = await createFinger(page);

  const tapAt = await centerOf(paletteBlock(page));
  await page.touchscreen.tap(tapAt.x, tapAt.y);
  await expect(programBlocks(page)).toHaveCount(1);

  const program = await page.locator(".editor-program-body").boundingBox();
  if (!program) throw new Error("Program area has no box");
  await finger.holdAndDrag(await centerOf(paletteBlock(page, 1)), {
    x: program.x + program.width / 2,
    y: program.y + program.height - 16
  });
  await expect(programBlocks(page)).toHaveCount(2);
  await expect(page.locator(".drag-ghost")).toHaveCount(0);

  const swipeFrom = await centerOf(paletteBlock(page));
  await finger.swipe(swipeFrom, { x: swipeFrom.x, y: swipeFrom.y - 60 });
  await expect(programBlocks(page)).toHaveCount(2);
  await expect(page.locator(".drag-ghost")).toHaveCount(0);
});

test("touch: holding a block and lifting opens its menu", async ({ page }) => {
  await openLevel(page);
  const finger = await createFinger(page);
  const tapAt = await centerOf(paletteBlock(page));
  await page.touchscreen.tap(tapAt.x, tapAt.y);
  await expect(programBlocks(page)).toHaveCount(1);

  // Press the block body near its grip; the centre holds the operation-menu button.
  const block = await programBlocks(page).first().boundingBox();
  if (!block) throw new Error("Block has no box");
  await finger.longPress({ x: block.x + 16, y: block.y + block.height / 2 });
  await expect(page.locator(".editor-context-menu")).toBeVisible();
  await expect(programBlocks(page)).toHaveCount(1);
});

for (const route of ["/#/", "/#/campaign", "/#/play", "/#/settings", "/#/editor", LEVEL_ROUTE]) {
  test(`no horizontal overflow on ${route}`, async ({ page }) => {
    await page.goto(route);
    await page.waitForLoadState("networkidle");
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  });
}
