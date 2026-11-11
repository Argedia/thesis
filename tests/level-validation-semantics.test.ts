import { describe, expect, it } from "vitest";
import { executeValidatorHook, LevelScriptRuntimeError, LevelScriptSyntaxError, parseLevelScript, validateLevelScriptRules } from "../app/src/features/level-validation";

const structures = [{ id: "A", kind: "stack" as const, values: [1, "two"] }];
const check = (body: string) => validateLevelScriptRules(parseLevelScript(`validator Check { onComplete { ${body} } }`), structures);

describe("LevelScript type analysis", () => {
  it.each([
    ["for (item of [1, 2]) { assert(item); }", /assert expects a boolean/],
    ["for (item of [true, false]) { assert(item > 2); }", /> expects numbers/],
    ["for (row of [[1], [2]]) { assert(row > 0); }", /> expects numbers/],
    ["for (item of state.A.values) { assert(item.value); }", /Cannot access property/],
    ["assert(event.typ == \"PUSH\");", /Unknown event property/],
    ["assert(event.type > 1);", /> expects numbers/],
    ["assert(metrics.operationUsage.PUSH && true);", /&& expects booleans/],
    ["for (stack of state.stacks) { fail(stack.values); }", /Validator message must be text/],
    ["for (item of [1]) { for (child of item) { pass; } }", /for-of expects/],
    ["assert(count([1]).missing);", /Cannot access property/]
  ])("rejects impossible types in %s", (body, error) => {
    expect(() => check(body)).toThrowError(error);
  });

  it("tracks nested arrays, shadowed names, structure views and builtin return types", () => {
    expect(() => check(`
      for (row of [[1, 2], [3]]) { for (value of row) { assert(value > 0); } }
      for (state of state.stacks) { assert(count(state.values) >= 0); }
      if (event != null) { assert(event.type == "VALUE_INSERTED"); }
      assert(metrics.stepCount >= 0);
    `)).not.toThrow();
  });

  it("keeps mixed runtime data usable and checks its actual type at execution", () => {
    const source = "validator Check { onComplete { for (value of state.A.values) { assert(value > 0); } } }";
    const program = parseLevelScript(source);
    expect(() => validateLevelScriptRules(program, structures)).not.toThrow();
    expect(() => executeValidatorHook(program, "onComplete", {
      currentState: structures, previousState: structures, event: null,
      metrics: { stepCount: 0, operationUsage: {}, routineCallCount: 0 }
    })).toThrow(LevelScriptRuntimeError);
  });

  it("reports the expression location", () => {
    try {
      check("\n  for (item of [1]) {\n    assert(item);\n  }");
      throw new Error("Expected a type error");
    } catch (error) {
      expect(error).toBeInstanceOf(LevelScriptSyntaxError);
      expect(error).toMatchObject({ location: { line: 3 } });
    }
  });
});
