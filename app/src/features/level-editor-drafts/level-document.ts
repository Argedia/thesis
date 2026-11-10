import type { LevelDefinition } from "@thesis/game-system";
import { createEditorDocument, deserializeProgramDocument, serializeProgramDocument } from "../program-editor-core";
import type { BlockLimitKey } from "../../play-editor/block-limits";
import { projectRulesToDrafts } from "./rules";
import type { LevelEditorDraftSnapshot, StructureDraft } from "./types";

const colors: Record<StructureDraft["kind"], string> = {
  stack: "#f6b457", queue: "#8ec5ff", list: "#bfa5ff", "doubly-linked-list": "#7cc9b5", "circular-list": "#ff9f7a"
};

/** Project editable structures while keeping goal-only structures in the source level. */
export const levelToDraftSnapshot = (level: LevelDefinition): LevelEditorDraftSnapshot => {
  const goals = new Map(level.goalState.map((structure) => [structure.id, structure]));
  if (goals.size !== level.goalState.length || new Set(level.initialState.map((structure) => structure.id)).size !== level.initialState.length) {
    throw new Error("Structure IDs must be unique in each state.");
  }
  const drafts: StructureDraft[] = level.initialState.map((structure) => ({
    id: structure.id, sourceStructureId: structure.id, sourceHasGoal: goals.has(structure.id), kind: structure.kind,
    color: structure.properties?.color ?? colors[structure.kind],
    initialValues: JSON.stringify(structure.values), goalValues: goals.has(structure.id) ? JSON.stringify(goals.get(structure.id)!.values) : "",
    minSize: "", maxSize: "", overrideNoLargerOnSmaller: false, noLargerOnSmallerEnabled: false,
    overrideValueDomain: false, valueDomainNumericOnly: false, valueDomainMinRaw: "", valueDomainMaxRaw: ""
  }));
  const document = level.tooling?.starterDocumentJson
    ? deserializeProgramDocument(JSON.parse(level.tooling.starterDocumentJson))
    : createEditorDocument();
  const documentJson = JSON.stringify(serializeProgramDocument(document));
  return {
    sourceLevel: level, sourceDocumentSnapshot: documentJson,
    description: level.metadata.description ?? "", author: level.metadata.author ?? "", difficulty: level.metadata.difficulty,
    maxSteps: level.constraints.maxSteps, allowAdditionalRoutines: level.constraints.allowAdditionalRoutines ?? false,
    maxRoutineCount: level.constraints.maxRoutineCount ?? 8, maxBlocksGlobal: level.constraints.maxBlocksGlobal,
    maxBlocksByRoutine: { ...level.constraints.maxBlocksByRoutine },
    structureDrafts: projectRulesToDrafts(drafts, level.constraints.rules ?? []),
    operationPolicy: { ...level.constraints.operationPolicy },
    blockLimits: { ...level.constraints.blockLimits } as Record<BlockLimitKey, number>,
    noLargerOnSmallerEnabled: false, valueDomainNumericOnly: false, valueDomainMinRaw: "", valueDomainMaxRaw: "",
    lockStarterBlocks: level.tooling?.lockStarterBlocks ?? false,
    validatorSource: level.validatorProgram?.source ?? "", documentJson
  };
};

/** Preserve fields with no visual control while replacing the fields the author edited. */
export const mergeSourceLevel = (
  source: LevelDefinition, generated: LevelDefinition, drafts: readonly StructureDraft[], unchangedStarter: boolean
): LevelDefinition => {
  const mergeStructures = (original: LevelDefinition["initialState"], edited: LevelDefinition["initialState"]) =>
    edited.map((structure) => {
      const draft = drafts.find((item) => item.id.trim() === structure.id);
      const previous = original.find((item) => item.id === draft?.sourceStructureId);
      const originalInitial = source.initialState.find((item) => item.id === draft?.sourceStructureId);
      const initialColor = originalInitial?.properties?.color ?? (originalInitial ? colors[originalInitial.kind] : undefined);
      const colorChanged = draft?.color.trim() !== initialColor;
      return previous ? {
        ...previous, ...structure,
        properties: colorChanged ? { ...previous.properties, color: structure.properties?.color } : previous.properties
      } : structure;
    });
  const sourceOrder = source.initialState.map((item) => item.id);
  const nextOrder = generated.initialState.map((item) => item.id);
  const sameStructureIds = JSON.stringify(sourceOrder) === JSON.stringify(nextOrder);
  const editableGoals = mergeStructures(source.goalState, generated.goalState).flatMap((structure) => {
    const draft = drafts.find((item) => item.id.trim() === structure.id);
    if (draft?.sourceStructureId && draft.sourceHasGoal === false && !draft.goalValues.trim()) return [];
    const previousInitial = source.initialState.find((item) => item.id === draft?.sourceStructureId);
    const previousGoal = source.goalState.find((item) => item.id === draft?.sourceStructureId);
    return [{ ...structure, kind: previousGoal && previousInitial && draft?.kind === previousInitial.kind ? previousGoal.kind : structure.kind }];
  });
  const sourceOnlyGoals = source.goalState.filter((goal) => !source.initialState.some((initial) => initial.id === goal.id));
  const { validatorProgram: _previousValidator, ...sourceWithoutValidator } = source;
  const starterDocumentJson = unchangedStarter ? source.tooling?.starterDocumentJson : generated.tooling?.starterDocumentJson;
  return {
    ...sourceWithoutValidator, ...generated,
    initialState: mergeStructures(source.initialState, generated.initialState),
    goalState: [...editableGoals, ...sourceOnlyGoals],
    constraints: { ...source.constraints, ...generated.constraints, rules: generated.constraints.rules },
    playLayout: source.playLayout,
    editorLayout: sameStructureIds ? source.editorLayout : { ...source.editorLayout, structureOrder: nextOrder },
    metadata: {
      ...source.metadata, ...generated.metadata, catalog: source.metadata.catalog,
      author: source.metadata.author === undefined && generated.metadata.author === "You" ? undefined : generated.metadata.author,
      description: source.metadata.description === undefined && generated.metadata.description === "Nuevo nivel" ? undefined : generated.metadata.description
    },
    tooling: {
      ...generated.tooling!, ...source.tooling,
      lockStarterBlocks: generated.tooling?.lockStarterBlocks,
      starterDocumentJson
    }
  };
};
