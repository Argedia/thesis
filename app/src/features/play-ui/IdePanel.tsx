import { useRef, useState, useEffect, type ComponentType, type KeyboardEvent, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Button, Tooltip, TooltipTrigger } from "react-aria-components";
import { Play, Square, Trash2, type LucideProps } from "lucide-react";
import type { StructureSnapshot } from "@thesis/core-engine";
import type { EditorDocument, CompiledRoutine } from "../program-editor-core/types";
import { PlayEditorSurface } from "../../play-editor/PlayEditorSurface";
import type { DialogManager } from "./useDialogManager";
import { tutorialAnchorProps } from "../tutorial/anchors";
import { useIsCompactLayout } from "../../layout/useMediaQuery";

interface IdePanelProps {
  document: EditorDocument;
  activeRoutineCompiled: CompiledRoutine;
  runState: string;
  highlightedNodeId: string | null;
  breakpointNodeIds: string[];
  events: Array<{ stepId: string; type: string; structureId: string; value?: unknown }>;
  structures: StructureSnapshot[];
  lockedBlockIds?: string[];
  allowedOperations: string[];
  blockLimits?: Record<string, number>;
  onSetBlockLimit?: (limitKey: string, nextValue: number) => void;
  maxBlocksForActiveRoutine: number;
  maxBlocksForDisplay: number;
  outputMode: "hidden" | "runtime" | "diagnostics";
  visibleRoutineOperations: number;
  forceSidePaletteExpanded?: boolean;
  dialog: DialogManager;
  onToggleBreakpoint: (nodeId: string) => void;
  onChange: (document: EditorDocument) => void;
  onStatus: (message: string) => void;
  onSelectRoutine: (routineId: string) => void;
  onRenameRoutine: (routineId: string, currentName: string) => void;
  onCreateRoutine: () => void;
  disableCreateRoutine?: boolean;
  /**
   * Which program controls the topbar shows: everything, only editing actions
   * (when execution controls live elsewhere, e.g. a compact layout's bar), or none.
   */
  runActions?: "all" | "edit-only" | "none";
  disabledRunButtons?: boolean;
  onRun: () => void;
  onStep: () => void;
  onPause: () => void;
  onReset?: () => void;
  onClear: () => void;
  translateDiagnostic: (diagnostic: string) => string;
  status: string;
  headerActions?: ReactNode;
  topbarControls?: ReactNode;
  hideOutputBlocksCounter?: boolean;
  outputMetaControl?: ReactNode;
}

function RunIconButton({
  Icon,
  label,
  onClick,
  disabled,
  tutorialAnchorId
}: {
  Icon: ComponentType<LucideProps>;
  label: string;
  onClick: () => void;
  disabled?: boolean;
  tutorialAnchorId?: string;
}) {
  return (
    <TooltipTrigger delay={200} closeDelay={80}>
      <Button
        className={`ide-run-icon-button${disabled ? " is-disabled" : ""}`}
        aria-label={label}
        onPress={disabled ? undefined : onClick}
        isDisabled={disabled}
        {...(tutorialAnchorId ? tutorialAnchorProps(tutorialAnchorId) : {})}
      >
        <Icon size={16} />
      </Button>
      <Tooltip className="app-tooltip">{label}</Tooltip>
    </TooltipTrigger>
  );
}

function StepDebugIcon({ size = 16, strokeWidth = 2, ...props }: LucideProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      <path d="M5 6v12" />
      <path d="M8 12h7" />
      <path d="M12 8l4 4-4 4" />
      <circle cx="7" cy="18" r="1.6" fill="currentColor" stroke="none" />
    </svg>
  );
}

interface RunActionsProps {
  onRun?: () => void;
  onStep?: () => void;
  onPause?: () => void;
  onClear?: () => void;
  disabled?: boolean;
  className?: string;
}

/** Program controls; each button is shown only when its handler is given. */
export function RunActions({ onRun, onStep, onPause, onClear, disabled, className }: RunActionsProps) {
  const { t } = useTranslation();
  return (
    <div
      className={`ide-run-actions${className ? ` ${className}` : ""}`}
      {...(onRun ? tutorialAnchorProps("play-run-actions") : {})}
    >
      {onRun ? (
        <RunIconButton
          Icon={Play}
          label={t("actions.play")}
          onClick={onRun}
          disabled={disabled}
          tutorialAnchorId="play-run-button"
        />
      ) : null}
      {onStep ? (
        <RunIconButton
          Icon={StepDebugIcon}
          label={t("actions.step")}
          onClick={onStep}
          disabled={disabled}
          tutorialAnchorId="play-step-button"
        />
      ) : null}
      {onPause ? <RunIconButton Icon={Square} label={t("actions.stop")} onClick={onPause} disabled={disabled} /> : null}
      {onClear ? <RunIconButton Icon={Trash2} label={t("actions.clear")} onClick={onClear} disabled={disabled} /> : null}
    </div>
  );
}

export function IdePanel({
  document,
  activeRoutineCompiled,
  runState,
  highlightedNodeId,
  breakpointNodeIds,
  events,
  structures,
  lockedBlockIds,
  allowedOperations,
  blockLimits,
  onSetBlockLimit,
  maxBlocksForActiveRoutine,
  maxBlocksForDisplay,
  outputMode,
  visibleRoutineOperations,
  forceSidePaletteExpanded,
  dialog,
  disabledRunButtons,
  onToggleBreakpoint,
  onChange,
  onStatus,
  onSelectRoutine,
  onRenameRoutine,
  onCreateRoutine,
  disableCreateRoutine,
  runActions = "all",
  onRun,
  onStep,
  onPause,
  onReset: _onReset,
  onClear,
  translateDiagnostic,
  status,
  headerActions,
  topbarControls,
  hideOutputBlocksCounter,
  outputMetaControl
}: IdePanelProps) {
  const { t } = useTranslation();
  const routineTabsRef = useRef<HTMLDivElement | null>(null);
  const outputBodyRef = useRef<HTMLDivElement | null>(null);
  const isOutputVisible = outputMode !== "hidden";
  const isCompactLayout = useIsCompactLayout();
  // Compact screens keep the program visible; the output opens on demand.
  const [isOutputCollapsed, setIsOutputCollapsed] = useState(isCompactLayout);

  useEffect(() => {
    if (!isOutputCollapsed && outputBodyRef.current) {
      outputBodyRef.current.scrollTop = outputBodyRef.current.scrollHeight;
    }
  }, [events, isOutputCollapsed]);
  const addScriptLabel = t("actions.addScript");
  const outputToggleLabel = isOutputCollapsed ? t("board.expandOutput") : t("board.collapseOutput");
  const maxBlocksForSurface = Math.max(0, Math.floor(maxBlocksForActiveRoutine));
  const maxBlocksForCounter = Math.max(0, Math.floor(maxBlocksForDisplay));
  const blocksCounterTone =
    maxBlocksForCounter <= 0
      ? "green"
      : visibleRoutineOperations / maxBlocksForCounter > 0.8
        ? "red"
        : visibleRoutineOperations / maxBlocksForCounter > 0.5
          ? "yellow"
          : "green";

  const handleRoutineTabKeyDown = (event: KeyboardEvent<HTMLButtonElement>, currentIndex: number) => {
    const direction = event.key === "ArrowRight" || event.key === "ArrowDown"
      ? 1
      : event.key === "ArrowLeft" || event.key === "ArrowUp"
        ? -1
        : 0;
    const nextIndex = event.key === "Home"
      ? 0
      : event.key === "End"
        ? document.routines.length - 1
        : direction === 0
          ? currentIndex
          : (currentIndex + direction + document.routines.length) % document.routines.length;
    if (direction === 0 && event.key !== "Home" && event.key !== "End") return;

    event.preventDefault();
    const nextRoutine = document.routines[nextIndex];
    onSelectRoutine(nextRoutine.id);
    const tabs = Array.from(routineTabsRef.current?.querySelectorAll<HTMLButtonElement>('[role="tab"]') ?? []);
    tabs[nextIndex]?.focus();
  };

  return (
    <aside
      className="device-shell terminal-device"
      {...tutorialAnchorProps("editor-ide-panel")}
    >
      <div className="device-header terminal-header" {...tutorialAnchorProps("play-program-header")}>
        <span className="device-label">{t("board.programConsole")}</span>
        <div className="terminal-header-actions">
          {headerActions}
        </div>
      </div>

      <div className={`ide-shell${isOutputVisible ? " has-output" : ""}${isOutputVisible && isOutputCollapsed ? " output-collapsed" : ""}`}>
        <div className="ide-topbar">
          <div className="routine-strip ide-tabs ide-topbar-tabs">
            <div ref={routineTabsRef} className="routine-tablist" role="tablist" aria-label={t("board.programConsole")}>
            {document.routines.map((routine, index) => (
              <button
                key={routine.id}
                id={`routine-tab-${routine.id}`}
                type="button"
                role="tab"
                aria-selected={routine.id === document.activeRoutineId}
                aria-controls="editor-routine-panel"
                tabIndex={routine.id === document.activeRoutineId ? 0 : -1}
                className={`routine-chip${routine.id === document.activeRoutineId ? " active" : ""}`}
                disabled={runState === "running"}
                onClick={() => onSelectRoutine(routine.id)}
                onDoubleClick={() => onRenameRoutine(routine.id, routine.name)}
                onKeyDown={(event) => handleRoutineTabKeyDown(event, index)}
              >
                {routine.name}
              </button>
            ))}
            </div>
            {!disableCreateRoutine && (
              <TooltipTrigger delay={200} closeDelay={80}>
                <Button
                  className="routine-chip routine-chip-add"
                  aria-label={addScriptLabel}
                  isDisabled={runState === "running"}
                  onPress={onCreateRoutine}
                >
                  +
                </Button>
                <Tooltip className="app-tooltip">{addScriptLabel}</Tooltip>
              </TooltipTrigger>
            )}
          </div>
          <div className="ide-topbar-side">
            {topbarControls ? (
              <div className="ide-topbar-controls">
                {topbarControls}
              </div>
            ) : null}

            {runActions === "all" ? (
              <RunActions
                onRun={onRun}
                onStep={onStep}
                onPause={onPause}
                onClear={onClear}
                disabled={disabledRunButtons}
              />
            ) : runActions === "edit-only" ? (
              <RunActions onClear={onClear} disabled={disabledRunButtons} />
            ) : null}
          </div>
        </div>

        <div
          id="editor-routine-panel"
          className="ide-editor-frame"
          role="tabpanel"
          aria-labelledby={`routine-tab-${document.activeRoutineId}`}
          {...tutorialAnchorProps("play-program-surface")}
        >
          <PlayEditorSurface
            structures={structures}
            lockedBlockIds={lockedBlockIds}
            allowedOperations={allowedOperations}
            blockLimits={blockLimits}
            onSetBlockLimit={onSetBlockLimit}
            maxBlocks={maxBlocksForSurface}
            value={document}
            disabled={runState === "running"}
            forceSidePaletteExpanded={forceSidePaletteExpanded}
            highlightedNodeId={highlightedNodeId}
            diagnosticNodeIds={
              activeRoutineCompiled.diagnosticDetails
                ?.map((diagnostic) => diagnostic.nodeId)
                .filter((nodeId): nodeId is string => typeof nodeId === "string" && nodeId.length > 0) ?? []
            }
            breakpointNodeIds={breakpointNodeIds}
            onToggleBreakpoint={onToggleBreakpoint}
            onChange={onChange}
            onStatus={onStatus}
            onRequestTextInput={dialog.requestTextInput}
            onRequestSelectInput={dialog.requestSelectInput}
            onRequestDeclarationInput={dialog.requestDeclarationInput}
            onShowAlert={dialog.showAlert}
          />
          {!hideOutputBlocksCounter ? (
            <TooltipTrigger delay={200} closeDelay={80}>
              <div
                className={`ide-editor-block-counter ide-output-meta ide-output-meta--${blocksCounterTone}`}
                aria-label={t("board.blocksCountTooltip")}
              >
                {t("board.blocksCount", { count: visibleRoutineOperations, max: maxBlocksForCounter })}
              </div>
              <Tooltip className="app-tooltip">{t("board.blocksCountTooltip")}</Tooltip>
            </TooltipTrigger>
          ) : null}
        </div>

        {isOutputVisible ? (
          <div
            className={`ide-output-panel${isOutputCollapsed ? " collapsed" : ""}`}
            {...tutorialAnchorProps("play-output-panel")}
          >
            <div className="ide-output-tabs">
              <span className="ide-output-tab active">{t("board.output").toUpperCase()}</span>
              <TooltipTrigger delay={200} closeDelay={80}>
                <Button
                  className="ide-output-toggle"
                  aria-label={outputToggleLabel}
                  aria-expanded={!isOutputCollapsed}
                  aria-controls="ide-output-body"
                  onPress={() => setIsOutputCollapsed((previous) => !previous)}
                >
                  {isOutputCollapsed ? "▴" : "▾"}
                </Button>
                <Tooltip className="app-tooltip">{outputToggleLabel}</Tooltip>
              </TooltipTrigger>
              {outputMetaControl}
            </div>
            <div id="ide-output-body" ref={outputBodyRef} className="ide-output-body" hidden={isOutputCollapsed}>
              {outputMode === "diagnostics" ? (
                <>
                  <div className="ide-output-line console-status" {...tutorialAnchorProps("play-output-status")}>
                    {translateDiagnostic(status)}
                  </div>
                  {activeRoutineCompiled.diagnostics.length > 0 ? (
                    activeRoutineCompiled.diagnostics.map((d, i) => (
                      <div key={`${d}-${i}`} className="ide-output-line console-error">
                        <span className="console-badge badge-error">⚠️</span>
                        <span>{translateDiagnostic(d)}</span>
                      </div>
                    ))
                  ) : (
                    <div className="ide-output-line console-muted">{t("board.runHint")}</div>
                  )}
                </>
              ) : (
                <>
                  <div className="ide-output-line console-status" {...tutorialAnchorProps("play-output-status")}>
                    {translateDiagnostic(status)}
                  </div>
                  {events.length === 0 ? (
                    <div className="ide-output-line console-muted">{t("board.runHint")}</div>
                  ) : null}
                </>
              )}
            </div>
          </div>
        ) : null}
      </div>
    </aside>
  );
}
