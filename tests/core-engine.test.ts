import { describe, expect, it } from "vitest";
import {
  ListStructure,
  normalizeStructureSnapshot,
  QueueStructure,
  StackStructure
} from "@thesis/core-engine";

const valuesOf = (structure: { serialize(): { values: Array<{ value?: unknown } | unknown> } }) =>
  structure.serialize().values.map((entry) =>
    typeof entry === "object" && entry !== null && "value" in entry
      ? entry.value
      : entry
  );

describe("core data structures", () => {
  it("keeps stack operations immutable and LIFO", () => {
    const initial = new StackStructure("stack", [1, 2]);
    const pushed = initial.insert(3, "PUSH");
    const popped = pushed.extract("POP");

    expect(valuesOf(initial)).toEqual([1, 2]);
    expect(valuesOf(pushed)).toEqual([1, 2, 3]);
    expect(popped.value.value).toBe(3);
    expect(valuesOf(popped.structure)).toEqual([1, 2]);
  });

  it("keeps queue operations immutable and FIFO", () => {
    const initial = new QueueStructure("queue", [1, 2]);
    const enqueued = initial.insert(3, "ENQUEUE");
    const dequeued = enqueued.extract("DEQUEUE");

    expect(valuesOf(initial)).toEqual([1, 2]);
    expect(dequeued.value.value).toBe(1);
    expect(valuesOf(dequeued.structure)).toEqual([2, 3]);
  });

  it("supports indexed list operations without mutating source", () => {
    const initial = new ListStructure("list", [1, 3]);
    const inserted = initial.insert(2, "INSERT_AT", 1);
    const removed = inserted.extract("REMOVE_AT", 1);

    expect(valuesOf(initial)).toEqual([1, 3]);
    expect(valuesOf(inserted)).toEqual([1, 2, 3]);
    expect(removed.value.value).toBe(2);
    expect(valuesOf(removed.structure)).toEqual([1, 3]);
  });

  it("rejects operations unsupported by a structure", () => {
    const stack = new StackStructure("stack", []);

    expect(() => stack.insert(1, "ENQUEUE")).toThrow(/only supports PUSH/);
    expect(() => stack.extract("POP")).toThrow(/is empty/);
  });

  it("normalizes primitive snapshot values without losing visual metadata", () => {
    expect(normalizeStructureSnapshot({
      id: "items",
      kind: "list",
      values: [1, { value: 2, color: "#abc", autoTaint: true }],
      properties: { color: "#123", nodeAutoTaint: false }
    })).toEqual({
      id: "items",
      kind: "list",
      values: [
        { value: 1, color: "#123", autoTaint: false },
        { value: 2, color: "#abc", autoTaint: true }
      ],
      properties: { color: "#123", nodeAutoTaint: false }
    });
  });
});
