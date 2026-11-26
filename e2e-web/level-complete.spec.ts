import { expect, test } from "@playwright/test";

test("finishing an editor playtest offers a single way back to the editor", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("visual-data-structures-language", "en");
    localStorage.setItem(
      "visual-data-structures-tutorial-progress",
      JSON.stringify({ completedTutorialsById: { "app-home-basics": true, "editor-basics": true, "editor-drafts-basics": true, "campaign-level-basics": true } })
    );
  });

  // Visiting the drafts list seeds the example drafts.
  await page.goto("/#/editor");
  await expect(page.getByRole("button", { name: "Open editor" }).first()).toBeVisible();
  await page.goto("/#/editor/example-empty-stack");
  await page.getByRole("button", { name: "Test level" }).click();
  await expect(page).toHaveURL(/#\/play\//);

  await page.getByRole("button", { name: "Play" }).first().click();
  const dialog = page.getByRole("dialog", { name: "Level Complete" });
  await expect(dialog).toBeVisible({ timeout: 20_000 });
  await expect(dialog.getByRole("button")).toHaveText(["Back to editor"]);

  await dialog.getByRole("button", { name: "Back to editor" }).click();
  await expect(page).toHaveURL(/#\/editor\/example-empty-stack$/);
});
