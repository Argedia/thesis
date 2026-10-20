import { describe, expect, it } from "vitest";
import {
  createConditionalBlock,
  createEditorBlock,
  createEditorDocumentFromEditorBlocks,
  createForEachBlock,
  createFunctionDefinitionBlock,
  createTypeDefinitionBlock,
  createValueBlock,
  createWhileBlock,
  projectDocumentToEditorBlocks,
  serializeProgramDocument
} from "../app/src/features/program-editor-core";

describe("editor tree and block projection", () => {
  it("preserves nested structure operations through a block roundtrip", () => {
    const condition = createValueBlock(true);
    condition.id = "condition-value";

    const argument = createValueBlock(7);
    argument.id = "push-argument";

    const push = createEditorBlock("S", "stack", "#f6b457");
    push.id = "push-statement";
    push.operation = "PUSH";
    push.inputBlock = argument;

    const conditional = createConditionalBlock("#f3b2d5", "if");
    conditional.id = "if-statement";
    conditional.inputBlock = condition;
    conditional.bodyBlocks = [push];

    const initialDocument = createEditorDocumentFromEditorBlocks(
      [conditional],
      "program-roundtrip"
    );
    const projectedBlocks = projectDocumentToEditorBlocks(initialDocument);
    const reconstructedDocument = createEditorDocumentFromEditorBlocks(
      projectedBlocks,
      initialDocument
    );

    expect(projectedBlocks).toHaveLength(1);
    expect(projectedBlocks[0]?.id).toBe("if-statement");
    expect(projectedBlocks[0]?.bodyBlocks?.[0]?.id).toBe("push-statement");
    expect(projectedBlocks[0]?.bodyBlocks?.[0]?.inputBlock?.id).toBe("push-argument");
    expect(serializeProgramDocument(reconstructedDocument)).toEqual(
      serializeProgramDocument(initialDocument)
    );
  });

  it("preserves nested if, while and for-each bodies", () => {
    const loop = createWhileBlock();
    loop.id = "while";
    loop.inputBlock = createValueBlock(false);
    const each = createForEachBlock("items", "list", "item");
    each.id = "for-each";
    const conditional = createConditionalBlock();
    conditional.id = "nested-if";
    conditional.inputBlock = createValueBlock(true);
    each.bodyBlocks = [conditional];
    loop.bodyBlocks = [each];

    const document = createEditorDocumentFromEditorBlocks([loop], "nested-program");
    const projected = projectDocumentToEditorBlocks(document);
    const reconstructed = createEditorDocumentFromEditorBlocks(projected, document);

    expect(projected[0]?.bodyBlocks?.[0]?.bodyBlocks?.[0]?.id).toBe("nested-if");
    expect(serializeProgramDocument(reconstructed)).toEqual(serializeProgramDocument(document));
  });

  it("preserves function and type definition headers", () => {
    const functionHeader = createFunctionDefinitionBlock("routine-fn", "calcular");
    functionHeader.id = "function-header";
    const typeHeader = createTypeDefinitionBlock("routine-type", "Elemento");
    typeHeader.id = "type-header";

    for (const block of [functionHeader, typeHeader]) {
      const document = createEditorDocumentFromEditorBlocks([block], `program-${block.id}`);
      const reconstructed = createEditorDocumentFromEditorBlocks(
        projectDocumentToEditorBlocks(document),
        document
      );
      expect(serializeProgramDocument(reconstructed)).toEqual(serializeProgramDocument(document));
    }
  });
});
