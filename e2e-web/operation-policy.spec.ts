import { expect, test } from "@playwright/test";

test("operation policies show relevant groups and retain configured unavailable operations", async ({ page }) => {
  await page.addInitScript(() => {
    if (!localStorage.getItem("visual-data-structures-language")) localStorage.setItem("visual-data-structures-language", "en");
    localStorage.setItem("visual-data-structures-tutorial-progress", JSON.stringify({ completedTutorialsById: { "editor-basics": true } }));
    if (!localStorage.getItem("visual-data-structures-editor-drafts-v2")) {
      const structure = (id: string, kind: string) => ({ id, kind, color: "#f6b457", initialValues: "", goalValues: "", minSize: "", maxSize: "", overrideNoLargerOnSmaller: false, noLargerOnSmallerEnabled: false, overrideValueDomain: false, valueDomainNumericOnly: false, valueDomainMinRaw: "", valueDomainMaxRaw: "" });
      localStorage.setItem("visual-data-structures-editor-drafts-v2", JSON.stringify([{
        id: "policy-groups", name: "Policies", updatedAt: "2026-01-01T00:00:00.000Z",
        snapshot: {
          structureDrafts: [structure("S", "stack"), structure("Q", "queue")],
          operationPolicy: { APPEND: "required" },
          documentJson: JSON.stringify({ version: 3, activeRoutineId: "main", routines: [{ id: "main", name: "main", program: { id: "p", kind: "program", statements: [] } }] })
        }
      }]));
    }
  });
  await page.goto("/#/editor/policy-groups");
  await page.getByRole("button", { name: "Configure board" }).click();
  await page.getByText("Operation policy", { exact: true }).click();
  const stack = page.getByRole("group", { name: "Stack", exact: true });
  const queue = page.getByRole("group", { name: "Queue", exact: true });
  const shared = page.getByRole("group", { name: "Shared operations" });
  const unavailable = page.getByRole("group", { name: "Not available in this level" });
  await expect(stack.getByLabel("Policy for push")).toHaveValue("forbidden");
  await expect(queue.getByLabel("Policy for enqueue")).toHaveValue("forbidden");
  await expect(shared.getByLabel("Policy for size")).toHaveCount(1);
  await expect(unavailable.getByLabel("Policy for append")).toHaveValue("required");
  await expect(unavailable.getByRole("status")).toContainText("cannot be completed");
  await expect(page.getByLabel("Policy for prepend")).toHaveCount(0);
  await stack.getByLabel("Policy for push").selectOption("permitted");
  await shared.getByLabel("Policy for size").selectOption("required");
  await page.locator(".level-editor-config-overlay").screenshot({ path: test.info().outputPath("operation-groups.png") });
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page.reload();
  await page.getByRole("button", { name: "Configure board" }).click();
  await page.getByText("Operation policy", { exact: true }).click();
  await expect(stack.getByLabel("Policy for push")).toHaveValue("permitted");
  await expect(shared.getByLabel("Policy for size")).toHaveValue("required");
  await expect(unavailable.getByLabel("Policy for append")).toHaveValue("required");
  await unavailable.getByLabel("Policy for append").selectOption("forbidden");
  await expect(unavailable).toHaveCount(0);
  await queue.getByLabel("Policy for enqueue").selectOption("permitted");
  const configureQueue = page.getByRole("button", { name: "Configure structure Q" });
  await configureQueue.focus();
  await configureQueue.press("Enter");
  await page.locator(".level-editor-structure-config-overlay").getByRole("button", { name: "Delete structure" }).click();
  await expect(queue).toHaveCount(0);
  await expect(shared).toHaveCount(0);
  await expect(unavailable.getByLabel("Policy for enqueue")).toHaveValue("permitted");
  await page.evaluate(() => localStorage.setItem("visual-data-structures-language", "es"));
  await page.reload();
  await page.getByRole("button", { name: "Configurar tablero" }).click();
  await page.getByText("Política de operaciones", { exact: true }).click();
  await expect(page.getByRole("group", { name: "Pila", exact: true }).getByLabel("Política de apilar")).toHaveValue("permitted");
  await expect(page.getByRole("group", { name: "Operaciones compartidas" }).getByLabel("Política de tamaño")).toHaveValue("required");
});
