import { expect, test, type Locator, type Page } from "@playwright/test";
import { centerOf, createFinger } from "./support/touch";

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("visual-data-structures-language", "en");
    localStorage.setItem(
      "visual-data-structures-tutorial-progress",
      JSON.stringify({ completedTutorialsById: { "app-home-basics": true, "campaign-level-basics": true } })
    );
  });
});

const tutorialCard = (page: Page) => page.locator(".inline-tutorial-card");

const expectStep = async (page: Page, title: string) => {
  await expect(tutorialCard(page)).toContainText(title);
};

/** Guided steps block every click outside their target, so the card must never cover it. */
const expectCardClearOf = async (page: Page, target: Locator) => {
  await target.scrollIntoViewIfNeeded();
  const [card, element] = await Promise.all([tutorialCard(page).boundingBox(), target.boundingBox()]);
  if (!card || !element) throw new Error("Missing box");
  const overlaps =
    card.x < element.x + element.width &&
    card.x + card.width > element.x &&
    card.y < element.y + element.height &&
    card.y + card.height > element.y;
  expect(overlaps).toBe(false);
};

const tap = async (page: Page, target: Locator) => {
  const box = await target.boundingBox();
  if (!box) throw new Error("Missing box");
  await page.touchscreen.tap(box.x + Math.min(20, box.width / 2), box.y + box.height / 2);
};

test("the W1-L3 guided tutorial can be completed on a phone", async ({ page }) => {
  await page.goto("/#/play/campaign-w1-l3-read-before-run");
  const finger = await createFinger(page);

  await expectStep(page, "Read the level description");
  await page.touchscreen.tap(195, 420);

  await expectStep(page, "Place queue A");
  const queueBlock = page.locator('[data-tutorial-anchor="editor-palette-side-structure-A"]');
  await expectCardClearOf(page, queueBlock);
  await tap(page, queueBlock);

  await expectStep(page, "Choose the queue action");
  await tap(page, page.locator(".editor-program-row .editor-block-instance-handle").first());
  const enqueue = page.locator(".op-palette-overlay").getByText(/enqueue/i).first();
  const menuBox = await enqueue.boundingBox();
  expect((menuBox?.x ?? 0) + (menuBox?.width ?? 0)).toBeLessThanOrEqual(page.viewportSize()!.width);
  await tap(page, enqueue);

  await expectStep(page, "Try running it once");
  await tap(page, page.locator('[data-tutorial-anchor="play-run-button"]'));

  await expectStep(page, "Read the output");
  await page.touchscreen.tap(195, 300);

  await expectStep(page, "This is the left block palette");
  const expressions = page.locator('[data-tutorial-anchor="editor-palette-group-expressions"]');
  await expectCardClearOf(page, expressions);
  await tap(page, expressions);

  await expectStep(page, "Insert the literal");
  const literal = page.locator('[data-tutorial-anchor="editor-palette-base-literal"]');
  const slot = page.locator(".editor-block-instance-cavity:not(.filled)").first();
  await expectCardClearOf(page, literal);
  await expectCardClearOf(page, slot);
  const from = await centerOf(literal);
  const to = await centerOf(slot);
  const literalBox = await literal.boundingBox();
  // Touch drags carry the block above the fingertip, so the finger aims below the slot.
  await finger.holdAndDrag({ x: from.x - 40, y: from.y }, { x: to.x, y: to.y + (literalBox?.height ?? 0) / 2 + 24 });
  await expect(page.locator(".editor-block-instance-cavity.filled")).toHaveCount(1);

  await expectStep(page, "Run the completed solution");
  await tap(page, page.locator('[data-tutorial-anchor="play-run-button"]'));
  await expect(tutorialCard(page)).toBeHidden({ timeout: 15_000 });
});
