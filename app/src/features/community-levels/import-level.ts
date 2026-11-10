import { parseImportedLevelDefinition } from "@thesis/storage";
import { assertKnownLevelFields, normalizeLevelDocumentObject, parseLevelDocument, parseLevelValidator } from "../level-validation";
import { deserializeProgramDocument } from "../program-editor-core/persistence";

const validateStarterDocument = (source: string | undefined): void => {
  if (source === undefined) return;
  try {
    const document: unknown = JSON.parse(source);
    if (!document || typeof document !== "object" || !("version" in document) || document.version !== 3 ||
        !("routines" in document) || !Array.isArray(document.routines) || document.routines.length === 0 ||
        !("activeRoutineId" in document) || typeof document.activeRoutineId !== "string" ||
        !document.routines.some((routine: unknown) => !!routine && typeof routine === "object" && "id" in routine && routine.id === document.activeRoutineId)) {
      throw new Error("Invalid starter document.");
    }
    deserializeProgramDocument(document as Parameters<typeof deserializeProgramDocument>[0]);
  } catch {
    throw new Error("Invalid starter program: expected a valid version 3 editor document with an active routine.");
  }
};

/** Parse a complete JSON level, including any starter document and validator. */
export const parseCommunityLevelText = (text: string) => {
  let level;
  if (/^\s*level\s*\{/.test(text)) level = parseLevelDocument(text);
  else {
    const raw = normalizeLevelDocumentObject(JSON.parse(text) as unknown);
    assertKnownLevelFields(raw);
    level = parseImportedLevelDefinition(raw);
  }
  parseLevelValidator(level);
  validateStarterDocument(level.tooling?.starterDocumentJson);
  return level;
};
