import { describe, expect, it } from "vitest";
import { parseImportedLevelDefinition } from "@thesis/storage";
import { levelToDraftSnapshot, mergeSourceLevel } from "../app/src/features/level-editor-drafts/level-document";

describe("opening complete levels as author drafts", () => {
  const level = parseImportedLevelDefinition({
    id: "authored", title: "Authored",
    initialState: [{ id: "A", kind: "stack", values: [{ value: "a,b", color: "red", autoTaint: true }], properties: { color: "blue", nodeAutoTaint: true } }],
    goalState: [{ id: "A", kind: "stack", values: ["a,b"], properties: { color: "green" } }],
    constraints: { allowedOperations: ["PUSH"], maxSteps: 10, rules: [{ kind: "size-bound", structureId: "A", max: 3 }] },
    teachingPlan: { introduces: ["stack"], messages: [] },
    tooling: { availableStructures: ["stack", "queue"], advancedToolsEnabled: true, lockedBlockIds: ["locked"], starterDocumentJson: '{"version":3,"activeRoutineId":"main","routines":[{"id":"main","name":"main","program":{"id":"p","kind":"program","statements":[]}}]}' }
  });

  it("projects structure values and keeps original code-only fields", () => {
    const snapshot = levelToDraftSnapshot(level);
    expect(JSON.parse(snapshot.structureDrafts[0]!.initialValues)).toEqual(level.initialState[0]!.values);
    expect(snapshot.structureDrafts[0]).toMatchObject({ sourceStructureId: "A", maxSize: "3" });
    const merged = mergeSourceLevel(level, level, snapshot.structureDrafts, true);
    expect(merged.teachingPlan).toEqual(level.teachingPlan);
    expect(merged.tooling?.lockedBlockIds).toEqual(["locked"]);
    expect(merged.tooling?.availableStructures).toEqual(["stack", "queue"]);
    expect(merged.tooling?.starterDocumentJson).toBe(level.tooling?.starterDocumentJson);
    expect(merged.goalState[0]?.properties).toEqual({ color: "green" });
  });

  it("preserves goal-only structures and structures absent from the goal", () => {
    const source = { ...level, goalState: [{ id: "different", kind: "stack" as const, values: [] }] };
    const snapshot = levelToDraftSnapshot(source);
    expect(snapshot.structureDrafts[0]).toMatchObject({ sourceHasGoal: false, goalValues: "" });
    const generated = { ...source, goalState: [{ id: "A", kind: "stack" as const, values: [] }] };
    expect(mergeSourceLevel(source, generated, snapshot.structureDrafts, true).goalState).toEqual(source.goalState);
  });
});
