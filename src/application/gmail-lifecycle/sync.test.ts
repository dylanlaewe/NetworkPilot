import { describe, expect, it, vi } from "vitest";
import type { GmailDraftOperation } from "@/application/email-drafts";
import {
  GmailHistoryExpiredError,
  GmailLifecycleProviderError,
  type GmailLifecycleEvent,
  type GmailLifecycleMessage,
  type GmailLifecycleProvider,
  type GmailLifecycleRepository,
  type GmailLifecycleSyncState,
  type TrackedGmailRelationship,
} from "./types";
import { syncGmailLifecycle } from "./sync";

const at = new Date("2026-10-16T12:00:00.000Z");
const operation: GmailDraftOperation = {
  operationId: "operation-one",
  snapshot: {
    snapshotId: "snapshot-one",
    recipientProfessionalEmail: "person@example.invalid",
    recipientDisplayName: "Fictional Person",
    subject: "Fictional subject",
    body: "Fictional body",
    planningSnapshotId: "plan-one",
    templateCatalogVersion: "fixture",
    evidenceIds: [],
    approvedAt: "2026-10-16T10:00:00.000Z",
  },
  provider: "gmail",
  state: "gmail-draft-created",
  gmailDraftId: "draft-one",
  gmailMessageId: "sent-one",
  attemptStartedAt: "2026-10-16T10:01:00.000Z",
  completedAt: "2026-10-16T10:02:00.000Z",
  errorCategory: null,
  adapterVersion: "fixture",
  sendState: "sent",
  sentAt: "2026-10-16T10:03:00.000Z",
  gmailSentMessageId: "sent-one",
};
const headers = (values: Record<string, string>) =>
  Object.entries(values).map(([name, value]) => ({ name, value }));
const gmailMessage = (
  id: string,
  threadId: string,
  values: Record<string, string>,
  labels: string[] = ["INBOX"],
): GmailLifecycleMessage => ({
  id,
  threadId,
  labelIds: labels,
  historyId: "201",
  internalDate: String(at.getTime()),
  payload: { mimeType: "text/plain", headers: headers(values) },
});
const sent = gmailMessage(
  "sent-one",
  "thread-one",
  {
    To: "Fictional Person <person@example.invalid>",
    Subject: "Fictional subject",
    "Message-ID": "<networkpilot-one@example.invalid>",
  },
  ["SENT"],
);
const reply = gmailMessage("reply-one", "thread-one", {
  From: "Fictional Person <person@example.invalid>",
  "In-Reply-To": "<networkpilot-one@example.invalid>",
});

function relationship(): TrackedGmailRelationship {
  return {
    operation: structuredClone(operation),
    recipientEmail: "person@example.invalid",
    subject: "Fictional subject",
    manualOutcome: "awaiting-response",
    link: null,
  };
}

function memoryRepository(initialHistoryId: string | null = null) {
  const events = new Map<string, GmailLifecycleEvent>();
  const tracked = [relationship()];
  let state: GmailLifecycleSyncState = {
    historyId: initialHistoryId,
    status: initialHistoryId ? "healthy" : "never-synced",
    lastAttemptAt: null,
    lastSuccessAt: null,
    lastErrorCategory: null,
    retryAfter: null,
  };
  const repository: GmailLifecycleRepository = {
    getSyncState: vi.fn(() => ({ ...state })),
    acquireSyncLease: vi.fn(() => true),
    listTrackedRelationships: vi.fn(() => tracked),
    beginSyncRun: vi.fn(),
    changeSyncRunMode: vi.fn(),
    linkSentMessage: vi.fn((input) => {
      tracked[0]!.link = {
        operationId: operation.operationId,
        gmailMessageId: input.messageId,
        gmailThreadId: input.threadId,
        rfcMessageId: input.rfcMessageId,
        lifecycleState: "sent",
        lastEventAt: input.at.toISOString(),
      };
    }),
    recordLifecycleEvent: vi.fn((event) => {
      if (events.has(event.id)) return "existing";
      events.set(event.id, event);
      return "created";
    }),
    completeSyncRun: vi.fn((input) => {
      state = { ...state, historyId: input.nextHistoryId, status: "healthy", lastSuccessAt: input.at.toISOString() };
    }),
    partialSyncRun: vi.fn(),
    failSyncRun: vi.fn(),
  };
  return { repository, events, tracked, state: () => state };
}

function provider(messages: Record<string, GmailLifecycleMessage> = {}): GmailLifecycleProvider {
  return {
    getProfile: vi.fn(async () => ({ emailAddress: "operator@example.invalid", historyId: "200" })),
    getMessage: vi.fn(async (id) => messages[id] ?? null),
    listHistory: vi.fn(async () => ({ messageIds: Object.keys(messages), historyId: "201" })),
    listMessages: vi.fn(async () => ({ messageIds: Object.keys(messages) })),
  };
}

describe("Gmail lifecycle synchronization", () => {
  it("links the exact outbound message, records a participant reply, and is idempotent across repeated notifications", async () => {
    const memory = memoryRepository();
    const gmail = provider({ "sent-one": sent, "reply-one": reply });
    const first = await syncGmailLifecycle({ repository: memory.repository, provider: gmail, now: () => at, runId: "run-one" });
    expect(first).toMatchObject({ status: "completed", mode: "full", eventsCreated: 2, historyId: "200" });
    expect([...memory.events.values()].map((item) => item.eventType).sort()).toEqual(["reply-observed", "sent-observed"]);
    expect(memory.tracked[0]?.link).toMatchObject({ gmailMessageId: "sent-one", gmailThreadId: "thread-one", rfcMessageId: "<networkpilot-one@example.invalid>" });

    const second = await syncGmailLifecycle({ repository: memory.repository, provider: gmail, now: () => at, runId: "run-two" });
    expect(second).toMatchObject({ status: "completed", mode: "incremental", eventsCreated: 0, historyId: "201" });
    expect(memory.events.size).toBe(2);
  });

  it("recovers an expired history cursor with a bounded paginated full sync", async () => {
    const memory = memoryRepository("stale-history");
    const gmail = provider({ "sent-one": sent });
    vi.mocked(gmail.listHistory).mockRejectedValue(new GmailHistoryExpiredError());
    vi.mocked(gmail.listMessages)
      .mockResolvedValueOnce({ messageIds: ["sent-one"], nextPageToken: "page-two" })
      .mockResolvedValueOnce({ messageIds: [] });
    const result = await syncGmailLifecycle({ repository: memory.repository, provider: gmail, now: () => at, runId: "cursor-run", maximumPages: 2 });
    expect(result).toMatchObject({ status: "completed", mode: "cursor-recovery", historyId: "200" });
    expect(gmail.listMessages).toHaveBeenNthCalledWith(2, expect.objectContaining({ pageToken: "page-two" }));
    expect(memory.repository.changeSyncRunMode).toHaveBeenCalledWith("cursor-run", "cursor-recovery");
  });

  it("persists retry timing for rate limits without advancing the cursor", async () => {
    const memory = memoryRepository("history-100");
    const gmail = provider();
    vi.mocked(gmail.getProfile).mockRejectedValue(new GmailLifecycleProviderError("gmail-rate-limited", 429, 90));
    await expect(syncGmailLifecycle({ repository: memory.repository, provider: gmail, now: () => at, runId: "rate-run" })).rejects.toThrow("gmail-rate-limited");
    expect(memory.repository.failSyncRun).toHaveBeenCalledWith(expect.objectContaining({
      runId: "rate-run",
      category: "gmail-rate-limited",
      retryAfter: new Date("2026-10-16T12:01:30.000Z"),
    }));
    expect(memory.state().historyId).toBe("history-100");
  });

  it("marks a run partial when an event is durably stored before a later projection failure", async () => {
    const memory = memoryRepository();
    const gmail = provider({ "sent-one": sent, "reply-one": reply });
    vi.mocked(memory.repository.recordLifecycleEvent)
      .mockImplementationOnce((event) => {
        memory.events.set(event.id, event);
        return "created";
      })
      .mockImplementationOnce(() => {
        throw new Error("injected-projection-failure");
      });
    const result = await syncGmailLifecycle({ repository: memory.repository, provider: gmail, now: () => at, runId: "partial-run" });
    expect(result).toMatchObject({ status: "partial", eventsCreated: 1, historyId: null });
    expect(memory.repository.partialSyncRun).toHaveBeenCalledWith(expect.objectContaining({ category: "gmail-sync-failed", eventsCreated: 1 }));
    expect(memory.repository.completeSyncRun).not.toHaveBeenCalled();
  });

  it("does not start a competing run while another unexpired lease owns synchronization", async () => {
    const memory = memoryRepository("history-100");
    vi.mocked(memory.repository.acquireSyncLease).mockReturnValue(false);
    const gmail = provider();
    await expect(syncGmailLifecycle({ repository: memory.repository, provider: gmail, now: () => at, runId: "busy-run" })).resolves.toMatchObject({ status: "busy", historyId: "history-100" });
    expect(gmail.getProfile).not.toHaveBeenCalled();
  });
});
