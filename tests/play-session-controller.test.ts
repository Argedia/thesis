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

const createController = () => {
  let saved: ProgressData | null = null;
  const controller = new DefaultPlaySessionController({
    levelRepository: {
      getLevel: async () => level,
      listLevels: async () => [level],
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
});
