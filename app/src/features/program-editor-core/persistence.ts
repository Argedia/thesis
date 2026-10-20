import type {
  EditorDocument,
  SerializedEditorDocument
} from "./types";
import { createEditorDocument } from "./tree";
import {
  deserializeEditorDocument as deserializeViaAdapter,
  serializeEditorDocument
} from "./adapters/index";

export const serializeProgramDocument = (document: EditorDocument): SerializedEditorDocument =>
  serializeEditorDocument(document);

export const deserializeProgramDocument = (
  payload: SerializedEditorDocument
): EditorDocument => deserializeViaAdapter(payload);

export const createEmptyEditorDocument = () => createEditorDocument();
