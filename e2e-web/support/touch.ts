import type { Locator, Page } from "@playwright/test";

/** Longer than the editor's touch hold delay (TOUCH_HOLD_DELAY_MS). */
export const HOLD_MS = 450;

export type Point = { x: number; y: number };

export const centerOf = async (locator: Locator): Promise<Point> => {
  await locator.scrollIntoViewIfNeeded();
  const box = await locator.boundingBox();
  if (!box) throw new Error("Element has no box");
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
};

/** Raw touch input, so tests exercise the same hold/scroll decisions as a finger. */
export const createFinger = async (page: Page) => {
  const cdp = await page.context().newCDPSession(page);
  const send = (type: "touchStart" | "touchMove" | "touchEnd", x = 0, y = 0) =>
    cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y }] });
  const slide = async (from: Point, to: Point) => {
    for (let step = 1; step <= 10; step += 1) {
      await send("touchMove", from.x + ((to.x - from.x) * step) / 10, from.y + ((to.y - from.y) * step) / 10);
      await page.waitForTimeout(20);
    }
  };
  return {
    async holdAndDrag(from: Point, to: Point) {
      await send("touchStart", from.x, from.y);
      await page.waitForTimeout(HOLD_MS);
      await slide(from, to);
      await send("touchEnd");
    },
    async swipe(from: Point, to: Point) {
      await send("touchStart", from.x, from.y);
      await slide(from, to);
      await send("touchEnd");
    },
    async longPress(at: Point) {
      await send("touchStart", at.x, at.y);
      await page.waitForTimeout(HOLD_MS);
      await send("touchEnd");
    }
  };
};
