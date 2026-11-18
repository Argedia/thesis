import { useState, useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { PuzzleBoard } from "@thesis/ui-editor";
import { getRunLineDelayMs } from "../settings/execution-speed";
import { Button, Tooltip, TooltipTrigger } from "react-aria-components";
import { RotateCcw, Settings2, Eye, EyeOff, ArrowDownNarrowWide, Hash, ListChecks } from "lucide-react";
import type { EngineEvent, StructureSnapshot } from "@thesis/core-engine";
import type { HeapObjectSnapshot, RuntimeVariableSnapshot } from "../play-session/types";
import type { StructureConfigClickPayload } from "@thesis/ui-editor";
import type { LevelConstraints, LevelVisualRule } from "@thesis/game-system";
import { tutorialAnchorProps } from "../tutorial/anchors";

interface BoardPanelProps {
  levelId: string;
  isCompleted: boolean;
  isShowingGoalPreview: boolean;
  onTogglePreview?: () => void;
  onPreviewPointerDown?: () => void;
  onPreviewPointerUp?: () => void;
  onPreviewPointerLeave?: () => void;
  onPreviewPointerCancel?: () => void;
  structures: StructureSnapshot[];
  goalState: StructureSnapshot[];
  variableSnapshots: RuntimeVariableSnapshot[];
  heapSnapshots: HeapObjectSnapshot[];
  events?: EngineEvent[];
  showStructureConfigActions?: boolean;
  onStructureConfigClick?: (payload: StructureConfigClickPayload) => void;
  onReset?: () => void;
  isRunning?: boolean;
  onAddStructure?: () => void;
  isConfigOpen?: boolean;
  onToggleConfig?: () => void;
  constraints?: LevelConstraints;
  missingRequiredOperations?: string[];
}

export function BoardPanel({
  levelId: _levelId,
  isCompleted,
  isShowingGoalPreview,
  onTogglePreview,
  onPreviewPointerDown,
  onPreviewPointerUp,
  onPreviewPointerLeave,
  onPreviewPointerCancel,
  structures,
  goalState,
  variableSnapshots,
  heapSnapshots,
  events = [],
  showStructureConfigActions = false,
  onStructureConfigClick,
  onReset,
  isRunning = false,
  onAddStructure,
  isConfigOpen = false,
  onToggleConfig,
  constraints,
  missingRequiredOperations = []
}: BoardPanelProps) {
  const { t } = useTranslation();
  const [isConsoleExpanded, setIsConsoleExpanded] = useState(true);
  const consoleBodyRef = useRef<HTMLDivElement | null>(null);
  const addStructureLabel = t("board.addStructure");
  const configureBoardLabel = t("board.configureBoard");
  const displayedStructures = isShowingGoalPreview ? goalState : structures;
  const sizeRules = (constraints?.rules?.filter((rule) => rule.kind === "size-bound") ?? [])
    .filter((bound) => bound.min !== undefined || bound.max !== undefined)
    .map((bound) => ({
      id: bound.structureId,
      bound,
      size: displayedStructures.find((structure) => structure.id === bound.structureId)?.values.length ?? 0
    }));
  const getValueDomain = (id: string): Extract<LevelVisualRule, { kind: "value-range" }> | undefined =>
    constraints?.rules?.find((rule): rule is Extract<LevelVisualRule, { kind: "value-range" }> => rule.kind === "value-range" && rule.structureId === id);
  const hasNoLargerRule = (id: string): boolean =>
    constraints?.rules?.some((rule) => rule.kind === "descending-stack" && rule.structureId === id) ?? false;
  const valueDomainRules = displayedStructures
    .map((structure) => ({ id: structure.id, domain: getValueDomain(structure.id) }))
    .filter(({ domain }) => domain?.numericOnly || domain?.min !== undefined || domain?.max !== undefined);
  const orderedStackRules = displayedStructures.filter(
    (structure) => structure.kind === "stack" && hasNoLargerRule(structure.id)
  );

  useEffect(() => {
    if (isConsoleExpanded && consoleBodyRef.current) {
      consoleBodyRef.current.scrollTop = consoleBodyRef.current.scrollHeight;
    }
  }, [events, isConsoleExpanded]);

  return (
    <section className="device-shell board-device" {...tutorialAnchorProps("editor-board-panel")}>
      <div className="device-header board-header" {...tutorialAnchorProps("play-board-header")}>
        <span className="device-label">{t("board.playBoard")}</span>
        <div className="board-header-actions">
          {onReset ? (
            <TooltipTrigger delay={200} closeDelay={80}>
              <Button
                className="board-preview-action board-icon-action"
                onPress={onReset}
                isDisabled={isRunning}
                aria-label={t("actions.reset")}
                {...tutorialAnchorProps("play-reset-button")}
              >
                <RotateCcw size={15} />
              </Button>
              <Tooltip className="app-tooltip">{t("actions.reset")}</Tooltip>
            </TooltipTrigger>
          ) : null}
          <button
            type="button"
            className={`board-preview-action board-icon-action${isShowingGoalPreview ? " is-active" : ""}`}
            aria-label={isShowingGoalPreview ? t("common.hideResult") : t("common.previewResult")}
            aria-pressed={isShowingGoalPreview}
            title={isShowingGoalPreview ? t("common.hideResult") : t("common.previewResult")}
            {...tutorialAnchorProps("play-preview-goal")}
            onClick={onTogglePreview}
            onPointerDown={onPreviewPointerDown}
            onPointerUp={onPreviewPointerUp}
            onPointerLeave={onPreviewPointerLeave}
            onPointerCancel={onPreviewPointerCancel}
          >
            {isShowingGoalPreview ? <EyeOff size={15} /> : <Eye size={15} />}
          </button>
          {onToggleConfig ? (
            <TooltipTrigger delay={200} closeDelay={80}>
              <Button
                {...tutorialAnchorProps("editor-board-config-button")}
                className={`board-preview-action board-icon-action board-config-action${isConfigOpen ? " is-active" : ""}`}
                onPress={onToggleConfig}
                aria-label={configureBoardLabel}
                aria-expanded={isConfigOpen}
                aria-controls="editor-board-config-panel"
              >
                <Settings2 size={15} />
              </Button>
              <Tooltip className="app-tooltip">{configureBoardLabel}</Tooltip>
            </TooltipTrigger>
          ) : null}
        </div>
      </div>

      <div className="board-surface">
        <div className="board-surface-grid" />
        <div className="board-visual-panel" {...tutorialAnchorProps("play-board-visual")}>
          {showStructureConfigActions && onStructureConfigClick && !isShowingGoalPreview ? structures.map((structure) => (
            <button
              key={`keyboard-config-${structure.id}`}
              type="button"
              className="board-structure-keyboard-action"
              onClick={(event) => {
                const rect = event.currentTarget.getBoundingClientRect();
                onStructureConfigClick({ structureId: structure.id, clientX: rect.left + rect.width / 2, clientY: rect.bottom });
              }}
            >
              {t("board.configureStructure", { id: structure.id })}
            </button>
          )) : null}
          {sizeRules.length > 0 ? (
            <div className="board-size-rules" aria-label={t("board.sizeRules")}>
              {sizeRules.map(({ id, bound, size }) => {
                const maxForMeter = bound.max ?? Math.max(bound.min ?? 0, size, 1);
                const fill = Math.min(100, (size / Math.max(maxForMeter, 1)) * 100);
                return (
                  <div className="board-size-rule" key={id}>
                    <span className="board-size-rule-id">{id}</span>
                    <div className="board-size-rule-meter" aria-hidden="true"><span style={{ width: `${fill}%` }} /></div>
                    <span className="board-size-rule-value">
                      {size} {bound.min !== undefined ? `≥${bound.min}` : ""}{bound.min !== undefined && bound.max !== undefined ? " · " : ""}{bound.max !== undefined ? `≤${bound.max}` : ""}
                    </span>
                  </div>
                );
              })}
            </div>
          ) : null}
          {valueDomainRules.length > 0 || orderedStackRules.length > 0 ? (
            <div className="board-rule-cues" aria-label={t("board.activeRules")}>
              {valueDomainRules.map(({ id, domain }) => (
                <div className="board-domain-cue" key={`domain-${id}`} title={t("board.valueDomainRule", { id })}>
                  <span className="board-rule-cue-id">{id}</span>
                  <Hash size={14} aria-hidden="true" />
                  {domain?.min !== undefined || domain?.max !== undefined ? (
                    <>
                      <div className="board-domain-rail" aria-hidden="true"><span /></div>
                      <span className="board-domain-limit">{domain.min ?? "−∞"}</span>
                      <span className="board-domain-limit">{domain.max ?? "∞"}</span>
                    </>
                  ) : null}
                </div>
              ))}
              {orderedStackRules.map((structure) => (
                <div className="board-order-cue" key={`order-${structure.id}`} title={t("board.descendingStackRule", { id: structure.id })}>
                  <span className="board-rule-cue-id">{structure.id}</span>
                  <ArrowDownNarrowWide size={16} aria-hidden="true" />
                  <span className="board-order-bars" aria-hidden="true"><i /><i /><i /></span>
                </div>
              ))}
            </div>
          ) : null}
          {missingRequiredOperations.length > 0 ? (
            <div className="board-required-operations" aria-label={t("board.requiredOperations")}>
              {missingRequiredOperations.map((operation) => <span key={operation}><ListChecks size={14} aria-hidden="true" />{operation}</span>)}
            </div>
          ) : null}
          {onAddStructure ? (
            <div className="board-canvas-actions">
              <TooltipTrigger delay={200} closeDelay={80}>
                <Button
                  className="board-preview-action board-icon-action board-add-structure-action"
                  onPress={onAddStructure}
                  aria-label={addStructureLabel}
                >
                  +
                </Button>
                <Tooltip className="app-tooltip">{addStructureLabel}</Tooltip>
              </TooltipTrigger>
            </div>
          ) : null}
          <PuzzleBoard
            structures={displayedStructures}
            variables={isShowingGoalPreview ? [] : variableSnapshots}
            heapObjects={isShowingGoalPreview ? [] : heapSnapshots}
            events={isShowingGoalPreview ? [] : events}
            showStructureConfigActions={showStructureConfigActions}
            onStructureConfigClick={onStructureConfigClick}
            stepDurationMs={getRunLineDelayMs()}
            isPreview={isShowingGoalPreview}
          />
        </div>

        {(() => {
          const displayEvents = events.filter(e => e.type !== "STRUCTURE_UPDATED");
          const getOpLabel = (event: EngineEvent): string => {
            const parts = event.stepId.split("-");
            const op = parts.length >= 2 ? parts[1] : null;
            return op ? op.toUpperCase() : event.type.replace("_", " ");
          };
          const getOpSlug = (event: EngineEvent): string => {
            const parts = event.stepId.split("-");
            const op = parts.length >= 2 ? parts[1] : null;
            return op ? `op-${op}` : event.type.toLowerCase().replace("_", "-");
          };
          const last = displayEvents[displayEvents.length - 1];
          return (
            <div className={`board-console${isConsoleExpanded ? " expanded" : ""}`}>
              {isConsoleExpanded ? (
                <div ref={consoleBodyRef} className="board-console-body">
                  {displayEvents.map((event, i) => (
                    <div key={`${event.stepId}-${event.type}-${i}`} className="ide-output-line console-event">
                      <span className="console-step">#{i + 1}</span>
                      <span className="console-structure">{event.structureId}</span>
                      <span className="console-muted">–</span>
                      <span className={`console-badge badge-${getOpSlug(event)}`}>{getOpLabel(event)}</span>
                      {event.value !== undefined ? <span className="console-value">({String(event.value)})</span> : null}
                    </div>
                  ))}
                </div>
              ) : null}
              <div className="board-console-bar" onClick={() => setIsConsoleExpanded(p => !p)}>
                {last ? (
                  <>
                    <span className="board-console-struct">{last.structureId}</span>
                    <span className="console-muted">–</span>
                    <span className={`console-badge badge-${getOpSlug(last)}`}>{getOpLabel(last)}</span>
                    {last.value !== undefined ? <span className="board-console-value">({String(last.value)})</span> : null}
                    <span className="board-console-count">{t("board.eventsCount", { count: displayEvents.length })}</span>
                  </>
                ) : <span className="board-console-empty">{t("board.noEvents")}</span>}
                <span className="board-console-toggle">{isConsoleExpanded ? "▾" : "▴"}</span>
              </div>
            </div>
          );
        })()}
      </div>
    </section>
  );
}
