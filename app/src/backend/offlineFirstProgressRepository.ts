import type { SupabaseClient } from "@supabase/supabase-js";
import type { ProgressData, ProgressRepository } from "@thesis/storage";
import type { AccountState } from "./account";

export interface CloudProgressGateway {
  load(userId: string): Promise<ProgressData>;
  save(userId: string, progress: ProgressData): Promise<void>;
}
export const mergeProgress = (local: ProgressData, remote: ProgressData): ProgressData => ({
  completedLevelIds: [...new Set([...local.completedLevelIds, ...remote.completedLevelIds])],
  lastPlayedLevelId: remote.lastPlayedLevelId ?? local.lastPlayedLevelId
});

const withTimeout = async <T>(promise: Promise<T>, timeoutMs: number): Promise<T> => {
  let timeoutId: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((_, reject) => {
        timeoutId = setTimeout(() => reject(new Error("Cloud progress timed out.")), timeoutMs);
      })
    ]);
  } finally {
    if (timeoutId !== undefined) clearTimeout(timeoutId);
  }
};

export class OfflineFirstProgressRepository implements ProgressRepository {
  public constructor(
    private readonly local: ProgressRepository,
    private readonly cloud: CloudProgressGateway | null,
    private readonly getAccountState: () => Promise<AccountState>,
    private readonly cloudTimeoutMs = 1500
  ) {}

  public async loadProgress(): Promise<ProgressData> {
    const localProgress = await this.local.loadProgress();
    if (!this.cloud) return localProgress;

    try {
      const account = await withTimeout(this.getAccountState(), this.cloudTimeoutMs);
      if (account.status !== "authenticated") return localProgress;
      const remoteProgress = await withTimeout(
        this.cloud.load(account.userId),
        this.cloudTimeoutMs
      );
      const merged = mergeProgress(localProgress, remoteProgress);
      await this.local.saveProgress(merged);
      try {
        await withTimeout(this.cloud.save(account.userId, merged), this.cloudTimeoutMs);
      } catch {
        // Remote read succeeded; merged progress remains safely stored locally.
      }
      return merged;
    } catch {
      return localProgress;
    }
  }

  public async saveProgress(progress: ProgressData): Promise<void> {
    await this.local.saveProgress(progress);
    if (!this.cloud) return;

    void (async () => {
      try {
        const account = await withTimeout(this.getAccountState(), this.cloudTimeoutMs);
        if (account.status === "authenticated") {
          await withTimeout(this.cloud!.save(account.userId, progress), this.cloudTimeoutMs);
        }
      } catch {
        // Local save succeeded. Cloud synchronization remains best-effort.
      }
    })();
  }
}
export class SupabaseProgressGateway implements CloudProgressGateway {
  public constructor(private readonly client: SupabaseClient) {}

  public async load(userId: string): Promise<ProgressData> {
    const [completedResult, stateResult] = await Promise.all([
      this.client.from("user_progress").select("level_id").eq("user_id", userId),
      this.client
        .from("user_progress_state")
        .select("last_played_level_id")
        .eq("user_id", userId)
        .maybeSingle()
    ]);
    if (completedResult.error) throw completedResult.error;
    if (stateResult.error) throw stateResult.error;
    return {
      completedLevelIds: (completedResult.data ?? []).map((row) => row.level_id as string),
      ...(stateResult.data?.last_played_level_id
        ? { lastPlayedLevelId: stateResult.data.last_played_level_id as string }
        : {})
    };
  }

  public async save(userId: string, progress: ProgressData): Promise<void> {
    if (progress.completedLevelIds.length > 0) {
      const { error } = await this.client.from("user_progress").upsert(
        progress.completedLevelIds.map((levelId) => ({ user_id: userId, level_id: levelId })),
        { onConflict: "user_id,level_id", ignoreDuplicates: true }
      );
      if (error) throw error;
    }
    if (progress.lastPlayedLevelId) {
      const { error } = await this.client.from("user_progress_state").upsert({
        user_id: userId,
        last_played_level_id: progress.lastPlayedLevelId,
        updated_at: new Date().toISOString()
      });
      if (error) throw error;
    }
  }
}
