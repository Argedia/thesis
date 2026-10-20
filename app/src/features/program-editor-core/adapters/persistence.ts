import type {
	EditorBlock,
	EditorDocument,
	SerializedEditorDocument
} from "../types";
import { createEditorDocument, getActiveProgram, replaceActiveProgram } from "../tree";
import { editorBlocksToProgram } from "./editor-blocks-to-tree";

export const createEditorDocumentFromEditorBlocks = (
	blocks: EditorBlock[],
	source?: EditorDocument | string
): EditorDocument => {
	const programId =
		typeof source === "string" ? source : source ? getActiveProgram(source).id : "program-root";
	const nextProgram = editorBlocksToProgram(blocks, programId);
	if (source && typeof source !== "string") {
		return replaceActiveProgram(source, nextProgram);
	}
	return createEditorDocument(nextProgram);
};

export const serializeEditorDocument = (document: EditorDocument): SerializedEditorDocument => ({
	version: 3,
	routines: document.routines,
	activeRoutineId: document.activeRoutineId
});

export const deserializeEditorDocument = (
	payload: SerializedEditorDocument
): EditorDocument => {
	if (payload.version !== 3) {
		throw new Error(`Unsupported editor document version: ${String((payload as { version?: unknown }).version)}`);
	}
	return createEditorDocument(payload);
};

