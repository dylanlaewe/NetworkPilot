import { afterEach, describe, expect, it, vi } from "vitest";
import { GMAIL_COMPOSE_SCOPE } from "@/application/email-drafts";
import { GMAIL_READONLY_SCOPE, GmailHistoryExpiredError } from "@/application/gmail-lifecycle";
import { readGmailConfig } from "./config";
import { GmailLifecycleAdapter } from "./lifecycle-adapter";
import type { GmailHttpTransport, GmailTokenProvider } from "./types";

const config = readGmailConfig({
  NETWORKPILOT_GMAIL_ENABLED: "true",
  GOOGLE_OAUTH_CLIENT_ID: "fixture-client",
  GOOGLE_OAUTH_REDIRECT_URI: "http://127.0.0.1:8765/oauth/google/callback",
});
const tokens = (scopes: readonly string[] = [GMAIL_COMPOSE_SCOPE, GMAIL_READONLY_SCOPE]): GmailTokenProvider => ({
  getAccessToken: vi.fn(async () => ({
    accessToken: "fixture-token",
    expiresAt: "2099-01-01T00:00:00Z",
    grantedScopes: scopes,
    accountEmail: "operator@example.invalid",
  })),
  setAccountEmail: vi.fn(async () => {}),
});
const response = (status: number, body: unknown, headers: Record<string, string> = {}) => ({
  status,
  headers,
  body: typeof body === "string" ? body : JSON.stringify(body),
});

afterEach(() => vi.unstubAllEnvs());

describe("Gmail lifecycle adapter", () => {
  it("reads profile, paginated history, full messages, and full-sync message IDs through GET only", async () => {
    const request = vi.fn(async (input: Parameters<GmailHttpTransport["request"]>[0]) => {
      if (input.path.endsWith("/profile")) return response(200, { emailAddress: "operator@example.invalid", historyId: "300" });
      if (input.path.includes("/history?")) return response(200, { historyId: "301", nextPageToken: "next", history: [{ messagesAdded: [{ message: { id: "message-one" } }, { message: { id: "message-one" } }] }] });
      if (input.path.includes("/messages/message-one?")) return response(200, { id: "message-one", threadId: "thread-one", labelIds: ["INBOX"], historyId: "301", internalDate: "1000", payload: { mimeType: "text/plain", headers: [{ name: "From", value: "person@example.invalid" }] } });
      return response(200, { messages: [{ id: "message-one" }], nextPageToken: "more" });
    });
    const adapter = new GmailLifecycleAdapter(config, { request }, tokens());
    await expect(adapter.getProfile()).resolves.toEqual({ emailAddress: "operator@example.invalid", historyId: "300" });
    await expect(adapter.listHistory({ startHistoryId: "299", pageToken: "page" })).resolves.toEqual({ messageIds: ["message-one"], historyId: "301", nextPageToken: "next" });
    await expect(adapter.getMessage("message-one")).resolves.toMatchObject({ id: "message-one", threadId: "thread-one" });
    await expect(adapter.listMessages({ afterEpochSeconds: 123, pageToken: "page" })).resolves.toEqual({ messageIds: ["message-one"], nextPageToken: "more" });
    for (const call of request.mock.calls) expect(call[0].method).toBe("GET");
    expect(request.mock.calls.map(([input]) => input.path)).toEqual(expect.arrayContaining([
      "/gmail/v1/users/me/profile",
      expect.stringContaining("startHistoryId=299"),
      "/gmail/v1/users/me/messages/message-one?format=full",
      expect.stringContaining("q=after%3A123"),
    ]));
  });

  it("maps an expired cursor, rate retry, permission loss, and missing read-only scope", async () => {
    const expired = new GmailLifecycleAdapter(config, { request: vi.fn(async () => response(404, {})) }, tokens());
    await expect(expired.listHistory({ startHistoryId: "old" })).rejects.toBeInstanceOf(GmailHistoryExpiredError);

    const limited = new GmailLifecycleAdapter(config, { request: vi.fn(async () => response(429, {}, { "retry-after": "45" })) }, tokens());
    await expect(limited.getProfile()).rejects.toMatchObject({ category: "gmail-rate-limited", retryAfterSeconds: 45 });

    const denied = new GmailLifecycleAdapter(config, { request: vi.fn(async () => response(403, {})) }, tokens());
    await expect(denied.getProfile()).rejects.toMatchObject({ category: "gmail-authorization-failed" });

    const noScopeRequest = vi.fn();
    const noScope = new GmailLifecycleAdapter(config, { request: noScopeRequest }, tokens([GMAIL_COMPOSE_SCOPE]));
    await expect(noScope.getProfile()).rejects.toMatchObject({ category: "gmail-lifecycle-scope-required" });
    expect(noScopeRequest).not.toHaveBeenCalled();
  });

  it("turns revoked or missing OAuth credentials into actionable authorization categories", async () => {
    const request = vi.fn();
    const disconnected = tokens();
    vi.mocked(disconnected.getAccessToken).mockRejectedValue(new Error("gmail-oauth-disconnected"));
    await expect(new GmailLifecycleAdapter(config, { request }, disconnected).getProfile()).rejects.toMatchObject({ category: "gmail-oauth-disconnected" });
    const revoked = tokens();
    vi.mocked(revoked.getAccessToken).mockRejectedValue(new Error("invalid_grant"));
    await expect(new GmailLifecycleAdapter(config, { request }, revoked).getProfile()).rejects.toMatchObject({ category: "gmail-authorization-failed" });
    expect(request).not.toHaveBeenCalled();
  });
});
