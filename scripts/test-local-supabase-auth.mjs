import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import process from "node:process";
import { createClient } from "@supabase/supabase-js";

const statusCommand = process.platform === "win32"
  ? {
      file: process.env.ComSpec ?? "C:\\Windows\\System32\\cmd.exe",
      args: ["/d", "/s", "/c", "npx supabase status -o json"]
    }
  : { file: "npx", args: ["supabase", "status", "-o", "json"] };
const status = JSON.parse(
  execFileSync(statusCommand.file, statusCommand.args, {
    cwd: process.cwd(),
    encoding: "utf8",
    stdio: ["ignore", "pipe", "inherit"]
  })
);

const clientOptions = {
  auth: {
    autoRefreshToken: false,
    detectSessionInUrl: false,
    persistSession: false
  }
};
const makeClient = () => createClient(status.API_URL, status.PUBLISHABLE_KEY, clientOptions);
const admin = createClient(status.API_URL, status.SECRET_KEY, clientOptions);
const permanentClient = makeClient();
const secondDeviceClient = makeClient();
const anonymousClient = makeClient();
const publicClient = makeClient();

const runId = `${Date.now()}-${crypto.randomUUID().slice(0, 8)}`;
const email = `integration-${runId}@example.test`;
const levelId = `integration-${runId}`;
const sessionId = crypto.randomUUID();
let permanentUserId;
let anonymousUserId;
let attemptId;

const wait = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds));

const requestAndVerifyOtp = async (client) => {
  const { error: requestError } = await client.auth.signInWithOtp({
    email,
    options: { shouldCreateUser: true }
  });
  assert.equal(requestError, null, requestError?.message);

  let message;
  for (let attempt = 0; attempt < 30; attempt += 1) {
    const response = await fetch(`${status.MAILPIT_URL}/api/v1/messages`);
    assert.equal(response.ok, true, `Mailpit list failed: ${response.status}`);
    const list = await response.json();
    const summary = list.messages.find(
      (candidate) => candidate.To.some((recipient) => recipient.Address === email)
    );
    if (summary) {
      const messageResponse = await fetch(`${status.MAILPIT_URL}/api/v1/message/${summary.ID}`);
      assert.equal(messageResponse.ok, true, `Mailpit message failed: ${messageResponse.status}`);
      message = await messageResponse.json();
      break;
    }
    await wait(200);
  }

  assert.ok(message, "Mailpit did not receive the OTP email.");
  const token = message.Text.match(/\b\d{6}\b/)?.[0];
  assert.ok(token, "The local email template did not contain a six-digit OTP.");

  const { data, error: verifyError } = await client.auth.verifyOtp({
    email,
    token,
    type: "email"
  });
  assert.equal(verifyError, null, verifyError?.message);
  assert.ok(data.session, "OTP verification did not create a session.");
  assert.equal(data.user?.is_anonymous, false);
  assert.equal(data.user?.email, email);
  return data.user;
};

try {
  const permanentUser = await requestAndVerifyOtp(permanentClient);
  permanentUserId = permanentUser.id;

  const fixture = JSON.parse(readFileSync("app/public/levels/demo-intro-transfer.json", "utf8"));
  const definition = {
    ...fixture,
    id: levelId,
    title: "Local integration level",
    metadata: { ...fixture.metadata, source: "community" }
  };
  const { error: publishError } = await permanentClient.from("levels").insert({
    id: levelId,
    owner_user_id: permanentUserId,
    title: definition.title,
    definition,
    published: true,
    author_name: "Integration test",
    difficulty: definition.metadata.difficulty,
    description: definition.metadata.description ?? null,
    structures_used: definition.metadata.structuresUsed
  });
  assert.equal(publishError, null, publishError?.message);

  const { data: publicLevels, error: publicReadError } = await publicClient
    .from("levels")
    .select("id")
    .eq("id", levelId);
  assert.equal(publicReadError, null, publicReadError?.message);
  assert.deepEqual(publicLevels, [{ id: levelId }]);

  const { error: progressError } = await permanentClient.from("user_progress").upsert({
    user_id: permanentUserId,
    level_id: levelId
  });
  assert.equal(progressError, null, progressError?.message);
  const { error: stateError } = await permanentClient.from("user_progress_state").upsert({
    user_id: permanentUserId,
    last_played_level_id: levelId
  });
  assert.equal(stateError, null, stateError?.message);

  await wait(1100);
  const secondDeviceUser = await requestAndVerifyOtp(secondDeviceClient);
  assert.equal(secondDeviceUser.id, permanentUserId, "Second login did not reuse the same account.");
  const { data: syncedProgress, error: syncedProgressError } = await secondDeviceClient
    .from("user_progress")
    .select("level_id")
    .eq("user_id", permanentUserId);
  assert.equal(syncedProgressError, null, syncedProgressError?.message);
  assert.ok(syncedProgress.some((row) => row.level_id === levelId));
  const { data: syncedState, error: syncedStateError } = await secondDeviceClient
    .from("user_progress_state")
    .select("last_played_level_id")
    .eq("user_id", permanentUserId)
    .single();
  assert.equal(syncedStateError, null, syncedStateError?.message);
  assert.equal(syncedState.last_played_level_id, levelId);

  const { data: anonymousAuth, error: anonymousAuthError } = await anonymousClient.auth.signInAnonymously();
  assert.equal(anonymousAuthError, null, anonymousAuthError?.message);
  anonymousUserId = anonymousAuth.user?.id;
  assert.ok(anonymousUserId);
  assert.equal(anonymousAuth.user?.is_anonymous, true);

  attemptId = crypto.randomUUID();
  const { error: attemptInsertError } = await anonymousClient.from("level_attempts").insert({
    id: attemptId,
    user_id: anonymousUserId,
    session_id: sessionId,
    level_id: levelId,
    level_title: definition.title
  });
  assert.equal(attemptInsertError, null, attemptInsertError?.message);
  const { error: attemptUpdateError } = await anonymousClient
    .from("level_attempts")
    .update({ outcome: "success", step_count: 3, elapsed_ms: 250, ended_at: new Date().toISOString() })
    .eq("id", attemptId);
  assert.equal(attemptUpdateError, null, attemptUpdateError?.message);
  const { error: logError } = await anonymousClient.from("interaction_logs").insert({
    user_id: anonymousUserId,
    attempt_id: attemptId,
    session_id: sessionId,
    level_id: levelId,
    event_type: "integration_test",
    event_payload: { source: "local" }
  });
  assert.equal(logError, null, logError?.message);

  const { error: anonymousPublishError } = await anonymousClient.from("levels").insert({
    id: `${levelId}-anonymous`,
    owner_user_id: anonymousUserId,
    title: "Must be rejected",
    definition,
    published: true
  });
  assert.ok(anonymousPublishError, "Anonymous Auth user unexpectedly published a level.");
  const { error: anonymousProgressError } = await anonymousClient.from("user_progress").insert({
    user_id: anonymousUserId,
    level_id: levelId
  });
  assert.ok(anonymousProgressError, "Anonymous Auth user unexpectedly synchronized progress.");

  const { error: statsError } = await publicClient.from("level_public_stats").select("level_id").limit(1);
  assert.ok(statsError, "Public statistics view unexpectedly became readable.");

  console.log(JSON.stringify({
    otp: "passed",
    permanentPublication: "passed",
    publicCatalogRead: "passed",
    secondSessionProgressSync: "passed",
    anonymousAnalytics: "passed",
    anonymousPublicationRejected: "passed",
    anonymousProgressRejected: "passed",
    publicStatsRevoked: "passed"
  }, null, 2));
} finally {
  if (attemptId) await admin.from("interaction_logs").delete().eq("attempt_id", attemptId);
  if (attemptId) await admin.from("level_attempts").delete().eq("id", attemptId);
  if (permanentUserId) await admin.from("user_progress").delete().eq("user_id", permanentUserId);
  if (permanentUserId) await admin.from("user_progress_state").delete().eq("user_id", permanentUserId);
  await admin.from("levels").delete().like("id", `${levelId}%`);
  if (anonymousUserId) await admin.auth.admin.deleteUser(anonymousUserId);
  if (permanentUserId) await admin.auth.admin.deleteUser(permanentUserId);
}
