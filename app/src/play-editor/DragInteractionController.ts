import { ghostGeometry, type DragDropGeometryService } from "./DragDropGeometry";
import { buildEditorLineLayout } from "./model";
import type {
  ControlBodyKey,
  EditorBlock,
  EditorDocument,
  EditorDragState,
  PaletteBlock
} from "./model";
import { getOutputType } from "../features/program-editor-core/adapters/block-slots";
import { t } from "../i18n-helpers";
import type { PendingPress, ResolvedDropPlacement } from "./contracts/types";
import { isTouchPointer, trackTouchPress } from "./interaction/TouchPressGesture";

/** Touch drags carry the block this far above the fingertip so it stays visible. */
const TOUCH_GHOST_LIFT_PX = 24;

const paletteDragFields = (block: PaletteBlock) => ({
  source: "palette" as const,
  blockKind: block.kind,
  outputType: block.outputType,
  color: block.color,
  structureId: block.structureId,
  structureKind: block.structureKind,
  literalValue: block.literalValue,
  declaredTypeRef: block.declaredTypeRef,
  variableName: block.variableName,
  variableSourceId: block.variableSourceId,
  variableOperationMode: block.variableOperationMode,
  expressionFamily: block.expressionFamily,
  bindingKind: block.bindingKind,
  routineId: block.routineId,
  routineName: block.routineName,
  typeRoutineId: block.typeRoutineId,
  typeName: block.typeName,
  typeFieldName: block.typeFieldName,
  routineReturnKind: block.routineReturnKind,
  routineParamNames: block.routineParamNames,
  routineCallMode: block.routineCallMode,
  routineExportKind: block.routineExportKind,
  routineMemberName: block.routineMemberName,
  routineMemberKind: block.routineMemberKind,
  routineMemberRoutineId: block.routineMemberRoutineId,
  routineMemberRoutineName: block.routineMemberRoutineName,
  forEachItemDeclarationId: block.forEachItemDeclarationId,
  forEachItemName: block.forEachItemName,
  forEachSourceStructureId: block.forEachSourceStructureId,
  forEachSourceStructureKind: block.forEachSourceStructureKind,
  referenceTargetKind: block.referenceTargetKind,
  referenceTargetId: block.referenceTargetId
});

export interface DragInteractionControllerContext {
  isLocked(): boolean;
  isBlockLocked(blockId: string): boolean;
  getBlocks(): EditorBlock[];
  getMaxBlocks(): number;
  getGeometryService(): DragDropGeometryService;
  getPressState(): PendingPress | null;
  setPressState(pressState: PendingPress | null): void;
  getDragState(): EditorDragState | null;
  setDragState(dragState: EditorDragState | null): void;
  closeWheel(): void;
  render(): void;
  emitStatus(message: string): void;
  findBlockById(blocks: EditorBlock[], blockId: string): EditorBlock | null;
  findInputOwnerId(blocks: EditorBlock[], blockId: string): string | null;
  resolveInsertedBlockFromDrag(
    dragState: EditorDragState,
    matchesPaletteBlock: (block: PaletteBlock) => boolean
  ): Promise<EditorBlock | null>;
  resolveBaseDocumentForDrop(
    dragState: EditorDragState | null,
    document: EditorDocument
  ): EditorDocument;
  getDocument(): EditorDocument;
  canUseSlotTarget(targetSlotKey: string): boolean;
  getInlinePreviewBlocks(): EditorBlock[] | null;
  canInsertPaletteBlock(dragState: EditorDragState): {
    allowed: boolean;
    message?: string;
  };
  applyDropDestination(
    document: EditorDocument,
    insertedBlock: EditorBlock,
    placement: ResolvedDropPlacement & {
      slotTargetId?: string | null;
      rowIndex?: number;
      chosenIndent?: number;
    }
  ): { nextDocument: EditorDocument; status: string };
  setDocument(nextDocument: EditorDocument): void;
  onPaletteBlockInserted?(block: EditorBlock): void | Promise<void>;
  /** Returns top-level selected IDs if the given blockId is part of a multi-selection; null otherwise. */
  getMultiDragIds(blockId: string): string[] | null;
  /** Called when a block is tapped (pressed then released without dragging). */
  onBlockTap(blockId: string): void;
  /** Called when a finger holds a block and lifts without dragging it. */
  onBlockLongPress(event: PointerEvent, blockId: string): void;
  /**
   * Moves blocks with the given ids so they appear immediately after `afterBlockId`
   * in the block tree (same container). Returns the updated document.
   */
  moveBlocksAfter(document: EditorDocument, afterBlockId: string, blockIds: string[]): EditorDocument;
}

export class DragInteractionController {
  public constructor(private readonly ctx: DragInteractionControllerContext) {}

  /**
   * Handles a press on a palette block. Mouse and pen drag right away; a
   * finger must hold first so the palette can still scroll, and a tap appends
   * the block to the program instead.
   */
  public pressPaletteBlock(event: PointerEvent, block: PaletteBlock, element: HTMLElement): void {
    if (this.ctx.isLocked()) {
      return;
    }
    if (!isTouchPointer(event)) {
      this.startPaletteDrag(event, block, element.getBoundingClientRect());
      return;
    }
    trackTouchPress(event, {
      onHold: (latest) => this.startPaletteDrag(latest, block, element.getBoundingClientRect()),
      onTap: () => void this.appendPaletteBlock(block)
    });
  }

  /** Adds a palette block at the end of the active routine. */
  public async appendPaletteBlock(block: PaletteBlock): Promise<void> {
    if (this.ctx.isLocked()) {
      return;
    }
    this.ctx.closeWheel();
    await this.commitDrop({
      pointerId: -1,
      ...paletteDragFields(block),
      x: 0,
      y: 0,
      width: 0,
      height: 0,
      offsetX: 0,
      offsetY: 0,
      rowIndex: buildEditorLineLayout(this.ctx.getBlocks()).length,
      chosenIndent: 0,
      isOverEditor: true,
      laneLogicalTop: 0,
      slotTargetKey: null
    });
    this.ctx.render();
  }

  private startPaletteDrag(
    event: PointerEvent,
    block: PaletteBlock,
    rect: DOMRect
  ): void {
    if (this.ctx.isLocked()) {
      return;
    }
    const isTouch = isTouchPointer(event);
    const offsetX = isTouch ? rect.width / 2 : 20;
    const offsetY = isTouch ? rect.height + TOUCH_GHOST_LIFT_PX : 14;
    const dragGeometry = ghostGeometry(
      event.clientX,
      event.clientY,
      offsetX,
      offsetY,
      rect.width,
      rect.height
    );
    const lineLayouts = buildEditorLineLayout(this.ctx.getBlocks());
    const { rowIndex, isOverEditor, laneLogicalTop } =
      this.ctx.getGeometryService().currentDropWithPoint(dragGeometry, lineLayouts);
    const chosenIndent = this.ctx.getGeometryService().currentIndentChoice(
      event.clientX,
      rowIndex,
      lineLayouts
    );
    this.ctx.closeWheel();
    this.ctx.setDragState({
      pointerId: event.pointerId,
      ...paletteDragFields(block),
      x: isTouch ? event.clientX - offsetX : rect.left,
      y: isTouch ? event.clientY - offsetY : rect.top,
      width: rect.width,
      height: rect.height,
      offsetX,
      offsetY,
      rowIndex,
      chosenIndent,
      isOverEditor,
      laneLogicalTop,
      slotTargetKey: this.ctx.getGeometryService().currentSlotTarget(dragGeometry)
    });
    this.ctx.render();
  }

  /**
   * Handles a press on a program block. Mouse and pen arm a drag that starts
   * once the pointer moves; a finger must hold first so the program can still
   * scroll. A touch tap selects the block and a hold-and-release opens its menu.
   */
  public startProgramPress(
    event: PointerEvent,
    block: EditorBlock,
    rect: DOMRect
  ): void {
    if (!isTouchPointer(event)) {
      this.armProgramDrag(event, block, rect);
      return;
    }
    if (this.ctx.isLocked()) {
      return;
    }
    trackTouchPress(event, {
      onHold: (latest) => this.armProgramDrag(latest, block, rect),
      onTap: () => this.ctx.onBlockTap(block.id),
      onHoldRelease: (up) => this.ctx.onBlockLongPress(up, block.id)
    });
  }

  private armProgramDrag(
    event: PointerEvent,
    block: EditorBlock,
    rect: DOMRect
  ): void {
    if (this.ctx.isLocked()) {
      return;
    }
    if (this.ctx.isBlockLocked(block.id)) {
      this.ctx.emitStatus("This block is locked by level configuration.");
      return;
    }
    this.clearPress();
    this.ctx.setPressState({
      pointerId: event.pointerId,
      blockId: block.id,
      blockKind: block.kind,
      structureId: block.structureId,
      structureKind: block.structureKind,
      literalValue: block.literalValue,
      declaredTypeRef: block.declaredTypeRef,
      variableName: block.variableName,
      variableSourceId: block.variableSourceId,
      variableOperationMode: block.variableOperationMode,
      expressionFamily: block.expressionFamily,
      bindingKind: block.bindingKind,
      routineId: block.routineId,
      routineName: block.routineName,
      typeRoutineId: block.typeRoutineId,
      typeName: block.typeName,
      typeFieldName: block.typeFieldName,
      routineReturnKind: block.routineReturnKind,
      routineParamNames: block.routineParamNames,
      routineCallMode: block.routineCallMode,
      routineExportKind: block.routineExportKind,
      routineMemberName: block.routineMemberName,
      routineMemberKind: block.routineMemberKind,
      routineMemberRoutineId: block.routineMemberRoutineId,
      routineMemberRoutineName: block.routineMemberRoutineName,
      forEachItemDeclarationId: block.forEachItemDeclarationId,
      forEachItemName: block.forEachItemName,
      forEachSourceStructureId: block.forEachSourceStructureId,
      forEachSourceStructureKind: block.forEachSourceStructureKind,
      referenceTargetKind: block.referenceTargetKind,
      referenceTargetId: block.referenceTargetId,
      startX: event.clientX,
      startY: event.clientY,
      originX: rect.left,
      originY: rect.top,
      width: rect.width,
      height: rect.height,
      offsetX: event.clientX - rect.left,
      offsetY: event.clientY - rect.top
    });
  }

  public clearPress(): void {
    if (this.ctx.getPressState()) {
      this.ctx.setPressState(null);
    }
  }

  public handlePointerMove = (event: PointerEvent): void => {
    const pendingPress = this.ctx.getPressState();
    if (pendingPress && pendingPress.pointerId === event.pointerId) {
      const moved =
        Math.abs(event.clientX - pendingPress.startX) > 8 ||
        Math.abs(event.clientY - pendingPress.startY) > 8;

      if (moved) {
        this.clearPress();
        const dragGeometry = ghostGeometry(
          event.clientX,
          event.clientY,
          pendingPress.offsetX,
          pendingPress.offsetY,
          pendingPress.width,
          pendingPress.height
        );
        const lineLayouts = buildEditorLineLayout(this.ctx.getBlocks());
        const { rowIndex, isOverEditor, laneLogicalTop } =
          this.ctx
            .getGeometryService()
            .currentDropWithPoint(dragGeometry, lineLayouts);
        const chosenIndent = this.ctx.getGeometryService().currentIndentChoice(
          event.clientX,
          rowIndex,
          lineLayouts,
          pendingPress.blockId
        );
        this.ctx.closeWheel();
        const programBlock = this.ctx.findBlockById(this.ctx.getBlocks(), pendingPress.blockId);
        const multiDragIds = this.ctx.getMultiDragIds(pendingPress.blockId) ?? undefined;
        this.ctx.setDragState({
          pointerId: event.pointerId,
          source: "program",
          blockId: pendingPress.blockId,
          blockKind: pendingPress.blockKind,
          outputType: programBlock ? getOutputType(programBlock) : "none",
          multiDragIds,
          color: programBlock?.color,
          structureId: pendingPress.structureId,
          structureKind: pendingPress.structureKind,
          literalValue: pendingPress.literalValue,
          declaredTypeRef: pendingPress.declaredTypeRef,
          variableName: pendingPress.variableName,
          variableSourceId: pendingPress.variableSourceId,
          variableOperationMode: pendingPress.variableOperationMode,
          expressionFamily: pendingPress.expressionFamily,
          bindingKind: pendingPress.bindingKind,
          routineId: pendingPress.routineId,
          routineName: pendingPress.routineName,
          typeRoutineId: pendingPress.typeRoutineId,
          typeName: pendingPress.typeName,
          typeFieldName: pendingPress.typeFieldName,
          routineReturnKind: pendingPress.routineReturnKind,
          routineParamNames: pendingPress.routineParamNames,
          routineCallMode: pendingPress.routineCallMode,
          routineExportKind: pendingPress.routineExportKind,
          routineMemberName: pendingPress.routineMemberName,
          routineMemberKind: pendingPress.routineMemberKind,
          routineMemberRoutineId: pendingPress.routineMemberRoutineId,
          routineMemberRoutineName: pendingPress.routineMemberRoutineName,
          forEachItemDeclarationId: pendingPress.forEachItemDeclarationId,
          forEachItemName: pendingPress.forEachItemName,
          forEachSourceStructureId: pendingPress.forEachSourceStructureId,
          forEachSourceStructureKind: pendingPress.forEachSourceStructureKind,
          referenceTargetKind: pendingPress.referenceTargetKind,
          referenceTargetId: pendingPress.referenceTargetId,
          x: pendingPress.originX,
          y: pendingPress.originY,
          width: pendingPress.width,
          height: pendingPress.height,
          offsetX: pendingPress.offsetX,
          offsetY: pendingPress.offsetY,
          rowIndex,
          chosenIndent,
          isOverEditor,
          laneLogicalTop,
          slotTargetKey: this.ctx.getGeometryService().currentSlotTarget(dragGeometry),
          originSlotOwnerId: this.ctx.findInputOwnerId(
            this.ctx.getBlocks(),
            pendingPress.blockId
          )
        });
        this.ctx.render();
      }
    }

    const dragState = this.ctx.getDragState();
    if (!dragState || dragState.pointerId !== event.pointerId) {
      return;
    }

    const baseBlocks = this.ctx.getBlocks();
    const lineLayouts = buildEditorLineLayout(baseBlocks);
    const dragGeometry = ghostGeometry(
      event.clientX,
      event.clientY,
      dragState.offsetX,
      dragState.offsetY,
      dragState.width,
      dragState.height
    );
    const { rowIndex, isOverEditor } = this.ctx
      .getGeometryService()
      .currentDropWithPoint(dragGeometry, lineLayouts, dragState.laneLogicalTop);
    const chosenIndent = this.ctx.getGeometryService().currentIndentChoice(
      event.clientX,
      rowIndex,
      lineLayouts,
      dragState.blockId,
      dragState.chosenIndent
    );
    const slotTargetKey = this.ctx.getGeometryService().currentSlotTarget(dragGeometry);
    this.ctx.setDragState({
      ...dragState,
      x: event.clientX - dragState.offsetX,
      y: event.clientY - dragState.offsetY,
      rowIndex,
      chosenIndent,
      isOverEditor,
      slotTargetKey,
      originSlotOwnerId: dragState.originSlotOwnerId ?? null
    });
    this.ctx.render();
  };

  public handlePointerUp = async (event: PointerEvent): Promise<void> => {
    const pressState = this.ctx.getPressState();
    if (pressState && pressState.pointerId === event.pointerId) {
      this.clearPress();
      this.ctx.onBlockTap(pressState.blockId);
    }

    const dragState = this.ctx.getDragState();
    if (!dragState || dragState.pointerId !== event.pointerId) {
      return;
    }

    // Freeze drag visuals before any async prompt (e.g., variable name dialog).
    // Otherwise pointermove can keep updating the ghost while the dialog is open.
    this.ctx.setDragState(null);
    this.ctx.render();

    await this.commitDrop(dragState);
    this.ctx.render();
  };

  /** The browser took over the pointer (e.g. to scroll); abandon any press or drag. */
  public handlePointerCancel = (event: PointerEvent): void => {
    const pressState = this.ctx.getPressState();
    if (pressState && pressState.pointerId === event.pointerId) {
      this.clearPress();
    }
    const dragState = this.ctx.getDragState();
    if (dragState && dragState.pointerId === event.pointerId) {
      this.ctx.setDragState(null);
      this.ctx.render();
    }
  };

  /** Inserts or moves the dragged block at the drop target described by `dragState`. */
  private async commitDrop(dragState: EditorDragState): Promise<void> {
    const slotTargetId = dragState.slotTargetKey ?? null;
    const matchesPaletteBlock = (block: PaletteBlock): boolean => {
      switch (dragState.blockKind) {
        case "structure":
          return (
            block.kind === "structure" &&
            block.structureId === dragState.structureId &&
            block.structureKind === dragState.structureKind
          );
        case "value":
          return block.kind === "value" && block.literalValue === dragState.literalValue;
        case "conditional":
          return block.kind === "conditional";
        case "function_definition":
          return (
            block.kind === "function_definition" &&
            (block.routineId === dragState.routineId || dragState.routineId == null)
          );
        case "type_definition":
          return (
            block.kind === "type_definition" &&
            (block.routineId === dragState.routineId || dragState.routineId == null)
          );
        case "type_instance_new":
          return block.kind === "type_instance_new" && block.typeRoutineId === dragState.typeRoutineId;
        case "type_field_read":
          return (
            block.kind === "type_field_read" &&
            block.variableSourceId === dragState.variableSourceId &&
            block.typeFieldName === dragState.typeFieldName
          );
        case "type_field_assign":
          return (
            block.kind === "type_field_assign" &&
            block.variableSourceId === dragState.variableSourceId &&
            block.typeFieldName === dragState.typeFieldName
          );
        case "while":
          return block.kind === "while";
        case "for_each":
          return (
            block.kind === "for_each" &&
            block.forEachSourceStructureId === dragState.forEachSourceStructureId
          );
        case "break":
          return block.kind === "break";
        case "var_declaration":
          return block.kind === "var_declaration";
        case "var_assign":
          return (
            block.kind === "var_assign" &&
            (block.variableSourceId === dragState.variableSourceId ||
              dragState.variableSourceId == null)
          );
        case "var":
          return (
            block.kind === "var" &&
            (block.variableSourceId === dragState.variableSourceId ||
              dragState.variableSourceId == null)
          );
        case "var_reference":
          return (
            block.kind === "var_reference" &&
            (block.referenceTargetKind === dragState.referenceTargetKind ||
              dragState.referenceTargetKind == null) &&
            (block.referenceTargetId === dragState.referenceTargetId ||
              dragState.referenceTargetId == null)
          );
        case "return":
          return block.kind === "return";
        case "routine_call":
          return (
            block.kind === "routine_call" &&
            block.routineId === dragState.routineId &&
            block.routineCallMode === dragState.routineCallMode
          );
        case "routine_value":
          return block.kind === "routine_value" && block.routineId === dragState.routineId;
        case "routine_member":
          return (
            block.kind === "routine_member" &&
            block.routineId === dragState.routineId &&
            block.routineMemberName === dragState.routineMemberName &&
            block.routineCallMode === dragState.routineCallMode
          );
        case "var_operation":
          return (
            block.kind === "var_operation" &&
            block.variableSourceId === dragState.variableSourceId
          );
        case "var_binary_operation":
          return (
            block.kind === "var_binary_operation" &&
            (block.expressionFamily === dragState.expressionFamily ||
              (dragState.expressionFamily == null &&
                block.variableOperationMode === dragState.variableOperationMode))
          );
        default:
          return false;
      }
    };

    if (dragState.isOverEditor || slotTargetId) {
      const exceedsTopLevelBlockLimit =
        dragState.source === "palette" &&
        !slotTargetId &&
        this.ctx.getBlocks().length >= this.ctx.getMaxBlocks();
      if (exceedsTopLevelBlockLimit) {
        this.ctx.emitStatus(
          t("messages.activeRoutineBlockLimit", { count: this.ctx.getMaxBlocks() })
        );
      } else {
        if (dragState.source === "palette") {
          const insertValidation = this.ctx.canInsertPaletteBlock(dragState);
          if (!insertValidation.allowed) {
            this.ctx.emitStatus(insertValidation.message ?? "Block limit reached.");
            return;
          }
        }
        const insertedBlock = await this.ctx.resolveInsertedBlockFromDrag(
          dragState,
          matchesPaletteBlock
        );
        if (!insertedBlock) {
          if (dragState.source === "palette" && dragState.blockKind === "var_declaration") {
            return;
          }
        } else {
          const baseDocument = this.ctx.resolveBaseDocumentForDrop(
            dragState,
            this.ctx.getDocument()
          );
          const effectiveSlotTargetId =
            slotTargetId && this.ctx.canUseSlotTarget(slotTargetId)
              ? slotTargetId
              : null;
          const result = this.ctx.applyDropDestination(baseDocument, insertedBlock, {
            slotTargetId: effectiveSlotTargetId,
            rowIndex: dragState.rowIndex,
            chosenIndent: dragState.chosenIndent
          });
          let finalDocument = result.nextDocument;

          // Multi-drag: move remaining selected blocks to immediately after the primary drop
          const multiDragIds = dragState.multiDragIds;
          const otherIds = multiDragIds
            ? multiDragIds.filter((id) => id !== dragState.blockId)
            : [];
          if (otherIds.length > 0 && !effectiveSlotTargetId) {
            finalDocument = this.ctx.moveBlocksAfter(finalDocument, insertedBlock.id, otherIds);
          }

          this.ctx.setDocument(finalDocument);
          this.ctx.emitStatus(
            effectiveSlotTargetId
              ? result.status
              : dragState.source === "palette"
                ? "Block added to the editor."
                : result.status
          );
          if (dragState.source === "palette") {
            await this.ctx.onPaletteBlockInserted?.(insertedBlock);
          }
        }
      }
    }
  }
}
