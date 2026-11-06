import type {
  EngineEvent,
  ProgramDefinition,
  StructureSnapshot
} from "@thesis/core-engine";
import type { LevelDefinition } from "@thesis/game-system";
import type { ProgressRepository, LevelRepository } from "@thesis/storage";
import type { AnalyticsRepository } from "../../backend/analytics";
import type { AttemptOutcome } from "../../backend/analytics";
import type { CompileResult, DeclaredTypeRef, EditorDocument } from "../program-editor-core";

export type PlayRunState = "idle" | "running" | "paused";

export type RuntimeVariableKind =
  | "primitive"
  | "pointer"
  | "typed-object"
  | "routine-reference"
  | "routine-object";

export interface RuntimeVariableFieldSnapshot {
  name: string;
  displayValue: string | number | boolean;
  isRef: boolean;
  refHeapId?: string;
}

export interface HeapObjectSnapshot {
  heapId: string;
  typeName: string;
  typeRoutineId: string;
  fields: RuntimeVariableFieldSnapshot[];
}

export interface RuntimeVariableSnapshot {
  id: string;
  name: string;
  scope: string;
  declaredTypeRef?: DeclaredTypeRef | null;
  valueKind: RuntimeVariableKind;
  displayValue: string | number | boolean;
  objectFields?: RuntimeVariableFieldSnapshot[];
  referenceTargetId?: string;
  referenceTargetName?: string;
  heapRefId?: string;
}

export interface PlaySessionState {
  level: LevelDefinition | null;
  structures: StructureSnapshot[];
  lockedBlockIds: string[];
  variableSnapshots: RuntimeVariableSnapshot[];
  heapSnapshots: HeapObjectSnapshot[];
  events: EngineEvent[];
  runState: PlayRunState;
  stepCursor: number;
  breakpointNodeIds: string[];
  highlightedNodeId: string | null;
  status: string;
  lastEvaluationOutcome: AttemptOutcome | null;
  operationUsage: Record<string, number>;
  hasAttemptedExecution: boolean;
  completedLevelIds: string[];
  compiledProgram: CompileResult;
  document: EditorDocument;
}

export interface PlaySessionController {
  getState(): PlaySessionState;
  subscribe(listener: (state: PlaySessionState) => void): () => void;
  loadLevel(levelId: string): Promise<void>;
  setDocument(document: EditorDocument): void;
  createRoutine(name?: string): void;
  selectRoutine(routineId: string): void;
  renameRoutine(routineId: string, name: string): void;
  run(): Promise<void>;
  step(): Promise<void>;
  pause(): void;
  reset(): void;
  clearDocument(): void;
  toggleBreakpoint(nodeId: string): void;
  setStatus(status: string): void;
  dispose(): void;
}

export interface PlaySessionDependencies {
  levelRepository: LevelRepository;
  progressRepository: ProgressRepository;
  analyticsRepository?: AnalyticsRepository;
}

export interface PersistedProgressData {
  completedLevelIds: string[];
  lastPlayedLevelId?: string;
}

export interface ProgramLoad {
  program: ProgramDefinition;
  compiled: CompileResult;
}
