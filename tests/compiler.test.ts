import { describe, expect, it } from "vitest";
import {
  compileEditorDocument,
  type EditorDocument,
  type ExpressionNode,
  type StatementNode
} from "../app/src/features/program-editor-core";

const literal = (
  id: string,
  value: string | number | boolean
): ExpressionNode => ({
  id,
  kind: "literal",
  outputType: typeof value === "boolean" ? "boolean" : "value",
  valueType: typeof value === "boolean" ? "boolean" : "text",
  value
});

const documentWith = (statements: StatementNode[]): EditorDocument => ({
  activeRoutineId: "routine-main",
  routines: [
    {
      id: "routine-main",
      name: "principal",
      program: {
        id: "program-main",
        kind: "program",
        statements
      }
    }
  ]
});

const expressionStatement = (id: string, value: boolean): StatementNode => ({
  id,
  kind: "expression",
  expression: literal(`${id}-value`, value)
});

describe("program compiler", () => {
  it("compiles a complete assignment expression", () => {
    const assignment: StatementNode = {
      id: "assign-total",
      kind: "assign",
      targetName: "total",
      value: {
        id: "sum",
        kind: "binary",
        operator: "add",
        outputType: "value",
        left: literal("left", 1),
        right: literal("right", 2)
      }
    };

    const result = compileEditorDocument(documentWith([assignment]));

    expect(result.isComplete).toBe(true);
    expect(result.diagnostics).toEqual([]);
    expect(result.instructions.map((instruction) => instruction.kind)).toEqual(["assign"]);
    expect(result.nodeInstructionMap[assignment.id]).toEqual([0]);
  });

  it("reports incomplete assignments against their node", () => {
    const assignment: StatementNode = {
      id: "assign-incomplete",
      kind: "assign",
      targetName: "total",
      value: null
    };

    const result = compileEditorDocument(documentWith([assignment]));

    expect(result.isComplete).toBe(false);
    expect(result.diagnosticDetails).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          nodeId: assignment.id,
          message: "Assignments need a complete value."
        })
      ])
    );
  });

  it("compiles if/else branches with resolved jump targets", () => {
    const conditional: StatementNode = {
      id: "if-main",
      kind: "if",
      mode: "if-else",
      condition: literal("if-condition", true),
      thenBody: [expressionStatement("then-expression", true)],
      elseBody: [expressionStatement("else-expression", false)]
    };

    const result = compileEditorDocument(documentWith([conditional]));

    expect(result.isComplete).toBe(true);
    expect(result.instructions.map((instruction) => instruction.kind)).toEqual([
      "eval-condition",
      "jump-if-false",
      "expression",
      "jump",
      "expression"
    ]);
    expect(result.instructions[1]?.jumpTargetIp).toBe(4);
    expect(result.instructions[3]?.jumpTargetIp).toBe(5);
  });

  it("compiles while and resolves break to loop end", () => {
    const loop: StatementNode = {
      id: "while-main",
      kind: "while",
      condition: literal("while-condition", true),
      body: [{ id: "break-main", kind: "break" }]
    };

    const result = compileEditorDocument(documentWith([loop]));

    expect(result.isComplete).toBe(true);
    expect(result.instructions.map((instruction) => instruction.kind)).toEqual([
      "eval-condition",
      "jump-if-false",
      "break",
      "jump"
    ]);
    expect(result.instructions[1]?.jumpTargetIp).toBe(4);
    expect(result.instructions[2]?.jumpTargetIp).toBe(4);
    expect(result.instructions[3]?.jumpTargetIp).toBe(0);
  });

  it("compiles for-each lifecycle and loop break", () => {
    const loop: StatementNode = {
      id: "for-each-main",
      kind: "for-each",
      itemDeclarationId: "item-declaration",
      itemName: "item",
      sourceStructureId: "L",
      sourceStructureKind: "list",
      body: [{ id: "for-each-break", kind: "break" }]
    };

    const result = compileEditorDocument(documentWith([loop]));

    expect(result.isComplete).toBe(true);
    expect(result.instructions.map((instruction) => instruction.kind)).toEqual([
      "for-each-init",
      "for-each-check",
      "for-each-assign-item",
      "break",
      "for-each-advance"
    ]);
    expect(result.instructions[1]?.jumpTargetIp).toBe(5);
    expect(result.instructions[3]?.jumpTargetIp).toBe(5);
    expect(result.instructions[4]?.jumpTargetIp).toBe(1);
  });

  it("compiles a structure operation and preserves its source node", () => {
    const push: StatementNode = {
      id: "push-main",
      kind: "call",
      calleeKind: "structure",
      structureId: "S",
      structureKind: "stack",
      operation: "PUSH",
      args: [literal("push-value", 9)]
    };

    const result = compileEditorDocument(documentWith([push]));

    expect(result.isComplete).toBe(true);
    expect(result.operations).toHaveLength(1);
    expect(result.operationNodeIds).toEqual([push.id]);
    expect(result.instructions[0]).toEqual(
      expect.objectContaining({ kind: "call", nodeId: push.id, breakpointable: true })
    );
  });

  it("reports incomplete loop conditions", () => {
    const loop: StatementNode = {
      id: "while-incomplete",
      kind: "while",
      condition: null,
      body: []
    };

    const result = compileEditorDocument(documentWith([loop]));

    expect(result.isComplete).toBe(false);
    expect(result.diagnosticDetails).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: "loopConditionIncomplete",
          nodeId: loop.id
        })
      ])
    );
  });
});
