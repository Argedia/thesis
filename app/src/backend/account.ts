import type { Session, SupabaseClient } from "@supabase/supabase-js";

export type AccountState =
  | { status: "unavailable" }
  | { status: "guest" }
  | { status: "anonymous"; userId: string }
  | { status: "authenticated"; userId: string; email: string };

export const accountStateFromSession = (session: Session | null): AccountState => {
  const user = session?.user;
  if (!user) return { status: "guest" };
  if (user.is_anonymous === true || !user.email) {
    return { status: "anonymous", userId: user.id };
  }
  return { status: "authenticated", userId: user.id, email: user.email };
};

export class SupabaseAccountService {
  public constructor(private readonly client: SupabaseClient | null) {}

  public async getState(): Promise<AccountState> {
    if (!this.client) return { status: "unavailable" };
    const { data, error } = await this.client.auth.getSession();
    if (error) throw error;
    return accountStateFromSession(data.session);
  }

  public async requestEmailOtp(email: string): Promise<void> {
    if (!this.client) throw new Error("Cloud services are not configured.");
    const normalizedEmail = email.trim().toLowerCase();
    if (!normalizedEmail) throw new Error("Email is required.");

    const current = await this.getState();
    if (current.status === "anonymous") {
      await this.client.auth.signOut({ scope: "local" });
    }
    const { error } = await this.client.auth.signInWithOtp({
      email: normalizedEmail,
      options: { shouldCreateUser: true }
    });
    if (error) throw error;
  }

  public async verifyEmailOtp(email: string, token: string): Promise<AccountState> {
    if (!this.client) throw new Error("Cloud services are not configured.");
    const { data, error } = await this.client.auth.verifyOtp({
      email: email.trim().toLowerCase(),
      token: token.trim(),
      type: "email"
    });
    if (error) throw error;
    return accountStateFromSession(data.session);
  }

  public async signOut(): Promise<void> {
    if (!this.client) return;
    const { error } = await this.client.auth.signOut({ scope: "local" });
    if (error) throw error;
  }
}
