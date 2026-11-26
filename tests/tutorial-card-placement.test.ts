import { describe, expect, it } from "vitest";
import { CARD_HEIGHT_ESTIMATE, computeInlineCardPosition, type Rect } from "../app/src/features/tutorial/card-placement";

const rect = (left: number, top: number, width: number, height: number): Rect => ({
  left,
  top,
  width,
  height,
  right: left + width,
  bottom: top + height
});

const overlaps = (target: Rect, card: { top: number; left: number }, cardWidth: number, cardHeight = CARD_HEIGHT_ESTIMATE): boolean =>
  card.left < target.right &&
  card.left + cardWidth > target.left &&
  card.top < target.bottom &&
  card.top + cardHeight > target.top;

describe("computeInlineCardPosition", () => {
  it("uses the preferred side when it has room", () => {
    const target = rect(100, 300, 200, 40);
    const position = computeInlineCardPosition({ targetRect: target, viewport: { width: 1440, height: 900 }, side: "right" });
    expect(position.left).toBe(target.right + 18);
  });

  it("moves above the target on a phone when neither side has room", () => {
    // The compact IDE's palette drawer: a group heading near the bottom-left of a 390px screen.
    const target = rect(20, 600, 170, 36);
    const viewport = { width: 390, height: 844 };
    const position = computeInlineCardPosition({ targetRect: target, viewport, side: "right", align: "center" });
    expect(position.top + CARD_HEIGHT_ESTIMATE).toBeLessThanOrEqual(target.top);
    expect(overlaps(target, position, viewport.width - 32)).toBe(false);
  });

  it("moves below the target when there is no room above", () => {
    const target = rect(20, 60, 170, 36);
    const position = computeInlineCardPosition({ targetRect: target, viewport: { width: 390, height: 844 }, side: "left" });
    expect(position.top).toBeGreaterThanOrEqual(target.bottom);
  });

  it("keeps the drop slot visible when a block must be dragged into it", () => {
    // Phone: literal in the palette drawer, empty value slot near the top of the program.
    const literal = rect(16, 445, 180, 60);
    const slot = rect(180, 222, 90, 40);
    const viewport = { width: 390, height: 664 };
    const cardHeight = 140;
    const position = computeInlineCardPosition({ targetRect: literal, secondaryRect: slot, viewport, cardHeight, side: "bottom", align: "start" });
    expect(overlaps(literal, position, viewport.width - 32, cardHeight)).toBe(false);
    expect(overlaps(slot, position, viewport.width - 32, cardHeight)).toBe(false);
  });

  it("falls back to the larger free band when no side fits", () => {
    const target = rect(20, 150, 350, 500);
    const position = computeInlineCardPosition({ targetRect: target, viewport: { width: 390, height: 700 }, side: "right" });
    expect(position.top).toBeGreaterThanOrEqual(16);
    expect(position.top + CARD_HEIGHT_ESTIMATE).toBeLessThanOrEqual(700 - 16);
  });
});
