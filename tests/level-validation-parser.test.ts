import { describe, expect, it } from "vitest";
import {
  LevelScriptSyntaxError,
  formatLevelScript,
  formatLevelScriptWithRules,
  parseLevelScript,
  rewriteLevelScriptRules,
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
  it("keeps an explicitly empty rules block distinct from no rules block", () => {
    const empty = parseLevelScript("validator Demo { rules {} }");
    expect(empty.hasRulesBlock).toBe(true);
    expect(parseLevelScript(formatLevelScript(empty)).hasRulesBlock).toBe(true);
    expect(parseLevelScript("validator Demo { onComplete { pass; } }").hasRulesBlock).toBe(false);
    expect(() => parseLevelScript("validator Demo { rules {} rules {} }")).toThrow(/Only one rules block/);
  });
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
  it("checks validator names and function arity before execution", () => {
    const structures = [{ id: "A", kind: "stack" as const, values: [1] }];
    for (const body of ["assert(missing);", "assert(typo(state.A));", "assert(empty());", "assert(empty(state.Unknown));", "assert(7);", "assert(empty(3));", "assert(true && 2);", "fail(3);"]) {
      const program = parseLevelScript(`validator Check { onComplete { ${body} } }`);
      expect(() => validateLevelScriptRules(program, structures)).toThrow(LevelScriptSyntaxError);
    }
    const valid = parseLevelScript("validator Check { afterStep { for (stack of state.stacks) { assert(descending(stack.values)); } } }");
    expect(() => validateLevelScriptRules(valid, structures)).not.toThrow();
    expect(() => parseLevelScript("validator Check { onComplete { pass; } onComplete { fail; } }")).toThrow(/Duplicate onComplete/);
  });
  it("checks structure loop variables and known metric properties", () => {
    const structures = [{ id: "A", kind: "stack" as const, values: [1] }];
    for (const body of [
      "for (stack of state.stacks) { assert(empty(stack.valus)); }",
      "assert(metrics.stepCounnt > 0);",
      "assert(state.A.id.values);"
    ]) {
      expect(() => validateLevelScriptRules(parseLevelScript(`validator Check { onComplete { ${body} } }`), structures)).toThrow(LevelScriptSyntaxError);
    }
    const valid = parseLevelScript("validator Check { onComplete { for (stack of state.stacks) { assert(empty(stack.values)); } for (state of state.stacks) { assert(empty(state.values)); } assert(metrics.stepCount >= 0); } }");
    expect(() => validateLevelScriptRules(valid, structures)).not.toThrow();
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

  it("changes visual rules without rewriting hooks or losing rule comments", () => {
    const source = 'validator Demo {\n  rules {\n    // Keep this explanation\n    sizeBound(A, max: 2);\n  }\n  // Keep custom formatting\n  onComplete { assert(!(false || false), "// is text"); }\n}';
    const updated = rewriteLevelScriptRules(source, [{ kind: "size-bound", structureId: "A", max: 5 }]);
    expect(updated).toContain("// Keep this explanation");
    expect(updated).toContain('// Keep custom formatting\n  onComplete { assert(!(false || false), "// is text"); }');
    expect(parseLevelScript(updated).rules[0]).toMatchObject({ max: 5 });
  });

  it("inserts a rules block without reformatting custom hooks or comments", () => {
    const source = 'validator Demo {\n  // code-only comment\n  onComplete { assert(true, "}"); }\n} // trailing }';
    const updated = rewriteLevelScriptRules(source, [{ kind: "descending-stack", structureId: "A" }]);
    expect(updated).toContain('// code-only comment\n  onComplete { assert(true, "}"); }');
    expect(updated).toContain("} // trailing }");
    expect(parseLevelScript(updated).rules[0]).toMatchObject({ kind: "descending-stack", structureId: "A" });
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
