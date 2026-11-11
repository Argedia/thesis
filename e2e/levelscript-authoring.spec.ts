import { _electron as electron, expect, test, type ElectronApplication } from "@playwright/test";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

test("imports LevelScript and edits its rules in the desktop app", async () => {
  const userData = await mkdtemp(path.join(os.tmpdir(), "levelscript-electron-"));
  const { ELECTRON_RUN_AS_NODE: _node, VITE_DEV_SERVER_URL: _vite, ...env } = process.env;
  let app: ElectronApplication | undefined;
  try {
    app = await electron.launch({
      args: ["."], cwd: path.join(process.cwd(), "app"),
      env: { ...env, THESIS_E2E_HIDDEN: "1", THESIS_E2E_USER_DATA: userData }
    });
    const page = await app.firstWindow();
    await page.waitForLoadState("domcontentloaded");
    await page.evaluate(() => {
      localStorage.setItem("visual-data-structures-language", "en");
      localStorage.setItem("visual-data-structures-tutorial-progress", JSON.stringify({ completedTutorialsById: { "community-basics": true, "editor-basics": true } }));
      location.hash = "#/play";
    });
    const level = {
      id: "desktop-levelscript", title: "Desktop LevelScript",
      initialState: [{ id: "A", kind: "stack", values: [1] }],
      goalState: [{ id: "A", kind: "stack", values: [1] }],
      constraints: { allowedOperations: ["PUSH"], maxSteps: 5 }
    };
    await page.getByText("Paste level text", { exact: true }).click();
    const panel = page.locator("details.catalog-text-import");
    await panel.getByRole("textbox").fill(`level ${JSON.stringify(level)}\nvalidator Check { rules { sizeBound(A, max: 2); } onComplete { pass; } }`);
    await panel.getByRole("button", { name: "Import Level" }).click();
    await page.getByRole("button", { name: "Edit as draft" }).click();
    await page.getByRole("button", { name: "Configure board" }).click();
    await page.getByText("Programmable validation", { exact: true }).click();
    const source = page.getByLabel("LevelScript (author only)");
    await expect(source).toHaveValue(/sizeBound\(A, max: 2\)/);
    await source.fill("validator Check { rules { sizeBound(A, max: 4); } onComplete { pass; } }");
    await expect(page.locator(".board-size-rule-value")).toContainText("≤4");
    await page.getByRole("button", { name: "Configure board" }).click();
    await page.getByTitle("Fit to view").click();
    const canvas = page.locator(".board-visual-panel canvas");
    const box = await canvas.boundingBox();
    if (!box) throw new Error("Board canvas is not visible.");
    const height = 56 + 22 + 3 * 40 + 16;
    const scale = Math.min(1, (box.width - 64) / 220, (box.height - 64) / height);
    await canvas.click({ position: { x: (box.width - 220 * scale) / 2 + 194 * scale, y: (box.height - height * scale) / 2 + 26 * scale } });
    const structurePanel = page.locator(".level-editor-structure-config-overlay");
    await expect(structurePanel.getByLabel("Maximum size")).toHaveValue("4");
    await structurePanel.getByLabel("Maximum size").fill("5");
    await expect(page.locator(".board-size-rule-value")).toContainText("≤5");
  } finally {
    await app?.close();
    await rm(userData, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
});
