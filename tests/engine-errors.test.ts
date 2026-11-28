import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { QueueStructure, StackStructure } from "@thesis/core-engine";
import { i18n } from "../app/src/i18n";
import { localizeEngineError } from "../app/src/features/play-session/runtime/engine-errors";

const engineMessage = (run: () => unknown): string => {
  try {
    run();
  } catch (error) {
    return (error as Error).message;
  }
  throw new Error("expected the engine to throw");
};

describe("localizeEngineError", () => {
  let previous: string;
  beforeAll(async () => {
    previous = i18n.language;
    await i18n.changeLanguage("es");
  });
  afterAll(async () => {
    await i18n.changeLanguage(previous);
  });

  it("explains popping from an empty stack in Spanish", () => {
    const message = engineMessage(() => new StackStructure("B", []).extract("POP"));
    expect(localizeEngineError(message)).toBe(
      "Intentaste desapilar de la pila \"B\", pero está vacía: no hay ningún valor en el tope. Revisa el orden de tus bloques e inténtalo de nuevo."
    );
  });

  it("explains dequeuing from an empty queue", () => {
    const message = engineMessage(() => new QueueStructure("Q", []).extract("DEQUEUE"));
    expect(localizeEngineError(message)).toContain("cola \"Q\"");
  });

  it("translates operation names in unsupported-operation errors", () => {
    expect(localizeEngineError("Stack \"S\" only supports PUSH for insertion.")).toBe("\"S\" solo permite apilar para esta acción.");
  });

  it("leaves unknown messages unchanged", () => {
    expect(localizeEngineError("Something unexpected.")).toBe("Something unexpected.");
  });

  it("follows the active language", async () => {
    await i18n.changeLanguage("en");
    expect(localizeEngineError("Stack \"B\" is empty.")).toContain("You tried to pop from stack \"B\"");
    await i18n.changeLanguage("es");
  });
});
