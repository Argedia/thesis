import { requestReveal } from "../../layout/reveal";

export const TUTORIAL_ANCHOR_ATTRIBUTE = "data-tutorial-anchor";

export type TutorialTarget = string | (() => Element | null);

export const tutorialAnchorProps = (anchorId: string) =>
  ({ [TUTORIAL_ANCHOR_ATTRIBUTE]: anchorId } as const);

export const tutorialSelector = (anchorId: string): string =>
  `[${TUTORIAL_ANCHOR_ATTRIBUTE}="${anchorId}"]`;

export const setTutorialAnchor = <T extends HTMLElement>(element: T, anchorId: string): T => {
  element.setAttribute(TUTORIAL_ANCHOR_ATTRIBUTE, anchorId);
  return element;
};

export const resolveTutorialTarget = (target: TutorialTarget): Element | null => {
  if (typeof target === "string") {
    return document.querySelector(target);
  }

  return target();
};

const isRenderableTutorialTarget = (element: Element | null): element is Element => {
  if (!element) {
    return false;
  }

  const rect = element.getBoundingClientRect();
  return (
    (element as HTMLElement).offsetWidth > 0 ||
    (element as HTMLElement).offsetHeight > 0 ||
    element.getClientRects().length > 0
  ) && rect.width > 0 && rect.height > 0;
};

const isScrollContainer = (element: Element): boolean => {
  const { overflowX, overflowY } = getComputedStyle(element);
  const scrollsY = /auto|scroll/.test(overflowY) && element.scrollHeight > element.clientHeight;
  const scrollsX = /auto|scroll/.test(overflowX) && element.scrollWidth > element.clientWidth;
  return scrollsY || scrollsX;
};

/**
 * Scrolls every scrollable ancestor just enough to show the target, so a step
 * never highlights an element clipped inside a panel (e.g. a palette drawer on
 * a phone). Containers with `overflow: hidden` are layout frames, not
 * scrollers, and are left alone.
 */
export const bringTutorialTargetIntoView = (target: Element): void => {
  for (let container = target.parentElement; container; container = container.parentElement) {
    if (!isScrollContainer(container)) continue;
    const targetRect = target.getBoundingClientRect();
    const containerRect = container.getBoundingClientRect();
    if (targetRect.top < containerRect.top) {
      container.scrollTop -= containerRect.top - targetRect.top;
    } else if (targetRect.bottom > containerRect.bottom) {
      container.scrollTop += Math.min(targetRect.bottom - containerRect.bottom, targetRect.top - containerRect.top);
    }
    if (targetRect.left < containerRect.left) {
      container.scrollLeft -= containerRect.left - targetRect.left;
    } else if (targetRect.right > containerRect.right) {
      container.scrollLeft += Math.min(targetRect.right - containerRect.right, targetRect.left - containerRect.left);
    }
  }
};

export const waitForTutorialTarget = (
  target: TutorialTarget,
  timeoutMs = 4000
): Promise<Element> =>
  new Promise((resolve, reject) => {
    const immediate = resolveTutorialTarget(target);
    if (isRenderableTutorialTarget(immediate)) {
      resolve(immediate);
      return;
    }
    // The target may live in a pane a responsive layout is currently hiding.
    if (immediate) {
      requestReveal(immediate);
    }

    const observer = new MutationObserver(() => {
      const next = resolveTutorialTarget(target);
      if (!isRenderableTutorialTarget(next)) {
        return;
      }

      window.clearTimeout(timeoutId);
      observer.disconnect();
      resolve(next);
    });

    const timeoutId = window.setTimeout(() => {
      observer.disconnect();
      reject(new Error("Tutorial target not found before timeout."));
    }, timeoutMs);

    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true
    });

    const frameTick = () => {
      const next = resolveTutorialTarget(target);
      if (isRenderableTutorialTarget(next)) {
        window.clearTimeout(timeoutId);
        observer.disconnect();
        resolve(next);
        return;
      }

      if (Date.now() < deadline) {
        window.requestAnimationFrame(frameTick);
      }
    };

    const deadline = Date.now() + timeoutMs;
    window.requestAnimationFrame(frameTick);
  });
