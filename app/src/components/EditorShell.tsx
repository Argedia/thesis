import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, Code2, LayoutGrid } from "lucide-react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Button, Input, Label, TextField, Tooltip, TooltipTrigger } from "react-aria-components";
import { Button as AppButton } from "./ui/Button";
import { IconButton } from "./ui/IconButton";
import { TextInput } from "./ui/TextInput";
import { TextArea } from "./ui/TextArea";
import { StatusMessage } from "./ui/StatusMessage";
import type { BuilderOperation } from "../features/program-editor-core/types";
import {
  LEVEL_FORMAT_VERSION,
  LEVEL_OPERATIONS,
  createOperationPolicy,
  getPermittedOperationsFromPolicy,
  type LevelDefinition,
  type LevelDifficulty,
  type LevelOperation,
  type LevelOperationPolicy,
  type LevelOperationState,
  type LevelVisualRule,
  type StructureTag
} from "@thesis/game-system";
import {
  localLevelRepository,
  progressRepository,
  publishingLevelRepository
} from "../backend";
import {
  addRoutine,
  compileEditorDocument,
  deserializeProgramDocument,
  createEditorDocument,
  projectDocumentToEditorBlocks,
  projectProgramToEditorBlocks,
  renameRoutine,
  setActiveRoutineId,
  serializeProgramDocument
} from "../features/program-editor-core";
import { Screen, type StructureConfigClickPayload } from "@thesis/ui-editor";
import type { DataNodeInput, StructureSnapshot } from "@thesis/core-engine";
import { parseLevelDefinition } from "@thesis/storage";
import type { RuntimeVariableSnapshot } from "../features/play-session/types";
import { APP_ROUTES, buildEditorDraftRoute } from "../types/routes";
import { t as translate, translateOperationName } from "../i18n-helpers";
import { getAppLanguage } from "../i18n";
import { IdePanel } from "../features/play-ui/IdePanel";
import { BoardPanel } from "../features/play-ui/BoardPanel";
import { useDialogManager } from "../features/play-ui/useDialogManager";
import { AppDialogs } from "../features/play-ui/AppDialogs";
import { Workspace } from "../layout/Workspace";
import { tutorialAnchorProps } from "../features/tutorial/anchors";
import {
  createDefaultBlockLimits,
  type BlockLimitKey
} from "../play-editor/block-limits";
import { countEditorBlocks } from "../play-editor/block-count";
import { formatLevelDocument, formatLevelScriptWithRules, parseLevelScript, rewriteLevelScriptRules, toLevelVisualRules, validateLevelScriptRules, visualRulesMatch } from "../features/level-validation";
import type {
  LevelEditorDraftSnapshot,
  StructureDraft
} from "../features/level-editor-drafts/types";
import { projectRulesToDrafts } from "../features/level-editor-drafts/rules";
import { getOperationPolicyGroups } from "../features/level-editor-drafts/operation-policy";
import { levelToDraftSnapshot, mergeSourceLevel } from "../features/level-editor-drafts/level-document";
import { parseCommunityLevelText } from "../features/community-levels/import-level";
import {
  getEditorDraftRecord,
  saveEditorDraftRecord
} from "../features/level-editor-drafts/storage";

const toDraftTestLevelId = (signature: string): string => {
  let hash = 0;
  for (let index = 0; index < signature.length; index += 1) {
    hash = (Math.imul(31, hash) + signature.charCodeAt(index)) | 0;
  }
  return `__draft_test__${(hash >>> 0).toString(36)}`;
};

const STRUCTURE_COLORS: Record<StructureTag, string> = {
  stack: "#f6b457",
  queue: "#8ec5ff",
  list: "#bfa5ff",
  "doubly-linked-list": "#7cc9b5",
  "circular-list": "#ff9f7a"
};

const parseJsonValues = (raw: string): DataNodeInput[] | null => {
  try {
    const parsed: unknown = JSON.parse(raw);
    const isScalar = (value: unknown): value is string | number | boolean =>
      typeof value === "string" || typeof value === "boolean" || (typeof value === "number" && Number.isFinite(value));
    if (!Array.isArray(parsed) || !parsed.every((item: unknown) => {
      if (isScalar(item)) return true;
      if (!item || typeof item !== "object" || !("value" in item) || !isScalar(item.value)) return false;
      const node = item as { color?: unknown; autoTaint?: unknown };
      return (node.color === undefined || typeof node.color === "string") && (node.autoTaint === undefined || typeof node.autoTaint === "boolean");
    })) return null;
    return parsed as DataNodeInput[];
  } catch { return null; }
};

const parseValues = (raw: string): DataNodeInput[] => {
  if (raw.trim().startsWith("[")) return parseJsonValues(raw) ?? [];
  return raw
    .split(",")
    .map((chunk) => chunk.trim())
    .filter((chunk) => chunk.length > 0)
    .map((token) => {
      const lower = token.toLowerCase();
      if (lower === "true") return true;
      if (lower === "false") return false;
      if (/^-?\d+(\.\d+)?$/.test(token)) {
        return Number(token);
      }
      if ((token.startsWith("\"") && token.endsWith("\"")) || (token.startsWith("'") && token.endsWith("'"))) {
        return token.slice(1, -1);
      }
      return token;
    });
};

const slugifyLevelId = (name: string): string =>
  name
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

const normalizeDifficultyScore = (value: unknown): number => {
  if (typeof value === "number" && Number.isFinite(value)) {
    return Math.max(0, Math.min(5, Number(value.toFixed(1))));
  }
  if (value === "easy") return 1.5;
  if (value === "medium") return 3.0;
  if (value === "hard") return 4.5;
  return 2.5;
};

const buildSnapshots = (
  drafts: StructureDraft[],
  mode: "initial" | "goal"
): StructureSnapshot[] =>
  drafts
    .filter((draft) => draft.id.trim().length > 0)
    .map((draft) => ({
      id: draft.id.trim(),
      kind: draft.kind,
      values: parseValues(mode === "initial" ? draft.initialValues : draft.goalValues),
      properties: {
        color: draft.color.trim() || STRUCTURE_COLORS[draft.kind],
        nodeAutoTaint: false
      }
    }));

const buildLevelDefinition = (options: {
  id: string;
  title: string;
  description: string;
  author: string;
  difficulty: LevelDifficulty;
  maxSteps: number;
  allowAdditionalRoutines: boolean;
  maxRoutineCount: number;
  maxBlocksGlobal: number;
  maxBlocksByRoutine: Record<string, number>;
  drafts: StructureDraft[];
  operationPolicy: LevelOperationPolicy;
  blockLimits: Record<BlockLimitKey, number>;
  noLargerOnSmallerEnabled: boolean;
  valueDomainNumericOnly: boolean;
  valueDomainMinRaw: string;
  valueDomainMaxRaw: string;
  lockStarterBlocks: boolean;
  validatorSource: string;
  sourceLevel?: LevelDefinition;
  sourceDocumentSnapshot?: string;
  document: ReturnType<typeof createEditorDocument>;
}): LevelDefinition => {
  const initialState = buildSnapshots(options.drafts, "initial");
  const goalState = buildSnapshots(options.drafts, "goal");
  const structuresUsed = [...new Set(options.drafts.map((draft) => draft.kind))];
  const structureOrder = initialState.map((structure) => structure.id);
  const sizeRules = options.drafts
    .map((draft) => {
      const minRaw = draft.minSize ?? "";
      const maxRaw = draft.maxSize ?? "";
      const min = Number(minRaw);
      const max = Number(maxRaw);
      return {
        id: draft.id.trim(),
        ...(minRaw.trim().length > 0 && Number.isFinite(min) && min >= 0 ? { min: Math.floor(min) } : {}),
        ...(maxRaw.trim().length > 0 && Number.isFinite(max) && max >= 0 ? { max: Math.floor(max) } : {})
      };
    })
    .filter((entry) => entry.id.length > 0 && (entry.min !== undefined || entry.max !== undefined))
    .map(({ id, min, max }) => ({ kind: "size-bound" as const, structureId: id, ...(min !== undefined ? { min } : {}), ...(max !== undefined ? { max } : {}) }));

  const minValue =
    options.valueDomainMinRaw.trim().length > 0
      ? Number(options.valueDomainMinRaw)
      : undefined;
  const maxValue =
    options.valueDomainMaxRaw.trim().length > 0
      ? Number(options.valueDomainMaxRaw)
      : undefined;
  const resolvedMinValue = Number.isFinite(minValue) ? minValue : undefined;
  const resolvedMaxValue = Number.isFinite(maxValue) ? maxValue : undefined;
  const globalValueRange =
    options.valueDomainNumericOnly ||
    resolvedMinValue !== undefined ||
    resolvedMaxValue !== undefined
      ? {
          ...(options.valueDomainNumericOnly ? { numericOnly: true } : {}),
          ...(resolvedMinValue !== undefined ? { min: resolvedMinValue } : {}),
          ...(resolvedMaxValue !== undefined ? { max: resolvedMaxValue } : {})
        }
      : undefined;
  const localRules = options.drafts.flatMap((draft) => {
    const structureId = draft.id.trim();
    if (!structureId) return [];
    const rules: Array<
      | { kind: "value-range"; structureId: string; numericOnly?: boolean; min?: number; max?: number }
      | { kind: "descending-stack"; structureId: string }
    > = [];
    if (draft.overrideValueDomain) {
      const min = Number(draft.valueDomainMinRaw);
      const max = Number(draft.valueDomainMaxRaw);
      if (draft.valueDomainNumericOnly || (draft.valueDomainMinRaw.trim() && Number.isFinite(min)) || (draft.valueDomainMaxRaw.trim() && Number.isFinite(max))) {
        rules.push({ kind: "value-range", structureId, ...(draft.valueDomainNumericOnly ? { numericOnly: true } : {}), ...(draft.valueDomainMinRaw.trim() && Number.isFinite(min) ? { min } : {}), ...(draft.valueDomainMaxRaw.trim() && Number.isFinite(max) ? { max } : {}) });
      }
    } else if (globalValueRange) {
      rules.push({ kind: "value-range", structureId, ...globalValueRange });
    }
    if (draft.kind === "stack" && (draft.overrideNoLargerOnSmaller ? draft.noLargerOnSmallerEnabled : options.noLargerOnSmallerEnabled)) {
      rules.push({ kind: "descending-stack", structureId });
    }
    return rules;
  });
  const visualRules = [...sizeRules, ...localRules];
  let rules = visualRules;
  if (options.validatorSource.trim()) {
    try {
      const program = parseLevelScript(options.validatorSource);
      if (program.hasRulesBlock) rules = validateLevelScriptRules(program, initialState);
    } catch {
      // Editor diagnostics handle invalid source. Keep visual draft preview usable.
    }
  }

  const generated: LevelDefinition = {
    schemaVersion: LEVEL_FORMAT_VERSION,
    id: options.id,
    title: options.title,
    initialState,
    goalState,
    constraints: {
      operationPolicy: options.operationPolicy,
      blockLimits: options.blockLimits,
      maxSteps: options.maxSteps,
      allowAdditionalRoutines: options.allowAdditionalRoutines,
      maxRoutineCount: options.maxRoutineCount,
      maxBlocksGlobal: options.maxBlocksGlobal,
      maxBlocksByRoutine: options.maxBlocksByRoutine,
      ...(rules.length > 0 ? { rules } : {})
    },
    playLayout: {
      panelOrder: ["board", "steps", "timeline"],
      initialPanel: "board"
    },
    editorLayout: {
      structureOrder,
      leftPanel: "palette",
      rightPanel: "inspector",
      bottomPanel: "timeline",
      openTabs: ["canvas", "preview"]
    },
    metadata: {
      catalog: "community",
      source: "my-levels",
      structuresUsed,
      difficulty: options.difficulty,
      author: options.author || translate("preview.communityBuilder"),
      description: options.description || translate("editorShell.defaultDescription"),
      contentLanguage: getAppLanguage()
    },
    ...(options.validatorSource.trim().length > 0
      ? {
          validatorProgram: {
            language: "levelscript" as const,
            languageVersion: 1 as const,
            source: options.validatorSource
          }
        }
      : {}),
    tooling: {
      availableStructures: [...new Set(options.drafts.map((draft) => draft.kind))],
      advancedToolsEnabled: false,
      starterDocumentJson: JSON.stringify(serializeProgramDocument(options.document)),
      lockStarterBlocks: options.lockStarterBlocks
    }
  };
  return options.sourceLevel
    ? mergeSourceLevel(options.sourceLevel, generated, options.drafts, options.sourceDocumentSnapshot === JSON.stringify(serializeProgramDocument(options.document)))
    : generated;
};

export interface EditorShellProps {}

interface ToggleSwitchProps {
  checked: boolean;
  onChange: (next: boolean) => void;
  ariaLabel: string;
}

function ToggleSwitch({ checked, onChange, ariaLabel }: ToggleSwitchProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      className={`toggle-switch-ra${checked ? " is-selected" : ""}`}
      onClick={() => onChange(!checked)}
    >
      <span className="toggle-switch-ra-indicator" aria-hidden="true" />
    </button>
  );
}

export function EditorShell(_props: EditorShellProps) {
  const { t } = useTranslation();
  const { draftId } = useParams<{ draftId: string }>();
  const location = useLocation();
  const navigate = useNavigate();
  const dialog = useDialogManager();
  const returnTo =
    typeof (location.state as { returnTo?: unknown } | null)?.returnTo === "string"
      ? (location.state as { returnTo: string }).returnTo
      : APP_ROUTES.editor;
  const [draftName, setDraftName] = useState(t("editorShell.untitledLevel"));
  const [isBootstrapped, setIsBootstrapped] = useState(false);
  const [description, setDescription] = useState("");
  const [author, setAuthor] = useState("");
  const [difficulty, setDifficulty] = useState<LevelDifficulty>(2.5);
  const [maxSteps, setMaxSteps] = useState(99);
  const [allowAdditionalRoutines, setAllowAdditionalRoutines] = useState(false);
  const [maxRoutineCount, setMaxRoutineCount] = useState(8);
  const [maxBlocksGlobal, setMaxBlocksGlobal] = useState(99);
  const [maxBlocksByRoutine, setMaxBlocksByRoutine] = useState<Record<string, number>>({});
  const [savedLevelId, setSavedLevelId] = useState("");
  const [savedLevelTitle, setSavedLevelTitle] = useState("");
  const [structureDrafts, setStructureDrafts] = useState<StructureDraft[]>([]);
  const [operationPolicy, setOperationPolicy] = useState<LevelOperationPolicy>(() =>
    createOperationPolicy("forbidden")
  );
  const [blockLimits, setBlockLimits] = useState<Record<BlockLimitKey, number>>(() =>
    createDefaultBlockLimits(0)
  );
  const [noLargerOnSmallerEnabled, setNoLargerOnSmallerEnabled] = useState(false);
  const [valueDomainNumericOnly, setValueDomainNumericOnly] = useState(false);
  const [valueDomainMinRaw, setValueDomainMinRaw] = useState("");
  const [valueDomainMaxRaw, setValueDomainMaxRaw] = useState("");
  const [lockStarterBlocks, setLockStarterBlocks] = useState(false);
  const [validatorSource, setValidatorSource] = useState("");
  const [sourceLevel, setSourceLevel] = useState<LevelDefinition | undefined>();
  const [sourceDocumentSnapshot, setSourceDocumentSnapshot] = useState<string | undefined>();
  const [fullLevelSource, setFullLevelSource] = useState("");
  const [fullLevelDirty, setFullLevelDirty] = useState(false);
  const validatorSourceRef = useRef<HTMLTextAreaElement | null>(null);
  const [selectedRuleKey, setSelectedRuleKey] = useState<string | null>(null);
  const pendingVisualRuleSyncRef = useRef(false);
  const lastVisualRuleSourceRef = useRef<string | null>(null);
  const [statusMessage, setStatusMessage] = useState(t("editorShell.readyStatus"));
  const [isSaving, setIsSaving] = useState(false);
  const [isGoalPreview, setIsGoalPreview] = useState(false);
  const [isConfigOpen, setIsConfigOpen] = useState(false);
  const [selectedStructureIndex, setSelectedStructureIndex] = useState<number | null>(null);
  const [document, setDocument] = useState(createEditorDocument());
  const [breakpointNodeIds, setBreakpointNodeIds] = useState<string[]>([]);
  const [outputMode] = useState<"hidden" | "runtime" | "diagnostics">("diagnostics");
  const [completedLevelIds, setCompletedLevelIds] = useState<string[]>([]);
  const previewVariables: RuntimeVariableSnapshot[] = [];
  const boardShellRef = useRef<HTMLElement | null>(null);
  const structureConfigOverlayRef = useRef<HTMLDivElement | null>(null);
  const ignoreNextOutsideCloseRef = useRef(false);
  const [structureConfigAnchor, setStructureConfigAnchor] = useState<{
    clientX: number;
    clientY: number;
  } | null>(null);
  const [structureConfigOverlayPosition, setStructureConfigOverlayPosition] = useState<{
    left: number;
    top: number;
  } | null>(null);

  const applySnapshot = (snapshot: LevelEditorDraftSnapshot, preserveFullSource = false) => {
    setSourceLevel(snapshot.sourceLevel);
    setSourceDocumentSnapshot(snapshot.sourceDocumentSnapshot);
    if (!preserveFullSource) {
      setFullLevelSource(snapshot.fullLevelSource ?? "");
      setFullLevelDirty(snapshot.fullLevelDirty ?? false);
    }
    const savedDrafts = snapshot.structureDrafts ?? [];
    let sourceRules: LevelVisualRule[] | null = null;
    if (snapshot.validatorSource?.trim()) {
      try {
        const program = parseLevelScript(snapshot.validatorSource);
        if (program.hasRulesBlock) sourceRules = validateLevelScriptRules(program, buildSnapshots(savedDrafts, "initial"));
      } catch {
        // Keep the saved controls and source intact until the author fixes diagnostics.
      }
    }
    setDescription(snapshot.description ?? "");
    setAuthor(snapshot.author ?? "");
    setDifficulty(normalizeDifficultyScore(snapshot.difficulty));
    setMaxSteps(snapshot.maxSteps ?? 99);
    setAllowAdditionalRoutines(snapshot.allowAdditionalRoutines ?? false);
    setMaxRoutineCount(snapshot.maxRoutineCount ?? 8);
    setMaxBlocksGlobal(snapshot.maxBlocksGlobal ?? 99);
    setMaxBlocksByRoutine(snapshot.maxBlocksByRoutine ?? {});
    setStructureDrafts(sourceRules ? projectRulesToDrafts(savedDrafts, sourceRules) : savedDrafts);
    setOperationPolicy(snapshot.operationPolicy ?? createOperationPolicy("forbidden"));
    setBlockLimits(snapshot.blockLimits ?? createDefaultBlockLimits(0));
    setNoLargerOnSmallerEnabled(sourceRules ? false : snapshot.noLargerOnSmallerEnabled ?? false);
    setValueDomainNumericOnly(sourceRules ? false : snapshot.valueDomainNumericOnly ?? false);
    setValueDomainMinRaw(sourceRules ? "" : snapshot.valueDomainMinRaw ?? "");
    setValueDomainMaxRaw(sourceRules ? "" : snapshot.valueDomainMaxRaw ?? "");
    setLockStarterBlocks(snapshot.lockStarterBlocks ?? false);
    setValidatorSource(snapshot.validatorSource ?? "");
    setBreakpointNodeIds([]);
    try {
      const parsedDocument = JSON.parse(snapshot.documentJson);
      setDocument(deserializeProgramDocument(parsedDocument));
    } catch {
      setDocument(createEditorDocument());
    }
  };

  useEffect(() => {
    if (!draftId) {
      navigate(APP_ROUTES.editor, { replace: true });
      return;
    }
    const record = getEditorDraftRecord(draftId);
    if (!record) {
      navigate(APP_ROUTES.editor, { replace: true });
      return;
    }
    setDraftName(record.name);
    setSavedLevelId(record.publishedLevelId ?? "");
    setSavedLevelTitle(record.name);
    applySnapshot(record.snapshot);
    setIsBootstrapped(true);
  }, [draftId, navigate]);

  const setOperationState = (
    operation: LevelOperation,
    state: LevelOperationState
  ) => {
    setOperationPolicy((previous) => ({ ...previous, [operation]: state }));
  };

  const queueVisualRuleSync = () => {
    try {
      const program = parseLevelScript(validatorSource);
      if (validatorSource !== lastVisualRuleSourceRef.current) {
        validateLevelScriptRules(program, buildSnapshots(structureDrafts, "initial"));
      }
      pendingVisualRuleSyncRef.current = program.hasRulesBlock;
    } catch {
      // Preserve incomplete or semantically invalid author code verbatim.
      pendingVisualRuleSyncRef.current = false;
    }
  };

  const addStructure = async () => {
    const structureKindOptions: Array<{ value: StructureTag; label: string }> = [
      { value: "stack", label: t("structures.stack") },
      { value: "queue", label: t("structures.queue") },
      { value: "list", label: t("structures.list") },
      { value: "doubly-linked-list", label: t("structures.doubly-linked-list") },
      { value: "circular-list", label: t("structures.circular-list") }
    ];
    const selectedKind = await dialog.requestSelectInput({
      title: t("editorShell.selectStructure"),
      initialValue: "stack",
      options: structureKindOptions
    });
    if (!selectedKind) {
      return;
    }
    queueVisualRuleSync();
    setStructureDrafts((previous) => {
      const nextKind = selectedKind as StructureTag;
      const next = [
        ...previous,
        {
          id: `S${previous.length + 1}`,
          kind: nextKind,
          color: STRUCTURE_COLORS[nextKind],
          initialValues: "",
          goalValues: "",
          minSize: "",
          maxSize: "",
          overrideNoLargerOnSmaller: false,
          noLargerOnSmallerEnabled: true,
          overrideValueDomain: false,
          valueDomainNumericOnly: false,
          valueDomainMinRaw: "",
          valueDomainMaxRaw: ""
        }
      ];
      setSelectedStructureIndex(next.length - 1);
      return next;
    });
  };

  const updateStructure = (index: number, patch: Partial<StructureDraft>) => {
    if (Object.keys(patch).some((key) => !["initialValues", "goalValues", "color"].includes(key))) {
      queueVisualRuleSync();
    }
    setStructureDrafts((previous) =>
      previous.map((draft, draftIndex) => {
        if (draftIndex !== index) return draft;
        const next = { ...draft, ...patch };
        if (patch.kind) {
          next.color = STRUCTURE_COLORS[patch.kind];
        }
        return next;
      })
    );
  };

  const removeStructure = (index: number) => {
    queueVisualRuleSync();
    setStructureDrafts((previous) => previous.filter((_, draftIndex) => draftIndex !== index));
    setSelectedStructureIndex((previous) => {
      if (previous === null) return null;
      if (previous === index) return null;
      if (previous > index) return previous - 1;
      return previous;
    });
  };

  const selectedStructureDraft =
    selectedStructureIndex !== null ? structureDrafts[selectedStructureIndex] ?? null : null;
  const operationGroups = getOperationPolicyGroups(structureDrafts, operationPolicy);
  const hasSelectedStructureOverrides = selectedStructureDraft
    ? selectedStructureDraft.overrideNoLargerOnSmaller || selectedStructureDraft.overrideValueDomain
    : false;

  const createLevelFromCurrentDraft = (id: string, title: string, source = validatorSource): LevelDefinition =>
    buildLevelDefinition({
      id,
      title,
      description: description.trim(),
      author: author.trim(),
      difficulty,
      maxSteps,
      allowAdditionalRoutines,
      maxRoutineCount,
      maxBlocksGlobal,
      maxBlocksByRoutine,
      drafts: structureDrafts,
      operationPolicy,
      blockLimits,
      noLargerOnSmallerEnabled,
      valueDomainNumericOnly,
      valueDomainMinRaw,
      valueDomainMaxRaw,
      lockStarterBlocks,
      validatorSource: source,
      sourceLevel,
      sourceDocumentSnapshot,
      document
    });

  const createSnapshotFromCurrentState = (): LevelEditorDraftSnapshot => ({
    sourceLevel,
    sourceDocumentSnapshot,
    ...(fullLevelDirty ? { fullLevelSource, fullLevelDirty } : {}),
    description,
    author,
    difficulty,
    maxSteps,
    allowAdditionalRoutines,
    maxRoutineCount,
    maxBlocksGlobal,
    maxBlocksByRoutine,
    structureDrafts,
    operationPolicy,
    blockLimits,
    noLargerOnSmallerEnabled,
    valueDomainNumericOnly,
    valueDomainMinRaw,
    valueDomainMaxRaw,
    lockStarterBlocks,
    validatorSource,
    documentJson: JSON.stringify(serializeProgramDocument(document))
  });

  const calculateStructureConfigOverlayPosition = (anchor: {
    clientX: number;
    clientY: number;
  }): { left: number; top: number } | null => {
    const shell = boardShellRef.current;
    if (!shell) {
      return null;
    }
    const shellRect = shell.getBoundingClientRect();
    const margin = 12;
    const anchorX = anchor.clientX - shellRect.left;
    const anchorY = anchor.clientY - shellRect.top;
    const fallbackWidth = Math.min(420, Math.max(220, shellRect.width - margin * 2));
    const overlayWidth = structureConfigOverlayRef.current?.offsetWidth ?? fallbackWidth;
    const overlayHeight = structureConfigOverlayRef.current?.offsetHeight ?? 280;
    const minLeft = margin;
    const maxLeft = Math.max(minLeft, shellRect.width - overlayWidth - margin);
    const minTop = margin;
    const maxTop = Math.max(minTop, shellRect.height - overlayHeight - margin);
    let left = anchorX - overlayWidth - 16;
    if (left < minLeft) {
      left = anchorX + 16;
    }
    left = Math.min(maxLeft, Math.max(minLeft, left));
    const top = Math.min(maxTop, Math.max(minTop, anchorY - overlayHeight + 28));
    return { left, top };
  };

  const repositionStructureConfigOverlay = (anchor: {
    clientX: number;
    clientY: number;
  } | null) => {
    if (!anchor) {
      setStructureConfigOverlayPosition(null);
      return;
    }
    const nextPosition = calculateStructureConfigOverlayPosition(anchor);
    if (!nextPosition) {
      return;
    }
    setStructureConfigOverlayPosition(nextPosition);
  };

  const handleStructureConfigClick = useCallback((payload: StructureConfigClickPayload) => {
    ignoreNextOutsideCloseRef.current = true;
    const structureId = payload.structureId;
    const targetIndex = structureDrafts.findIndex(
      (draft) => draft.id.trim() === structureId
    );
    if (targetIndex >= 0) {
      setSelectedStructureIndex((previous) => (previous === targetIndex ? null : targetIndex));
      setStructureConfigAnchor({ clientX: payload.clientX, clientY: payload.clientY });
    }
  }, [structureDrafts]);

  useEffect(() => {
    if (selectedStructureIndex === null) {
      setStructureConfigAnchor(null);
      setStructureConfigOverlayPosition(null);
      return;
    }
    const onPointerDown = (event: PointerEvent) => {
      if (ignoreNextOutsideCloseRef.current) {
        ignoreNextOutsideCloseRef.current = false;
        return;
      }

      const target = event.target as Node | null;
      if (!target) {
        return;
      }
      if (structureConfigOverlayRef.current?.contains(target)) {
        return;
      }
      setSelectedStructureIndex(null);
    };

    window.addEventListener("pointerdown", onPointerDown);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown);
    };
  }, [selectedStructureIndex]);

  useEffect(() => {
    setMaxBlocksByRoutine((previous) => {
      let changed = false;
      const next: Record<string, number> = { ...previous };
      document.routines.forEach((routine) => {
        if (next[routine.id] === undefined) {
          next[routine.id] = 99;
          changed = true;
        }
      });
      return changed ? next : previous;
    });
  }, [document.routines]);

  useEffect(() => {
    if (selectedStructureIndex === null || !structureConfigAnchor) {
      return;
    }
    const rafId = window.requestAnimationFrame(() => {
      repositionStructureConfigOverlay(structureConfigAnchor);
    });
    const onResize = () => repositionStructureConfigOverlay(structureConfigAnchor);
    window.addEventListener("resize", onResize);
    window.visualViewport?.addEventListener("resize", onResize);
    const shell = boardShellRef.current;
    const resizeObserver =
      shell
        ? new ResizeObserver(() => repositionStructureConfigOverlay(structureConfigAnchor))
        : null;
    if (resizeObserver && shell) {
      resizeObserver.observe(shell);
    }
    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener("resize", onResize);
      window.visualViewport?.removeEventListener("resize", onResize);
      resizeObserver?.disconnect();
    };
  }, [selectedStructureIndex, structureConfigAnchor, selectedStructureDraft]);

  useEffect(() => {
    let cancelled = false;
    const loadProgress = async () => {
      try {
        const progress = await progressRepository.loadProgress();
        if (!cancelled) {
          setCompletedLevelIds(progress.completedLevelIds);
        }
      } catch {
        if (!cancelled) {
          setCompletedLevelIds([]);
        }
      }
    };
    void loadProgress();
    const refresh = () => {
      void loadProgress();
    };
    window.addEventListener("focus", refresh);
    window.document.addEventListener("visibilitychange", refresh);
    return () => {
      cancelled = true;
      window.removeEventListener("focus", refresh);
      window.document.removeEventListener("visibilitychange", refresh);
    };
  }, []);

  const draftLevel = useMemo(
    () => createLevelFromCurrentDraft(savedLevelId.trim() || sourceLevel?.id || "__draft_level__", savedLevelTitle.trim() || sourceLevel?.title || t("editorShell.levelInEditing")),
    [
      author,
      blockLimits,
      description,
      difficulty,
      allowAdditionalRoutines,
      maxBlocksByRoutine,
      maxBlocksGlobal,
      maxRoutineCount,
      maxSteps,
      noLargerOnSmallerEnabled,
      operationPolicy,
      savedLevelId,
      savedLevelTitle,
      structureDrafts,
      valueDomainMaxRaw,
      valueDomainMinRaw,
      valueDomainNumericOnly,
      lockStarterBlocks,
      validatorSource,
      sourceLevel,
      sourceDocumentSnapshot,
      document
    ]
  );
  useEffect(() => {
    if (fullLevelDirty || !isBootstrapped) return;
    try {
      setFullLevelSource(formatLevelDocument(parseLevelDefinition(draftLevel)));
    } catch {
      // The individual visual or validator diagnostics explain incomplete drafts.
    }
  }, [draftLevel, fullLevelDirty, isBootstrapped]);
  useEffect(() => {
    if (!pendingVisualRuleSyncRef.current) return;
    pendingVisualRuleSyncRef.current = false;
    if (!validatorSource.trim()) return;
    try {
      const program = parseLevelScript(validatorSource);
      if (!program.hasRulesBlock) return;
      const visualRules = createLevelFromCurrentDraft(draftLevel.id, draftLevel.title, "").constraints.rules ?? [];
      if (!visualRulesMatch(toLevelVisualRules(program.rules), visualRules)) {
        const updatedSource = rewriteLevelScriptRules(validatorSource, visualRules);
        lastVisualRuleSourceRef.current = updatedSource;
        setValidatorSource(updatedSource);
      }
    } catch {
      // Never rewrite incomplete or invalid source while the author is editing it.
    }
  }, [structureDrafts, noLargerOnSmallerEnabled, valueDomainNumericOnly, valueDomainMinRaw, valueDomainMaxRaw, validatorSource, draftLevel.id, draftLevel.title]);
  const draftTestSignature = useMemo(
    () =>
      JSON.stringify({
        initialState: draftLevel.initialState,
        goalState: draftLevel.goalState,
        constraints: draftLevel.constraints,
        tooling: draftLevel.tooling,
        validatorProgram: draftLevel.validatorProgram
      }),
    [draftLevel]
  );
  const draftTestLevelId = useMemo(() => toDraftTestLevelId(draftTestSignature), [draftTestSignature]);
  const isDraftSolvedByCreator = completedLevelIds.includes(draftTestLevelId);

  const validatorDiagnostic = useMemo(() => {
    if (!validatorSource.trim()) return null;
    try {
      validateLevelScriptRules(parseLevelScript(validatorSource), buildSnapshots(structureDrafts, "initial"));
      return null;
    } catch (error) {
      return error instanceof Error ? error.message : t("editorShell.validatorSyntaxError");
    }
  }, [validatorSource, structureDrafts, t]);
  const fullLevelDiagnostic = useMemo(() => {
    if (!fullLevelDirty) return null;
    try {
      levelToDraftSnapshot(parseCommunityLevelText(fullLevelSource));
      return null;
    } catch (error) {
      return error instanceof Error ? error.message : t("editorShell.fullLevelInvalid");
    }
  }, [fullLevelDirty, fullLevelSource, t]);
  const updateFullLevelSource = (source: string) => {
    setFullLevelSource(source);
    setFullLevelDirty(true);
    try {
      const level = parseCommunityLevelText(source);
      const snapshot = levelToDraftSnapshot(level);
      applySnapshot(snapshot, true);
      setDraftName(level.title);
    } catch {
      // Keep the last valid visual draft while the author completes the document.
    }
  };
  const parsedValidatorProgram = useMemo(() => {
    if (validatorDiagnostic || !validatorSource.trim()) return null;
    return parseLevelScript(validatorSource);
  }, [validatorDiagnostic, validatorSource]);
  const parsedValidatorRules = parsedValidatorProgram?.rules ?? [];
  const selectValidatorRuleSource = (line: number, column: number, key: string) => {
    const textarea = validatorSourceRef.current;
    if (!textarea) return;
    const lines = validatorSource.split("\n");
    const lineStart = lines.slice(0, Math.max(0, line - 1)).reduce((length, item) => length + item.length + 1, 0);
    const start = lineStart + column - 1;
    textarea.focus();
    textarea.setSelectionRange(start, lineStart + (lines[line - 1]?.length ?? 0));
    textarea.scrollTop = Math.max(0, (line - 2) * 20);
    setSelectedRuleKey(key);
  };
  const selectRuleFromSource = (position: number) => {
    const before = validatorSource.slice(0, position);
    const line = before.split("\n").length;
    const column = position - before.lastIndexOf("\n");
    const rule = parsedValidatorRules.filter((item) => item.location.line === line && item.location.column <= column).at(-1);
    setSelectedRuleKey(rule ? `${rule.kind}-${rule.structureId}-${rule.location.line}-${rule.location.column}` : null);
  };
  const syncVisualRulesToSource = () => {
    const program = validatorSource.trim()
      ? parseLevelScript(validatorSource)
      : { kind: "validator-program" as const, name: "Level", hasRulesBlock: false, rules: [], hooks: [] };
    const visualRules = createLevelFromCurrentDraft(draftLevel.id, draftLevel.title, "").constraints.rules ?? [];
    setValidatorSource(validatorSource.trim() ? rewriteLevelScriptRules(validatorSource, visualRules) : formatLevelScriptWithRules(program, visualRules));
  };
  const applyRulesToVisual = (rules: LevelVisualRule[]) => {
    setNoLargerOnSmallerEnabled(false);
    setValueDomainNumericOnly(false);
    setValueDomainMinRaw("");
    setValueDomainMaxRaw("");
    setStructureDrafts((drafts) => projectRulesToDrafts(drafts, rules));
  };
  const updateValidatorSource = (source: string) => {
    lastVisualRuleSourceRef.current = null;
    setValidatorSource(source);
    try {
      const program = parseLevelScript(source);
      if (program.hasRulesBlock) {
        applyRulesToVisual(validateLevelScriptRules(program, buildSnapshots(structureDrafts, "initial")));
      }
    } catch {
      // Preserve partially typed source and the last valid visual settings.
    }
  };
  const hasInvalidStructureSizeBounds = structureDrafts.some((draft) => {
    const minRaw = draft.minSize ?? "";
    const maxRaw = draft.maxSize ?? "";
    const min = Number(minRaw);
    const max = Number(maxRaw);
    return minRaw.trim().length > 0 && maxRaw.trim().length > 0 &&
      Number.isFinite(min) && Number.isFinite(max) && min > max;
  });
  const hasInvalidStructureValues = structureDrafts.some((draft) =>
    [draft.initialValues, draft.goalValues].some((raw) => raw.trim().startsWith("[") && parseJsonValues(raw) === null)
  );
  const canSave = !isSaving && isBootstrapped;
  const canPublish = canSave && !validatorDiagnostic && !fullLevelDiagnostic && !hasInvalidStructureSizeBounds && !hasInvalidStructureValues;
  const disabledRunButtons = true;
  const canPlay = !isSaving && isBootstrapped && !validatorDiagnostic && !fullLevelDiagnostic && !hasInvalidStructureSizeBounds && !hasInvalidStructureValues;
  const compiledProgram = useMemo(() => compileEditorDocument(document), [document]);
  const activeRoutineCompiled =
    compiledProgram.routines[document.activeRoutineId] ?? compiledProgram;
  const totalDocumentBlocks = useMemo(
    () =>
      document.routines.reduce(
        (acc, routine) => acc + countEditorBlocks(projectProgramToEditorBlocks(routine.program)),
        0
      ),
    [document]
  );
  const visibleRoutineOperations = useMemo(
    () => countEditorBlocks(projectDocumentToEditorBlocks(document)),
    [document]
  );
  const activeRoutineLimit = Math.max(
    0,
    Math.floor(maxBlocksByRoutine[document.activeRoutineId] ?? 99)
  );
  const otherRoutineBlocks = Math.max(0, totalDocumentBlocks - visibleRoutineOperations);
  const effectiveActiveRoutineBlockLimit = allowAdditionalRoutines
    ? Math.max(0, Math.floor(maxBlocksGlobal) - otherRoutineBlocks)
    : activeRoutineLimit;
  const effectiveDisplayBlockLimit = allowAdditionalRoutines
    ? Math.max(0, Math.floor(maxBlocksGlobal))
    : activeRoutineLimit;
  const canCreateMoreRoutinesInEditor = allowAdditionalRoutines
    ? document.routines.length < Math.max(1, Math.floor(maxRoutineCount))
    : true;

  const persistDraft = (patch?: Partial<{
    name: string;
    publishedAt: string;
    publishedLevelId: string;
  }>) => {
    if (!draftId) return;
    const previous = getEditorDraftRecord(draftId);
    const nextName = patch?.name ?? draftName ?? previous?.name ?? t("editorShell.untitledLevel");
    saveEditorDraftRecord({
      id: draftId,
      name: nextName,
      updatedAt: new Date().toISOString(),
      publishedAt: patch?.publishedAt ?? previous?.publishedAt,
      publishedLevelId: patch?.publishedLevelId ?? previous?.publishedLevelId,
      snapshot: createSnapshotFromCurrentState()
    });
    setDraftName(nextName);
  };

  const handleSaveDraft = async () => {
    if (!canSave || isSaving || !draftId) {
      return;
    }
    persistDraft();
    setStatusMessage(t("editorShell.savedLocally"));
  };

  const handlePublish = async () => {
    if (!canPublish || isSaving || !draftId) return;
    persistDraft();
    if (!isDraftSolvedByCreator) {
      const draftLevelToTest = createLevelFromCurrentDraft(draftTestLevelId, t("editorShell.testDraftName"));
      try {
        await localLevelRepository.importLevel(draftLevelToTest);
        setStatusMessage(t("editorShell.mustSolveToPublish"));
        navigate(`${APP_ROUTES.play}/${draftTestLevelId}`, { state: { returnTo: buildEditorDraftRoute(draftId ?? "") } });
      } catch (error) {
        setStatusMessage(error instanceof Error ? error.message : t("editorShell.prepareDraftError"));
      }
      return;
    }
    const requestedName = await dialog.requestTextInput({
      title: t("drafts.newLevelPrompt"),
      initialValue: savedLevelTitle || draftName || "",
      validate: (value) => (value.trim() ? null : t("drafts.nameRequired"))
    });
    if (requestedName === null) {
      return;
    }

    const title = requestedName.trim();
    const normalizedId = slugifyLevelId(title) || `level-${Date.now()}`;
    const levelToSave = createLevelFromCurrentDraft(normalizedId, title);

    setIsSaving(true);
    try {
      await publishingLevelRepository.importLevel(levelToSave);
      setSavedLevelId(levelToSave.id);
      setSavedLevelTitle(levelToSave.title);
      persistDraft({
        name: title,
        publishedAt: new Date().toISOString(),
        publishedLevelId: levelToSave.id
      });
      setStatusMessage(t("editorShell.publishedStatus", { id: levelToSave.id }));
    } catch (error) {
      setStatusMessage(error instanceof Error ? error.message : t("editorShell.publishError"));
    } finally {
      setIsSaving(false);
    }
  };

  const handlePlayDraft = async () => {
    if (!canPlay) {
      return;
    }
    persistDraft();
    const draftLevelToTest = createLevelFromCurrentDraft(draftTestLevelId, t("editorShell.testDraftName"));
    try {
      await localLevelRepository.importLevel(draftLevelToTest);
      setStatusMessage(t("editorShell.preparedToPublish"));
      navigate(`${APP_ROUTES.play}/${draftTestLevelId}`, { state: { returnTo: buildEditorDraftRoute(draftId ?? "") } });
    } catch (error) {
      setStatusMessage(error instanceof Error ? error.message : t("editorShell.prepareDraftError"));
    }
  };

  const handleCreateRoutine = async () => {
    if (!canCreateMoreRoutinesInEditor) {
      setStatusMessage(t("editorShell.scriptLimitReached", { count: maxRoutineCount }));
      return;
    }
    const nextName = await dialog.requestTextInput({
      title: t("editorShell.scriptNamePrompt"),
      initialValue: t("editorShell.scriptDefaultName")
    });
    if (nextName === null) return;
    setDocument((previous) => {
      const nextDocument = addRoutine(previous, nextName.trim() || t("editorShell.scriptDefaultName"));
      const newestRoutine = nextDocument.routines[nextDocument.routines.length - 1];
      if (newestRoutine) {
        setMaxBlocksByRoutine((prev) =>
          prev[newestRoutine.id] !== undefined ? prev : { ...prev, [newestRoutine.id]: 99 }
        );
      }
      return nextDocument;
    });
  };

  const handleRenameRoutine = async (routineId: string, currentName: string) => {
    const nextName = await dialog.requestTextInput({
      title: t("editorShell.renameScript"),
      initialValue: currentName
    });
    if (nextName === null) return;
    setDocument((previous) => renameRoutine(previous, routineId, nextName.trim() || currentName));
  };

  const toggleBreakpoint = (nodeId: string) => {
    setBreakpointNodeIds((previous) =>
      previous.includes(nodeId)
        ? previous.filter((id) => id !== nodeId)
        : [...previous, nodeId]
    );
  };

  const handleExport = (format: "json" | "levelscript") => {
    if (validatorDiagnostic || fullLevelDiagnostic || hasInvalidStructureSizeBounds || hasInvalidStructureValues) {
      setStatusMessage(fullLevelDiagnostic ?? t(validatorDiagnostic ? "editorShell.validatorMustBeValid" : hasInvalidStructureValues ? "editorShell.invalidStructureValues" : "editorShell.sizeBoundsInvalid"));
      return;
    }
    try {
      const level = parseLevelDefinition(draftLevel);
      const filenameBase = slugifyLevelId(draftName || "level") || "level";
      const payload = format === "json" ? JSON.stringify(level, null, 2) : formatLevelDocument(level);
      const blob = new Blob([payload], { type: format === "json" ? "application/json;charset=utf-8" : "text/plain;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const anchor = window.document.createElement("a");
      anchor.href = url;
      anchor.download = `${filenameBase}.${format}`;
      window.document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
      setStatusMessage(t("editorShell.exportSuccess"));
    } catch (error) {
      setStatusMessage(error instanceof Error ? error.message : t("editorShell.publishError"));
    }
  };

  return (
    <Screen mode="editor">
      <div className="editor-shell">
        {!isBootstrapped ? (
          <StatusMessage className="level-editor-status">{t("editorShell.loadingDraft")}</StatusMessage>
        ) : null}
        <div className="topbar primary-screen-topbar level-editor-actions">
          <div className="level-editor-actions-left">
            <IconButton
              className="back-link back-link--icon"
              icon={<ArrowLeft size={20} aria-hidden="true" />}
              label={t("editorShell.backToDrafts")}
              onClick={() => navigate(returnTo)}
            />
            <div className="level-editor-title-group">
              <p className="eyebrow">{t("menu.editor")}</p>
              <h1>{draftName}</h1>
            </div>
          </div>
          <div
            className="level-editor-actions-right"
            {...tutorialAnchorProps("editor-actions")}
          >
            <span className={`mini-tag ${savedLevelId ? "is-published" : "is-draft"}`}>
              {savedLevelId ? t("drafts.publishedBadge") : t("drafts.draftBadge")}
            </span>
            <AppButton size="sm" variant="secondary" disabled={!isBootstrapped || Boolean(validatorDiagnostic || fullLevelDiagnostic)} onClick={() => handleExport("json")}>
              {t("editorShell.exportJson")}
            </AppButton>
            <AppButton size="sm" variant="secondary" disabled={!isBootstrapped || Boolean(validatorDiagnostic || fullLevelDiagnostic)} onClick={() => handleExport("levelscript")}>
              {t("editorShell.exportLevelScript")}
            </AppButton>
            <AppButton
              size="sm"
              variant="secondary"
              disabled={!canPlay}
              onClick={() => {
                if (!canPlay) return;
                void handlePlayDraft();
              }}
            >
              {t("editorShell.testLevel")}
            </AppButton>
            <AppButton size="sm" variant="secondary" disabled={!canSave || isSaving} onClick={() => void handleSaveDraft()}>
              {t("editorShell.save")}
            </AppButton>
            <AppButton size="sm" variant="primary" isLoading={isSaving} disabled={!canPublish || isSaving} onClick={() => void handlePublish()}>
              {isSaving ? t("editorShell.publishing") : t("editorShell.publish")}
            </AppButton>
          </div>
        </div>

        <Workspace
          className="level-editor-stage"
          splitStorageKey="panel-split-ratio"
          switcherLabel={t("board.workspaceSwitcher")}
          panes={[
            {
              id: "code",
              label: t("board.codeTab"),
              icon: <Code2 size={18} />,
              content: (
                <IdePanel
                  document={document}
                  activeRoutineCompiled={activeRoutineCompiled}
                  runState="idle"
                  highlightedNodeId={null}
                  breakpointNodeIds={breakpointNodeIds}
                  events={[]}
                  structures={draftLevel.initialState}
                  allowedOperations={[...LEVEL_OPERATIONS]}
                  blockLimits={blockLimits}
                  onSetBlockLimit={(limitKey, nextValue) => {
                    const normalized = Math.max(0, Math.floor(nextValue));
                    setBlockLimits((previous) => ({ ...previous, [limitKey as BlockLimitKey]: normalized }));
                  }}
                  maxBlocksForActiveRoutine={effectiveActiveRoutineBlockLimit}
                  maxBlocksForDisplay={effectiveDisplayBlockLimit}
                  outputMode={outputMode}
                  visibleRoutineOperations={visibleRoutineOperations}
                  dialog={dialog}
                  status={statusMessage}
                  onToggleBreakpoint={toggleBreakpoint}
                  onChange={(nextDocument) => setDocument(nextDocument)}
                  onStatus={(msg) => setStatusMessage(msg)}
                  onSelectRoutine={(routineId) =>
                    setDocument((previous) => setActiveRoutineId(previous, routineId))
                  }
                  onRenameRoutine={handleRenameRoutine}
                  onCreateRoutine={handleCreateRoutine}
                  disableCreateRoutine={!canCreateMoreRoutinesInEditor}
                  runActions="none"
                  disabledRunButtons
                  onRun={() => setStatusMessage(t("editorShell.runHint"))}
                  onStep={() => setStatusMessage(t("editorShell.stepHint"))}
                  onPause={() => setStatusMessage(t("editorShell.pauseHint"))}
                  onReset={() => {
                    setDocument(createEditorDocument());
                    setBreakpointNodeIds([]);
                    setStatusMessage(t("editorShell.resetStatus"));
                  }}
                  onClear={() => {
                    setDocument(createEditorDocument());
                    setBreakpointNodeIds([]);
                    setStatusMessage(t("editorShell.programCleared"));
                  }}
                  translateDiagnostic={(diagnostic) => diagnostic}
                  hideOutputBlocksCounter
                  topbarControls={
                    <div className="script-limit-controls-inline">
                      <div className="script-limit-inline-toggle">
                        <span>{t("editorShell.freeScripts")}</span>
                        <ToggleSwitch
                          ariaLabel={t("editorShell.allowAdditionalRoutinesAriaLabel")}
                          checked={allowAdditionalRoutines}
                          onChange={setAllowAdditionalRoutines}
                        />
                      </div>
                      {allowAdditionalRoutines ? (
                        <TextField className="script-limit-inline-field">
                          <Label>{t("editorShell.maxScripts")}</Label>
                          <Input
                            type="number"
                            min={1}
                            value={maxRoutineCount}
                            onChange={(event) =>
                              setMaxRoutineCount(Math.max(1, Number(event.target.value) || 1))
                            }
                          />
                        </TextField>
                      ) : null}
                      <div className="script-limit-inline-toggle">
                        <span>{t("editorShell.lockStarterBlocks")}</span>
                        <ToggleSwitch
                          ariaLabel={t("editorShell.lockStarterBlocksAriaLabel")}
                          checked={lockStarterBlocks}
                          onChange={setLockStarterBlocks}
                        />
                      </div>
                    </div>
                  }
                  outputMetaControl={
                    allowAdditionalRoutines ? (
                      <TextField className="script-limit-inline-field script-limit-output-field">
                        <Label>{t("editorShell.globalBlocks")}</Label>
                        <Input
                          type="number"
                          min={0}
                          value={maxBlocksGlobal}
                          onChange={(event) =>
                            setMaxBlocksGlobal(Math.max(0, Number(event.target.value) || 0))
                          }
                        />
                      </TextField>
                    ) : (
                      <TextField className="script-limit-inline-field script-limit-output-field">
                        <Label>{t("editorShell.scriptBlocks")}</Label>
                        <Input
                          type="number"
                          min={0}
                          value={activeRoutineLimit}
                          onChange={(event) => {
                            const nextValue = Math.max(0, Number(event.target.value) || 0);
                            setMaxBlocksByRoutine((previous) => ({
                              ...previous,
                              [document.activeRoutineId]: nextValue
                            }));
                          }}
                        />
                      </TextField>
                    )
                  }
                />
              )
            },
            {
              id: "board",
              label: t("board.boardTab"),
              icon: <LayoutGrid size={18} />,
              content: (
                <section className="level-editor-board-shell" ref={boardShellRef}>
                  <BoardPanel
                    levelId={draftLevel.id}
                    isCompleted={false}
                    isShowingGoalPreview={isGoalPreview}
                    onTogglePreview={() => setIsGoalPreview((previous) => !previous)}
                    structures={draftLevel.initialState}
                    goalState={draftLevel.goalState}
                    variableSnapshots={isGoalPreview ? [] : previewVariables}
                    heapSnapshots={[]}
                    showStructureConfigActions
                    onStructureConfigClick={handleStructureConfigClick}
                    onAddStructure={() => void addStructure()}
                    isConfigOpen={isConfigOpen}
                    onToggleConfig={() => setIsConfigOpen((previous) => !previous)}
                    constraints={draftLevel.constraints}
                  />
                  {selectedStructureDraft ? (
                    <aside
                      className="level-editor-structure-config-overlay"
                      ref={structureConfigOverlayRef}
                      style={{
                        left: `${structureConfigOverlayPosition?.left ?? 12}px`,
                        top: `${structureConfigOverlayPosition?.top ?? 12}px`
                      }}
                    >
                      <div className="level-editor-config-body">
                        <div className="structure-draft-card">
                          <div className="structure-draft-header">
                            <strong>{selectedStructureDraft.id || t("editorShell.structureDefaultName", { index: selectedStructureIndex! + 1 })}</strong>
                            <div className="level-editor-inline-actions">
                              <TooltipTrigger delay={200} closeDelay={80}>
                                <Button
                                  className="icon-only-button icon-only-button-danger"
                                  aria-label={t("editorShell.deleteStructure")}
                                  onPress={() => removeStructure(selectedStructureIndex!)}
                                >
                                  🗑
                                </Button>
                                <Tooltip className="app-tooltip">{t("editorShell.deleteStructure")}</Tooltip>
                              </TooltipTrigger>
                            </div>
                          </div>
                          <div className="structure-draft-fields">
                            <label>
                              {t("editorShell.name")}
                              <TextInput
                                value={selectedStructureDraft.id}
                                onChange={(event) =>
                                  updateStructure(selectedStructureIndex!, { id: event.target.value })
                                }
                              />
                            </label>
                            <label>
                              {t("editorShell.initial")}
                              <TextInput
                                value={selectedStructureDraft.initialValues}
                                onChange={(event) =>
                                  updateStructure(selectedStructureIndex!, {
                                    initialValues: event.target.value
                                  })
                                }
                                placeholder="1,2,3"
                              />
                            </label>
                            <label>
                              {t("editorShell.goal")}
                              <TextInput
                                value={selectedStructureDraft.goalValues}
                                onChange={(event) =>
                                  updateStructure(selectedStructureIndex!, { goalValues: event.target.value })
                                }
                                placeholder="3,2,1"
                              />
                            </label>
                            <label>
                              {t("editorShell.minSize")}
                              <TextInput
                                type="number"
                                min={0}
                                value={selectedStructureDraft.minSize ?? ""}
                                onChange={(event) => updateStructure(selectedStructureIndex!, { minSize: event.target.value })}
                                placeholder={t("editorShell.noMinimum")}
                              />
                            </label>
                            <label>
                              {t("editorShell.maxSize")}
                              <TextInput
                                type="number"
                                min={0}
                                value={selectedStructureDraft.maxSize ?? ""}
                                onChange={(event) => updateStructure(selectedStructureIndex!, { maxSize: event.target.value })}
                                placeholder={t("editorShell.noMaximum")}
                              />
                            </label>
                            {hasInvalidStructureSizeBounds ? (
                              <p role="alert">{t("editorShell.sizeBoundsInvalid")}</p>
                            ) : null}
                            {hasInvalidStructureValues ? (
                              <p role="alert">{t("editorShell.invalidStructureValues")}</p>
                            ) : null}
                          </div>
                          <div className="permissions-block-list">
                            <div className="switch-line">
                              <span>{t("editorShell.overrideRules")}</span>
                              <ToggleSwitch
                                ariaLabel={t("editorShell.overrideRules")}
                                checked={hasSelectedStructureOverrides}
                                onChange={(isSelected) =>
                                  updateStructure(selectedStructureIndex!, {
                                    overrideNoLargerOnSmaller: isSelected
                                      ? selectedStructureDraft.overrideNoLargerOnSmaller || !selectedStructureDraft.overrideValueDomain
                                      : false,
                                    overrideValueDomain: isSelected ? selectedStructureDraft.overrideValueDomain : false
                                  })
                                }
                              />
                            </div>
                            {hasSelectedStructureOverrides ? (
                              <>
                                <div className="switch-line">
                                  <span>{t("editorShell.overrideNoLarger")}</span>
                                  <ToggleSwitch
                                    ariaLabel={t("editorShell.overrideNoLargerAriaLabel")}
                                    checked={selectedStructureDraft.overrideNoLargerOnSmaller}
                                    onChange={(isSelected) =>
                                      updateStructure(selectedStructureIndex!, {
                                        overrideNoLargerOnSmaller: isSelected
                                      })
                                    }
                                  />
                                </div>
                                {selectedStructureDraft.overrideNoLargerOnSmaller ? (
                                  <div className="switch-line">
                                    <span>{t("editorShell.structureRuleActive")}</span>
                                    <ToggleSwitch
                                      ariaLabel={t("editorShell.structureRuleActive")}
                                      checked={selectedStructureDraft.noLargerOnSmallerEnabled}
                                      onChange={(isSelected) =>
                                        updateStructure(selectedStructureIndex!, {
                                          noLargerOnSmallerEnabled: isSelected
                                        })
                                      }
                                    />
                                  </div>
                                ) : null}
                                <div className="switch-line">
                                  <span>{t("editorShell.overrideValueDomain")}</span>
                                  <ToggleSwitch
                                    ariaLabel={t("editorShell.overrideValueDomainAriaLabel")}
                                    checked={selectedStructureDraft.overrideValueDomain}
                                    onChange={(isSelected) =>
                                      updateStructure(selectedStructureIndex!, {
                                        overrideValueDomain: isSelected
                                      })
                                    }
                                  />
                                </div>
                                {selectedStructureDraft.overrideValueDomain ? (
                                  <>
                                    <div className="switch-line">
                                      <span>{t("editorShell.numericOnly")}</span>
                                      <ToggleSwitch
                                        ariaLabel={t("editorShell.numericOnlyLocal")}
                                        checked={selectedStructureDraft.valueDomainNumericOnly}
                                        onChange={(isSelected) =>
                                          updateStructure(selectedStructureIndex!, {
                                            valueDomainNumericOnly: isSelected
                                          })
                                        }
                                      />
                                    </div>
                                    <label>
                                      {t("editorShell.localMin")}
                                      <TextInput
                                        type="number"
                                        value={selectedStructureDraft.valueDomainMinRaw}
                                        onChange={(event) =>
                                          updateStructure(selectedStructureIndex!, {
                                            valueDomainMinRaw: event.target.value
                                          })
                                        }
                                        placeholder={t("editorShell.noMin")}
                                      />
                                    </label>
                                    <label>
                                      {t("editorShell.localMax")}
                                      <TextInput
                                        type="number"
                                        value={selectedStructureDraft.valueDomainMaxRaw}
                                        onChange={(event) =>
                                          updateStructure(selectedStructureIndex!, {
                                            valueDomainMaxRaw: event.target.value
                                          })
                                        }
                                        placeholder={t("editorShell.noMax")}
                                      />
                                    </label>
                                  </>
                                ) : null}
                              </>
                            ) : null}
                          </div>
                        </div>
                      </div>
                    </aside>
                  ) : null}
                  {isConfigOpen ? (
                    <aside
                      id="editor-board-config-panel"
                      className="level-editor-config-overlay"
                      {...tutorialAnchorProps("editor-board-config-panel")}
                    >
                      <div className="level-editor-config-body">
                        <details className="level-editor-details">
                          <summary>{t("editorShell.operationsPolicy")}</summary>
                          <div className="operation-policy-list">
                            {structureDrafts.length === 0 ? <p className="operation-policy-hint">{t("editorShell.policyNoStructures")}</p> : null}
                            {operationGroups.map((group) => (
                              <fieldset key={group.kind} className="operation-policy-group">
                                <legend>{t(`editorShell.policyGroup_${group.kind}`)}</legend>
                                {group.kind === "shared" ? <p className="operation-policy-hint">{t("editorShell.policySharedHint")}</p> : null}
                                {group.kind === "unavailable" ? <p className="operation-policy-hint">{t("editorShell.policyUnavailableHint")}</p> : null}
                                {group.kind === "unavailable" && group.operations.some((operation) => operationPolicy[operation] === "required") ? <p className="operation-policy-warning" role="status">{t("editorShell.policyUnavailableRequired")}</p> : null}
                                {group.operations.map((operation) => {
                                  const currentState = operationPolicy[operation] ?? "forbidden";
                                  const operationName = translateOperationName(operation as BuilderOperation);
                                  return (
                                    <div key={operation} className="operation-policy-row">
                                      <span>{operationName}</span>
                                      <div className="operation-policy-state-group" role="group" aria-label={operationName}>
                                        {(["forbidden", "permitted", "required"] as const).map((state) => (
                                          <button
                                            key={`${operation}-${state}`}
                                            type="button"
                                            className={`operation-policy-state-button${currentState === state ? " is-active" : ""}`}
                                            onClick={() => setOperationState(operation, state)}
                                            aria-pressed={currentState === state}
                                          >
                                            {state === "forbidden" ? t("editorShell.policyForbidden") : state === "permitted" ? t("editorShell.policyPermitted") : t("editorShell.policyRequired")}
                                          </button>
                                        ))}
                                      </div>
                                    </div>
                                  );
                                })}
                              </fieldset>
                            ))}
                          </div>
                        </details>

                        <details className="level-editor-details">
                          <summary>{t("editorShell.executionConstraints")}</summary>
                          <div className="permissions-block-list">
                            <div className="switch-line">
                              <span>{t("editorShell.noLargerOnSmaller")}</span>
                              <ToggleSwitch
                                ariaLabel={t("editorShell.noLargerGlobal")}
                                checked={noLargerOnSmallerEnabled}
                                onChange={(value) => { queueVisualRuleSync(); setNoLargerOnSmallerEnabled(value); }}
                              />
                            </div>
                            <div className="switch-line">
                              <span>{t("editorShell.numericOnly")}</span>
                              <ToggleSwitch
                                ariaLabel={t("editorShell.numericOnlyGlobal")}
                                checked={valueDomainNumericOnly}
                                onChange={(value) => { queueVisualRuleSync(); setValueDomainNumericOnly(value); }}
                              />
                            </div>
                            <label>
                              {t("editorShell.minValueAllowed")}
                              <TextInput
                                type="number"
                                value={valueDomainMinRaw}
                                onChange={(event) => { queueVisualRuleSync(); setValueDomainMinRaw(event.target.value); }}
                                placeholder={t("editorShell.noMin")}
                              />
                            </label>
                            <label>
                              {t("editorShell.maxValueAllowed")}
                              <TextInput
                                type="number"
                                value={valueDomainMaxRaw}
                                onChange={(event) => { queueVisualRuleSync(); setValueDomainMaxRaw(event.target.value); }}
                                placeholder={t("editorShell.noMax")}
                              />
                            </label>
                          </div>
                        </details>

                        <details className="level-editor-details">
                          <summary>{t("editorShell.validatorProgram")}</summary>
                          <div className="details-grid">
                            <label>
                              {t("editorShell.validatorSource")}
                              <TextArea
                                ref={validatorSourceRef}
                                value={validatorSource}
                                onChange={(event) => updateValidatorSource(event.target.value)}
                                onSelect={(event) => selectRuleFromSource(event.currentTarget.selectionStart)}
                                placeholder={t("editorShell.validatorPlaceholder")}
                                spellCheck={false}
                              />
                            </label>
                            <p>{t("editorShell.syncVisualRulesHint")}</p>
                            {!parsedValidatorProgram?.hasRulesBlock ? (
                              <AppButton variant="secondary" size="sm" onClick={syncVisualRulesToSource} disabled={Boolean(validatorDiagnostic)}>
                                {t("editorShell.syncVisualRules")}
                              </AppButton>
                            ) : null}
                            {parsedValidatorRules.length > 0 ? (
                              <div className="validator-rule-cards" aria-label={t("editorShell.visualRules")}>
                                {parsedValidatorRules.map((rule) => (
                                  <button
                                    key={`${rule.kind}-${rule.structureId}-${rule.location.line}-${rule.location.column}`}
                                    type="button"
                                    className="validator-rule-card"
                                    aria-pressed={selectedRuleKey === `${rule.kind}-${rule.structureId}-${rule.location.line}-${rule.location.column}`}
                                    onClick={() => selectValidatorRuleSource(rule.location.line, rule.location.column, `${rule.kind}-${rule.structureId}-${rule.location.line}-${rule.location.column}`)}
                                  >
                                    <span>{rule.structureId}</span>
                                    <strong>{t(`editorShell.rule${rule.kind === "size-bound" ? "SizeBound" : rule.kind === "value-range" ? "ValueRange" : "DescendingStack"}`)}</strong>
                                  </button>
                                ))}
                              </div>
                            ) : null}
                            {validatorDiagnostic ? (
                              <StatusMessage tone="error">{validatorDiagnostic}</StatusMessage>
                            ) : (
                              <StatusMessage>{t("editorShell.validatorReady")}</StatusMessage>
                            )}
                          </div>
                        </details>

                        <details className="level-editor-details">
                          <summary>{t("editorShell.fullLevelSource")}</summary>
                          <div className="details-grid">
                            <p>{t("editorShell.fullLevelSourceHint")}</p>
                            <label>
                              {t("editorShell.fullLevelSourceLabel")}
                              <TextArea
                                rows={16}
                                value={fullLevelSource}
                                onChange={(event) => updateFullLevelSource(event.target.value)}
                                onBlur={() => { if (!fullLevelDiagnostic) setFullLevelDirty(false); }}
                                spellCheck={false}
                                aria-invalid={Boolean(fullLevelDiagnostic)}
                              />
                            </label>
                            {fullLevelDiagnostic ? <StatusMessage tone="error">{fullLevelDiagnostic}</StatusMessage> : null}
                          </div>
                        </details>

                        <details className="level-editor-details">
                          <summary>{t("editorShell.metadata")}</summary>
                          <div className="details-grid">
                            <label>
                              {t("editorShell.author")}
                              <TextInput value={author} onChange={(event) => setAuthor(event.target.value)} />
                            </label>
                            <label>
                              {t("preview.difficulty")}
                              <TextInput
                                type="number"
                                min={0}
                                max={5}
                                step={0.1}
                                value={difficulty}
                                onChange={(event) =>
                                  setDifficulty(
                                    Math.max(0, Math.min(5, Number(event.target.value) || 0))
                                  )
                                }
                              />
                            </label>
                            <label>
                              {t("editorShell.maxSteps")}
                              <TextInput
                                type="number"
                                min={0}
                                value={maxSteps}
                                onChange={(event) => setMaxSteps(Math.max(0, Number(event.target.value) || 0))}
                              />
                            </label>
                            <label>
                              {t("editorShell.description")}
                              <TextArea value={description} onChange={(event) => setDescription(event.target.value)} />
                            </label>
                          </div>
                        </details>
                      </div>
                    </aside>
                  ) : null}
                </section>
              )
            }
          ]}
        />
        <AppDialogs dialog={dialog} />
      </div>
    </Screen>
  );
}
