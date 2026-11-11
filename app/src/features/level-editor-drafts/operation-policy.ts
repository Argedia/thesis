import { LEVEL_OPERATIONS, type LevelOperation, type LevelOperationPolicy, type StructureTag } from "@thesis/game-system";
import { getStructureCompatibleOperations } from "../program-editor-core/adapters/wheel-options";

export type OperationGroupKind = "stack" | "queue" | "lists" | "shared" | "unavailable";
export interface OperationPolicyGroup {
  kind: OperationGroupKind;
  operations: LevelOperation[];
}

/** Group the global policy by the structure families that can actually use each operation. */
export const getOperationPolicyGroups = (
  structures: readonly { kind: StructureTag }[], policy: LevelOperationPolicy
): OperationPolicyGroup[] => {
  const families = (["stack", "queue", "lists"] as const).filter((family) => structures.some(({ kind }) =>
    family === "lists" ? kind === "list" || kind === "doubly-linked-list" || kind === "circular-list" : kind === family
  ));
  const supported = new Map(families.map((family) => [family, new Set(getStructureCompatibleOperations(family === "lists" ? "list" : family))]));
  const counts = new Map(LEVEL_OPERATIONS.map((operation) => [operation, families.filter((family) => supported.get(family)!.has(operation)).length]));
  const groups: OperationPolicyGroup[] = families.map((family) => ({
    kind: family,
    operations: LEVEL_OPERATIONS.filter((operation) => supported.get(family)!.has(operation) && counts.get(operation) === 1)
  })).filter((group) => group.operations.length > 0);
  const shared = LEVEL_OPERATIONS.filter((operation) => (counts.get(operation) ?? 0) > 1);
  if (shared.length) groups.push({ kind: "shared", operations: shared });
  const unavailable = LEVEL_OPERATIONS.filter((operation) => counts.get(operation) === 0 && (policy[operation] ?? "forbidden") !== "forbidden");
  if (unavailable.length) groups.push({ kind: "unavailable", operations: unavailable });
  return groups;
};
