import { describe, expect, it } from "vitest";
import {
  LevelScriptSyntaxError,
  formatLevelScript,
  parseLevelScript
} from "../app/src/features/level-validation";

const hanoiSource = `validator Hanoi {
  afterStep {
    for (stack of state.stacks) {
      assert(descending(stack.values), "hanoi.invalidOrder");
    }
  }
  onComplete {
    assert(empty(state.A));
    assert(equals(state.C.values, [3, 2, 1]));
  }
}`;

describe("LevelScript parser", () => {
  it("parses and canonically formats a validator with both lifecycle hooks", () => {
    const program = parseLevelScript(hanoiSource);

    expect(program.name).toBe("Hanoi");
    expect(program.hooks.map((hook) => hook.phase)).toEqual(["afterStep", "onComplete"]);
    expect(formatLevelScript(program)).toBe(hanoiSource);
  });

  it("reports syntax errors with source location", () => {
    expect(() => parseLevelScript("validator Broken { afterStep { assert(true) } }")).toThrow(
      LevelScriptSyntaxError
    );
    try {
      parseLevelScript("validator Broken { afterStep { assert(true) } }");
    } catch (error) {
      expect(error).toMatchObject({ location: { line: 1 } });
    }
  });
});
