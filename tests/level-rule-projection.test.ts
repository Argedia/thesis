import { describe, expect, it } from "vitest";
import { materializeDraftRules, projectRulesToDrafts } from "../app/src/features/level-editor-drafts/rules";
import type { StructureDraft } from "../app/src/features/level-editor-drafts/types";

const draft: StructureDraft = {
  id: "A", kind: "stack", color: "orange", initialValues: "3,2,1", goalValues: "1",
  minSize: "1", maxSize: "5", overrideNoLargerOnSmaller: false,
  noLargerOnSmallerEnabled: false, overrideValueDomain: false,
  valueDomainNumericOnly: false, valueDomainMinRaw: "", valueDomainMaxRaw: ""
};

describe("visual rule projection", () => {
  it("projects code rules without changing initial or goal structures", () => {
    const [result] = projectRulesToDrafts([draft], [
      { kind: "size-bound", structureId: "A", max: 3 },
      { kind: "value-range", structureId: "A", min: -2, numericOnly: true },
      { kind: "descending-stack", structureId: "A" }
    ]);
    expect(result).toMatchObject({ initialValues: "3,2,1", goalValues: "1", minSize: "", maxSize: "3", valueDomainMinRaw: "-2", valueDomainNumericOnly: true, noLargerOnSmallerEnabled: true });
  });

  it("clears stale visual controls for an explicit empty rules block", () => {
    expect(projectRulesToDrafts([draft], [])[0]).toMatchObject({ minSize: "", maxSize: "", noLargerOnSmallerEnabled: false, overrideValueDomain: false });
  });

  it("converts saved global settings to explicit rules and respects previous exceptions", () => {
    const [inherited, excluded, local] = materializeDraftRules([
      draft,
      { ...draft, id: "B", overrideNoLargerOnSmaller: true, noLargerOnSmallerEnabled: false, overrideValueDomain: true },
      { ...draft, id: "C", overrideValueDomain: true, valueDomainMinRaw: "4" }
    ], { noLargerOnSmallerEnabled: true, valueDomainNumericOnly: true, valueDomainMaxRaw: "9" });
    expect(inherited).toMatchObject({ noLargerOnSmallerEnabled: true, overrideValueDomain: true, valueDomainNumericOnly: true, valueDomainMaxRaw: "9" });
    expect(excluded).toMatchObject({ noLargerOnSmallerEnabled: false, overrideValueDomain: false });
    expect(local).toMatchObject({ noLargerOnSmallerEnabled: true, valueDomainMinRaw: "4", valueDomainMaxRaw: "" });
  });
});
