import { useCallback, useSyncExternalStore } from "react";
import { MEDIA_QUERIES } from "./breakpoints";

const getMediaQueryList = (query: string): MediaQueryList | null =>
  typeof window !== "undefined" && typeof window.matchMedia === "function"
    ? window.matchMedia(query)
    : null;

/** Subscribes to a CSS media query and re-renders when it starts or stops matching. */
export const useMediaQuery = (query: string): boolean => {
  const subscribe = useCallback(
    (onChange: () => void) => {
      const mediaQueryList = getMediaQueryList(query);
      mediaQueryList?.addEventListener("change", onChange);
      return () => mediaQueryList?.removeEventListener("change", onChange);
    },
    [query]
  );
  const getSnapshot = () => getMediaQueryList(query)?.matches ?? false;

  return useSyncExternalStore(subscribe, getSnapshot, () => false);
};

/** True when work panes should be shown one at a time instead of side by side. */
export const useIsCompactLayout = (): boolean => useMediaQuery(MEDIA_QUERIES.compactLayout);
