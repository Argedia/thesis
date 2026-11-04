import { existsSync, readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";

const levelsDirectory = new URL("../app/public/levels/", import.meta.url);
const migrationUrl = new URL(
  "../supabase/migrations/20261020192328_rename_level_ids.sql",
  import.meta.url
);

const renamedLevelIds = {
  "intro-transfer": "demo-intro-transfer",
  "mixed-playground": "sandbox-mixed-structures",
  hanoi: "challenge-tower-of-hanoi",
  "campaign-w0-l1-first-contact": "campaign-w1-l1-first-contact",
  "campaign-w0-l2-step-and-reset": "campaign-w1-l2-step-and-reset",
  "campaign-w0-l3-read-before-run": "campaign-w1-l3-read-before-run",
  "campaign-w0-l4-onboarding-checkpoint": "campaign-w1-l4-onboarding-checkpoint",
  "campaign-01-stack-top-transfer": "campaign-w2-l1-stack-top-transfer",
  "campaign-02-stack-build-from-scratch": "campaign-w2-l2-stack-build-from-scratch",
  "campaign-w2-1": "campaign-w2-l3-uncover-and-restore",
  "campaign-w2-2": "campaign-w2-l4-check-before-move",
  "campaign-w3-1": "campaign-w3-l1-front-and-rear",
  "campaign-w3-2": "campaign-w3-l2-rotate-without-reversing",
  "campaign-w3-3": "campaign-w3-l3-while-elements-remain",
  "campaign-03-queue-stack-reverse": "campaign-w3-l4-reverse-queue-with-stack",
  "campaign-w4-1": "campaign-w4-l1-build-from-ends",
  "campaign-04-list-trim-edges": "campaign-w4-l2-trim-edges",
  "campaign-w4-2": "campaign-w4-l3-list-helper",
  "campaign-w4-3": "campaign-w4-l4-reuse-list-helper",
  "campaign-w5-1": "campaign-w5-l1-linear-final-challenge",
  "campaign-05-custom-function-helper": "prototype-custom-function-helper",
  "campaign-06-custom-function-mixed": "prototype-custom-function-mixed",
  "campaign-065-synthesis-challenge": "prototype-synthesis-challenge",
  "campaign-07-custom-type-intro": "prototype-custom-type-intro",
  "campaign-08-custom-type-integration": "prototype-custom-type-integration"
} as const;

const readJson = <T>(fileName: string): T =>
  JSON.parse(readFileSync(new URL(fileName, levelsDirectory), "utf8")) as T;

describe("level identities", () => {
  it("keeps every standalone level filename equal to its persisted id", () => {
    const excludedFiles = new Set([
      "campaign-worlds.json",
      "index.json",
      "level-template.example.json"
    ]);
    const files = readdirSync(levelsDirectory)
      .filter((fileName) => fileName.endsWith(".json") && !excludedFiles.has(fileName));

    for (const fileName of files) {
      const level = readJson<{ id: string }>(fileName);
      expect(fileName).toBe(`${level.id}.json`);
    }
  });

  it("uses canonical world and level coordinates for active campaign ids", () => {
    const index = readJson<Array<{ id: string }>>("index.json");
    const campaignIds = index.map((level) => level.id).filter((id) => id.startsWith("campaign-"));

    expect(campaignIds.length).toBeGreaterThan(0);
    expect(campaignIds.every((id) => /^campaign-w\d+-l\d+-[a-z0-9-]+$/.test(id))).toBe(true);
  });

  it("keeps campaign nodes resolvable through both index and standalone files", () => {
    const indexIds = new Set(readJson<Array<{ id: string }>>("index.json").map((level) => level.id));
    const worlds = readJson<Array<{ nodes: Array<{ levelId?: string }> }>>("campaign-worlds.json");
    const nodeIds = worlds.flatMap((world) => world.nodes.flatMap((node) => node.levelId ?? []));

    for (const levelId of nodeIds) {
      expect(indexIds.has(levelId)).toBe(true);
      expect(existsSync(new URL(`${levelId}.json`, levelsDirectory))).toBe(true);
    }
  });

  it("removes old bundled ids and records every rename in the Supabase migration", () => {
    const bundledJson = readdirSync(levelsDirectory)
      .filter((fileName) => fileName.endsWith(".json"))
      .map((fileName) => readFileSync(new URL(fileName, levelsDirectory), "utf8"))
      .join("\n");
    const migration = readFileSync(migrationUrl, "utf8");

    for (const [oldId, newId] of Object.entries(renamedLevelIds)) {
      expect(bundledJson).not.toContain(`"${oldId}"`);
      expect(migration).toContain(`('${oldId}', '${newId}')`);
    }
  });

  it("propagates renamed ids through every Supabase level reference", () => {
    const migration = readFileSync(migrationUrl, "utf8");

    expect(migration).toContain("update public.levels");
    expect(migration).toContain("definition = jsonb_set");
    expect(migration).toContain("update public.level_attempts");
    expect(migration).toContain("update public.interaction_logs");
    expect(migration).toContain("insert into public.user_progress");
    expect(migration).toContain("update public.user_progress_state");
  });
});
