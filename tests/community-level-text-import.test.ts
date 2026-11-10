import { describe, expect, it } from "vitest";
import { parseCommunityLevelText } from "../app/src/features/community-levels/import-level";

describe("complete level text import", () => {
  const level = {
    id: "text-level", title: "Text level",
    initialState: [{ id: "A", kind: "stack", values: [2] }],
    goalState: [{ id: "A", kind: "stack", values: [2] }],
    constraints: { rules: [{ kind: "size-bound", structureId: "A", max: 2 }] },
    validatorProgram: { language: "levelscript", languageVersion: 1, source: "validator Rules { rules { sizeBound(A, max: 2); } onComplete { pass; } }" },
    tooling: { starterDocumentJson: '{"version":3,"activeRoutineId":"main","routines":[]}' }
  };

  it("preserves the starter program and validator", () => {
    const imported = parseCommunityLevelText(JSON.stringify(level));
    expect(imported.tooling?.starterDocumentJson).toBe(level.tooling.starterDocumentJson);
    expect(imported.validatorProgram?.source).toBe(level.validatorProgram.source);
  });

  it("rejects source rules that disagree with the level", () => {
    expect(() => parseCommunityLevelText(JSON.stringify({ ...level, constraints: { rules: [] } }))).toThrow(/do not match/);
  });
});
