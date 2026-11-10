import { LEVEL_OPERATIONS, type LevelDefinition } from "@thesis/game-system";
import { parseImportedLevelDefinition, parseLevelDefinition } from "@thesis/storage";
import { parseLevelScript } from "./parser";
import { parseLevelValidator, validateLevelScriptRules, visualRulesMatch } from "./rules";

/** Reject unrecognized fields before schema normalization can discard author data. */
export const assertKnownLevelFields = (input: unknown): void => {
  const check = (value: unknown, allowed: readonly string[], path: string) => {
    if (!value || typeof value !== "object" || Array.isArray(value)) return;
    for (const key of Object.keys(value)) {
      if (!allowed.includes(key) && !key.startsWith("_")) throw new Error(`Unknown field ${path}.${key}.`);
    }
  };
  if (!input || typeof input !== "object" || Array.isArray(input)) return;
  const level = input as Record<string, unknown>;
  check(level, ["schemaVersion", "id", "title", "initialState", "goalState", "constraints", "playLayout", "editorLayout", "metadata", "teachingPlan", "teaching", "tooling", "validatorProgram"], "level");
  check(level.constraints, ["operationPolicy", "allowedOperations", "requiredOperations", "forbiddenOperations", "requiredBlockKinds", "blockLimits", "maxSteps", "allowAdditionalRoutines", "maxRoutineCount", "minRoutineCount", "requiresRoutineCall", "maxBlocksGlobal", "maxBlocksByRoutine", "rules"], "constraints");
  const constraints = level.constraints as Record<string, unknown> | undefined;
  check(constraints?.operationPolicy, LEVEL_OPERATIONS, "constraints.operationPolicy");
  if (Array.isArray(constraints?.rules)) constraints.rules.forEach((rule, index) => check(rule, ["kind", "structureId", "min", "max", "numericOnly"], `constraints.rules[${index}]`));
  check(level.metadata, ["catalog", "source", "structuresUsed", "difficulty", "author", "description", "hidden"], "metadata");
  check(level.tooling, ["availableStructures", "advancedToolsEnabled", "starterDocument", "starterDocumentJson", "lockStarterBlocks", "lockedBlockIds"], "tooling");
  check(level.validatorProgram, ["language", "languageVersion", "source"], "validatorProgram");
  check(level.playLayout, ["panelOrder", "initialPanel"], "playLayout");
  check(level.editorLayout, ["structureOrder", "leftPanel", "rightPanel", "bottomPanel", "openTabs"], "editorLayout");
  for (const stateName of ["initialState", "goalState"] as const) {
    if (!Array.isArray(level[stateName])) continue;
    level[stateName].forEach((item: unknown, index: number) => {
      const path = `${stateName}[${index}]`;
      check(item, ["id", "kind", "values", "properties"], path);
      if (!item || typeof item !== "object" || Array.isArray(item)) return;
      const structure = item as Record<string, unknown>;
      check(structure.properties, ["color", "nodeAutoTaint"], `${path}.properties`);
      if (Array.isArray(structure.values)) structure.values.forEach((node, nodeIndex) => check(node, ["value", "color", "autoTaint"], `${path}.values[${nodeIndex}]`));
    });
  }
  for (const planName of ["teaching", "teachingPlan"] as const) {
    const plan = level[planName];
    check(plan, ["introduces", "messages", "reinforces", "inf261Reference"], planName);
    if (plan && typeof plan === "object" && "messages" in plan && Array.isArray(plan.messages)) {
      plan.messages.forEach((message, index) => check(message, ["trigger", "title", "body", "concepts"], `${planName}.messages[${index}]`));
    }
  }
};

/** Allow authors to write starter programs as an object rather than escaped JSON. */
export const normalizeLevelDocumentObject = (input: unknown): unknown => {
  if (!input || typeof input !== "object" || Array.isArray(input) || !("tooling" in input)) return input;
  const tooling = input.tooling;
  if (!tooling || typeof tooling !== "object" || Array.isArray(tooling) || !("starterDocument" in tooling)) return input;
  if ("starterDocumentJson" in tooling) throw new Error("Specify only one starter document representation.");
  if (!tooling.starterDocument || typeof tooling.starterDocument !== "object" || Array.isArray(tooling.starterDocument)) {
    throw new Error("starterDocument must be a version 3 editor document object.");
  }
  const { starterDocument, ...otherTooling } = tooling;
  return { ...input, tooling: { ...otherTooling, starterDocumentJson: JSON.stringify(starterDocument) } };
};

/** A complete LevelScript file contains a JSON level object followed by optional validator code. */
export const parseLevelDocument = (source: string): LevelDefinition => {
  if (source.length > 2_000_000) throw new Error("LevelScript document is too large.");
  const prefix = /^\s*level\s*(?=\{)/.exec(source);
  if (!prefix) throw new Error('Expected "level" followed by a JSON object.');
  const start = prefix[0].length;
  let depth = 0;
  let quoted = false;
  let escaped = false;
  let end = -1;
  for (let index = start; index < source.length; index += 1) {
    const char = source[index]!;
    if (quoted) {
      if (escaped) escaped = false;
      else if (char === "\\") escaped = true;
      else if (char === '"') quoted = false;
    } else if (char === '"') quoted = true;
    else if (char === "{") depth += 1;
    else if (char === "}" && --depth === 0) { end = index + 1; break; }
  }
  if (end < 0) throw new Error("Unterminated level object.");
  const raw: unknown = normalizeLevelDocumentObject(JSON.parse(source.slice(start, end)));
  assertKnownLevelFields(raw);
  const validatorSource = source.slice(end).trim();
  if (validatorSource && raw && typeof raw === "object" && "validatorProgram" in raw) {
    throw new Error("Specify the validator after the level object, not twice.");
  }
  const level = parseImportedLevelDefinition(raw);
  if (!validatorSource) {
    parseLevelValidator(level);
    return level;
  }
  const program = parseLevelScript(validatorSource);
  const rules = validateLevelScriptRules(program, level.initialState);
  if (program.hasRulesBlock && level.constraints.rules?.length && !visualRulesMatch(rules, level.constraints.rules)) {
    throw new Error("LevelScript rules do not match level constraints.");
  }
  const result = parseLevelDefinition({
    ...level,
    constraints: { ...level.constraints, ...(program.hasRulesBlock ? { rules } : {}) },
    validatorProgram: { language: "levelscript", languageVersion: 1, source: validatorSource }
  });
  parseLevelValidator(result);
  return result;
};

export const formatLevelDocument = (level: LevelDefinition): string => {
  const validator = parseLevelValidator(level);
  const { validatorProgram, ...definition } = level;
  const constraints = { ...definition.constraints };
  if (validator?.hasRulesBlock) delete constraints.rules;
  return `level ${JSON.stringify({ ...definition, constraints }, null, 2)}${validatorProgram ? `\n\n${validatorProgram.source}` : ""}\n`;
};
