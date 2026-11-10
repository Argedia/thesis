import type {
  LevelDefinition,
  LevelOperationPolicy,
  StructureTag
} from "@thesis/game-system";
import type { BlockLimitKey } from "../../play-editor/block-limits";

export interface StructureDraft {
  id: string;
  sourceStructureId?: string;
  sourceHasGoal?: boolean;
  kind: StructureTag;
  color: string;
  initialValues: string;
  goalValues: string;
  minSize: string;
  maxSize: string;
  overrideNoLargerOnSmaller: boolean;
  noLargerOnSmallerEnabled: boolean;
  overrideValueDomain: boolean;
  valueDomainNumericOnly: boolean;
  valueDomainMinRaw: string;
  valueDomainMaxRaw: string;
}

export interface LevelEditorDraftSnapshot {
  /** Original code-only fields for levels opened from a full text document. */
  sourceLevel?: LevelDefinition;
  sourceDocumentSnapshot?: string;
  fullLevelSource?: string;
  fullLevelDirty?: boolean;
  description: string;
  author: string;
  difficulty: number;
  maxSteps: number;
  allowAdditionalRoutines: boolean;
  maxRoutineCount: number;
  maxBlocksGlobal: number;
  maxBlocksByRoutine: Record<string, number>;
  structureDrafts: StructureDraft[];
  operationPolicy: LevelOperationPolicy;
  blockLimits: Record<BlockLimitKey, number>;
  noLargerOnSmallerEnabled: boolean;
  valueDomainNumericOnly: boolean;
  valueDomainMinRaw: string;
  valueDomainMaxRaw: string;
  lockStarterBlocks: boolean;
  validatorSource: string;
  documentJson: string;
}

export interface LevelEditorDraftRecord {
  id: string;
  name: string;
  updatedAt: string;
  publishedAt?: string;
  publishedLevelId?: string;
  snapshot: LevelEditorDraftSnapshot;
}
