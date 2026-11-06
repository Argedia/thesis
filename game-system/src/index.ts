import {
  normalizeStructureSnapshot,
  type ProgramDefinition,
  type StructureSnapshot,
  VisualExecutionEngine
} from "@thesis/core-engine";

export const LEVEL_OPERATIONS = [
  "POP",
  "PUSH",
  "DEQUEUE",
  "ENQUEUE",
  "APPEND",
  "PREPEND",
  "REMOVE_FIRST",
  "REMOVE_LAST",
  "GET_HEAD",
  "GET_TAIL",
  "SIZE",
  "PEEK",
  "IS_EMPTY",
  "GET_AT",
  "INSERT_AT",
  "REMOVE_AT",
  "CONTAINS",
  "FIND",
  "REVERSE",
  "CLEAR"
] as const;

export type LevelOperation = (typeof LEVEL_OPERATIONS)[number];
export type LevelOperationState = "forbidden" | "permitted" | "required";
export type LevelOperationPolicy = Record<LevelOperation, LevelOperationState>;
export interface LevelNoLargerOnSmallerConstraint {
  enabled: boolean;
}
export interface LevelValueDomainConstraint {
  numericOnly?: boolean;
  min?: number;
  max?: number;
}
/** A hard cardinality invariant with a visual player projection. */
export interface LevelStructureSizeBound {
  min?: number;
  max?: number;
}
export interface LevelStructureConstraintOverride {
  noLargerOnSmaller?: LevelNoLargerOnSmallerConstraint;
  valueDomain?: LevelValueDomainConstraint;
}

export const createOperationPolicy = (
  defaultState: LevelOperationState = "forbidden"
): LevelOperationPolicy =>
  Object.fromEntries(
    LEVEL_OPERATIONS.map((operation) => [operation, defaultState])
  ) as LevelOperationPolicy;

export const getPermittedOperationsFromPolicy = (
  policy: LevelOperationPolicy
): LevelOperation[] =>
  LEVEL_OPERATIONS.filter((operation) => policy[operation] !== "forbidden");

export const getRequiredOperationsFromPolicy = (
  policy: LevelOperationPolicy
): LevelOperation[] =>
  LEVEL_OPERATIONS.filter((operation) => policy[operation] === "required");

export interface LevelConstraints {
  operationPolicy: LevelOperationPolicy;
  requiredBlockKinds?: string[];
  blockLimits?: Record<string, number>;
  maxSteps: number;
  allowAdditionalRoutines?: boolean;
  maxRoutineCount?: number;
  minRoutineCount?: number;
  requiresRoutineCall?: boolean;
  /** Editor-complexity budget. Independent from the runtime execution-step budget. */
  maxBlocksGlobal: number;
  maxBlocksByRoutine?: Record<string, number>;
  structureSizeBounds?: Record<string, LevelStructureSizeBound>;
  noLargerOnSmaller?: LevelNoLargerOnSmallerConstraint;
  valueDomain?: LevelValueDomainConstraint;
  structureConstraints?: Record<string, LevelStructureConstraintOverride>;
}

export type LevelSource = "community" | "my-levels";
export type StructureTag = "stack" | "queue" | "list" | "doubly-linked-list" | "circular-list";
export type LevelCatalogCategory = "campaign" | "community";
export type LevelDifficulty = number;

export type PlayerPanelId = "board" | "steps" | "timeline";
export type EditorPanelId =
  | "palette"
  | "canvas"
  | "inspector"
  | "preview"
  | "timeline";

export interface PlayLayout {
  panelOrder: PlayerPanelId[];
  initialPanel: PlayerPanelId;
}

export interface EditorLayout {
  structureOrder: string[];
  leftPanel: EditorPanelId;
  rightPanel: EditorPanelId;
  bottomPanel: EditorPanelId;
  openTabs: EditorPanelId[];
}

export interface EditorTooling {
  availableStructures: string[];
  advancedToolsEnabled: boolean;
  starterDocumentJson?: string;
  lockStarterBlocks?: boolean;
  lockedBlockIds?: string[];
}

/**
 * Author-only source for a restricted level validator. The player never
 * receives an executable host-language payload from this field.
 */
export interface LevelValidatorProgram {
  language: "levelscript";
  languageVersion: 1;
  source: string;
}

export type LevelTeachingTrigger = "level_start" | "first_failure" | "repeated_failure";

export interface LevelTeachingMessage {
  trigger: LevelTeachingTrigger;
  title: string;
  body: string;
  concepts?: string[];
}

export interface LevelTeachingPlan {
  introduces: string[];
  messages: LevelTeachingMessage[];
  reinforces?: string[];
  inf261Reference?: string;
}

export interface LevelCatalogMetadata {
  catalog: LevelCatalogCategory;
  source: LevelSource;
  structuresUsed: StructureTag[];
  difficulty: LevelDifficulty;
  author?: string;
  description?: string;
  hidden?: boolean;
}

export const LEVEL_FORMAT_VERSION = 1 as const;
export type LevelFormatVersion = typeof LEVEL_FORMAT_VERSION;

export interface LevelDefinition {
  schemaVersion: LevelFormatVersion;
  id: string;
  title: string;
  initialState: StructureSnapshot[];
  goalState: StructureSnapshot[];
  constraints: LevelConstraints;
  playLayout: PlayLayout;
  editorLayout: EditorLayout;
  metadata: LevelCatalogMetadata;
  teachingPlan?: LevelTeachingPlan;
  tooling?: EditorTooling;
  teaching?: LevelTeachingPlan;
  validatorProgram?: LevelValidatorProgram;
}

export interface ValidationResult {
  isSuccess: boolean;
  finalState: StructureSnapshot[];
  executedSteps: number;
}

const normalizeState = (state: StructureSnapshot[]): string =>
  JSON.stringify(
    [...state]
      .map((structure) => normalizeStructureSnapshot(structure))
      .sort((left, right) => left.id.localeCompare(right.id))
  );

export const validateProgram = (
  level: LevelDefinition,
  program: ProgramDefinition
): ValidationResult => {
  const engine = new VisualExecutionEngine({
    structures: level.initialState
  });

  engine.loadProgram(program);
  const executedSteps = engine.run();
  const finalState = Object.values(engine.getState().structures);

  return {
    isSuccess: normalizeState(finalState) === normalizeState(level.goalState),
    finalState,
    executedSteps: executedSteps.length
  };
};
