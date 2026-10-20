import { describe, expect, it } from "vitest";
import { VisualExecutionEngine } from "@thesis/core-engine";
import {
  analyzeDocumentRoutines,
  analyzeDocumentTypes,
  compileEditorDocument,
  type EditorDocument,
  type ExpressionNode,
  type StatementNode
} from "../app/src/features/program-editor-core";
import { executeVisibleInstruction } from "../app/src/features/play-session/runtime/instruction-executor";
import {
  runRoutineDirect,
  type InterpreterContext
} from "../app/src/features/play-session/runtime/interpreter";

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
      program: { id: "program-main", kind: "program", statements }
    }
  ]
});

const createContext = (
  document: EditorDocument,
  structures: ConstructorParameters<typeof VisualExecutionEngine>[0]["structures"] = []
) => {
  const compiled = compileEditorDocument(document);
  const engine = new VisualExecutionEngine({ structures });
  let syncCount = 0;
  const context: InterpreterContext = {
    engine,
    levelConstraints: null,
    document,
    compiled,
    runtimeFrames: [
      {
        routineId: document.activeRoutineId,
        ip: 0,
        locals: new Map(),
        forEachContexts: new Map()
      }
    ],
    runtimeObjectInstances: new Map(),
    typedObjectHeap: new Map(),
    loopIterationCounts: new Map(),
    lastConditionResult: null,
    syncFromEngine: () => {
      syncCount += 1;
    }
  };

  return { compiled, context, engine, getSyncCount: () => syncCount };
};

const runVisibleInstructions = (context: InterpreterContext) => {
  const executedNodeIds: string[] = [];
  while (true) {
    const instruction = executeVisibleInstruction(context, context.compiled);
    if (!instruction) return executedNodeIds;
    executedNodeIds.push(instruction.nodeId);
  }
};

describe("stepped runtime", () => {
  it("executes declarations, assignments and structure calls in order", () => {
    const statements: StatementNode[] = [
      {
        id: "declare-x",
        kind: "declare",
        variableName: "x",
        bindingKind: "declare",
        declaredTypeRef: { kind: "primitive", primitive: "value" }
      },
      {
        id: "assign-x",
        kind: "assign",
        targetName: "x",
        targetDeclarationId: "declare-x",
        value: literal("five", 5)
      },
      {
        id: "push-seven",
        kind: "call",
        calleeKind: "structure",
        structureId: "S",
        structureKind: "stack",
        operation: "PUSH",
        args: [literal("seven", 7)]
      }
    ];
    const document = documentWith(statements);
    const { context, engine, getSyncCount } = createContext(document, [
      { id: "S", kind: "stack", values: [] }
    ]);

    expect(runVisibleInstructions(context)).toEqual([
      "declare-x",
      "assign-x",
      "push-seven"
    ]);
    expect(context.runtimeFrames[0]?.locals.get("x")).toBe(5);
    expect(engine.getState().structures.S?.values).toEqual([
      expect.objectContaining({ value: 7 })
    ]);
    expect(getSyncCount()).toBe(1);
  });

  it("skips an if body when its condition is false", () => {
    const conditional: StatementNode = {
      id: "if-false",
      kind: "if",
      mode: "if",
      condition: literal("false-condition", false),
      thenBody: [
        {
          id: "unreachable-push",
          kind: "call",
          calleeKind: "structure",
          structureId: "S",
          structureKind: "stack",
          operation: "PUSH",
          args: [literal("value", 1)]
        }
      ],
      elseBody: null
    };
    const document = documentWith([conditional]);
    const { context, engine } = createContext(document, [
      { id: "S", kind: "stack", values: [] }
    ]);

    expect(runVisibleInstructions(context)).toEqual(["if-false"]);
    expect(engine.getState().structures.S?.values).toEqual([]);
  });

  it("rejects assignment values that violate declared runtime type", () => {
    const statements: StatementNode[] = [
      {
        id: "declare-flag",
        kind: "declare",
        variableName: "flag",
        bindingKind: "declare",
        declaredTypeRef: { kind: "primitive", primitive: "boolean" }
      },
      {
        id: "assign-flag",
        kind: "assign",
        targetName: "flag",
        targetDeclarationId: "declare-flag",
        value: literal("invalid-number", 1)
      }
    ];
    const document = documentWith(statements);
    const { context } = createContext(document);

    expect(executeVisibleInstruction(context, context.compiled)?.nodeId).toBe("declare-flag");
    expect(() => executeVisibleInstruction(context, context.compiled)).toThrow(
      "type_mismatch_assign"
    );
    expect(context.runtimeFrames[0]?.locals.get("flag")).toBe(false);
  });

  it("calls a publishable function and returns its computed value", () => {
    const document: EditorDocument = {
      activeRoutineId: "routine-main",
      routines: [
        documentWith([]).routines[0]!,
        {
          id: "routine-increment",
          name: "incrementar",
          program: {
            id: "program-increment",
            kind: "program",
            statements: [
              { id: "function-header", kind: "function-definition", routineId: "routine-increment", name: "incrementar" },
              {
                id: "parameter-value",
                kind: "declare",
                variableName: "value",
                bindingKind: "expect",
                declaredTypeRef: { kind: "primitive", primitive: "value" }
              },
              {
                id: "return-incremented",
                kind: "return",
                value: {
                  id: "add-one",
                  kind: "variable",
                  declarationId: "parameter-value",
                  variableName: "value",
                  mode: "add",
                  operand: literal("one", 1),
                  outputType: "value"
                }
              }
            ]
          }
        }
      ]
    };
    const { context } = createContext(document);

    expect(analyzeDocumentRoutines(document)["routine-increment"]).toMatchObject({
      isPublishable: true,
      returnKind: "value"
    });
    expect(runRoutineDirect(context, "routine-increment", [4], 1)).toBe(5);
  });

  it("derives fields for user-defined types and rejects returns in type routines", () => {
    const document: EditorDocument = {
      activeRoutineId: "routine-type",
      routines: [{
        id: "routine-type",
        name: "Elemento",
        program: {
          id: "program-type",
          kind: "program",
          statements: [
            { id: "type-header", kind: "type-definition", routineId: "routine-type", name: "Elemento" },
            {
              id: "field-label",
              kind: "declare",
              variableName: "label",
              bindingKind: "declare",
              declaredTypeRef: { kind: "primitive", primitive: "text" }
            },
            { id: "invalid-return", kind: "return", value: null }
          ]
        }
      }]
    };

    expect(analyzeDocumentTypes(document)["routine-type"]?.fieldDeclarations).toEqual([
      { name: "label", declaredTypeRef: { kind: "primitive", primitive: "text" } }
    ]);
    expect(analyzeDocumentRoutines(document)["routine-type"]?.diagnostics).toContain(
      "return_in_type_routine"
    );
  });
});
