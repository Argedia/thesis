import { describe, expect, it } from "vitest";
import {
  LevelScriptRuntimeError,
  executeValidatorHook,
  parseLevelScript
} from "../app/src/features/level-validation";

const program = parseLevelScript(`validator Hanoi {
  afterStep {
    for (stack of state.stacks) {
      assert(descending(stack.values), "hanoi.invalidOrder");
    }
  }
  onComplete {
    assert(empty(state.A), "hanoi.sourceNotEmpty");
    assert(equals(state.C.values, [3, 2, 1]), "hanoi.targetMismatch");
  }
}`);

const context = (currentState: Array<{ id: string; kind: "stack"; values: number[] }>) => ({
  currentState,
  previousState: [],
  event: null,
  metrics: { stepCount: 1, operationUsage: {}, routineCallCount: 0 }
});

describe("LevelScript runtime", () => {
  it("stops on an after-step invariant failure", () => {
    expect(executeValidatorHook(program, "afterStep", context([
      { id: "A", kind: "stack", values: [1, 2] }
    ]))).toEqual({ status: "fail", message: "hanoi.invalidOrder" });
  });

  it("evaluates additional final goals against immutable state", () => {
    expect(executeValidatorHook(program, "onComplete", context([
      { id: "A", kind: "stack", values: [] },
      { id: "C", kind: "stack", values: [3, 2, 1] }
    ]))).toEqual({ status: "pass" });
  });

  it("bounds hostile or accidental unbounded validation loops", () => {
    const looping = parseLevelScript(`validator Loop { afterStep { for (value of state.A.values) { assert(true); } } }`);
    expect(() => executeValidatorHook(looping, "afterStep", context([
      { id: "A", kind: "stack", values: Array.from({ length: 20 }, (_, index) => index) }
    ]), 5)).toThrow(LevelScriptRuntimeError);
  });

  it("does not expose inherited object properties to validator programs", () => {
    const inherited = parseLevelScript("validator Check { onComplete { assert(state.A.__proto__ == null); } }");
    expect(() => executeValidatorHook(inherited, "onComplete", context([{ id: "A", kind: "stack", values: [] }]))).toThrow(/Unknown validator property/);
  });
});
