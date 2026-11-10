import type { StructureSnapshot } from "@thesis/core-engine";
import { LevelScriptSyntaxError, type ValidatorExpression, type ValidatorProgramAst, type ValidatorStatement } from "./types";

const BUILTINS: Record<string, number> = { empty: 1, equals: 2, descending: 1, contains: 2, count: 1 };
const GLOBALS = new Set(["state", "previousState", "event", "metrics"]);
type StaticType = "number" | "string" | "boolean" | "null" | "array" | "structure" | "state" | "metrics" | "unknown";

/** Check names and calls before play; dynamic value types remain checked by the interpreter. */
export const validateLevelScriptExpressions = (program: ValidatorProgramAst, structures: readonly StructureSnapshot[]): void => {
  const stateProperties = new Set(["structures", "stacks", "queues", "lists", ...structures.map((structure) => structure.id)]);
  const requireType = (actual: StaticType, allowed: StaticType[], message: string, node: ValidatorExpression) => {
    if (actual !== "unknown" && !allowed.includes(actual)) throw new LevelScriptSyntaxError(message, node.location);
  };
  const expression = (node: ValidatorExpression, locals: ReadonlySet<string>): StaticType => {
    switch (node.kind) {
      case "literal": return node.value === null ? "null" : typeof node.value as StaticType;
      case "array": node.elements.forEach((item) => expression(item, locals)); return "array";
      case "identifier":
        if (!GLOBALS.has(node.name) && !locals.has(node.name)) throw new LevelScriptSyntaxError(`Unknown identifier "${node.name}"`, node.location);
        if (locals.has(node.name)) return "unknown";
        return node.name === "state" || node.name === "previousState" ? "state" : node.name === "metrics" ? "metrics" : "unknown";
      case "member": {
        if (node.object.kind === "identifier" && (node.object.name === "state" || node.object.name === "previousState") && !stateProperties.has(node.property)) {
          throw new LevelScriptSyntaxError(`Unknown structure or state property "${node.property}"`, node.location);
        }
        const objectType = expression(node.object, locals);
        if (objectType === "state") return ["structures", "stacks", "queues", "lists"].includes(node.property) ? "array" : "structure";
        if (objectType === "structure") {
          if (node.property === "values") return "array";
          if (node.property === "id" || node.property === "kind") return "string";
          throw new LevelScriptSyntaxError(`Unknown structure property "${node.property}"`, node.location);
        }
        if (objectType === "metrics" && (node.property === "stepCount" || node.property === "routineCallCount")) return "number";
        return "unknown";
      }
      case "call": {
        if (node.callee.kind !== "identifier" || !Object.prototype.hasOwnProperty.call(BUILTINS, node.callee.name)) {
          throw new LevelScriptSyntaxError("Call must use a supported validator function", node.location);
        }
        const arity = BUILTINS[node.callee.name]!;
        if (node.args.length !== arity) throw new LevelScriptSyntaxError(`${node.callee.name} expects ${arity} argument(s)`, node.location);
        const types = node.args.map((argument) => expression(argument, locals));
        if (["empty", "descending", "contains", "count"].includes(node.callee.name)) {
          requireType(types[0]!, ["array", "structure"], `${node.callee.name} expects a structure or array`, node.args[0]!);
        }
        return node.callee.name === "count" ? "number" : "boolean";
      }
      case "unary": requireType(expression(node.operand, locals), ["boolean"], "! expects a boolean", node.operand); return "boolean";
      case "binary": {
        const left = expression(node.left, locals);
        const right = expression(node.right, locals);
        if (node.operator === "&&" || node.operator === "||") {
          requireType(left, ["boolean"], `${node.operator} expects booleans`, node.left);
          requireType(right, ["boolean"], `${node.operator} expects booleans`, node.right);
        } else if ([">", ">=", "<", "<="].includes(node.operator)) {
          requireType(left, ["number"], `${node.operator} expects numbers`, node.left);
          requireType(right, ["number"], `${node.operator} expects numbers`, node.right);
        }
        return "boolean";
      }
    }
  };
  const statements = (items: ValidatorStatement[], locals: ReadonlySet<string>): void => {
    for (const statement of items) {
      switch (statement.kind) {
        case "assert": requireType(expression(statement.condition, locals), ["boolean"], "assert expects a boolean", statement.condition); if (statement.message) requireType(expression(statement.message, locals), ["string"], "Validator message must be text", statement.message); break;
        case "fail": if (statement.message) requireType(expression(statement.message, locals), ["string"], "Validator message must be text", statement.message); break;
        case "pass": break;
        case "if": requireType(expression(statement.condition, locals), ["boolean"], "if expects a boolean", statement.condition); statements(statement.thenBody, locals); if (statement.elseBody) statements(statement.elseBody, locals); break;
        case "for-of": requireType(expression(statement.source, locals), ["array", "structure"], "for-of expects a structure or array", statement.source); statements(statement.body, new Set([...locals, statement.itemName])); break;
      }
    }
  };
  program.hooks.forEach((hook) => statements(hook.statements, new Set()));
};
