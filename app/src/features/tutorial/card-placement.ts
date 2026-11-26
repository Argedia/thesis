import type { Alignment, Side } from "driver.js";

export interface Rect {
  top: number;
  left: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
}

export interface CardPlacementInput {
  targetRect: Rect;
  /** A second element the learner must reach, such as a drop slot; kept uncovered when possible. */
  secondaryRect?: Rect | null;
  viewport: { width: number; height: number };
  /** Rendered card height when known; otherwise a conservative estimate is used. */
  cardHeight?: number;
  side?: Side;
  align?: Alignment;
}

type PlacementSide = "top" | "right" | "bottom" | "left";
type Position = { top: number; left: number };

const EDGE_MARGIN = 16;
const GAP = 18;
const MAX_CARD_WIDTH = 360;
/** Used until the card has rendered and can be measured. */
export const CARD_HEIGHT_ESTIMATE = 220;

/** Preferred side first, then its opposite, then the perpendicular sides. */
const SIDE_ORDER: Record<PlacementSide, PlacementSide[]> = {
  right: ["right", "left", "bottom", "top"],
  left: ["left", "right", "bottom", "top"],
  top: ["top", "bottom", "right", "left"],
  bottom: ["bottom", "top", "right", "left"]
};

const clamp = (value: number, min: number, max: number): number =>
  Math.min(Math.max(value, min), max);

/**
 * Positions an inline tutorial card next to its target. Steps that block
 * outside clicks leave the target (and any secondary element, like the slot a
 * block must be dropped into) as the only things the learner can use, so the
 * card must not cover them. Candidate spots are tried around the target first,
 * then around the secondary element; the first one that stays on screen and
 * covers neither wins. When nothing fits (very small screens), the card goes
 * in the larger free band above or below the target.
 */
export const computeInlineCardPosition = ({
  targetRect,
  secondaryRect = null,
  viewport,
  cardHeight = CARD_HEIGHT_ESTIMATE,
  side = "bottom",
  align = "start"
}: CardPlacementInput): Position => {
  const cardWidth = Math.min(MAX_CARD_WIDTH, viewport.width - EDGE_MARGIN * 2);
  const maxLeft = Math.max(EDGE_MARGIN, viewport.width - cardWidth - EDGE_MARGIN);
  const maxTop = Math.max(EDGE_MARGIN, viewport.height - cardHeight - EDGE_MARGIN);

  const candidatesAround = (anchor: Rect, order: PlacementSide[]): Position[] => {
    const alignedLeft =
      align === "center"
        ? anchor.left + anchor.width / 2 - cardWidth / 2
        : align === "end"
          ? anchor.right - cardWidth
          : anchor.left;
    const horizontalLeft = clamp(alignedLeft, EDGE_MARGIN, maxLeft);
    const verticalTop = clamp(anchor.top + anchor.height / 2 - cardHeight / 2, EDGE_MARGIN, maxTop);
    const spots: Record<PlacementSide, Position> = {
      right: { top: verticalTop, left: anchor.right + GAP },
      left: { top: verticalTop, left: anchor.left - GAP - cardWidth },
      top: { top: anchor.top - GAP - cardHeight, left: horizontalLeft },
      bottom: { top: anchor.bottom + GAP, left: horizontalLeft }
    };
    return order.map((placement) => spots[placement]);
  };

  const isOnScreen = ({ top, left }: Position): boolean =>
    left >= EDGE_MARGIN &&
    top >= EDGE_MARGIN &&
    left + cardWidth <= viewport.width - EDGE_MARGIN &&
    top + cardHeight <= viewport.height - EDGE_MARGIN;

  const covers = ({ top, left }: Position, rect: Rect): boolean =>
    left < rect.right && left + cardWidth > rect.left && top < rect.bottom && top + cardHeight > rect.top;

  const preferred: PlacementSide = side === "over" ? "bottom" : side;
  const candidates = [
    ...candidatesAround(targetRect, SIDE_ORDER[preferred]),
    ...(secondaryRect ? candidatesAround(secondaryRect, SIDE_ORDER.top) : [])
  ];
  const isClear = (spot: Position): boolean =>
    isOnScreen(spot) && !covers(spot, targetRect) && !(secondaryRect && covers(spot, secondaryRect));

  const clearSpot = candidates.find(isClear) ?? candidates.find((spot) => isOnScreen(spot) && !covers(spot, targetRect));
  if (clearSpot) {
    return clearSpot;
  }

  const horizontalLeft = clamp(targetRect.left + targetRect.width / 2 - cardWidth / 2, EDGE_MARGIN, maxLeft);
  const roomAbove = targetRect.top;
  const roomBelow = viewport.height - targetRect.bottom;
  return {
    top: roomBelow >= roomAbove
      ? clamp(targetRect.bottom + GAP, EDGE_MARGIN, maxTop)
      : clamp(targetRect.top - GAP - cardHeight, EDGE_MARGIN, maxTop),
    left: horizontalLeft
  };
};
