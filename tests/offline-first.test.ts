import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import type { ProgressData, ProgressRepository } from "@thesis/storage";
import { accountStateFromSession } from "../app/src/backend/account";
import {
  OfflineFirstProgressRepository,
  mergeProgress,
  type CloudProgressGateway
} from "../app/src/backend/offlineFirstProgressRepository";

class MemoryProgressRepository implements ProgressRepository {
  public constructor(public value: ProgressData) {}
  public async loadProgress(): Promise<ProgressData> { return this.value; }
  public async saveProgress(value: ProgressData): Promise<void> { this.value = value; }
}

describe("offline-first accounts and progress", () => {
  it("distinguishes guests, anonymous users and permanent accounts", () => {
    expect(accountStateFromSession(null)).toEqual({ status: "guest" });
    expect(accountStateFromSession({ user: { id: "anon", is_anonymous: true } } as never)).toEqual({
      status: "anonymous",
      userId: "anon"
    });
    expect(accountStateFromSession({ user: { id: "user", email: "user@example.com" } } as never)).toEqual({
      status: "authenticated",
      userId: "user",
      email: "user@example.com"
    });
  });

  it("merges completed levels without losing either device", () => {
    expect(mergeProgress(
      { completedLevelIds: ["local"], lastPlayedLevelId: "local" },
      { completedLevelIds: ["remote", "local"], lastPlayedLevelId: "remote" }
    )).toEqual({
      completedLevelIds: ["local", "remote"],
      lastPlayedLevelId: "remote"
    });
  });

  it("loads and saves locally when cloud is unavailable", async () => {
    const local = new MemoryProgressRepository({ completedLevelIds: ["offline"] });
    const repository = new OfflineFirstProgressRepository(
      local,
      null,
      async () => ({ status: "unavailable" })
    );

    expect(await repository.loadProgress()).toEqual({ completedLevelIds: ["offline"] });
    await repository.saveProgress({ completedLevelIds: ["offline", "next"] });
    expect(local.value.completedLevelIds).toEqual(["offline", "next"]);
  });

  it("merges cloud progress only for a permanent account", async () => {
    const local = new MemoryProgressRepository({ completedLevelIds: ["local"] });
    const cloud: CloudProgressGateway = {
      load: vi.fn(async () => ({ completedLevelIds: ["remote"] })),
      save: vi.fn(async () => undefined)
    };
    const repository = new OfflineFirstProgressRepository(
      local,
      cloud,
      async () => ({ status: "authenticated", userId: "user", email: "u@example.com" })
    );

    expect(await repository.loadProgress()).toEqual({ completedLevelIds: ["local", "remote"] });
    expect(local.value.completedLevelIds).toEqual(["local", "remote"]);
    expect(cloud.load).toHaveBeenCalledWith("user");
    expect(cloud.save).toHaveBeenCalledWith("user", { completedLevelIds: ["local", "remote"] });
  });

  it("returns local progress when cloud fails", async () => {
    const local = new MemoryProgressRepository({ completedLevelIds: ["safe"] });
    const cloud: CloudProgressGateway = {
      load: async () => { throw new Error("offline"); },
      save: async () => { throw new Error("offline"); }
    };
    const repository = new OfflineFirstProgressRepository(
      local,
      cloud,
      async () => ({ status: "authenticated", userId: "user", email: "u@example.com" })
    );

    expect(await repository.loadProgress()).toEqual({ completedLevelIds: ["safe"] });
    await expect(repository.saveProgress({ completedLevelIds: ["safe", "new"] })).resolves.toBeUndefined();
    expect(local.value.completedLevelIds).toEqual(["safe", "new"]);
  });

  it("returns local progress when account session lookup stalls", async () => {
    const local = new MemoryProgressRepository({ completedLevelIds: ["safe"] });
    const cloud: CloudProgressGateway = {
      load: vi.fn(async () => ({ completedLevelIds: ["remote"] })),
      save: vi.fn(async () => undefined)
    };
    const repository = new OfflineFirstProgressRepository(
      local,
      cloud,
      () => new Promise(() => undefined),
      10
    );

    await expect(repository.loadProgress()).resolves.toEqual({ completedLevelIds: ["safe"] });
    expect(cloud.load).not.toHaveBeenCalled();
  });
});
describe("Supabase offline-first contract", () => {
  const migration = readFileSync(
    new URL("../supabase/migrations/20261020160611_offline_first_accounts.sql", import.meta.url),
    "utf8"
  );

  it("requires permanent users for publishing and cloud progress", () => {
    expect(migration).toContain("auth.jwt())->>'is_anonymous'");
    expect(migration).toContain('create policy "levels_insert_own"');
    expect(migration).toContain('create policy "user_progress_insert_own"');
  });

  it("keeps published levels publicly readable without granting public writes", () => {
    expect(migration).toMatch(/levels_select_published[\s\S]*to anon, authenticated/);
    expect(migration).toContain("revoke insert, update on public.level_attempts from anon");
    expect(migration).toContain("revoke insert on public.interaction_logs from anon");
  });
});
