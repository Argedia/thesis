import { expect, test, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { parseCommunityLevelText } from "../app/src/features/community-levels/import-level";

async function openStructureRules(page: Page, initialCount: number) {
  await page.getByTitle("Fit to view").click();
  const canvas = page.locator(".board-visual-panel canvas");
  const box = await canvas.boundingBox();
  if (!box) throw new Error("Board canvas is not visible.");
  const cardHeight = 56 + 22 + (initialCount + 2) * 40 + 16;
  const scale = Math.min(1, (box.width - 64) / 220, (box.height - 64) / cardHeight);
  await canvas.click({ position: { x: (box.width - 220 * scale) / 2 + 194 * scale, y: (box.height - cardHeight * scale) / 2 + 26 * scale } });
  await expect(page.locator(".level-editor-structure-config-overlay")).toBeVisible();
}

test("author rules synchronize between code and visual controls", async ({ page }) => {
  test.setTimeout(60_000);
  await page.addInitScript(() => {
    localStorage.setItem("visual-data-structures-language", "en");
    localStorage.setItem("visual-data-structures-tutorial-progress", JSON.stringify({ completedTutorialsById: { "editor-basics": true } }));
    if (!localStorage.getItem("visual-data-structures-editor-drafts-v2")) localStorage.setItem("visual-data-structures-editor-drafts-v2", JSON.stringify([{
      id: "rule-test", name: "Rule test", updatedAt: "2026-01-01T00:00:00.000Z",
      snapshot: {
        description: "", author: "", difficulty: 2, maxSteps: 20,
        allowAdditionalRoutines: false, maxRoutineCount: 8, maxBlocksGlobal: 99,
        maxBlocksByRoutine: {}, operationPolicy: {}, blockLimits: {},
        noLargerOnSmallerEnabled: false, valueDomainNumericOnly: false,
        valueDomainMinRaw: "", valueDomainMaxRaw: "", lockStarterBlocks: false,
        validatorSource: "", documentJson: JSON.stringify({
          version: 3, activeRoutineId: "main",
          routines: [{ id: "main", name: "main", program: { id: "p", kind: "program", statements: [] } }]
        }),
        structureDrafts: [{
          id: "A", kind: "stack", color: "#f6b457", initialValues: "1", goalValues: "1",
          minSize: "", maxSize: "", overrideNoLargerOnSmaller: false,
          noLargerOnSmallerEnabled: false, overrideValueDomain: false,
          valueDomainNumericOnly: false, valueDomainMinRaw: "", valueDomainMaxRaw: ""
        }]
      }
    }]));
  });
  await page.goto("/#/editor/rule-test");
  await page.getByRole("button", { name: "Configure board" }).click();
  const sections = page.locator(".level-editor-config-overlay details.level-editor-details");
  await expect(sections).toHaveCount(4);
  for (const section of await sections.all()) {
    expect((await section.boundingBox())?.height).toBeLessThan(60);
  }
  await page.getByText("Programmable validation", { exact: true }).click();
  const source = page.getByLabel("LevelScript (author only)");
  const code = 'validator Demo {\n  // Keep this custom hook\n  onComplete { assert(true); }\n}';
  await source.fill(code);
  await page.getByRole("button", { name: "Configure board" }).click();
  await openStructureRules(page, 1);
  const panel = page.locator(".level-editor-structure-config-overlay");
  await expect(panel.getByLabel("Minimum size")).toHaveCount(0);
  await expect(panel.getByText("Override rules")).toHaveCount(0);
  await panel.getByText("Add rule", { exact: true }).click();
  await panel.getByRole("button", { name: "Value range" }).click();
  await page.getByLabel("Minimum allowed value").fill("2");
  await page.getByLabel("Maximum allowed value").fill("5");
  await page.getByLabel("Minimum allowed value").fill("9");
  await expect(panel.getByRole("alert")).toContainText("Minimum value cannot exceed maximum value");
  await expect(page.getByRole("button", { name: "Export LevelScript" })).toBeDisabled();
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page.reload();
  await page.getByRole("button", { name: "Configure board" }).click();
  await page.getByText("Programmable validation", { exact: true }).click();
  await expect(source).toHaveValue(/valueRange\(A, min: 2, max: 5\)/);
  await page.getByRole("button", { name: "Configure board" }).click();
  await openStructureRules(page, 1);
  await expect(panel.getByLabel("Minimum allowed value")).toHaveValue("9");
  await expect(panel.getByLabel("Maximum allowed value")).toHaveValue("5");
  await page.getByLabel("Maximum allowed value").fill("10");
  await panel.getByRole("button", { name: "Close structure settings" }).click();
  await page.getByRole("button", { name: "Configure board" }).click();
  await page.getByText("Programmable validation", { exact: true }).click();
  await expect(source).toHaveValue(/valueRange\(A, min: 9, max: 10\)/);
  await expect(source).toHaveValue(/\/\/ Keep this custom hook\n  onComplete \{ assert\(true\); \}/);
  await source.fill('validator Demo { rules { sizeBound(A, max: 4); } onComplete { pass; } }');
  const card = page.getByRole("button", { name: /A.*Size bound/ });
  await expect(card).toBeVisible();
  await card.click();
  await expect(source).toBeFocused();
  await expect(card).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".board-size-rule-value")).toContainText("≤4");
  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export LevelScript" }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toMatch(/\.levelscript$/);
  const path = await download.path();
  if (!path) throw new Error("Exported LevelScript file was not available.");
  const exported = await readFile(path, "utf8");
  expect(exported).toContain("level {");
  expect(exported).toContain("sizeBound(A, max: 4)");
  expect(exported).toContain("starterDocumentJson");
  await page.getByRole("button", { name: "Configure board" }).click();
  await openStructureRules(page, 1);
  await expect(panel.getByLabel("Maximum size")).toHaveValue("4");
  await panel.getByText("Add rule", { exact: true }).click();
  await panel.getByRole("button", { name: "Descending stack" }).click();
  await panel.getByRole("button", { name: "Remove Size bound" }).click();
  await expect(panel.getByLabel("Maximum size")).toHaveCount(0);
  await panel.getByRole("button", { name: "Close structure settings" }).click();
  await page.getByRole("button", { name: "Configure board" }).click();
  await page.getByText("Programmable validation", { exact: true }).click();
  await expect(source).toHaveValue(/descendingStack\(A\)/);
  await expect(source).not.toHaveValue(/sizeBound\(A/);
  await source.fill("validator Demo { rules {} onComplete { pass; } }");
  await expect(page.locator(".board-size-rule-value")).toHaveCount(0);
  const invalid = "validator Demo { rules { sizeBound(Missing, max: 4); } }";
  await source.fill(invalid);
  await expect(page.getByRole("alert")).toContainText('Unknown structure "Missing"');
  await page.getByRole("button", { name: "Configure board" }).click();
  await openStructureRules(page, 1);
  await panel.getByText("Add rule", { exact: true }).click();
  await panel.getByRole("button", { name: "Value range" }).click();
  await panel.getByLabel("Minimum allowed value").fill("3");
  await panel.getByRole("button", { name: "Close structure settings" }).click();
  await page.getByRole("button", { name: "Configure board" }).click();
  await page.getByText("Programmable validation", { exact: true }).click();
  await expect(source).toHaveValue(invalid);
  await source.fill("validator Demo { onComplete { for (item of [1, 2]) { assert(item); } } }");
  await expect(page.getByRole("alert")).toContainText("assert expects a boolean");
  await expect(page.getByRole("button", { name: "Export LevelScript" })).toBeDisabled();
  await source.fill("validator Demo { onComplete { for (item of [1, 2]) { assert(item > 0); } } }");
  await expect(page.getByRole("button", { name: "Export LevelScript" })).toBeEnabled();
});

test("pasted LevelScript preserves the starter program and plays visually", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("visual-data-structures-language", "en");
    localStorage.setItem("visual-data-structures-tutorial-progress", JSON.stringify({ completedTutorialsById: { "community-basics": true, "campaign-level-basics": true, "editor-basics": true } }));
    localStorage.setItem("visual-data-structures-run-line-delay-ms", "0");
  });
  const starter = {
    version: 3, activeRoutineId: "main", routines: [{
      id: "main", name: "main", program: { id: "program", kind: "program", statements: [{
        id: "push", kind: "call", calleeKind: "structure", structureId: "A", structureKind: "stack", operation: "PUSH",
        args: [{ id: "seven", kind: "literal", outputType: "value", valueType: "text", value: 7 }]
      }] }
    }]
  };
  const level = {
    id: "pasted-levelscript", title: "Pasted LevelScript",
    initialState: [{ id: "A", kind: "stack", values: [{ value: 1, color: "red", autoTaint: true }] }],
    goalState: [{ id: "A", kind: "stack", values: [1, 7] }],
    constraints: { allowedOperations: ["PUSH"], maxSteps: 5 },
    tooling: { starterDocumentJson: JSON.stringify(starter), availableStructures: ["stack", "queue"], advancedToolsEnabled: true, lockedBlockIds: ["push"] },
    teachingPlan: { introduces: ["stack"], messages: [] }
  };
  const text = `level ${JSON.stringify(level)}\nvalidator Rules { rules { sizeBound(A, max: 2); } onComplete { assert(count(state.A.values) == 2); } }`;
  await page.goto("/#/play");
  await page.getByText("Paste level text", { exact: true }).click();
  const panel = page.locator("details.catalog-text-import");
  await panel.getByRole("textbox").fill(text);
  await panel.getByRole("button", { name: "Import Level" }).click();
  await expect(page.getByRole("heading", { name: "Pasted LevelScript", level: 2 })).toBeVisible();
  await page.getByRole("button", { name: "Edit as draft" }).click();
  await expect(page.getByRole("heading", { name: "Pasted LevelScript" })).toBeVisible();
  await page.getByRole("button", { name: "Configure board" }).click();
  await page.getByText("Complete LevelScript", { exact: true }).click();
  const fullSource = page.getByLabel("Complete level source");
  await expect(fullSource).toHaveValue(/"maxSteps": 5/);
  const changedSource = (await fullSource.inputValue()).replace('"maxSteps": 5', '"maxSteps": 6');
  await fullSource.fill(changedSource);
  await page.getByText("Metadata", { exact: true }).click();
  await expect(page.getByLabel("Max steps")).toHaveValue("6");
  await fullSource.fill("level {");
  await expect(page.getByRole("alert")).toBeVisible();
  await expect(page.getByRole("button", { name: "Export LevelScript" })).toBeDisabled();
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page.reload();
  await page.getByRole("button", { name: "Configure board" }).click();
  await page.getByText("Complete LevelScript", { exact: true }).click();
  await expect(page.getByLabel("Complete level source")).toHaveValue("level {");
  await page.getByLabel("Complete level source").fill(changedSource);
  await page.getByRole("button", { name: "Configure board" }).click();
  await openStructureRules(page, 1);
  const structurePanel = page.locator(".level-editor-structure-config-overlay");
  await expect(structurePanel.getByLabel("Maximum size")).toHaveValue("2");
  await structurePanel.getByText("Add rule", { exact: true }).click();
  await structurePanel.getByRole("button", { name: "Value range" }).click();
  await structurePanel.getByLabel("Minimum allowed value").fill("0");
  await structurePanel.getByRole("button", { name: "Close structure settings" }).click();
  await page.getByRole("button", { name: "Configure board" }).click();
  await page.getByText("Programmable validation", { exact: true }).click();
  await expect(page.getByLabel("LevelScript (author only)")).toHaveValue(/valueRange\(A, min: 0\)/);
  await expect(page.getByLabel("Complete level source")).toHaveValue(/valueRange\(A, min: 0\)/);
  const exportedFile = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export LevelScript" }).click();
  const exportedPath = await (await exportedFile).path();
  if (!exportedPath) throw new Error("Exported draft was not available.");
  const exported = await readFile(exportedPath, "utf8");
  expect(exported).toContain("sizeBound(A, max: 2)");
  expect(exported).toContain("starterDocumentJson");
  expect(exported).toContain("onComplete { assert(count(state.A.values) == 2); }");
  const reopened = parseCommunityLevelText(exported);
  expect(reopened.tooling?.starterDocumentJson).toBe(JSON.stringify(starter));
  expect(reopened.tooling?.lockedBlockIds).toEqual(["push"]);
  expect(reopened.tooling?.availableStructures).toEqual(["stack", "queue"]);
  expect(reopened.teachingPlan).toEqual(level.teachingPlan);
  expect(reopened.initialState).toEqual(level.initialState);
  expect(reopened.goalState).toEqual(level.goalState);
  expect(reopened.constraints.maxSteps).toBe(6);
  await page.goto("/#/play/pasted-levelscript");
  await expect(page.getByRole("heading", { name: "Pasted LevelScript" })).toBeVisible();
  await expect(page.locator(".board-size-rule-value")).toContainText("≤2");
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await expect(page.getByText("Success! You solved the level.")).toBeVisible();
});

test("a code-only invariant displays its localized message during play", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("visual-data-structures-language", "es");
    localStorage.setItem("visual-data-structures-tutorial-progress", JSON.stringify({ completedTutorialsById: { "community-basics": true, "campaign-level-basics": true } }));
    localStorage.setItem("visual-data-structures-run-line-delay-ms", "0");
  });
  const starter = {
    version: 3, activeRoutineId: "main", routines: [{ id: "main", name: "main", program: { id: "program", kind: "program", statements: [{
      id: "push", kind: "call", calleeKind: "structure", structureId: "A", structureKind: "stack", operation: "PUSH",
      args: [{ id: "one", kind: "literal", outputType: "value", valueType: "text", value: 1 }]
    }] } }]
  };
  const level = {
    id: "localized-invariant", title: "Invariante localizada",
    initialState: [{ id: "A", kind: "stack", values: [] }],
    goalState: [{ id: "A", kind: "stack", values: [1] }],
    constraints: { allowedOperations: ["PUSH"], maxSteps: 5 },
    tooling: { starterDocumentJson: JSON.stringify(starter) }
  };
  const source = `level ${JSON.stringify(level)}\nvalidator Check { afterStep { assert(false, "playSession.resetTryDifferent"); } }`;
  await page.goto("/#/play");
  await page.getByText("Pegar texto del nivel", { exact: true }).click();
  const panel = page.locator("details.catalog-text-import");
  await panel.getByRole("textbox").fill(source);
  await panel.getByRole("button", { name: "Importar nivel" }).click();
  await page.goto("/#/play/localized-invariant");
  await expect(page.getByRole("heading", { name: "Invariante localizada" })).toBeVisible();
  await page.getByRole("button", { name: "Jugar", exact: true }).click();
  await expect(page.getByText("Regla incumplida: Reiniciado. Prueba una secuencia distinta.")).toBeVisible();
});

test("structure rule controls use Spanish labels and hide unused settings", async ({ page }) => {
  await page.setViewportSize({ width: 1100, height: 800 });
  await page.addInitScript(() => {
    localStorage.setItem("visual-data-structures-language", "es");
    localStorage.setItem("visual-data-structures-tutorial-progress", JSON.stringify({ completedTutorialsById: { "editor-basics": true } }));
    localStorage.setItem("visual-data-structures-editor-drafts-v2", JSON.stringify([{
      id: "reglas", name: "Reglas", updatedAt: "2026-01-01T00:00:00.000Z", snapshot: {
        structureDrafts: [{ id: "A", kind: "stack", color: "#f6b457", initialValues: "1", goalValues: "1", minSize: "", maxSize: "", overrideNoLargerOnSmaller: false, noLargerOnSmallerEnabled: false, overrideValueDomain: false, valueDomainNumericOnly: false, valueDomainMinRaw: "", valueDomainMaxRaw: "" }],
        documentJson: JSON.stringify({ version: 3, activeRoutineId: "main", routines: [{ id: "main", name: "main", program: { id: "p", kind: "program", statements: [] } }] })
      }
    }]));
  });
  await page.goto("/#/editor/reglas");
  const configure = page.getByRole("button", { name: "Configurar estructura A" });
  await configure.focus();
  await expect(configure).toBeVisible();
  await configure.press("Enter");
  const panel = page.locator(".level-editor-structure-config-overlay");
  await expect(panel).toBeVisible();
  await expect(panel.getByLabel("Tamaño mínimo")).toHaveCount(0);
  await expect(panel.getByText(/override/i)).toHaveCount(0);
  await panel.getByText("Añadir regla", { exact: true }).click();
  await panel.getByRole("button", { name: "Límite de tamaño" }).click();
  await expect(panel.getByLabel("Tamaño mínimo")).toBeFocused();
  await panel.getByLabel("Tamaño máximo").fill("3");
  await expect(page.locator(".board-size-rule-value")).toContainText("≤3");
  await panel.getByLabel("Tamaño máximo").fill("-1");
  await expect(panel.getByRole("alert")).toContainText("enteros no negativos");
  await expect(page.getByRole("button", { name: "Exportar LevelScript" })).toBeDisabled();
  await panel.getByLabel("Tamaño máximo").fill("3");
  await panel.getByRole("button", { name: "Quitar Límite de tamaño" }).click();
  await expect(panel.getByLabel("Tamaño máximo")).toHaveCount(0);
  await expect(page.locator(".board-size-rule-value")).toHaveCount(0);
  await panel.getByText("Añadir regla", { exact: true }).click();
  const menuOptionBox = await panel.getByRole("button", { name: "Rango de valores" }).boundingBox();
  const menuPanelBox = await panel.boundingBox();
  expect(menuOptionBox && menuPanelBox).toBeTruthy();
  expect(menuOptionBox!.y + menuOptionBox!.height).toBeLessThanOrEqual(menuPanelBox!.y + menuPanelBox!.height);
  await panel.screenshot({ path: test.info().outputPath("rule-menu.png") });
  await panel.getByRole("button", { name: "Rango de valores" }).click();
  const minimum = panel.getByLabel("Valor mínimo permitido");
  const maximum = panel.getByLabel("Valor máximo permitido");
  const minBox = await minimum.boundingBox();
  const maxBox = await maximum.boundingBox();
  const panelBox = await panel.boundingBox();
  expect(minBox && maxBox && panelBox).toBeTruthy();
  expect(minBox!.x + minBox!.width).toBeLessThanOrEqual(maxBox!.x);
  expect(maxBox!.x + maxBox!.width).toBeLessThanOrEqual(panelBox!.x + panelBox!.width);
  await panel.screenshot({ path: test.info().outputPath("structure-rule.png") });
});
