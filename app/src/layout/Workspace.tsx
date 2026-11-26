import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { REVEAL_REQUEST_EVENT } from "./reveal";
import { usePanelResize } from "./usePanelResize";
import { useIsCompactLayout } from "./useMediaQuery";

export interface WorkspacePane {
  id: string;
  label: string;
  icon: ReactNode;
  content: ReactNode;
}

interface WorkspaceProps {
  /** Primary (left) and secondary (right) panes. */
  panes: readonly [WorkspacePane, WorkspacePane];
  /** localStorage key used to remember the split ratio on wide screens. */
  splitStorageKey: string;
  /** Accessible name for the pane switcher shown on compact screens. */
  switcherLabel: string;
  /** Controlled active pane for compact screens; defaults to the first pane. */
  activePaneId?: string;
  onActivePaneChange?: (paneId: string) => void;
  /** Controls placed next to the pane switcher on compact screens. */
  compactActions?: ReactNode;
  className?: string;
}

/**
 * Two work panes that sit side by side with a draggable divider on wide
 * screens and collapse into one pane at a time, switched from a bottom bar,
 * on compact screens. Panes stay mounted in both modes so their state
 * survives switching tabs or rotating the device.
 */
export function Workspace({
  panes,
  splitStorageKey,
  switcherLabel,
  activePaneId: controlledActivePaneId,
  onActivePaneChange,
  compactActions,
  className
}: WorkspaceProps) {
  const isCompact = useIsCompactLayout();
  const idPrefix = useId();
  const rootRef = useRef<HTMLElement | null>(null);
  const tabRefs = useRef(new Map<string, HTMLButtonElement>());
  const [uncontrolledActivePaneId, setUncontrolledActivePaneId] = useState(panes[0].id);
  const activePaneId = controlledActivePaneId ?? uncontrolledActivePaneId;
  const split = usePanelResize(!isCompact, splitStorageKey);

  const activatePane = (paneId: string) => {
    setUncontrolledActivePaneId(paneId);
    onActivePaneChange?.(paneId);
  };
  const activatePaneRef = useRef(activatePane);
  activatePaneRef.current = activatePane;

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const handleRevealRequest = (event: Event) => {
      const pane = (event.target as Element | null)?.closest<HTMLElement>("[data-workspace-pane]");
      const paneId = pane?.dataset.workspacePane;
      if (paneId && pane.parentElement === root) {
        activatePaneRef.current(paneId);
      }
    };
    root.addEventListener(REVEAL_REQUEST_EVENT, handleRevealRequest);
    return () => root.removeEventListener(REVEAL_REQUEST_EVENT, handleRevealRequest);
  }, []);

  const handleTabKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const offset = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
    if (offset === 0) return;
    event.preventDefault();
    const next = panes[(index + offset + panes.length) % panes.length];
    activatePane(next.id);
    tabRefs.current.get(next.id)?.focus();
  };

  const tabId = (paneId: string) => `${idPrefix}-tab-${paneId}`;
  const panelId = (paneId: string) => `${idPrefix}-pane-${paneId}`;

  const renderPane = (pane: WorkspacePane) => {
    const isHidden = isCompact && pane.id !== activePaneId;
    return (
      <div
        key={pane.id}
        id={panelId(pane.id)}
        className="workspace-pane"
        data-workspace-pane={pane.id}
        {...(isCompact ? { role: "tabpanel", "aria-labelledby": tabId(pane.id) } : {})}
        hidden={isHidden}
      >
        {pane.content}
      </div>
    );
  };

  const setRootRef = (element: HTMLElement | null) => {
    rootRef.current = element;
    split.hostRef(element);
  };

  return (
    <section
      ref={setRootRef}
      className={[
        "workspace",
        isCompact ? "workspace--compact" : "workspace--split",
        split.isResizing ? "is-resizing" : "",
        className ?? ""
      ].filter(Boolean).join(" ")}
      style={split.style}
    >
      {renderPane(panes[0])}
      {!isCompact ? (
        <div
          key="divider"
          className="workspace-divider"
          role="separator"
          aria-orientation="vertical"
          onPointerDown={split.startResize}
        />
      ) : null}
      {renderPane(panes[1])}
      {isCompact ? (
        <div key="bar" className="workspace-bar">
          <div className="workspace-tabs" role="tablist" aria-label={switcherLabel}>
            {panes.map((pane, index) => {
              const isActive = pane.id === activePaneId;
              return (
                <button
                  key={pane.id}
                  ref={(element) => {
                    if (element) tabRefs.current.set(pane.id, element);
                    else tabRefs.current.delete(pane.id);
                  }}
                  id={tabId(pane.id)}
                  type="button"
                  role="tab"
                  className="workspace-tab"
                  aria-selected={isActive}
                  aria-controls={panelId(pane.id)}
                  tabIndex={isActive ? 0 : -1}
                  onClick={() => activatePane(pane.id)}
                  onKeyDown={(event) => handleTabKeyDown(event, index)}
                >
                  <span className="workspace-tab-icon" aria-hidden="true">{pane.icon}</span>
                  <span className="workspace-tab-label">{pane.label}</span>
                </button>
              );
            })}
          </div>
          {compactActions ? <div className="workspace-actions">{compactActions}</div> : null}
        </div>
      ) : null}
    </section>
  );
}
