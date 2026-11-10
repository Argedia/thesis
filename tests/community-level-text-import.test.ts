import { describe, expect, it } from "vitest";
import { parseCommunityLevelText } from "../app/src/features/community-levels/import-level";
import { formatLevelDocument } from "../app/src/features/level-validation";
import { parseImportedLevelDefinition } from "@thesis/storage";

describe("complete level text import", () => {
  const level = {
    id: "text-level", title: "Text level",
    initialState: [{ id: "A", kind: "stack", values: [2] }],
    goalState: [{ id: "A", kind: "stack", values: [2] }],
    constraints: { rules: [{ kind: "size-bound", structureId: "A", max: 2 }] },
    validatorProgram: { language: "levelscript", languageVersion: 1, source: "validator Rules { rules { sizeBound(A, max: 2); } onComplete { pass; } }" },
    tooling: { starterDocumentJson: '{"version":3,"activeRoutineId":"main","routines":[{"id":"main","name":"main","program":{"id":"p","kind":"program","statements":[]}}]}' }
  };

  it("preserves the starter program and validator", () => {
    const imported = parseCommunityLevelText(JSON.stringify(level));
    expect(imported.tooling?.starterDocumentJson).toBe(level.tooling.starterDocumentJson);
    expect(imported.validatorProgram?.source).toBe(level.validatorProgram.source);
  });

  it("rejects source rules that disagree with the level", () => {
    expect(() => parseCommunityLevelText(JSON.stringify({ ...level, constraints: { rules: [] } }))).toThrow(/do not match/);
  });

  it("rejects a malformed starter program instead of silently discarding it", () => {
    expect(() => parseCommunityLevelText(JSON.stringify({ ...level, tooling: { starterDocumentJson: '{"version":3,"activeRoutineId":"missing","routines":[]}' } }))).toThrow(/Invalid starter program/);
  });

  it("reports unrecognized author fields instead of silently discarding them", () => {
    expect(() => parseCommunityLevelText(JSON.stringify({ ...level, constraints: { ...level.constraints, maxStepz: 3 } }))).toThrow(/Unknown field constraints.maxStepz/);
    expect(() => parseCommunityLevelText(JSON.stringify({ ...level, initialState: [{ id: "A", kind: "stack", values: [], color: "red" }] }))).toThrow(/Unknown field initialState\[0\].color/);
  });

  it("accepts an unescaped starter document object for text authors", () => {
    const starterDocument = JSON.parse(level.tooling.starterDocumentJson);
    const body = { ...level, tooling: { starterDocument }, validatorProgram: undefined };
    const text = `level ${JSON.stringify(body)}\n${level.validatorProgram.source}`;
    expect(parseCommunityLevelText(text).tooling?.starterDocumentJson).toBe(JSON.stringify(starterDocument));
    expect(() => parseCommunityLevelText(JSON.stringify({ ...body, tooling: { starterDocument, starterDocumentJson: "{}" } }))).toThrow(/only one starter/);
  });

  it("rejects hidden enforced rules when the source explicitly has no rules", () => {
    const source = "validator Rules { rules {} onComplete { pass; } }";
    expect(() => parseCommunityLevelText(JSON.stringify({ ...level, validatorProgram: { ...level.validatorProgram, source } }))).toThrow(/do not match/);
  });

  it("round-trips a full LevelScript document with starter code and validator", () => {
    const original = parseCommunityLevelText(JSON.stringify(level));
    const text = formatLevelDocument(original);
    expect(text).toMatch(/^level \{/);
    expect(text).toContain("validator Rules");
    const imported = parseCommunityLevelText(text);
    expect(imported.initialState).toEqual(original.initialState);
    expect(imported.goalState).toEqual(original.goalState);
    expect(imported.constraints).toEqual(original.constraints);
    expect(imported.tooling?.starterDocumentJson).toEqual(original.tooling?.starterDocumentJson);
    expect(imported.validatorProgram?.source).toEqual(original.validatorProgram?.source);
    expect(parseImportedLevelDefinition(JSON.parse(JSON.stringify(imported))).id).toBe(original.id);
  });

  it("rejects a conflicting rule written in both document sections", () => {
    const original = parseCommunityLevelText(JSON.stringify(level));
    const text = formatLevelDocument(original).replace('"maxBlocksGlobal": 99', '"rules": [{"kind":"size-bound","structureId":"A","max":3}], "maxBlocksGlobal": 99');
    expect(() => parseCommunityLevelText(text)).toThrow(/do not match/);
  });

  it("retains a minimal LevelScript import when reloading persisted levels", () => {
    const body = {
      id: "minimal-document", title: "Minimal",
      initialState: [{ id: "A", kind: "stack", values: [1] }],
      goalState: [{ id: "A", kind: "stack", values: [1, 7] }],
      constraints: { allowedOperations: ["PUSH"], maxSteps: 5 },
      tooling: level.tooling
    };
    const source = `level ${JSON.stringify(body)}\nvalidator Rules { rules { sizeBound(A, max: 2); } onComplete { assert(count(state.A.values) == 2); } }`;
    const imported = parseCommunityLevelText(source);
    expect(parseImportedLevelDefinition(JSON.parse(JSON.stringify(imported))).constraints.rules).toEqual([{ kind: "size-bound", structureId: "A", max: 2 }]);
  });

  it("preserves routine requirements, hidden metadata, and all structure kinds", () => {
    const source = JSON.stringify({
      id: "complex-level", title: "Complex",
      initialState: [{ id: "L", kind: "doubly-linked-list", values: [] }],
      goalState: [{ id: "L", kind: "doubly-linked-list", values: [] }],
      constraints: { minRoutineCount: 2, requiresRoutineCall: true },
      metadata: { hidden: true }
    });
    const imported = parseCommunityLevelText(source);
    expect(imported.constraints).toMatchObject({ minRoutineCount: 2, requiresRoutineCall: true });
    expect(imported.metadata).toMatchObject({ hidden: true, structuresUsed: ["doubly-linked-list"] });
    const reopened = parseCommunityLevelText(formatLevelDocument(imported));
    expect(reopened.constraints).toMatchObject({ minRoutineCount: 2, requiresRoutineCall: true });
    expect(reopened.metadata.hidden).toBe(true);
  });
});
