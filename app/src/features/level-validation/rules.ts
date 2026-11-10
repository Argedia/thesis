import type { StructureSnapshot } from "@thesis/core-engine";
import type { LevelDefinition, LevelVisualRule } from "@thesis/game-system";
import type { ValidatorProgramAst, ValidatorRule } from "./types";
import { formatLevelScript } from "./formatter";
import { parseLevelScript } from "./parser";

export class LevelScriptRuleError extends Error {
  public constructor(message: string, public readonly line: number, public readonly column: number) {
    super(`${message} (${line}:${column})`);
    this.name = "LevelScriptRuleError";
  }
}

export const toLevelVisualRules = (rules: ValidatorRule[]): LevelVisualRule[] =>
  rules.map((rule) => {
    switch (rule.kind) {
      case "size-bound": return { kind: rule.kind, structureId: rule.structureId, ...(rule.min !== null ? { min: rule.min } : {}), ...(rule.max !== null ? { max: rule.max } : {}) };
      case "value-range": return { kind: rule.kind, structureId: rule.structureId, ...(rule.numericOnly ? { numericOnly: true } : {}), ...(rule.min !== null ? { min: rule.min } : {}), ...(rule.max !== null ? { max: rule.max } : {}) };
      case "descending-stack": return { kind: rule.kind, structureId: rule.structureId };
    }
  });

export const validateLevelScriptRules = (program: ValidatorProgramAst, structures: readonly StructureSnapshot[]): LevelVisualRule[] => {
  const byId = new Map(structures.map((structure) => [structure.id, structure]));
  const seen = new Set<string>();
  for (const rule of program.rules) {
    const structure = byId.get(rule.structureId);
    if (!structure) throw new LevelScriptRuleError(`Unknown structure "${rule.structureId}"`, rule.location.line, rule.location.column);
    const key = `${rule.kind}:${rule.structureId}`;
    if (seen.has(key)) throw new LevelScriptRuleError(`Duplicate rule for "${rule.structureId}"`, rule.location.line, rule.location.column);
    seen.add(key);
    if ((rule.kind === "size-bound" || rule.kind === "value-range") && rule.min !== null && rule.max !== null && rule.min > rule.max) {
      throw new LevelScriptRuleError("Rule minimum cannot exceed maximum", rule.location.line, rule.location.column);
    }
    if (rule.kind === "size-bound" && [rule.min, rule.max].some((value) => value !== null && (!Number.isInteger(value) || value < 0))) {
      throw new LevelScriptRuleError("Size bounds must be nonnegative integers", rule.location.line, rule.location.column);
    }
    if (rule.kind === "descending-stack" && structure.kind !== "stack") {
      throw new LevelScriptRuleError(`descendingStack requires stack "${rule.structureId}"`, rule.location.line, rule.location.column);
    }
  }
  return toLevelVisualRules(program.rules);
};

export const formatLevelScriptWithRules = (program: ValidatorProgramAst, rules: LevelVisualRule[]): string => {
  const location = { line: 1, column: 1 };
  const sourceRules: ValidatorRule[] = rules.map((rule) => {
    switch (rule.kind) {
      case "size-bound": return { kind: rule.kind, structureId: rule.structureId, min: rule.min ?? null, max: rule.max ?? null, location };
      case "value-range": return { kind: rule.kind, structureId: rule.structureId, numericOnly: rule.numericOnly === true, min: rule.min ?? null, max: rule.max ?? null, location };
      case "descending-stack": return { kind: rule.kind, structureId: rule.structureId, location };
    }
  });
  return formatLevelScript({ ...program, rules: sourceRules });
};

/** Compare rule meaning without depending on field order or optional false values. */
export const visualRulesMatch = (left: readonly LevelVisualRule[], right: readonly LevelVisualRule[]): boolean => {
  const canonical = (rules: readonly LevelVisualRule[]) => rules.map((rule) => {
    switch (rule.kind) {
      case "size-bound": return JSON.stringify([rule.kind, rule.structureId, rule.min ?? null, rule.max ?? null]);
      case "value-range": return JSON.stringify([rule.kind, rule.structureId, rule.numericOnly === true, rule.min ?? null, rule.max ?? null]);
      case "descending-stack": return JSON.stringify([rule.kind, rule.structureId]);
    }
  }).sort();
  return JSON.stringify(canonical(left)) === JSON.stringify(canonical(right));
};

/** Validate source and its compiled rules before an imported level is accepted or played. */
export const parseLevelValidator = (level: LevelDefinition): ValidatorProgramAst | null => {
  if (!level.validatorProgram) return null;
  const program = parseLevelScript(level.validatorProgram.source);
  const rules = validateLevelScriptRules(program, level.initialState);
  if (rules.length > 0 && !visualRulesMatch(rules, level.constraints.rules ?? [])) {
    throw new Error("LevelScript rules do not match level constraints.");
  }
  return program;
};
