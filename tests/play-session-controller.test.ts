import { describe, expect, it } from "vitest";
import { parseImportedLevelDefinition, type ProgressData } from "@thesis/storage";
import { DefaultPlaySessionController } from "../app/src/features/play-session/controller";
import type { EditorDocument } from "../app/src/features/program-editor-core";

const level = parseImportedLevelDefinition({
  id: "controller-level",
  title: "Controller level",
  initialState: [{ id: "S", kind: "stack", values: [] }],
  goalState: [{ id: "S", kind: "stack", values: [7] }],
  constraints: { allowedOperations: ["PUSH"], maxSteps: 5 }
});

const solution: EditorDocument = {
  activeRoutineId: "routine-main",
  routines: [{
    id: "routine-main",
    name: "principal",
    program: {
      id: "program-main",
      kind: "program",
      statements: [{
        id: "push-seven",
        kind: "call",
        calleeKind: "structure",
        structureId: "S",
        structureKind: "stack",
        operation: "PUSH",
        args: [{ id: "seven", kind: "literal", outputType: "value", valueType: "text", value: 7 }]
      }]
    }
  }]
};

const createController = (testLevel = level) => {
  let saved: ProgressData | null = null;
  const controller = new DefaultPlaySessionController({
    levelRepository: {
      getLevel: async () => testLevel,
      listLevels: async () => [testLevel],
      importLevel: async () => undefined
    },
    progressRepository: {
      loadProgress: async () => ({ completedLevelIds: [] }),
      saveProgress: async (progress) => { saved = progress; }
    }
  });
  return { controller, getSaved: () => saved };
};

describe("play session controller", () => {
  it("steps through a complete solution, reaches the goal and persists completion", async () => {
    const { controller, getSaved } = createController();
    await controller.loadLevel(level.id);
    controller.setDocument(solution);

    await controller.step();
    expect(controller.getState().structures[0]?.values).toEqual([
      expect.objectContaining({ value: 7 })
    ]);
    await controller.step();

    expect(controller.getState().lastEvaluationOutcome).toBe("success");
    expect(controller.getState().completedLevelIds).toContain(level.id);
    expect(getSaved()).toEqual({ completedLevelIds: [level.id], lastPlayedLevelId: level.id });
  });

  it("pauses at a node breakpoint and reset restores initial state", async () => {
    const { controller } = createController();
    await controller.loadLevel(level.id);
    controller.setDocument(solution);
    controller.toggleBreakpoint("push-seven");

    await controller.run();
    expect(controller.getState().runState).toBe("paused");
    expect(controller.getState().highlightedNodeId).toBe("push-seven");
    expect(controller.getState().structures[0]?.values).toEqual([]);

    controller.pause();
    expect(controller.getState().runState).toBe("paused");
    controller.reset();
    expect(controller.getState().runState).toBe("idle");
    expect(controller.getState().highlightedNodeId).toBeNull();
    expect(controller.getState().structures).toEqual(level.initialState);
  });

  it("stops a visual run when an author validator rejects a step", async () => {
    const validatorLevel = parseImportedLevelDefinition({
      ...level,
      id: "validated-controller-level",
      validatorProgram: {
        language: "levelscript",
        languageVersion: 1,
        source: `validator StopAfterOne { afterStep { assert(false, "validation.invariant"); } }`
      }
    });
    const { controller } = createController(validatorLevel);
    await controller.loadLevel(validatorLevel.id);
    controller.setDocument(solution);

    await controller.step();

    expect(controller.getState().lastEvaluationOutcome).toBe("runtime_error");
    expect(controller.getState().status).toContain("validation.invariant");
    expect(controller.getState().runState).toBe("idle");
  });

  it("refuses to run when imported LevelScript rules differ from the enforced rules", async () => {
    const inconsistent = parseImportedLevelDefinition({
      ...level,
      validatorProgram: { language: "levelscript", languageVersion: 1, source: "validator Rules { rules { sizeBound(S, max: 0); } }" }
    });
    const { controller } = createController(inconsistent);
    await controller.loadLevel(inconsistent.id);
    controller.setDocument(solution);
    await controller.step();
    expect(controller.getState().structures[0]?.values).toEqual([]);
    expect(controller.getState().status).toContain("invalid validation rule");
  });

  it("blocks removals below a structure minimum without changing the board", async () => {
    const boundedLevel = parseImportedLevelDefinition({
      ...level,
      id: "minimum-size-controller-level",
      initialState: [{ id: "S", kind: "stack", values: [7] }],
      goalState: [{ id: "S", kind: "stack", values: [7] }],
      constraints: { allowedOperations: ["POP"], maxSteps: 5, rules: [{ kind: "size-bound", structureId: "S", min: 1 }] }
    });
    const popSolution: EditorDocument = {
      ...solution,
      routines: [{
        ...solution.routines[0]!,
        program: {
          ...solution.routines[0]!.program,
          statements: [{
            id: "pop-seven",
            kind: "call",
            calleeKind: "structure",
            structureId: "S",
            structureKind: "stack",
            operation: "POP",
            args: []
          }]
        }
      }]
    };
    const { controller } = createController(boundedLevel);
    await controller.loadLevel(boundedLevel.id);
    controller.setDocument(popSolution);

    await controller.step();

    expect(controller.getState().structures[0]?.values).toEqual([expect.objectContaining({ value: 7 })]);
    expect(controller.getState().status).toContain("cannot go below 1");
  });

  it("enforces value ranges and descending-stack rules from rules", async () => {
    const constrainedLevel = parseImportedLevelDefinition({
      ...level,
      id: "visual-rules-controller-level",
      initialState: [{ id: "S", kind: "stack", values: [3] }],
      goalState: [{ id: "S", kind: "stack", values: [3] }],
      constraints: {
        allowedOperations: ["PUSH"], maxSteps: 5,
        rules: [
          { kind: "value-range", structureId: "S", numericOnly: true, min: 1, max: 5 },
          { kind: "descending-stack", structureId: "S" }
        ]
      }
    });
    const { controller } = createController(constrainedLevel);
    await controller.loadLevel(constrainedLevel.id);
    controller.setDocument(solution);

    await controller.step();

    expect(controller.getState().structures[0]?.values).toEqual([expect.objectContaining({ value: 3 })]);
    expect(controller.getState().status).toContain("above the maximum");

    const descendingLevel = parseImportedLevelDefinition({
      ...constrainedLevel,
      id: "descending-rule-controller-level",
      constraints: { allowedOperations: ["PUSH"], maxSteps: 5, rules: [{ kind: "descending-stack", structureId: "S" }] }
    });
    const descending = createController(descendingLevel).controller;
    await descending.loadLevel(descendingLevel.id);
    descending.setDocument(solution);
    await descending.step();
    expect(descending.getState().structures[0]?.values).toEqual([expect.objectContaining({ value: 3 })]);
    expect(descending.getState().status).toContain("cannot place");
  });
});
