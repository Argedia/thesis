import { describe, expect, it } from "vitest";
import { createOperationPolicy } from "@thesis/game-system";
import { getOperationPolicyGroups } from "../app/src/features/level-editor-drafts/operation-policy";

describe("operation policy groups", () => {
  it("shows only operations usable by the structures in the level", () => {
    const groups = getOperationPolicyGroups([{ kind: "stack" }], createOperationPolicy());
    expect(groups).toEqual([{ kind: "stack", operations: ["POP", "PUSH", "SIZE", "PEEK", "IS_EMPTY"] }]);
    expect(getOperationPolicyGroups([], createOperationPolicy())).toEqual([]);
  });

  it("shows shared operations once while keeping structure-specific groups", () => {
    const groups = getOperationPolicyGroups([{ kind: "stack" }, { kind: "queue" }, { kind: "stack" }], createOperationPolicy());
    expect(groups).toEqual([
      { kind: "stack", operations: ["POP", "PUSH"] },
      { kind: "queue", operations: ["DEQUEUE", "ENQUEUE"] },
      { kind: "shared", operations: ["SIZE", "PEEK", "IS_EMPTY"] }
    ]);
  });

  it("groups list variants together and keeps configured unavailable operations editable", () => {
    const policy = createOperationPolicy();
    policy.PUSH = "required";
    const groups = getOperationPolicyGroups([{ kind: "doubly-linked-list" }, { kind: "circular-list" }], policy);
    expect(groups.map((group) => group.kind)).toEqual(["lists", "unavailable"]);
    expect(groups[0]?.operations).toContain("APPEND");
    expect(groups[0]?.operations).not.toContain("PUSH");
    expect(groups[1]).toEqual({ kind: "unavailable", operations: ["PUSH"] });
    expect(policy.PUSH).toBe("required");
  });
});
