import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  AnalyticsEventInput,
  AnalyticsRepository,
  AttemptFinishInput,
  AttemptStartInput
} from "./analytics";

export class SupabaseAnalyticsRepository implements AnalyticsRepository {
  private pendingWrites: Promise<void> = Promise.resolve();

  public constructor(
    private readonly client: SupabaseClient,
    private readonly ensureAuth: () => Promise<void>
  ) {}

  private enqueue(write: () => Promise<void>): void {
    this.pendingWrites = this.pendingWrites
      .then(() => Promise.race([
        write(),
        new Promise<void>((_, reject) => {
          globalThis.setTimeout(() => reject(new Error("Analytics request timed out.")), 2000);
        })
      ]))
      .catch(() => {
        // Analytics is best-effort; failures do not affect gameplay.
      });
  }

  public async startAttempt(input: AttemptStartInput): Promise<string> {
    const attemptId = crypto.randomUUID();
    this.enqueue(async () => {
      await this.ensureAuth();
      const { error } = await this.client.from("level_attempts").insert({
        id: attemptId,
        level_id: input.levelId,
        session_id: input.sessionId,
        level_title: input.levelTitle,
        metadata: input.metadata ?? {}
      });
      if (error) throw error;
    });
    return attemptId;
  }

  public async finishAttempt(input: AttemptFinishInput): Promise<void> {
    this.enqueue(async () => {
      await this.ensureAuth();
      const { error } = await this.client
        .from("level_attempts")
        .update({
          outcome: input.outcome,
          step_count: input.stepCount,
          elapsed_ms: input.elapsedMs,
          operation_usage: input.operationUsage ?? {},
          metadata: input.metadata ?? {},
          ended_at: new Date().toISOString()
        })
        .eq("id", input.attemptId);
      if (error) throw error;
    });
  }

  public async logEvent(input: AnalyticsEventInput): Promise<void> {
    this.enqueue(async () => {
      await this.ensureAuth();
      const { error } = await this.client.from("interaction_logs").insert({
        attempt_id: input.attemptId ?? null,
        level_id: input.levelId ?? null,
        session_id: input.sessionId,
        event_type: input.eventType,
        event_payload: input.payload ?? {}
      });
      if (error) throw error;
    });
  }
}
