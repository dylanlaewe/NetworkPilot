import {
  GMAIL_READONLY_SCOPE,
  GmailHistoryExpiredError,
  GmailLifecycleProviderError,
  type GmailLifecycleMessage,
  type GmailLifecycleProvider,
  type GmailMessagePart,
} from "@/application/gmail-lifecycle";
import { assertLiveProvidersAllowed } from "@/demo/mode";
import { assertGmailEnabled, type GmailConfig } from "./config";
import type {
  GmailHttpResponse,
  GmailHttpTransport,
  GmailTokenProvider,
} from "./types";

const record = (value: unknown): Record<string, unknown> => {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new GmailLifecycleProviderError("gmail-response-malformed");
  }
  return value as Record<string, unknown>;
};

const strings = (value: unknown) =>
  Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string")
    : [];

function part(value: unknown): GmailMessagePart {
  const source = record(value);
  const headers = Array.isArray(source.headers)
    ? source.headers.flatMap((value) => {
        const header = record(value);
        return typeof header.name === "string" && typeof header.value === "string"
          ? [{ name: header.name, value: header.value }]
          : [];
      })
    : [];
  const body = source.body ? record(source.body) : {};
  return {
    ...(typeof source.mimeType === "string"
      ? { mimeType: source.mimeType }
      : {}),
    headers,
    body: {
      ...(typeof body.data === "string" ? { data: body.data } : {}),
      ...(typeof body.attachmentId === "string"
        ? { attachmentId: body.attachmentId }
        : {}),
    },
    ...(Array.isArray(source.parts)
      ? { parts: source.parts.map(part) }
      : {}),
  };
}

function message(value: unknown): GmailLifecycleMessage {
  const source = record(value);
  if (
    typeof source.id !== "string" ||
    typeof source.threadId !== "string" ||
    typeof source.internalDate !== "string" ||
    !source.payload
  ) {
    throw new GmailLifecycleProviderError("gmail-response-malformed");
  }
  return {
    id: source.id,
    threadId: source.threadId,
    labelIds: strings(source.labelIds),
    historyId: typeof source.historyId === "string" ? source.historyId : null,
    internalDate: source.internalDate,
    payload: part(source.payload),
  };
}

const retryAfter = (response: GmailHttpResponse) => {
  const parsed = Number(response.headers["retry-after"]);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
};

function providerError(response: GmailHttpResponse) {
  const category =
    response.status === 401
      ? "gmail-authentication-failed"
      : response.status === 403
        ? "gmail-authorization-failed"
        : response.status === 429
          ? "gmail-rate-limited"
          : response.status >= 500
            ? "gmail-provider-transient"
            : response.status === 404
              ? "gmail-message-not-found"
              : "gmail-request-invalid";
  return new GmailLifecycleProviderError(
    category,
    response.status,
    retryAfter(response),
  );
}

export class GmailLifecycleAdapter implements GmailLifecycleProvider {
  constructor(
    private readonly config: GmailConfig,
    private readonly transport: GmailHttpTransport,
    private readonly tokens: GmailTokenProvider,
  ) {
    assertLiveProvidersAllowed("Gmail");
  }

  private async authorization() {
    assertLiveProvidersAllowed("Gmail");
    assertGmailEnabled(this.config);
    if (!this.config.lifecycleSyncEnabled) {
      throw new GmailLifecycleProviderError("gmail-lifecycle-sync-disabled");
    }
    let token;
    try {
      token = await this.tokens.getAccessToken();
    } catch (error) {
      const message = error instanceof Error ? error.message : "";
      if (message.includes("disconnected")) {
        throw new GmailLifecycleProviderError("gmail-oauth-disconnected");
      }
      if (message.includes("scope-invalid") || message.includes("invalid_grant")) {
        throw new GmailLifecycleProviderError("gmail-authorization-failed");
      }
      throw new GmailLifecycleProviderError("gmail-authentication-failed");
    }
    if (!token.grantedScopes.includes(GMAIL_READONLY_SCOPE)) {
      throw new GmailLifecycleProviderError("gmail-lifecycle-scope-required");
    }
    if (!token.accountEmail) {
      throw new GmailLifecycleProviderError("gmail-account-ambiguous");
    }
    return token;
  }

  private async get(path: string): Promise<GmailHttpResponse> {
    const token = await this.authorization();
    try {
      return await this.transport.request({
        method: "GET",
        path,
        accessToken: token.accessToken,
        timeoutMs: this.config.timeoutMs,
        maxResponseBytes: this.config.lifecycleMaxResponseBytes ?? 2_097_152,
      });
    } catch (error) {
      if (error instanceof Error && error.message === "gmail-request-timeout") {
        throw new GmailLifecycleProviderError("gmail-timeout");
      }
      throw new GmailLifecycleProviderError("gmail-transport-failure");
    }
  }

  async getProfile() {
    const response = await this.get("/gmail/v1/users/me/profile");
    if (response.status < 200 || response.status >= 300) throw providerError(response);
    const payload = record(JSON.parse(response.body));
    if (
      typeof payload.emailAddress !== "string" ||
      typeof payload.historyId !== "string"
    ) {
      throw new GmailLifecycleProviderError("gmail-response-malformed");
    }
    return { emailAddress: payload.emailAddress, historyId: payload.historyId };
  }

  async getMessage(messageId: string): Promise<GmailLifecycleMessage | null> {
    const path = `/gmail/v1/users/me/messages/${encodeURIComponent(messageId)}?format=full`;
    const response = await this.get(path);
    if (response.status === 404) return null;
    if (response.status < 200 || response.status >= 300) throw providerError(response);
    return message(JSON.parse(response.body));
  }

  async listHistory(input: {
    startHistoryId: string;
    pageToken?: string;
  }) {
    const query = new URLSearchParams({
      startHistoryId: input.startHistoryId,
      historyTypes: "messageAdded",
      maxResults: "100",
      ...(input.pageToken ? { pageToken: input.pageToken } : {}),
    });
    const response = await this.get(`/gmail/v1/users/me/history?${query}`);
    if (response.status === 404) throw new GmailHistoryExpiredError();
    if (response.status < 200 || response.status >= 300) throw providerError(response);
    const payload = record(JSON.parse(response.body));
    if (typeof payload.historyId !== "string") {
      throw new GmailLifecycleProviderError("gmail-response-malformed");
    }
    const messageIds = Array.isArray(payload.history)
      ? payload.history.flatMap((value) => {
          const item = record(value);
          return Array.isArray(item.messagesAdded)
            ? item.messagesAdded.flatMap((added) => {
                const message = record(record(added).message);
                return typeof message.id === "string" ? [message.id] : [];
              })
            : [];
        })
      : [];
    return {
      messageIds: [...new Set(messageIds)],
      historyId: payload.historyId,
      ...(typeof payload.nextPageToken === "string"
        ? { nextPageToken: payload.nextPageToken }
        : {}),
    };
  }

  async listMessages(input: {
    afterEpochSeconds: number;
    pageToken?: string;
  }) {
    const query = new URLSearchParams({
      q: `after:${input.afterEpochSeconds}`,
      maxResults: "100",
      includeSpamTrash: "true",
      ...(input.pageToken ? { pageToken: input.pageToken } : {}),
    });
    const response = await this.get(`/gmail/v1/users/me/messages?${query}`);
    if (response.status < 200 || response.status >= 300) throw providerError(response);
    const payload = record(JSON.parse(response.body));
    const messageIds = Array.isArray(payload.messages)
      ? payload.messages.flatMap((value) => {
          const item = record(value);
          return typeof item.id === "string" ? [item.id] : [];
        })
      : [];
    return {
      messageIds: [...new Set(messageIds)],
      ...(typeof payload.nextPageToken === "string"
        ? { nextPageToken: payload.nextPageToken }
        : {}),
    };
  }
}
