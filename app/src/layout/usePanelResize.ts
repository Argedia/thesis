import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";

const DEFAULT_LEFT_PANE_RATIO = 0.6;
const SPLITTER_WIDTH = 8;
const MIN_LEFT_PANE_WIDTH = 360;
const MIN_RIGHT_PANE_WIDTH = 240;

const clampLeftPaneWidth = (requestedWidth: number, containerWidth: number): number => {
  const maxPaneWidth = Math.max(MIN_LEFT_PANE_WIDTH, containerWidth - MIN_RIGHT_PANE_WIDTH - SPLITTER_WIDTH);
  return Math.min(Math.max(requestedWidth, MIN_LEFT_PANE_WIDTH), maxPaneWidth);
};

const loadSavedRatio = (storageKey: string): number | null => {
  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw) return null;
    const value = parseFloat(raw);
    return isFinite(value) && value > 0 && value < 1 ? value : null;
  } catch {
    return null;
  }
};

const saveRatio = (storageKey: string, width: number, containerWidth: number): void => {
  if (containerWidth <= 0) return;
  try {
    localStorage.setItem(storageKey, String(width / containerWidth));
  } catch {
    // storage unavailable
  }
};

export interface PanelResizeResult {
  hostRef: (element: HTMLElement | null) => void;
  style: React.CSSProperties | undefined;
  isResizing: boolean;
  startResize: (event: ReactPointerEvent<HTMLElement>) => void;
}

/**
 * Two-pane horizontal split whose divider can be dragged. The chosen ratio is
 * persisted under `storageKey`. When `enabled` is false the hook stays inert
 * and the panes fall back to their stylesheet layout.
 */
export const usePanelResize = (enabled: boolean, storageKey: string): PanelResizeResult => {
  const [host, setHost] = useState<HTMLElement | null>(null);
  const [leftPaneWidth, setLeftPaneWidth] = useState<number | null>(null);
  const [isResizing, setIsResizing] = useState(false);
  const hasUserResizedRef = useRef(false);

  useEffect(() => {
    if (!enabled || !host) {
      hasUserResizedRef.current = false;
      setLeftPaneWidth(null);
      return;
    }

    const applyLayout = () => {
      const containerWidth = host.getBoundingClientRect().width;
      if (containerWidth <= 0) return;
      const ideal = Math.round(containerWidth * (loadSavedRatio(storageKey) ?? DEFAULT_LEFT_PANE_RATIO));
      setLeftPaneWidth((current) => {
        const target = clampLeftPaneWidth(
          hasUserResizedRef.current ? current ?? ideal : ideal,
          containerWidth
        );
        return current === target ? current : target;
      });
    };

    applyLayout();
    const observer = new ResizeObserver(applyLayout);
    observer.observe(host);
    return () => observer.disconnect();
  }, [enabled, host, storageKey]);

  const startResize = useCallback((event: ReactPointerEvent<HTMLElement>) => {
    if (!enabled || !host) return;
    const hostRect = host.getBoundingClientRect();
    const initialWidth = leftPaneWidth ?? hostRect.width * DEFAULT_LEFT_PANE_RATIO;
    const startX = event.clientX;
    hasUserResizedRef.current = true;
    setIsResizing(true);

    let currentWidth = initialWidth;
    const handlePointerMove = (moveEvent: PointerEvent) => {
      currentWidth = clampLeftPaneWidth(initialWidth + (moveEvent.clientX - startX), hostRect.width);
      setLeftPaneWidth(currentWidth);
    };
    const stopResize = () => {
      setIsResizing(false);
      saveRatio(storageKey, currentWidth, hostRect.width);
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", stopResize);
      window.removeEventListener("pointercancel", stopResize);
    };
    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("pointerup", stopResize);
    window.addEventListener("pointercancel", stopResize);
  }, [enabled, host, leftPaneWidth, storageKey]);

  const style: React.CSSProperties | undefined =
    enabled && leftPaneWidth
      ? { gridTemplateColumns: `${leftPaneWidth}px ${SPLITTER_WIDTH}px minmax(0, 1fr)` }
      : undefined;

  return { hostRef: setHost, style, isResizing, startResize };
};
