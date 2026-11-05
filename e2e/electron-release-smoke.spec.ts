import { createHash } from "node:crypto";
import path from "node:path";
import { _electron as electron, expect, test, type ElectronApplication, type Locator, type Page } from "@playwright/test";

const workspaceRoot = process.cwd();
const appRoot = path.join(workspaceRoot, "app");

type RunningApp = {
  app: ElectronApplication;
  page: Page;
};

async function launchApp(): Promise<RunningApp> {
  const { ELECTRON_RUN_AS_NODE: _electronRunAsNode, VITE_DEV_SERVER_URL: _viteDevServerUrl, ...env } = process.env;
  const app = await electron.launch({
    args: ["."],
    cwd: appRoot,
    env: { ...env, ELECTRON_DEBUG: "0" }
  });
  const page = await app.firstWindow();
  await page.waitForLoadState("domcontentloaded");
  await expect(page).toHaveTitle(/Visual Data Structures Editor/);
  return { app, page };
}

async function openSandbox(page: Page): Promise<void> {
  await page.evaluate(() => {
    localStorage.clear();
    location.hash = "#/play/sandbox-mixed-structures";
  });
  await expect(page.getByText("Mixed Playground", { exact: false })).toBeVisible();
  await page.locator(".driver-popover-close-btn").click().catch(() => undefined);
  await expect(page.locator(".editor-program-body")).toBeVisible();

  const palette = page.locator(".scratch-palette-left");
  if (await palette.evaluate((element) => element.classList.contains("collapsed"))) {
    await page.locator(".scratch-palette-left .palette-panel-toggle").click();
  }
}

async function ensureExpressionPalette(page: Page): Promise<void> {
  const arithmetic = page.locator(".accent-expression-arithmetic").first();
  if (await arithmetic.isVisible()) return;

  const group = page.locator('[data-tutorial-anchor="editor-palette-group-expressions"]');
  if (await group.getAttribute("aria-expanded") === "false") await group.click();
  await expect(arithmetic).toBeVisible();
}

async function dragFromPaletteToProgram(page: Page, source: Locator, rowIndex: number): Promise<void> {
  const sourceBox = await source.boundingBox();
  const laneBox = await page.locator(".editor-program-body").boundingBox();
  if (!sourceBox || !laneBox) throw new Error("Palette source or program lane is not visible.");

  const start = { x: sourceBox.x + sourceBox.width / 2, y: sourceBox.y + sourceBox.height / 2 };
  const end = { x: laneBox.x + 36, y: laneBox.y + rowIndex * 48 + 24 };
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(end.x, end.y, { steps: 20 });
  await page.mouse.up();
}

async function insertArithmetic(page: Page, rowIndex: number): Promise<void> {
  await ensureExpressionPalette(page);
  await dragFromPaletteToProgram(page, page.locator(".accent-expression-arithmetic").first(), rowIndex);
  await expect(page.locator(".editor-line-number[data-block-id]")).toHaveCount(rowIndex + 1);
}

async function insertStructureA(page: Page): Promise<void> {
  const source = page.locator('[data-tutorial-anchor="editor-palette-side-structure-A"]');
  await expect(source).toBeVisible();
  await dragFromPaletteToProgram(page, source, 0);
  await expect(page.locator(".editor-line-number[data-block-id]")).toHaveCount(1);
}

async function choosePopFromWheel(page: Page): Promise<void> {
  const handle = page.locator(".editor-program-row .editor-block-instance-handle").first();
  await expect(handle).toBeVisible();
  await handle.click();

  const overlay = page.locator(".op-palette-overlay");
  await expect(overlay).toBeVisible();
  const pop = overlay.locator(".op-palette-item").filter({ hasText: /POP/i }).first();
  await expect(pop).toBeVisible();
  await pop.click();
  await expect(overlay).toBeHidden();
  await expect(page.locator(".editor-program-row").first()).toContainText(/POP/i);
}

test("moves an existing top-level block", async () => {
  const { app, page } = await launchApp();
  try {
    await openSandbox(page);
    await insertArithmetic(page, 0);
    await insertArithmetic(page, 1);

    const lineNumbers = page.locator(".editor-line-number[data-block-id]");
    const initialIds = await lineNumbers.evaluateAll((lines) => lines.map((line) => (line as HTMLElement).dataset.blockId));
    const sourceBox = await page.locator(".editor-program-row .editor-block-instance").first().boundingBox();
    const laneBox = await page.locator(".editor-program-body").boundingBox();
    if (!sourceBox || !laneBox) throw new Error("Program blocks are not visible.");

    await page.mouse.move(sourceBox.x + 8, sourceBox.y + 10);
    await page.mouse.down();
    await page.mouse.move(laneBox.x + 36, laneBox.y + 2 * 48 + 24, { steps: 24 });
    await page.mouse.up();

    await expect.poll(async () => lineNumbers.evaluateAll((lines) => lines.map((line) => (line as HTMLElement).dataset.blockId)))
      .toEqual([initialIds[1], initialIds[0]]);
  } finally {
    await app.close();
  }
});

test("inserts and edits a literal inside an expression slot", async () => {
  const { app, page } = await launchApp();
  try {
    await openSandbox(page);
    await insertArithmetic(page, 0);

    const source = page.locator('[data-tutorial-anchor="editor-palette-base-literal"]');
    const initialSlot = page.locator(".editor-block-instance-cavity:not(.filled)").first();
    await expect(source).toBeVisible();
    await expect(initialSlot).toBeVisible();
    const ownerBlockId = await initialSlot.getAttribute("data-owner-block-id");
    const slotId = await initialSlot.getAttribute("data-slot-id");
    if (!ownerBlockId || !slotId) throw new Error("Expression slot identity is missing.");
    const slot = page.locator(
      `.editor-block-instance-cavity[data-owner-block-id="${ownerBlockId}"][data-slot-id="${slotId}"]`
    );
    const sourceBox = await source.boundingBox();
    const laneBox = await page.locator(".editor-program-body").boundingBox();
    if (!sourceBox || !laneBox) throw new Error("Literal source or program lane is not visible.");

    const start = { x: sourceBox.x + sourceBox.width / 2, y: sourceBox.y + sourceBox.height / 2 };
    const pointer = { x: laneBox.x + 36, y: laneBox.y + 24 };
    await page.mouse.move(start.x, start.y);
    await page.mouse.down();
    await page.mouse.move(pointer.x, pointer.y, { steps: 16 });

    // Entering the program briefly renders a row preview, which shifts the live
    // slot. Re-center the rendered ghost over the current slot until the editor
    // confirms the slot target instead of relying on stale pre-drag coordinates.
    for (let attempt = 0; attempt < 4; attempt += 1) {
      if (await slot.evaluate((element) => element.classList.contains("active")).catch(() => false)) break;
      await slot.waitFor({ state: "visible" });
      const liveSlotBox = await slot.boundingBox();
      if (!liveSlotBox) throw new Error("Expression slot disappeared during the drag.");
      // The collision rectangle intentionally keeps the palette card dimensions;
      // its visual ghost can be narrower, so mirror the controller's 20/14 offsets.
      pointer.x = liveSlotBox.x + liveSlotBox.width / 2 - sourceBox.width / 2 + 20;
      pointer.y = liveSlotBox.y + liveSlotBox.height / 2 - sourceBox.height / 2 + 14;
      await page.mouse.move(pointer.x, pointer.y);
      if (await slot.evaluate((element) => element.classList.contains("active"))) break;
    }

    await expect(slot).toHaveClass(/active/);
    await page.mouse.up();

    const filledSlot = page.locator(".editor-block-instance-cavity.filled");
    await expect(filledSlot).toHaveCount(1);
    await expect(filledSlot).toContainText("item");
    await filledSlot.locator(".editor-block-instance").click();

    const dialog = page.locator(".app-dialog");
    await expect(dialog).toBeVisible();
    await dialog.locator(".app-text-dialog-input").fill("7");
    await dialog.locator(".app-dialog-button:not(.secondary)").click();
    await expect(dialog).toBeHidden();
    await expect(filledSlot).toContainText("7");
  } finally {
    await app.close();
  }
});

test("opens the contextual wheel and selects a valid operation", async () => {
  const { app, page } = await launchApp();
  try {
    await openSandbox(page);
    await insertStructureA(page);
    await choosePopFromWheel(page);
  } finally {
    await app.close();
  }
});

test("animates the board while executing a valid operation", async () => {
  const { app, page } = await launchApp();
  try {
    await openSandbox(page);
    await insertStructureA(page);
    await choosePopFromWheel(page);

    const canvas = page.locator("canvas").first();
    await expect(canvas).toBeVisible();
    const hashes = new Set<string>();
    hashes.add(createHash("sha256").update(await canvas.screenshot()).digest("hex"));

    await page.locator('[aria-label="Step"]').click();
    for (const delay of [20, 40, 60, 80, 120, 180, 260]) {
      await page.waitForTimeout(delay);
      hashes.add(createHash("sha256").update(await canvas.screenshot()).digest("hex"));
    }

    expect(hashes.size, "The board should render intermediate animation frames.").toBeGreaterThanOrEqual(3);
    await expect(page.locator('[data-tutorial-anchor="play-output-status"]')).not.toBeEmpty();
  } finally {
    await app.close();
  }
});
