import { describe, expect, it } from "vitest";
import {
  LevelScriptSyntaxError,
  formatLevelScript,
  formatLevelScriptWithRules,
  parseLevelScript,
  validateLevelScriptRules,
  visualRulesMatch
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
  it("parses and formats declarative visual rules", () => {
    const source = `validator Rules {
  rules {
    sizeBound(A, min: 1, max: 5);
    valueRange(B, numericOnly: true, min: 0, max: 9);
    descendingStack(A);
  }
  onComplete { pass; }
}`;
    const program = parseLevelScript(source);

    expect(program.rules).toEqual([
      expect.objectContaining({ kind: "size-bound", structureId: "A", min: 1, max: 5 }),
      expect.objectContaining({ kind: "value-range", structureId: "B", numericOnly: true, min: 0, max: 9 }),
      expect.objectContaining({ kind: "descending-stack", structureId: "A" })
    ]);
    expect(formatLevelScript(program)).toContain("sizeBound(A, min: 1, max: 5);");
  });
  it("validates rules against known level structures", () => {
    const program = parseLevelScript(`validator Rules { rules { descendingStack(Q); } onComplete { pass; } }`);
    expect(() => validateLevelScriptRules(program, [{ id: "Q", kind: "queue", values: [] }])).toThrow(/requires stack/);
    const missing = parseLevelScript(`validator Rules { rules { sizeBound(Missing, min: 1); } onComplete { pass; } }`);
    expect(() => validateLevelScriptRules(missing, [{ id: "Q", kind: "queue", values: [] }])).toThrow(/Unknown structure/);
  });
  it("rejects misspelled, duplicate and incorrectly typed rule options", () => {
    for (const rule of ["sizeBound(A, mx: 3)", "sizeBound(A, min: true)", "valueRange(A, numericOnly: 1)", "sizeBound(A, min: 1, min: 2)", "descendingStack(A, max: 2)"]) {
      expect(() => parseLevelScript(`validator Rules { rules { ${rule}; } }`)).toThrow(LevelScriptSyntaxError);
    }
  });

  it("preserves expression grouping when formatting", () => {
    const source = "validator Rules { onComplete { assert(!(true || false) && (false || true)); } }";
    const formatted = formatLevelScript(parseLevelScript(source));
    expect(formatted).toContain("!(true || false) && (false || true)");
    expect(formatLevelScript(parseLevelScript(formatted))).toBe(formatted);
  });

  it("round-trips negative rule limits and escaped validator messages", () => {
    const source = 'validator Rules { rules { valueRange(A, min: -2.5); } onComplete { fail("line\\n\\t\\u0041"); } }';
    const program = parseLevelScript(source);
    expect(program.rules[0]).toMatchObject({ min: -2.5 });
    const formatted = formatLevelScript(program);
    expect(formatLevelScript(parseLevelScript(formatted))).toBe(formatted);
    expect(formatted).toContain('fail("line\\n\\tA");');
  });

  it("replaces visual rules while preserving procedural validator behavior", () => {
    const original = parseLevelScript("validator Demo { rules { sizeBound(A, max: 2); } onComplete { assert(!(false || false)); } }");
    const source = formatLevelScriptWithRules(original, [{ kind: "size-bound", structureId: "A", max: 5 }]);
    const updated = parseLevelScript(source);
    expect(updated.rules[0]).toMatchObject({ kind: "size-bound", max: 5 });
    expect(source).toContain("assert(!(false || false));");
    expect(visualRulesMatch(validateLevelScriptRules(updated, [{ id: "A", kind: "stack", values: [] }]), [{ structureId: "A", max: 5, kind: "size-bound" }])).toBe(true);
  });

  it("supports structure IDs that require quoting", () => {
    const program = parseLevelScript('validator Demo { rules { sizeBound("stack-one", max: 3); } }');
    expect(program.rules[0]).toMatchObject({ structureId: "stack-one" });
    expect(formatLevelScript(program)).toContain('sizeBound("stack-one", max: 3);');
  });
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
