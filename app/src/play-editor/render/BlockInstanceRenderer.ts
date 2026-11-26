import type { EditorBlock, EditorInputSlotDefinition } from "../model";
import {
	blockColorClass,
	describeBlock,
	getBlockInputSlots,
	getBlockSlotBlock,
	getOutputType,
	isSlotCompatible
} from "../operations";
import { inferExpressionFamilyFromOperationMode } from "../../features/program-editor-core/adapters/shared";
import { getBlockAccentClass } from "./blockAccent";
import { isTouchContextMenu } from "../interaction/TouchPressGesture";
import { t } from "../../i18n-helpers";

type ControlEditorBlock = EditorBlock & {
	kind: "conditional" | "else" | "while" | "for_each";
};

export interface BlockInstanceRendererContext {
	isLocked(): boolean;
	isBlockLocked(blockId: string): boolean;
	isControlBlock(block: EditorBlock | null | undefined): block is ControlEditorBlock;
	getControlLabel(block: Pick<EditorBlock, "kind">): string;
	canShowDeclarationBindingWheel(block: EditorBlock): boolean;
	createSlotKey(ownerId: string, slotId: string): string;
	getDragSlotTargetKey(): string | null;
	applyBlockColor(element: HTMLElement, color?: string): void;
	assignLiteralIntoSlot(
		slotKey: string,
		value: string,
		expectedType: "value" | "boolean" | "any"
	): void;
	clearSlot(slotKey: string): void;
	onStartProgramPress(event: PointerEvent, block: EditorBlock, rect: DOMRect): void;
	onRemoveBlock(blockId: string): void;
	editValueBlock(blockId: string, currentValue: EditorBlock["literalValue"]): Promise<void>;
	editVariableName(blockId: string, currentName: string | undefined): Promise<void>;
	toggleWheel(blockId: string): void;
	hasWheelOptions(block: EditorBlock): boolean;
	updateVariableOperationMode(blockId: string, mode: import("../model").VariableOperationMode): void;
	convertConditionalKind(blockId: string, toKind: "conditional" | "else"): void;
	registerSlotRef(slotKey: string, element: HTMLDivElement): void;
	registerBlockRef(blockId: string, element: HTMLDivElement): void;
	resolveTypeName(typeRoutineId: string): string | null;
}

export class BlockInstanceRenderer {
	public constructor(private readonly ctx: BlockInstanceRendererContext) { }

	private getDeclarationTypeTone(
		block: EditorBlock
	): "bool" | "number" | "string" | "user" | "stack" | "queue" | "list" | "doubly-linked-list" | "circular-list" {
		if (block.kind !== "var_declaration") {
			return "number";
		}
		if (block.declaredTypeRef?.kind === "structure") {
			if (block.declaredTypeRef.structureKind === "stack") return "stack";
			if (block.declaredTypeRef.structureKind === "queue") return "queue";
			if (block.declaredTypeRef.structureKind === "doubly-linked-list") return "doubly-linked-list";
			if (block.declaredTypeRef.structureKind === "circular-list") return "circular-list";
			return "list";
		}
		if (block.declaredTypeRef?.kind === "user") {
			return "user";
		}
		if (block.declaredTypeRef?.kind === "primitive") {
			if (block.declaredTypeRef.primitive === "boolean") return "bool";
			if (block.declaredTypeRef.primitive === "text") return "string";
			return "number";
		}
		return "number";
	}

	private getDeclarationTypeLabel(
		block: EditorBlock
	): string {
		if (block.kind !== "var_declaration") {
			return "double";
		}
		if (block.declaredTypeRef?.kind === "structure") {
			if (block.declaredTypeRef.structureKind === "stack") return t("structures.stack");
			if (block.declaredTypeRef.structureKind === "queue") return t("structures.queue");
			if (block.declaredTypeRef.structureKind === "doubly-linked-list") return t("structures.doubly-linked-list");
			if (block.declaredTypeRef.structureKind === "circular-list") return t("structures.circular-list");
			return t("structures.list");
		}
		if (block.declaredTypeRef?.kind === "user") {
			return this.ctx.resolveTypeName(block.declaredTypeRef.typeRoutineId) ?? t("blocks.type");
		}
		if (block.declaredTypeRef?.kind === "primitive") {
			switch (block.declaredTypeRef.primitive) {
				case "boolean":
					return t("blocks.boolean");
				case "text":
					return t("blocks.text");
				case "value":
				default:
					return t("blocks.value");
			}
		}
		return t("blocks.value");
	}

	private getDeclarationTypeSymbol(block: EditorBlock): { symbol: string; tooltip: string } {
		if (block.kind !== "var_declaration") {
			return { symbol: "#", tooltip: t("blocks.value") };
		}
		if (block.declaredTypeRef?.kind === "structure") {
			switch (block.declaredTypeRef.structureKind) {
				case "stack":   return { symbol: "{ }", tooltip: t("structures.stack") };
				case "queue":   return { symbol: "( )", tooltip: t("structures.queue") };
				case "doubly-linked-list": return { symbol: "↔", tooltip: t("structures.doubly-linked-list") };
				case "circular-list":     return { symbol: "↻", tooltip: t("structures.circular-list") };
				default:        return { symbol: "[ ]", tooltip: t("structures.list") };
			}
		}
		if (block.declaredTypeRef?.kind === "user") {
			const fullName = this.ctx.resolveTypeName(block.declaredTypeRef.typeRoutineId) ?? t("blocks.type");
			const symbol = fullName.slice(0, 2);
			return { symbol, tooltip: fullName };
		}
		if (block.declaredTypeRef?.kind === "primitive") {
			switch (block.declaredTypeRef.primitive) {
				case "boolean": return { symbol: "T|F", tooltip: t("blocks.boolean") };
				case "text":    return { symbol: "\"A\"", tooltip: t("blocks.text") };
				case "value":
				default:        return { symbol: "#", tooltip: t("blocks.value") };
			}
		}
		return { symbol: "#", tooltip: t("blocks.value") };
	}

	private getVariableOperationToken(mode: EditorBlock["variableOperationMode"]): string {
		switch (mode) {
			case "add":
				return "+";
			case "subtract":
				return "-";
			case "multiply":
				return "*";
			case "divide":
				return "/";
			case "modulo":
				return "%";
			case "equals":
				return "==";
			case "not_equals":
				return "!=";
			case "greater_than":
				return ">";
			case "greater_or_equal":
				return ">=";
			case "less_than":
				return "<";
			case "less_or_equal":
				return "<=";
			case "and":
				return "and";
			case "or":
				return "or";
			case "not":
				return "not";
			default:
				return "?";
		}
	}

	private renderOperatorSelect(block: EditorBlock): HTMLElement {
		const ALL_GROUPS: Record<string, Array<{ label: string; ops: Array<{ value: string; token: string }> }>> = {
			arithmetic: [{ label: t("editor.operatorGroupArithmetic"), ops: [
				{ value: "add", token: "+" },
				{ value: "subtract", token: "-" },
				{ value: "multiply", token: "*" },
				{ value: "divide", token: "/" },
				{ value: "modulo", token: "%" },
			]}],
			comparison: [{ label: t("editor.operatorGroupComparison"), ops: [
				{ value: "equals", token: "==" },
				{ value: "not_equals", token: "!=" },
				{ value: "greater_than", token: ">" },
				{ value: "greater_or_equal", token: ">=" },
				{ value: "less_than", token: "<" },
				{ value: "less_or_equal", token: "<=" },
			]}],
			logical: [{ label: t("editor.operatorGroupLogical"), ops: [
				{ value: "and", token: "and" },
				{ value: "or", token: "or" },
				{ value: "not", token: "not" },
			]}],
		};

		const current = block.variableOperationMode ?? "add";
		const family = block.expressionFamily ?? inferExpressionFamilyFromOperationMode(current);
		const GROUPS = ALL_GROUPS[family] ?? ALL_GROUPS["arithmetic"]!;
		const currentToken = GROUPS.flatMap(g => g.ops).find(o => o.value === current)?.token ?? "?";

		const wrapper = document.createElement("div");
		wrapper.className = "editor-operator-dropdown";

		const trigger = document.createElement("button");
		trigger.type = "button";
		trigger.className = "editor-operator-trigger";
		trigger.textContent = currentToken;
		wrapper.appendChild(trigger);

		const closeDropdown = () => {
			const existing = document.querySelector(".editor-operator-popover");
			existing?.remove();
		};

		trigger.addEventListener("pointerdown", (e) => {
			if (e.button !== 0) return;
			e.stopPropagation();
			e.preventDefault();

			// Toggle: close if already open for this block
			const existing = document.querySelector(`.editor-operator-popover[data-block-id="${block.id}"]`);
			if (existing) { existing.remove(); return; }
			closeDropdown();

			const popover = document.createElement("div");
			popover.className = "editor-operator-popover";
			popover.dataset.blockId = block.id;

			for (const group of GROUPS) {
				const header = document.createElement("div");
				header.className = "editor-operator-popover-header";
				header.textContent = group.label;
				popover.appendChild(header);

				for (const op of group.ops) {
					const item = document.createElement("button");
					item.type = "button";
					item.className = "editor-operator-popover-item" + (op.value === current ? " active" : "");
					item.textContent = op.token;
					item.addEventListener("pointerdown", (ev) => {
						if (ev.button !== 0) return;
						ev.stopPropagation();
						closeDropdown();
						this.ctx.updateVariableOperationMode(
							block.id,
							op.value as import("../model").VariableOperationMode
						);
					});
					popover.appendChild(item);
				}
			}

			// Position below the trigger
			document.body.appendChild(popover);
			const rect = trigger.getBoundingClientRect();
			popover.style.left = `${rect.left + rect.width / 2 - popover.offsetWidth / 2}px`;
			popover.style.top = `${rect.bottom + 4}px`;

			// Close on outside click
			const onOutside = (ev: PointerEvent) => {
				if (!popover.contains(ev.target as Node) && ev.target !== trigger) {
					closeDropdown();
					document.removeEventListener("pointerdown", onOutside, true);
				}
			};
			document.addEventListener("pointerdown", onOutside, true);
		});

		return wrapper;
	}

	private renderConditionalKindSelect(block: EditorBlock): HTMLElement {
		const isIf = block.kind === "conditional";
		const options = [
			{ label: t("blocks.if"), value: "conditional" as const },
			{ label: t("blocks.else"), value: "else" as const }
		];

		const wrapper = document.createElement("div");
		wrapper.className = "editor-operator-dropdown";

		const trigger = document.createElement("button");
		trigger.type = "button";
		trigger.className = "editor-operator-trigger";
		trigger.textContent = isIf ? t("blocks.if") : t("blocks.else");
		wrapper.appendChild(trigger);

		const closeDropdown = () => {
			document.querySelector(`.editor-operator-popover[data-block-id="${block.id}"]`)?.remove();
		};

		trigger.addEventListener("pointerdown", (e) => {
			if (e.button !== 0) return;
			e.stopPropagation();
			e.preventDefault();

			const existing = document.querySelector(`.editor-operator-popover[data-block-id="${block.id}"]`);
			if (existing) { existing.remove(); return; }
			document.querySelector(".editor-operator-popover")?.remove();

			const popover = document.createElement("div");
			popover.className = "editor-operator-popover";
			popover.dataset.blockId = block.id;

			for (const opt of options) {
				const item = document.createElement("button");
				item.type = "button";
				item.className = "editor-operator-popover-item" + (opt.value === block.kind ? " active" : "");
				item.textContent = opt.label;
				item.addEventListener("pointerdown", (ev) => {
					if (ev.button !== 0) return;
					ev.stopPropagation();
					closeDropdown();
					if (opt.value !== block.kind) {
						this.ctx.convertConditionalKind(block.id, opt.value);
					}
				});
				popover.appendChild(item);
			}

			document.body.appendChild(popover);
			const rect = trigger.getBoundingClientRect();
			popover.style.left = `${rect.left + rect.width / 2 - popover.offsetWidth / 2}px`;
			popover.style.top = `${rect.bottom + 4}px`;

			const onOutside = (ev: PointerEvent) => {
				if (!popover.contains(ev.target as Node) && ev.target !== trigger) {
					closeDropdown();
					document.removeEventListener("pointerdown", onOutside, true);
				}
			};
			document.addEventListener("pointerdown", onOutside, true);
		});

		return wrapper;
	}

	private getLiteralKind(value: EditorBlock["literalValue"]): "bool" | "number" | "string" {
		if (typeof value === "boolean") return "bool";
		if (typeof value === "number") return "number";
		return "string";
	}

	private formatLiteralValue(value: EditorBlock["literalValue"]): string {
		if (typeof value === "string") {
			return value;
		}
		if (typeof value === "boolean") {
			return value ? "true" : "false";
		}
		if (typeof value === "number") {
			return String(value);
		}
		return "item";
	}

	private createValueTypeBadge(value: EditorBlock["literalValue"]): HTMLSpanElement {
		const kind = this.getLiteralKind(value);
		const { symbol, tooltip } = kind === "bool"
			? { symbol: "T|F", tooltip: t("blocks.boolean") }
			: kind === "string"
				? { symbol: "\"A\"", tooltip: t("blocks.text") }
				: { symbol: "#", tooltip: t("blocks.value") };
		const badge = document.createElement("span");
		badge.className = `editor-value-type editor-value-type-${kind}`;
		badge.textContent = symbol;
		badge.title = tooltip;
		return badge;
	}

	public createBlockInstanceElement(
		block: EditorBlock,
		options: {
			nested?: boolean;
			ghost?: boolean;
			preview?: boolean;
		} = {}
	): HTMLDivElement {
		const nested = options.nested ?? false;
		const ghost = options.ghost ?? false;
		const preview = options.preview ?? false;
		const blockLocked = this.ctx.isBlockLocked(block.id);
		const isPendingStructure = (block.kind === "structure" && !block.operation) || this.ctx.isControlBlock(block);
		const accentClass = getBlockAccentClass(block);
		const declarationTypeClass =
			block.kind === "var_declaration"
				? `declaration-type-${this.getDeclarationTypeTone(block)}`
				: "";
		const element = document.createElement("div");
		element.className = `editor-block sequence editor-block-instance ${nested ? "editor-block-instance-nested " : ""
			}${blockColorClass(block.operation)}${isPendingStructure ? " pending" : ""}${getBlockInputSlots(block).length > 0 ? " has-input-slot" : ""
			}${this.ctx.isControlBlock(block) ? " conditional-block" : ""}${block.kind === "var_declaration" || block.kind === "var_assign" || block.kind === "var" || block.kind === "var_reference" || block.kind === "var_operation" || block.kind === "var_binary_operation" || block.kind === "type_definition" || block.kind === "type_instance_new" || block.kind === "type_field_read" || block.kind === "type_field_assign" ? " variable-block" : ""
			}${nested && getOutputType(block) !== "value" ? " invalid" : ""}${preview ? " editor-block-preview" : ""}${ghost ? " drag-ghost-block-instance" : ""
			}${accentClass ? ` ${accentClass}` : ""}${declarationTypeClass ? ` ${declarationTypeClass}` : ""}
      }`.trim();
		this.ctx.applyBlockColor(element, block.color);

		if (!nested && !preview) {
			const invalidSlotErrors = getBlockInputSlots(block)
				.filter((slot) => {
					const slotBlock = getBlockSlotBlock(block, slot.id);
					return slotBlock != null && !isSlotCompatible(block, slotBlock, slot.id);
				})
				.map((slot) => {
					const slotBlock = getBlockSlotBlock(block, slot.id)!;
					const got = getOutputType(slotBlock);
					const expected = slot.expectedType;
					return `"${slot.title}": expects ${expected}, got ${got}`;
				});
			if (invalidSlotErrors.length > 0) {
				element.classList.add("has-slot-error");
				element.title = invalidSlotErrors.join("\n");
			}
		}

		if (!nested) {
			const dragDots = document.createElement("span");
			dragDots.className = "block-drag-handle";
			dragDots.setAttribute("aria-hidden", "true");
			element.appendChild(dragDots);
		}

		const main = document.createElement("div");
		main.className = "editor-block-instance-main";
		this.appendBlockInstanceContent(block, main, { ghost });
		element.appendChild(main);

		const needsHandle = (() => {
			if (
				block.kind === "var_assign" ||
				block.kind === "var_operation" ||
				block.kind === "routine_call" ||
				(block.kind === "routine_member" && block.routineMemberKind === "function") ||
				this.ctx.canShowDeclarationBindingWheel(block)
			) return true;
			if (
				block.kind === "structure" ||
				block.kind === "var" ||
				block.kind === "var_reference"
			) return this.ctx.hasWheelOptions(block) ?? true;
			return false;
		})();

		if (needsHandle) {
			if (ghost) {
				element.appendChild(
					this.createStaticBlockHandle(
						`editor-block-instance-handle${nested ? " editor-block-instance-handle-compact" : ""}`
					)
				);
			} else {
				const handle = this.createInlineBlockHandle(
					block,
					`editor-block-instance-handle${nested ? " editor-block-instance-handle-compact" : ""}`
				);
				if (handle) {
					if (this.ctx.isLocked() || blockLocked) {
						handle.disabled = true;
					}
					element.appendChild(handle);
				}
			}
		}

		return element;
	}

	public renderGhostBlockInstance(block: EditorBlock, nested = false): HTMLElement {
		return this.createBlockInstanceElement(block, { nested, ghost: true });
	}

	public renderInsertedBlock(block: EditorBlock): HTMLElement {
		const nested = this.createBlockInstanceElement(block, { nested: true });
		const blockLocked = this.ctx.isBlockLocked(block.id);

		if (!blockLocked) {
			nested.addEventListener("pointerdown", (event) => {
				const target = event.target as HTMLElement | null;
				const cavity = target?.closest(".editor-block-instance-cavity") as HTMLElement | null;
				if (cavity?.dataset.ownerBlockId === block.id) {
					return;
				}
				const rect = nested.getBoundingClientRect();
				this.ctx.onStartProgramPress(event, block, rect);
			});
		}
		nested.addEventListener("contextmenu", (event) => {
			event.preventDefault();
			event.stopPropagation();
			if (isTouchContextMenu(event)) return;
			if (blockLocked) {
				return;
			}
			this.ctx.onRemoveBlock(block.id);
		});
		if (block.kind === "value") {
			nested.addEventListener("dblclick", (event) => {
				event.stopPropagation();
				void this.ctx.editValueBlock(block.id, block.literalValue);
			});
		} else if (block.kind === "var_declaration") {
			nested.addEventListener("dblclick", (event) => {
				event.stopPropagation();
				void this.ctx.editVariableName(block.id, block.variableName);
			});
		} else if (block.kind === "function_definition" || block.kind === "type_definition") {
			nested.addEventListener("dblclick", (event) => {
				event.stopPropagation();
				void this.ctx.editVariableName(block.id, block.routineName ?? block.typeName);
			});
		} else if (
			block.kind === "var" ||
			block.kind === "var_assign" ||
			block.kind === "var_reference" ||
			block.kind === "type_field_read" ||
			block.kind === "type_field_assign"
		) {
			nested.addEventListener("click", (event) => {
				event.stopPropagation();
				void this.ctx.editVariableName(block.id, block.variableName);
			});
		}

		this.ctx.registerBlockRef(block.id, nested as unknown as HTMLDivElement);
		return nested;
	}

	private appendBlockInstanceContent(
		block: EditorBlock,
		main: HTMLElement,
		options: {
			ghost?: boolean;
		} = {}
	): void {
		const createVariableNameControl = (): HTMLElement => {
			const isStaticName =
				options.ghost ||
				block.kind === "var_reference" ||
				block.kind === "var_assign";

			if (isStaticName) {
				const namePill = document.createElement("span");
				namePill.className = "editor-variable-name";
				namePill.textContent = block.variableName?.trim() || "variable";
				return namePill;
			}

			const nameButton = document.createElement("button");
			nameButton.type = "button";
			nameButton.className = "editor-variable-name";
			nameButton.textContent = block.variableName?.trim() || "variable";
			nameButton.addEventListener("pointerdown", (event) => {
				event.stopPropagation();
			});
			nameButton.addEventListener("click", (event) => {
				event.stopPropagation();
				void this.ctx.editVariableName(block.id, block.variableName);
			});
			return nameButton;
		};

		if (block.kind === "function_definition") {
			const label = document.createElement("strong");
			label.className = "editor-block-instance-label";
			label.textContent = t("blocks.definition").toLowerCase();
			main.appendChild(label);
			if (options.ghost) {
				const routinePill = document.createElement("span");
				routinePill.className = "editor-variable-name";
				routinePill.textContent = block.routineName?.trim() || t("blocks.function").toLowerCase();
				main.appendChild(routinePill);
			} else {
				const routineButton = document.createElement("button");
				routineButton.type = "button";
				routineButton.className = "editor-variable-name";
				routineButton.textContent =
					block.routineName?.trim() || t("blocks.function").toLowerCase();
				routineButton.addEventListener("pointerdown", (event) => {
					event.stopPropagation();
				});
				routineButton.addEventListener("click", (event) => {
					event.stopPropagation();
					void this.ctx.editVariableName(block.id, block.routineName);
				});
				main.appendChild(routineButton);
			}
			return;
		}

		if (block.kind === "type_definition") {
			const label = document.createElement("strong");
			label.className = "editor-block-instance-label";
			label.textContent = t("blocks.typeDefinition").toLowerCase();
			main.appendChild(label);
			if (options.ghost) {
				const routinePill = document.createElement("span");
				routinePill.className = "editor-variable-name";
				routinePill.textContent = block.routineName?.trim() || block.typeName?.trim() || t("blocks.type").toLowerCase();
				main.appendChild(routinePill);
			} else {
				const routineButton = document.createElement("button");
				routineButton.type = "button";
				routineButton.className = "editor-variable-name";
				routineButton.textContent =
					block.routineName?.trim() || block.typeName?.trim() || t("blocks.type").toLowerCase();
				routineButton.addEventListener("pointerdown", (event) => {
					event.stopPropagation();
				});
				routineButton.addEventListener("click", (event) => {
					event.stopPropagation();
					void this.ctx.editVariableName(block.id, block.routineName ?? block.typeName);
				});
				main.appendChild(routineButton);
			}
			return;
		}

		if (block.kind === "var_declaration") {
			const label = document.createElement("strong");
			label.className = "editor-block-instance-label";
			label.textContent = t(`bindings.${block.bindingKind === "expect" ? "expect" : "declare"}`);
			main.appendChild(label);
			const { symbol, tooltip } = this.getDeclarationTypeSymbol(block);
			const typeBadge = document.createElement("span");
			typeBadge.className = `editor-value-type editor-value-type-${this.getDeclarationTypeTone(block)}`;
			typeBadge.textContent = symbol;
			typeBadge.title = tooltip;
			main.appendChild(typeBadge);
			main.appendChild(createVariableNameControl());
			return;
		}

		if (block.kind === "var_assign") {
			main.appendChild(createVariableNameControl());
			const operator = document.createElement("strong");
			operator.className = "editor-block-instance-operator";
			operator.textContent = "=";
			main.appendChild(operator);
			getBlockInputSlots(block).forEach((slotDefinition) => {
				main.appendChild(
					options.ghost
						? this.renderGhostInputSlot(block, slotDefinition)
						: this.renderInlineInputSlot(block, slotDefinition)
				);
			});
			return;
		}

		if (block.kind === "var_reference") {
			const label = document.createElement("strong");
			label.className = "editor-block-instance-label";
			label.textContent = t("blocks.referenceTo");
			main.appendChild(label);
			main.appendChild(createVariableNameControl());
			return;
		}

		if (block.kind === "var" && block.declaredTypeRef?.kind === "structure" && block.operation) {
			const label = document.createElement("strong");
			label.className = "editor-block-instance-label";
			label.textContent = describeBlock(block);
			main.appendChild(label);
			getBlockInputSlots(block).forEach((slotDefinition) => {
				main.appendChild(
					options.ghost
						? this.renderGhostInputSlot(block, slotDefinition)
						: this.renderInlineInputSlot(block, slotDefinition)
				);
			});
			return;
		}

		if (block.kind === "var_binary_operation") {
			const slots = getBlockInputSlots(block);
			const operatorEl = options.ghost
				? (() => {
					const s = document.createElement("strong");
					s.className = "editor-block-instance-operator";
					s.textContent = this.getVariableOperationToken(block.variableOperationMode);
					return s;
				})()
				: this.renderOperatorSelect(block);

			if (slots.length === 1) {
				main.appendChild(operatorEl);
				main.appendChild(
					options.ghost
						? this.renderGhostInputSlot(block, slots[0]!)
						: this.renderInlineInputSlot(block, slots[0]!)
				);
				return;
			}

			if (slots.length === 2) {
				main.appendChild(
					options.ghost
						? this.renderGhostInputSlot(block, slots[0]!)
						: this.renderInlineInputSlot(block, slots[0]!)
				);
				main.appendChild(operatorEl);
				main.appendChild(
					options.ghost
						? this.renderGhostInputSlot(block, slots[1]!)
						: this.renderInlineInputSlot(block, slots[1]!)
				);
				return;
			}
		}

		if ((block.kind === "conditional" || block.kind === "else") && !options.ghost) {
			main.appendChild(this.renderConditionalKindSelect(block));
			getBlockInputSlots(block).forEach((slotDefinition) => {
				main.appendChild(this.renderInlineInputSlot(block, slotDefinition));
			});
			return;
		}

		const label = document.createElement("strong");
		label.className = "editor-block-instance-label";
		label.textContent = this.ctx.isControlBlock(block)
			? this.ctx.getControlLabel(block)
			: describeBlock(block);

		if (block.kind === "value") {
			const valueTypeBadge = this.createValueTypeBadge(block.literalValue);
			main.appendChild(valueTypeBadge);
			if (options.ghost) {
				const valuePill = document.createElement("span");
				valuePill.className = "editor-value-pill";
				valuePill.textContent = this.formatLiteralValue(block.literalValue);
				main.appendChild(valuePill);
			} else {
				const valueButton = document.createElement("button");
				valueButton.type = "button";
				valueButton.className = "editor-value-pill";
				valueButton.textContent = this.formatLiteralValue(block.literalValue);
				valueButton.addEventListener("pointerdown", (event) => {
					event.stopPropagation();
				});
				valueButton.addEventListener("click", (event) => {
					event.stopPropagation();
					void this.ctx.editValueBlock(block.id, block.literalValue);
				});
				main.appendChild(valueButton);
			}
		} else {
			main.appendChild(label);
		}

		getBlockInputSlots(block).forEach((slotDefinition) => {
			main.appendChild(
				options.ghost
					? this.renderGhostInputSlot(block, slotDefinition)
					: this.renderInlineInputSlot(block, slotDefinition)
			);
		});
	}

	private createStaticBlockHandle(className: string): HTMLSpanElement {
		const handle = document.createElement("span");
		handle.className = className;
		handle.innerHTML = `<span class="editor-block-handle-arrow">▸</span>`;
		return handle;
	}

	private renderGhostInputSlot(
		block: EditorBlock,
		slotDefinition: EditorInputSlotDefinition
	): HTMLDivElement {
		const slot = document.createElement("div");
		slot.className = "editor-block-instance-cavity";
		slot.dataset.ownerBlockId = block.id;
		slot.dataset.slotId = slotDefinition.id;
		if (block.color) {
			slot.style.borderColor = block.color;
		}
		const slotBlock = getBlockSlotBlock(block, slotDefinition.id);
		if (slotBlock) {
			slot.classList.add("filled");
			slot.appendChild(this.createBlockInstanceElement(slotBlock, { nested: true, ghost: true }));
		}
		return slot;
	}

	private renderInlineInputSlot(block: EditorBlock, inputSlot: EditorInputSlotDefinition): HTMLDivElement {
		const slot = document.createElement("div");
		slot.className = "editor-block-instance-cavity";
		slot.dataset.ownerBlockId = block.id;
		slot.dataset.slotId = inputSlot.id;
		const slotKey = this.ctx.createSlotKey(block.id, inputSlot.id);
		if (block.color) {
			slot.style.borderColor = block.color;
		}
		if (this.ctx.getDragSlotTargetKey() === slotKey) {
			slot.classList.add("active");
		}
		const slotBlock = getBlockSlotBlock(block, inputSlot.id);
		if (slotBlock && !isSlotCompatible(block, slotBlock, inputSlot.id)) {
			slot.classList.add("invalid");
		}
		if (slotBlock) {
			slot.classList.add("filled");
			slot.textContent = "";
			slot.appendChild(this.renderInsertedBlock(slotBlock));
		} else {
			slot.title = inputSlot.title;
			const textInput = document.createElement("input");
			textInput.type = "text";
			textInput.className = "editor-block-instance-cavity-text";
			textInput.setAttribute("aria-label", inputSlot.title);
			textInput.setAttribute("spellcheck", "false");
			textInput.placeholder = inputSlot.placeholder ?? "";
			textInput.disabled = true;
			textInput.readOnly = true;
			textInput.addEventListener("pointerdown", (event) => {
				event.stopPropagation();
			});
			textInput.addEventListener("click", (event) => {
				event.stopPropagation();
			});
			slot.appendChild(textInput);
		}
		slot.addEventListener("pointerdown", (event) => {
			event.stopPropagation();
		});
		slot.addEventListener("contextmenu", (event) => {
			event.preventDefault();
			event.stopPropagation();
			if (isTouchContextMenu(event)) return;
			this.ctx.clearSlot(slotKey);
		});
		this.ctx.registerSlotRef(slotKey, slot);
		return slot;
	}

	private createInlineBlockHandle(block: EditorBlock, className: string): HTMLButtonElement | null {
		if (
			block.kind !== "structure" &&
			block.kind !== "conditional" &&
			block.kind !== "var" &&
			block.kind !== "var_reference" &&
			block.kind !== "var_operation" &&
			block.kind !== "var_binary_operation" &&
			block.kind !== "var_declaration" &&
			block.kind !== "routine_call" &&
			block.kind !== "routine_member"
		) {
			return null;
		}

		const handle = document.createElement("button");
		handle.type = "button";
		handle.className = className;
		handle.innerHTML = `<span class="editor-block-handle-arrow">▸</span>`;
		handle.addEventListener("pointerdown", (event) => {
			event.stopPropagation();
		});
		handle.addEventListener("click", (event) => {
			event.stopPropagation();
			this.ctx.toggleWheel(block.id);
		});
		return handle;
	}
}
