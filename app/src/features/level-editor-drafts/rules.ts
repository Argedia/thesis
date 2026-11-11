import type { LevelVisualRule } from "@thesis/game-system";
import type { StructureDraft } from "./types";

/** Convert older draft-wide settings into the explicit rules each structure uses. */
export const materializeDraftRules = (drafts: readonly StructureDraft[], defaults: {
  noLargerOnSmallerEnabled?: boolean;
  valueDomainNumericOnly?: boolean;
  valueDomainMinRaw?: string;
  valueDomainMaxRaw?: string;
}): StructureDraft[] => drafts.map((draft) => {
  const domain = draft.overrideValueDomain ? {
    valueDomainNumericOnly: draft.valueDomainNumericOnly ?? false,
    valueDomainMinRaw: draft.valueDomainMinRaw ?? "",
    valueDomainMaxRaw: draft.valueDomainMaxRaw ?? ""
  } : {
    valueDomainNumericOnly: defaults.valueDomainNumericOnly ?? false,
    valueDomainMinRaw: defaults.valueDomainMinRaw ?? "",
    valueDomainMaxRaw: defaults.valueDomainMaxRaw ?? ""
  };
  const descending = draft.kind === "stack" && (draft.overrideNoLargerOnSmaller
    ? draft.noLargerOnSmallerEnabled : defaults.noLargerOnSmallerEnabled ?? false);
  return {
    ...draft, ...domain,
    overrideNoLargerOnSmaller: descending,
    noLargerOnSmallerEnabled: descending,
    overrideValueDomain: Boolean(domain.valueDomainNumericOnly || domain.valueDomainMinRaw.trim() || domain.valueDomainMaxRaw.trim())
  };
});

/** Project declared code rules onto per-structure controls without touching structure values. */
export const projectRulesToDrafts = (drafts: readonly StructureDraft[], rules: readonly LevelVisualRule[]): StructureDraft[] =>
  drafts.map((draft) => {
    const id = draft.id.trim();
    const size = rules.find((rule) => rule.kind === "size-bound" && rule.structureId === id);
    const domain = rules.find((rule) => rule.kind === "value-range" && rule.structureId === id);
    return {
      ...draft,
      minSize: size?.kind === "size-bound" && size.min !== undefined ? String(size.min) : "",
      maxSize: size?.kind === "size-bound" && size.max !== undefined ? String(size.max) : "",
      overrideNoLargerOnSmaller: rules.some((rule) => rule.kind === "descending-stack" && rule.structureId === id),
      noLargerOnSmallerEnabled: rules.some((rule) => rule.kind === "descending-stack" && rule.structureId === id),
      overrideValueDomain: domain !== undefined,
      valueDomainNumericOnly: domain?.kind === "value-range" && domain.numericOnly === true,
      valueDomainMinRaw: domain?.kind === "value-range" && domain.min !== undefined ? String(domain.min) : "",
      valueDomainMaxRaw: domain?.kind === "value-range" && domain.max !== undefined ? String(domain.max) : ""
    };
  });
