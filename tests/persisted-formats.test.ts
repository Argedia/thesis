import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { LEVEL_FORMAT_VERSION } from "@thesis/game-system";
import {
  CAMPAIGN_WORLD_FORMAT_VERSION,
  LocalProgressRepository,
  LocalUiPreferencesRepository,
  parseCampaignWorldDefinitions,
  parseImportedLevelDefinition,
  parseLevelDefinition,
  parseLevelDefinitions
} from "@thesis/storage";
import {
  deserializeProgramDocument,
  serializeProgramDocument
} from "../app/src/features/program-editor-core/persistence";
import type { EditorDocument } from "../app/src/features/program-editor-core/types";
import { getCampaignLevelText } from "../app/src/features/campaign/campaign-content";
import { getLocalizedLevelText, getOriginalLevelText } from "../app/src/features/localization/level-content";

const readJson = (relativePath: string): unknown =>
  JSON.parse(readFileSync(new URL(relativePath, import.meta.url), "utf8")) as unknown;

describe("persisted format versions", () => {
  it("parses bundled levels explicitly stored as level format v1", () => {
    const levels = parseLevelDefinitions(readJson("../app/public/levels/index.json"));

    expect(levels.length).toBeGreaterThan(0);
    expect(levels.every((level) => level.schemaVersion === LEVEL_FORMAT_VERSION)).toBe(true);
  });

  it("preserves display-only community translations without touching executable level data", () => {
    const [level] = parseLevelDefinitions(readJson("../app/public/levels/index.json"));
    const parsed = parseLevelDefinition({
      ...level!,
      metadata: {
        ...level!.metadata,
        contentLanguage: "es",
        translations: {
          en: {
            title: "Translated title",
            description: "Translated description"
          }
        }
      }
    });

    expect(parsed.metadata.contentLanguage).toBe("es");
    expect(parsed.metadata.translations?.en).toEqual({
      title: "Translated title",
      description: "Translated description"
    });
    expect(parsed.validatorProgram).toEqual(level!.validatorProgram);
    expect(getLocalizedLevelText(parsed, "en")).toMatchObject({
      title: "Translated title",
      description: "Translated description",
      isTranslated: true,
      originalLanguage: "es"
    });
    expect(getOriginalLevelText(parsed).title).toBe(level!.title);
  });

  it("uses authored campaign copy for both supported interface languages", () => {
    const levels = parseLevelDefinitions(readJson("../app/public/levels/index.json"));
    const level = levels.find((candidate) => candidate.id === "campaign-w1-l1-first-contact")!;

    expect(getCampaignLevelText(level, "en").name).toBe("W1-L1 · First contact");
    expect(getCampaignLevelText(level, "es").name).toBe("W1-L1 · Primer contacto");
  });

  it("parses bundled campaign worlds explicitly stored as campaign format v1", () => {
    const worlds = parseCampaignWorldDefinitions(
      readJson("../app/public/levels/campaign-worlds.json")
    );

    expect(worlds.length).toBeGreaterThan(0);
    expect(
      worlds.every((world) => world.schemaVersion === CAMPAIGN_WORLD_FORMAT_VERSION)
    ).toBe(true);
  });

  it("rejects a future level version instead of guessing its shape", () => {
    const [level] = parseLevelDefinitions(readJson("../app/public/levels/index.json"));

    expect(() => parseLevelDefinition({ ...level, schemaVersion: 999 })).toThrow(
      /schemaVersion/
    );
    const { schemaVersion: _schemaVersion, ...unversioned } = level!;
    expect(() => parseLevelDefinition(unversioned)).toThrow(/schemaVersion/);
  });

  it("requires an explicit editor-block budget in canonical levels", () => {
    const [level] = parseLevelDefinitions(readJson("../app/public/levels/index.json"));
    const { maxBlocksGlobal: _maxBlocksGlobal, ...constraints } = level!.constraints;

    expect(() => parseLevelDefinition({ ...level!, constraints })).toThrow(/maxBlocksGlobal/);
  });

  it("preserves an optional versioned LevelScript validator program", () => {
    const [level] = parseLevelDefinitions(readJson("../app/public/levels/index.json"));
    const validatorProgram = {
      language: "levelscript" as const,
      languageVersion: 1 as const,
      source: 'validator Sample { onComplete { pass; } }'
    };

    expect(parseLevelDefinition({ ...level!, validatorProgram }).validatorProgram).toEqual(
      validatorProgram
    );
    expect(() => parseLevelDefinition({
      ...level!,
      validatorProgram: { ...validatorProgram, languageVersion: 2 }
    })).toThrow(/languageVersion/);
  });

  it("accepts visible rules and rejects invalid rule ranges", () => {
    const [level] = parseLevelDefinitions(readJson("../app/public/levels/index.json"));
    const structureId = level!.initialState[0]!.id;
    const rules = [{ kind: "size-bound" as const, structureId, min: 0, max: 3 }];

    expect(parseLevelDefinition({
      ...level!,
      constraints: { ...level!.constraints, rules }
    }).constraints.rules).toEqual(rules);
    expect(() => parseLevelDefinition({
      ...level!,
      constraints: { ...level!.constraints, rules: [{ kind: "value-range", structureId, min: 4, max: 3 }] }
    })).toThrow();
  });

  it("rejects no-op and duplicate visual rules", () => {
    const [level] = parseLevelDefinitions(readJson("../app/public/levels/index.json"));
    const structureId = level!.initialState[0]!.id;
    for (const rules of [
      [{ kind: "size-bound", structureId }],
      [{ kind: "value-range", structureId, numericOnly: false }],
      [{ kind: "size-bound", structureId, max: 9 }, { kind: "size-bound", structureId, max: 10 }]
    ]) {
      expect(() => parseLevelDefinition({ ...level!, constraints: { ...level!.constraints, rules } })).toThrow();
    }
  });

  it("rejects levels whose initial or goal state violates a size bound", () => {
    const [level] = parseLevelDefinitions(readJson("../app/public/levels/index.json"));
    const constraints = { ...level!.constraints, rules: [{ kind: "size-bound" as const, structureId: "S", min: 1, max: 1 }] };

    expect(() => parseLevelDefinition({
      ...level!,
      initialState: [{ id: "S", kind: "stack", values: [] }],
      goalState: [{ id: "S", kind: "stack", values: [1] }],
      constraints
    })).toThrow(/minimum size/);
    expect(() => parseLevelDefinition({
      ...level!,
      initialState: [{ id: "S", kind: "stack", values: [1] }],
      goalState: [{ id: "S", kind: "stack", values: [1, 2] }],
      constraints
    })).toThrow(/maximum size/);
  });

  it("rejects removed visual-constraint fields", () => {
    expect(() => parseImportedLevelDefinition({
      id: "removed-capacity-constraint",
      title: "Removed capacity constraint",
      initialState: [{ id: "S", kind: "stack", values: [] }],
      goalState: [{ id: "S", kind: "stack", values: [] }],
      constraints: { structureCapacities: { S: 3 } }
    })).toThrow(/Removed visual constraint/);
    for (const field of ["structureSizeBounds", "noLargerOnSmaller", "valueDomain", "structureConstraints"]) {
      expect(() => parseImportedLevelDefinition({
        id: `removed-${field}`,
        title: "Removed visual constraint",
        initialState: [{ id: "S", kind: "stack", values: [] }],
        goalState: [{ id: "S", kind: "stack", values: [] }],
        constraints: { [field]: {} }
      })).toThrow(/Removed visual constraint/);
    }
  });

  it("rejects rules for absent structures and non-stack descending rules", () => {
    const [level] = parseLevelDefinitions(readJson("../app/public/levels/index.json"));
    expect(() => parseLevelDefinition({ ...level!, constraints: { ...level!.constraints, rules: [{ kind: "size-bound", structureId: "missing", max: 2 }] } })).toThrow(/must exist/);
    expect(() => parseLevelDefinition({ ...level!, initialState: [{ id: "Q", kind: "queue", values: [] }], goalState: [{ id: "Q", kind: "queue", values: [] }], constraints: { ...level!.constraints, rules: [{ kind: "descending-stack", structureId: "Q" }] } })).toThrow(/requires stack/);
  });

  it("serializes editor documents as v3 and rejects obsolete versions", () => {
    const document: EditorDocument = {
      activeRoutineId: "routine-main",
      routines: [
        {
          id: "routine-main",
          name: "principal",
          program: {
            id: "program-main",
            kind: "program",
            statements: []
          }
        }
      ]
    };

    expect(serializeProgramDocument(document)).toEqual({
      version: 3,
      activeRoutineId: "routine-main",
      routines: document.routines
    });

    expect(() => deserializeProgramDocument({
      version: 2,
      program: {
        id: "program-v2",
        kind: "program",
        statements: []
      }
    } as never)).toThrow(/Unsupported editor document version/);

    expect(() => deserializeProgramDocument({ blocks: [] } as never)).toThrow(
      /Unsupported editor document version/
    );
  });

  it("normalizes a minimal imported level with safe defaults", () => {
    const level = parseImportedLevelDefinition({
      id: "minimal",
      title: "Minimal",
      initialState: [{ id: "S", kind: "stack", values: [] }],
      goalState: [{ id: "S", kind: "stack", values: [1] }],
      constraints: { allowedOperations: ["push"], maxSteps: 2 }
    });

    expect(level.schemaVersion).toBe(LEVEL_FORMAT_VERSION);
    expect(level.constraints.maxSteps).toBe(2);
    expect(level.constraints.maxBlocksGlobal).toBe(99);
    expect(level.constraints.operationPolicy.PUSH).toBe("permitted");
    expect(level.constraints.operationPolicy.POP).toBe("forbidden");
    expect(level.playLayout.initialPanel).toBe("board");
    expect(level.metadata.structuresUsed).toEqual(["stack"]);
  });

  it("rejects malformed level identities and snapshots", () => {
    expect(() => parseImportedLevelDefinition({
      id: "",
      title: "Broken",
      initialState: [{ id: "S", kind: "tree", values: [] }],
      goalState: [],
      constraints: {}
    })).toThrow(/Imported level is invalid/);
  });

  it("roundtrips progress and preferences and falls back on corrupt storage", async () => {
    const values = new Map<string, string>();
    Object.defineProperty(globalThis, "localStorage", {
      configurable: true,
      value: {
        getItem: (key: string) => values.get(key) ?? null,
        setItem: (key: string, value: string) => { values.set(key, value); },
        removeItem: (key: string) => { values.delete(key); },
        clear: () => values.clear()
      }
    });
    const progress = new LocalProgressRepository("progress-test");
    const preferences = new LocalUiPreferencesRepository("preferences-test");
    const preferenceValue = {
      player: { activePanel: "steps" as const, isSecondaryPanelOpen: true },
      editor: {
        leftPanel: "palette" as const,
        rightPanel: "inspector" as const,
        bottomPanel: "timeline" as const,
        openTabs: ["canvas" as const, "preview" as const]
      }
    };

    await progress.saveProgress({ completedLevelIds: ["one"], lastPlayedLevelId: "one" });
    await preferences.savePreferences(preferenceValue);
    expect(await progress.loadProgress()).toEqual({ completedLevelIds: ["one"], lastPlayedLevelId: "one" });
    expect(await preferences.loadPreferences()).toEqual(preferenceValue);

    values.set("progress-test", "not-json");
    values.set("preferences-test", JSON.stringify({ unexpected: true }));
    expect(await progress.loadProgress()).toEqual({ completedLevelIds: [] });
    expect(await preferences.loadPreferences()).toBeNull();
  });

  it("persists and reloads an editor document without semantic loss", () => {
    const document: EditorDocument = {
      activeRoutineId: "routine-main",
      routines: [{
        id: "routine-main",
        name: "principal",
        program: {
          id: "program-main",
          kind: "program",
          statements: [{
            id: "loop",
            kind: "while",
            condition: { id: "false", kind: "literal", outputType: "boolean", valueType: "boolean", value: false },
            body: []
          }]
        }
      }]
    };

    expect(deserializeProgramDocument(serializeProgramDocument(document))).toEqual(document);
  });
});
