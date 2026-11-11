import type { StructureSnapshot } from "@thesis/core-engine";
import { LevelScriptSyntaxError, type ValidatorExpression, type ValidatorProgramAst, type ValidatorStatement } from "./types";

const BUILTINS: Record<string, number> = { empty: 1, equals: 2, descending: 1, contains: 2, count: 1 };
type Kind = "number" | "string" | "boolean" | "null" | "array" | "structure" | "state" | "metrics" | "event" | "operation-usage" | "unknown";
type Type = { kind: Kind; element?: Types };
type Types = readonly Type[];
const type = (kind: Kind): Type => ({ kind });
const valueTypes: Types = [type("number"), type("string"), type("boolean")];
const unknown: Types = [type("unknown")];
const array = (element: Types): Types => [{ kind: "array", element }];

/** Infer every expression in the supported grammar. Dynamic values are checked again at runtime. */
export const validateLevelScriptExpressions = (program: ValidatorProgramAst, structures: readonly StructureSnapshot[]): void => {
  const structureIds = new Set(structures.map((structure) => structure.id));
  const stateCollections = new Set(["structures", "stacks", "queues", "lists"]);
  const requireType = (actual: Types, allowed: Kind[], message: string, node: ValidatorExpression) => {
    // A union with at least one compatible possibility depends on runtime data.
    if (!actual.some((item) => item.kind === "unknown" || allowed.includes(item.kind))) {
      throw new LevelScriptSyntaxError(message, node.location);
    }
  };
  const memberType = (object: Types, property: string, node: ValidatorExpression): Types => {
    const result: Type[] = [];
    let diagnostic: string | undefined;
    for (const item of object) {
      switch (item.kind) {
        case "state":
          if (structureIds.has(property)) result.push(type("structure"));
          else if (stateCollections.has(property)) result.push(...array([type("structure")]));
          else diagnostic ??= `Unknown structure or state property "${property}"`;
          break;
        case "structure":
          if (property === "values") result.push(...array(valueTypes));
          else if (property === "id" || property === "kind") result.push(type("string"));
          else diagnostic ??= `Unknown structure property "${property}"`;
          break;
        case "metrics":
          if (property === "stepCount" || property === "routineCallCount") result.push(type("number"));
          else if (property === "operationUsage") result.push(type("operation-usage"));
          else diagnostic ??= `Unknown metrics property "${property}"`;
          break;
        case "event":
          if (property === "type" || property === "structureId") result.push(type("string"));
          else if (property === "value") result.push(...valueTypes);
          else diagnostic ??= `Unknown event property "${property}"`;
          break;
        case "operation-usage": result.push(type("number")); break;
        case "unknown": result.push(type("unknown")); break;
        // Nullable and mixed values can still succeed at runtime; preserve the
        // valid alternatives and let the interpreter check the actual value.
        default: break;
      }
    }
    if (!result.length) throw new LevelScriptSyntaxError(diagnostic ?? `Cannot access property "${property}" on ${object.map((item) => item.kind).join(" or ")}`, node.location);
    return result;
  };
  const expression = (node: ValidatorExpression, locals: ReadonlyMap<string, Types>): Types => {
    switch (node.kind) {
      case "literal": return [type(node.value === null ? "null" : typeof node.value as Kind)];
      case "array": return array(node.elements.length ? node.elements.flatMap((item) => expression(item, locals)) : unknown);
      case "identifier": {
        const local = locals.get(node.name);
        if (local) return local;
        if (node.name === "state" || node.name === "previousState") return [type("state")];
        if (node.name === "metrics") return [type("metrics")];
        if (node.name === "event") return [type("event"), type("null")];
        throw new LevelScriptSyntaxError(`Unknown identifier "${node.name}"`, node.location);
      }
      case "member": return memberType(expression(node.object, locals), node.property, node);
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
        return [type(node.callee.name === "count" ? "number" : "boolean")];
      }
      case "unary": requireType(expression(node.operand, locals), ["boolean"], "! expects a boolean", node.operand); return [type("boolean")];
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
        return [type("boolean")];
      }
    }
  };
  const statements = (items: ValidatorStatement[], locals: ReadonlyMap<string, Types>): void => {
    for (const statement of items) {
      switch (statement.kind) {
        case "assert": requireType(expression(statement.condition, locals), ["boolean"], "assert expects a boolean", statement.condition); if (statement.message) requireType(expression(statement.message, locals), ["string"], "Validator message must be text", statement.message); break;
        case "fail": if (statement.message) requireType(expression(statement.message, locals), ["string"], "Validator message must be text", statement.message); break;
        case "pass": break;
        case "if": requireType(expression(statement.condition, locals), ["boolean"], "if expects a boolean", statement.condition); statements(statement.thenBody, locals); if (statement.elseBody) statements(statement.elseBody, locals); break;
        case "for-of": {
          const sourceType = expression(statement.source, locals);
          requireType(sourceType, ["array", "structure"], "for-of expects a structure or array", statement.source);
          const elementTypes = sourceType.flatMap((item): Types => item.kind === "array" ? item.element ?? unknown : item.kind === "structure" ? valueTypes : item.kind === "unknown" ? unknown : []);
          const nested = new Map(locals);
          nested.set(statement.itemName, elementTypes.length ? elementTypes : unknown);
          statements(statement.body, nested);
          break;
        }
      }
    }
  };
  program.hooks.forEach((hook) => statements(hook.statements, new Map()));
};
