import type { DataValue, StructureSnapshot } from "@thesis/core-engine";
import type {
  ValidatorExpression,
  ValidatorHook,
  ValidatorProgramAst,
  ValidatorStatement
} from "./types";

export interface ValidatorEventView {
  type: string;
  structureId?: string;
  value?: unknown;
}

export interface ValidatorMetricsView {
  stepCount: number;
  operationUsage: Readonly<Record<string, number>>;
  routineCallCount: number;
}

export interface ValidatorExecutionContext {
  currentState: readonly StructureSnapshot[];
  previousState: readonly StructureSnapshot[];
  event: ValidatorEventView | null;
  metrics: ValidatorMetricsView;
}

export type ValidatorExecutionResult =
  | { status: "pass" }
  | { status: "fail"; message: string };

export class LevelScriptRuntimeError extends Error {
  public constructor(message: string) {
    super(message);
    this.name = "LevelScriptRuntimeError";
  }
}

type RuntimeValue = string | number | boolean | null | RuntimeValue[] | RuntimeObject;
type RuntimeObject = { readonly [key: string]: RuntimeValue };

interface EvaluationState {
  remainingInstructions: number;
  readonly globals: Record<string, RuntimeValue>;
  readonly scopes: Array<Record<string, RuntimeValue>>;
}

type StatementSignal = ValidatorExecutionResult | null;

const scalarValue = (value: DataValue | { value: DataValue }): DataValue =>
  typeof value === "object" && value !== null && "value" in value ? value.value : value;

const cloneRuntimeValue = (value: RuntimeValue): RuntimeValue => {
  if (Array.isArray(value)) return value.map(cloneRuntimeValue);
  if (value !== null && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, cloneRuntimeValue(item)]));
  }
  return value;
};

const toStructureView = (structure: StructureSnapshot): RuntimeObject => ({
  id: structure.id,
  kind: structure.kind,
  values: structure.values.map(scalarValue) as RuntimeValue[]
});

const toStateView = (structures: readonly StructureSnapshot[]): RuntimeObject => {
  const byId = Object.fromEntries(structures.map((structure) => [structure.id, toStructureView(structure)]));
  return {
    structures: structures.map(toStructureView),
    stacks: structures.filter((structure) => structure.kind === "stack").map(toStructureView),
    queues: structures.filter((structure) => structure.kind === "queue").map(toStructureView),
    lists: structures.filter((structure) => structure.kind === "list").map(toStructureView),
    ...byId
  };
};

const isRuntimeObject = (value: RuntimeValue): value is RuntimeObject =>
  value !== null && !Array.isArray(value) && typeof value === "object";

const isEqual = (left: RuntimeValue, right: RuntimeValue): boolean =>
  JSON.stringify(left) === JSON.stringify(right);

const requireArray = (value: RuntimeValue, message: string): RuntimeValue[] => {
  if (Array.isArray(value)) return value;
  if (isRuntimeObject(value) && Array.isArray(value.values)) return value.values;
  throw new LevelScriptRuntimeError(message);
};

const requireBoolean = (value: RuntimeValue, message: string): boolean => {
  if (typeof value !== "boolean") throw new LevelScriptRuntimeError(message);
  return value;
};

const asMessage = (value: RuntimeValue | null, fallback: string): string => {
  if (value === null) return fallback;
  if (typeof value !== "string") throw new LevelScriptRuntimeError("Validator messages must be text.");
  return value;
};

const consume = (state: EvaluationState): void => {
  state.remainingInstructions -= 1;
  if (state.remainingInstructions < 0) {
    throw new LevelScriptRuntimeError("Validator instruction budget exceeded.");
  }
};

const resolveIdentifier = (name: string, state: EvaluationState): RuntimeValue => {
  for (let index = state.scopes.length - 1; index >= 0; index -= 1) {
    const scope = state.scopes[index]!;
    if (Object.prototype.hasOwnProperty.call(scope, name)) return scope[name]!;
  }
  if (!Object.prototype.hasOwnProperty.call(state.globals, name)) throw new LevelScriptRuntimeError(`Unknown validator identifier "${name}".`);
  return state.globals[name]!;
};

const evaluateBuiltin = (name: string, args: RuntimeValue[]): RuntimeValue => {
  switch (name) {
    case "empty": return requireArray(args[0] ?? null, "empty expects an array.").length === 0;
    case "equals": return isEqual(args[0] ?? null, args[1] ?? null);
    case "descending": {
      const values = requireArray(args[0] ?? null, "descending expects an array.");
      return values.every((value, index) => index === 0 || (typeof values[index - 1] === "number" && typeof value === "number" && (values[index - 1] as number) > value));
    }
    case "contains": return requireArray(args[0] ?? null, "contains expects an array.").some((value) => isEqual(value, args[1] ?? null));
    case "count": return requireArray(args[0] ?? null, "count expects an array.").length;
    default: throw new LevelScriptRuntimeError(`Unknown validator function "${name}".`);
  }
};

const evaluateExpression = (expression: ValidatorExpression, state: EvaluationState): RuntimeValue => {
  consume(state);
  switch (expression.kind) {
    case "literal": return expression.value;
    case "array": return expression.elements.map((element) => evaluateExpression(element, state));
    case "identifier": return resolveIdentifier(expression.name, state);
    case "member": {
      const object = evaluateExpression(expression.object, state);
      if (!isRuntimeObject(object) || !Object.prototype.hasOwnProperty.call(object, expression.property)) {
        throw new LevelScriptRuntimeError(`Unknown validator property "${expression.property}".`);
      }
      return object[expression.property]!;
    }
    case "call": {
      if (expression.callee.kind !== "identifier") {
        throw new LevelScriptRuntimeError("Validator calls must use an approved global function.");
      }
      return evaluateBuiltin(expression.callee.name, expression.args.map((argument) => evaluateExpression(argument, state)));
    }
    case "unary": return !requireBoolean(evaluateExpression(expression.operand, state), "! expects a boolean.");
    case "binary": {
      const left = evaluateExpression(expression.left, state);
      if (expression.operator === "&&") return requireBoolean(left, "&& expects booleans.") && requireBoolean(evaluateExpression(expression.right, state), "&& expects booleans.");
      if (expression.operator === "||") return requireBoolean(left, "|| expects booleans.") || requireBoolean(evaluateExpression(expression.right, state), "|| expects booleans.");
      const right = evaluateExpression(expression.right, state);
      if (expression.operator === "==") return isEqual(left, right);
      if (expression.operator === "!=") return !isEqual(left, right);
      if (typeof left !== "number" || typeof right !== "number") throw new LevelScriptRuntimeError(`${expression.operator} expects numbers.`);
      if (expression.operator === ">") return left > right;
      if (expression.operator === ">=") return left >= right;
      if (expression.operator === "<") return left < right;
      return left <= right;
    }
  }
};

const executeStatements = (statements: ValidatorStatement[], state: EvaluationState): StatementSignal => {
  for (const statement of statements) {
    consume(state);
    switch (statement.kind) {
      case "assert": {
        if (!requireBoolean(evaluateExpression(statement.condition, state), "assert expects a boolean.")) {
          return { status: "fail", message: asMessage(statement.message ? evaluateExpression(statement.message, state) : null, "Validator assertion failed.") };
        }
        break;
      }
      case "fail": return { status: "fail", message: asMessage(statement.message ? evaluateExpression(statement.message, state) : null, "Validator failed.") };
      case "pass": return { status: "pass" };
      case "if": {
        const branch = requireBoolean(evaluateExpression(statement.condition, state), "if expects a boolean.") ? statement.thenBody : statement.elseBody;
        if (branch) {
          const result = executeStatements(branch, state);
          if (result) return result;
        }
        break;
      }
      case "for-of": {
        const values = requireArray(evaluateExpression(statement.source, state), "for ... of expects an array.");
        for (const value of values) {
          state.scopes.push({ [statement.itemName]: cloneRuntimeValue(value) });
          const result = executeStatements(statement.body, state);
          state.scopes.pop();
          if (result) return result;
        }
        break;
      }
    }
  }
  return null;
};

const toGlobals = (context: ValidatorExecutionContext): Record<string, RuntimeValue> => ({
  state: toStateView(context.currentState),
  previousState: toStateView(context.previousState),
  event: context.event ? cloneRuntimeValue(context.event as unknown as RuntimeObject) : null,
  metrics: {
    stepCount: context.metrics.stepCount,
    operationUsage: cloneRuntimeValue(context.metrics.operationUsage as RuntimeObject),
    routineCallCount: context.metrics.routineCallCount
  }
});

export const executeValidatorHook = (
  program: ValidatorProgramAst,
  phase: ValidatorHook["phase"],
  context: ValidatorExecutionContext,
  instructionBudget = 1_000
): ValidatorExecutionResult => {
  if (!Number.isInteger(instructionBudget) || instructionBudget < 1) {
    throw new LevelScriptRuntimeError("Validator instruction budget must be a positive integer.");
  }
  const hook = program.hooks.find((candidate) => candidate.phase === phase);
  if (!hook) return { status: "pass" };
  const state: EvaluationState = { remainingInstructions: instructionBudget, globals: toGlobals(context), scopes: [] };
  return executeStatements(hook.statements, state) ?? { status: "pass" };
};
