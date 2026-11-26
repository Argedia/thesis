/**
 * Touch input for the program editor.
 *
 * Mouse and pen presses start dragging right away. A finger has to share the
 * same surface with scrolling, so a touch press is interpreted instead:
 *
 * - lifted quickly without moving  → tap
 * - moved before the hold delay    → left to the browser (scrolling)
 * - held still for the hold delay  → hold; the element can now be dragged and
 *                                    the page stops scrolling until release
 * - held, then lifted without moving → hold release (e.g. open a context menu)
 */
export const TOUCH_HOLD_DELAY_MS = 350;
export const TOUCH_MOVE_TOLERANCE_PX = 8;

export interface TouchPressHandlers {
  /** The finger stayed still for the hold delay. Receives the latest pointer event. */
  onHold(event: PointerEvent): void;
  /** The finger lifted before the hold delay without moving. */
  onTap(event: PointerEvent): void;
  /** The finger lifted after a hold without having moved. */
  onHoldRelease?(event: PointerEvent): void;
}

let activeTouchPresses = 0;
let heldTouchPresses = 0;

/**
 * True for a `contextmenu` event raised by a long touch rather than a mouse
 * button. Right-click handlers ignore these because the hold gesture already
 * covers that interaction (Android raises them; iOS does not).
 */
export const isTouchContextMenu = (event: MouseEvent): boolean =>
  activeTouchPresses > 0 || (event as Partial<PointerEvent>).pointerType === "touch";

export const isTouchPointer = (event: PointerEvent): boolean => event.pointerType === "touch";

const preventScrollWhileHeld = (event: Event): void => {
  if (heldTouchPresses > 0 && event.cancelable) {
    event.preventDefault();
  }
};

/**
 * Stops the page from scrolling while a held touch drags an element. Browsers
 * decide when a touch starts whether its moves can be cancelled, so a
 * non-passive listener must already cover the editor host at that moment.
 */
export const attachTouchScrollGuard = (host: HTMLElement): (() => void) => {
  host.addEventListener("touchmove", preventScrollWhileHeld, { passive: false });
  return () => host.removeEventListener("touchmove", preventScrollWhileHeld);
};

/** Follows one touch pointer from `pointerdown` until it lifts or is cancelled. */
export const trackTouchPress = (down: PointerEvent, handlers: TouchPressHandlers): void => {
  let latest = down;
  let isHeld = false;
  let movedAfterHold = false;

  const hasMoved = (event: PointerEvent): boolean =>
    Math.abs(event.clientX - down.clientX) > TOUCH_MOVE_TOLERANCE_PX ||
    Math.abs(event.clientY - down.clientY) > TOUCH_MOVE_TOLERANCE_PX;

  // The editor re-renders its DOM, which can detach the touched element. Touch
  // events keep targeting that element and no longer bubble to the host or
  // window, so the pointer is redirected to the document and the scroll guard
  // is also attached to the element itself.
  const touchTarget = down.target instanceof Element ? down.target : null;
  touchTarget?.addEventListener("touchmove", preventScrollWhileHeld, { passive: false });
  try {
    document.documentElement.setPointerCapture(down.pointerId);
  } catch {
    // The pointer is already gone; the pointerup/pointercancel listeners end the press.
  }

  const finish = (): void => {
    window.clearTimeout(holdTimer);
    window.removeEventListener("pointermove", handleMove);
    window.removeEventListener("pointerup", handleUp);
    window.removeEventListener("pointercancel", handleCancel);
    touchTarget?.removeEventListener("touchmove", preventScrollWhileHeld);
    activeTouchPresses -= 1;
    if (isHeld) heldTouchPresses -= 1;
  };

  const handleMove = (event: PointerEvent): void => {
    if (event.pointerId !== down.pointerId) return;
    latest = event;
    if (!hasMoved(event)) return;
    if (isHeld) {
      movedAfterHold = true;
    } else {
      finish();
    }
  };

  const handleUp = (event: PointerEvent): void => {
    if (event.pointerId !== down.pointerId) return;
    finish();
    if (!isHeld) {
      handlers.onTap(event);
    } else if (!movedAfterHold) {
      handlers.onHoldRelease?.(event);
    }
  };

  const handleCancel = (event: PointerEvent): void => {
    if (event.pointerId === down.pointerId) finish();
  };

  const holdTimer = window.setTimeout(() => {
    isHeld = true;
    heldTouchPresses += 1;
    handlers.onHold(latest);
  }, TOUCH_HOLD_DELAY_MS);

  activeTouchPresses += 1;
  window.addEventListener("pointermove", handleMove);
  window.addEventListener("pointerup", handleUp);
  window.addEventListener("pointercancel", handleCancel);
};
