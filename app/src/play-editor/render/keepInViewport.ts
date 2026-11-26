const VIEWPORT_MARGIN = 8;

/**
 * Nudges a fixed-position element that is already in the document so it stays
 * fully on screen. Works with any CSS transform/translate on the element,
 * because it corrects by the measured overflow rather than recomputing left/top.
 */
export const keepInViewport = (element: HTMLElement): void => {
  const rect = element.getBoundingClientRect();
  const maxRight = window.innerWidth - VIEWPORT_MARGIN;
  const maxBottom = window.innerHeight - VIEWPORT_MARGIN;
  const shiftX = rect.right > maxRight ? maxRight - rect.right : rect.left < VIEWPORT_MARGIN ? VIEWPORT_MARGIN - rect.left : 0;
  const shiftY = rect.bottom > maxBottom ? maxBottom - rect.bottom : rect.top < VIEWPORT_MARGIN ? VIEWPORT_MARGIN - rect.top : 0;
  if (shiftX !== 0) {
    element.style.left = `${parseFloat(element.style.left || "0") + shiftX}px`;
  }
  if (shiftY !== 0) {
    element.style.top = `${parseFloat(element.style.top || "0") + shiftY}px`;
  }
};
