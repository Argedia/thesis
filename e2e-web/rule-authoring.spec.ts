import { expect, test } from "@playwright/test";
import { readFile } from "node:fs/promises";

for (const locale of [
  {
    language: "en",
    menuTitle: "Data Structure Tool",
    helpLabel: "Open help guide",
    editorEyebrow: "Level Editor",
    draftsTitle: "My levels",
    campaignTitle: "Linear data structures"
  },
  {
    language: "es",
    menuTitle: "Herramienta de Estructuras de Datos",
    helpLabel: "Abrir guía de ayuda",
    editorEyebrow: "Editor de Niveles",
    draftsTitle: "Mis niveles",
    campaignTitle: "Estructuras de datos lineales"
  }
] as const) {
  test(`core navigation renders in ${locale.language}`, async ({ page }) => {
    await page.addInitScript((language) => {
      localStorage.setItem("visual-data-structures-language", language);
      localStorage.setItem("visual-data-structures-tutorial-progress", JSON.stringify({ completedTutorialsById: {
        "app-home-basics": true,
        "editor-drafts-basics": true,
        "campaign-world-basics": true
      } }));
    }, locale.language);

    await page.goto("/#/");
    await expect(page.getByRole("heading", { name: locale.menuTitle })).toBeVisible();
    await expect(page.getByRole("button", { name: locale.helpLabel })).toBeVisible();

    await page.goto("/#/editor");
    await expect(page.getByText(locale.editorEyebrow, { exact: true })).toBeVisible();
    await expect(page.getByRole("heading", { name: locale.draftsTitle })).toBeVisible();

    await page.goto("/#/campaign");
    await expect(page.getByRole("heading", { name: locale.campaignTitle })).toBeVisible();
  });
}

test("author rules synchronize between code and visual controls", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("visual-data-structures-language", "en");
    localStorage.setItem("visual-data-structures-tutorial-progress", JSON.stringify({ completedTutorialsById: {
      "editor-basics": true,
      "editor-drafts-basics": true
    } }));
    localStorage.setItem("visual-data-structures-editor-drafts-v2", JSON.stringify([{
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
  await page.goto("/#/editor");
  const draftCard = page.locator(".editor-draft-card", { hasText: "Rule test" });
  await expect(draftCard).toHaveCSS("box-shadow", "none");
  await draftCard.hover();
  await expect(draftCard).toHaveCSS("box-shadow", /rgba\(53, 80, 112, 0\.16\)/);
  await page.goto("/#/editor/rule-test");
  await expect(page.locator(".level-editor-actions .back-link")).toHaveCSS("min-width", "88px");
  await page.getByRole("button", { name: "Configure board" }).click();
  await page.getByText("Programmable validation", { exact: true }).click();
  const source = page.getByLabel("LevelScript (author only)");
  const code = 'validator Demo {\n  rules {}\n  // Keep this custom hook\n  onComplete { assert(true); }\n}';
  await source.fill(code);
  await page.getByText("Execution constraints", { exact: true }).click();
  await page.getByLabel("Minimum allowed value").fill("2");
  await expect(source).toHaveValue(/valueRange\(A, min: 2\)/);
  await expect(source).toHaveValue(/\/\/ Keep this custom hook\n  onComplete \{ assert\(true\); \}/);
  await page.getByLabel("Maximum allowed value").fill("5");
  await page.getByLabel("Minimum allowed value").fill("9");
  await expect(page.getByRole("alert")).toContainText("minimum cannot exceed maximum");
  await page.getByLabel("Maximum allowed value").fill("10");
  await expect(source).toHaveValue(/valueRange\(A, min: 9, max: 10\)/);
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
  await source.fill("validator Demo { rules {} onComplete { pass; } }");
  await expect(page.locator(".board-size-rule-value")).toHaveCount(0);
  const invalid = "validator Demo { rules { sizeBound(Missing, max: 4); } }";
  await source.fill(invalid);
  await expect(page.getByRole("alert")).toContainText('Unknown structure "Missing"');
  await page.getByLabel("Minimum allowed value").fill("3");
  await expect(source).toHaveValue(invalid);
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
  await page.getByRole("button", { name: "Import Level", exact: true }).click();
  const importDialog = page.getByRole("dialog", { name: "Import Level" });
  await importDialog.getByRole("textbox").fill(text);
  await importDialog.getByRole("button", { name: "Import Level", exact: true }).click();
  await page.getByText("Pasted LevelScript", { exact: true }).click();
  await expect(page.getByRole("heading", { name: "Pasted LevelScript", level: 2 })).toBeVisible();
  await page.getByRole("link", { name: "Play", exact: true }).click();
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
  await page.getByRole("button", { name: "Importar nivel", exact: true }).click();
  const importDialog = page.getByRole("dialog", { name: "Importar nivel" });
  await importDialog.getByRole("textbox").fill(source);
  await importDialog.getByRole("button", { name: "Importar nivel", exact: true }).click();
  await page.goto("/#/play/localized-invariant");
  await expect(page.getByRole("heading", { name: "Invariante localizada" })).toBeVisible();
  await page.getByRole("button", { name: "Jugar", exact: true }).click();
  await expect(page.getByText("Regla incumplida: Reiniciado. Prueba una secuencia distinta.")).toBeVisible();
});

test("catalog search, filters, and expanded level details stay usable", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("visual-data-structures-language", "en");
    localStorage.setItem("visual-data-structures-tutorial-progress", JSON.stringify({ completedTutorialsById: {
      "community-basics": true
    } }));
  });

  await page.setViewportSize({ width: 1440, height: 520 });
  await page.goto("/#/play");
  const searchButton = page.getByRole("button", { name: "Search levels" });
  await page.evaluate(() => window.scrollTo({ top: 420 }));
  await expect.poll(async () => Math.round((await searchButton.boundingBox())?.y ?? -1)).toBeLessThan(120);
  await page.evaluate(() => window.scrollTo({ top: 0 }));
  await page.getByRole("button", { name: "Search levels" }).click();
  const searchDialog = page.getByRole("dialog", { name: "Search levels" });
  await expect(searchDialog).toBeVisible();
  await searchDialog.getByRole("searchbox").fill("Hanoi");
  await searchDialog.getByRole("button", { name: "OK" }).click();
  await expect(page.getByRole("heading", { name: "Hanoi" }).first()).toBeVisible();

  await page.getByRole("button", { name: "Filters" }).click();
  const filtersDialog = page.getByRole("dialog", { name: "Filters" });
  await expect(filtersDialog).toBeVisible();
  await filtersDialog.getByRole("button", { name: "Difficulty" }).click();
  await expect(filtersDialog.getByRole("group", { name: "Difficulty" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(filtersDialog).toBeHidden();

  const hanoiCard = page.locator(".level-card", { has: page.getByRole("heading", { name: "Hanoi", level: 3 }) });
  await hanoiCard.locator(".level-card-select").click();
  await expect(page.getByRole("heading", { name: "Hanoi", level: 2 })).toBeVisible();
  await page.locator(".level-card.selected").click({ position: { x: 12, y: 12 } });
  await expect(page.locator(".level-card-expanded")).toHaveCount(0);
});

test("catalog header keeps its size while catalog data loads", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("visual-data-structures-language", "en");
    localStorage.setItem("visual-data-structures-tutorial-progress", JSON.stringify({ completedTutorialsById: {
      "community-basics": true
    } }));
  });

  await page.goto("/#/play");
  await expect(page.locator(".community-topbar")).toHaveCSS("flex-shrink", "0");
});

test("editor-mode screens use the shared page background", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("visual-data-structures-language", "en");
    localStorage.setItem("visual-data-structures-tutorial-progress", JSON.stringify({ completedTutorialsById: {
      "settings-basics": true
    } }));
  });

  await page.goto("/#/settings");
  await expect(page.locator('main[data-layout-mode="editor"]')).toHaveCSS(
    "background-color",
    "rgb(238, 246, 255)"
  );
});

test("catalog and settings headers own the top edge while content scrolls", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("visual-data-structures-language", "en");
    localStorage.setItem("visual-data-structures-tutorial-progress", JSON.stringify({ completedTutorialsById: {
      "settings-basics": true,
      "community-basics": true
    } }));
  });

  await page.goto("/#/settings");
  await page.locator(".settings-shell").evaluate((element) => element.scrollTo({ top: 400 }));
  await expect.poll(async () => (await page.locator(".settings-topbar").boundingBox())?.y ?? Infinity).toBeLessThanOrEqual(16);

  await page.goto("/#/play");
  await expect.poll(async () => (await page.locator(".community-topbar").boundingBox())?.y ?? Infinity).toBeLessThanOrEqual(16);
});

test("stateful controls expose selected and expanded states", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("visual-data-structures-language", "en");
    localStorage.setItem("visual-data-structures-tutorial-progress", JSON.stringify({ completedTutorialsById: {
      "community-basics": true,
      "campaign-world-basics": true
    } }));
  });

  await page.goto("/#/settings");
  const languageGroup = page.getByRole("group", { name: "Language" });
  await expect(languageGroup.getByRole("button", { name: "Language: English" })).toHaveAttribute("aria-pressed", "true");

  await page.goto("/#/play");
  await page.getByRole("button", { name: "Filters" }).click();
  const filters = page.getByRole("dialog", { name: "Filters" });
  await filters.getByRole("button", { name: "Level Source All" }).click();
  const sourceOptions = filters.getByRole("radiogroup", { name: "Level Source" });
  const firstSource = sourceOptions.getByRole("radio", { checked: true });
  await firstSource.focus();
  await page.keyboard.press("ArrowDown");
  await expect(sourceOptions.getByRole("radio", { checked: true })).toContainText("Community");

  await page.setViewportSize({ width: 640, height: 900 });
  await page.goto("/#/campaign");
  const panelToggle = page.locator(".campaign-sidepanel-toggle");
  await expect(panelToggle).toHaveAttribute("aria-expanded", "false");
  await panelToggle.click();
  await expect(panelToggle).toHaveAttribute("aria-expanded", "true");
});

test("responsive screens fit their viewport", async ({ browser }, testInfo) => {
  test.slow();
  const routes = [
    ["menu", "/#/"],
    ["catalog", "/#/play"],
    ["campaign", "/#/campaign"],
    ["drafts", "/#/editor"],
    ["play", "/#/play/demo-intro-transfer"]
  ] as const;
  const widths = [640, 960, 1280] as const;

  for (const width of widths) {
    const context = await browser.newContext({ viewport: { width, height: 900 } });
    await context.addInitScript(() => {
      localStorage.setItem("visual-data-structures-language", "en");
      localStorage.setItem("visual-data-structures-tutorial-progress", JSON.stringify({ completedTutorialsById: {
        "app-home-basics": true,
        "community-basics": true,
        "campaign-world-basics": true,
        "editor-drafts-basics": true,
        "editor-basics": true,
        "campaign-level-basics": true
      } }));
    });
    const page = await context.newPage();

    for (const [name, route] of routes) {
      await page.goto(route, { waitUntil: "networkidle" });
      await expect(page.locator("#root")).not.toBeEmpty();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      await testInfo.attach(`${name}-${width}`, {
        body: await page.screenshot({ fullPage: false }),
        contentType: "image/png"
      });
    }

    await page.goto("/#/editor", { waitUntil: "networkidle" });
    await page.getByRole("button", { name: /New level/ }).click();
    const nameDialog = page.getByRole("dialog", { name: "Level name" });
    await nameDialog.getByRole("textbox", { name: "Level name" }).fill(`QA ${width}`);
    await nameDialog.getByRole("button", { name: "Save" }).click();
    await expect(page).toHaveURL(/#\/editor\//);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await testInfo.attach(`editor-${width}`, {
      body: await page.screenshot({ fullPage: false }),
      contentType: "image/png"
    });
    await context.close();
  }
});
