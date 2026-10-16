import { createHash, randomUUID } from "node:crypto";
import {
  GmailHistoryExpiredError,
  GmailLifecycleProviderError,
  type GmailLifecycleEvent,
  type GmailLifecycleMessage,
  type GmailLifecycleProvider,
  type GmailLifecycleRepository,
  type GmailRelationshipLink,
  type TrackedGmailRelationship,
} from "./types";
import {
  classifyInboundMessage,
  occurredAt,
  outboundIdentity,
  parseDeliveryStatus,
  safeDsnEvidence,
} from "./message-evidence";

export interface GmailLifecycleSyncResult {
  status: "completed" | "partial" | "busy";
  mode: "full" | "incremental" | "cursor-recovery";
  messagesExamined: number;
  eventsCreated: number;
  historyId: string | null;
}

const eventId = (
  operationId: string,
  messageId: string,
  eventType: GmailLifecycleEvent["eventType"],
) =>
  `gmail-lifecycle:${createHash("sha256")
    .update(`${operationId}:${messageId}:${eventType}`)
    .digest("hex")}`;

const normalized = (value: string) => value.trim().toLowerCase();

function retryAfter(error: GmailLifecycleProviderError, now: Date) {
  return error.retryAfterSeconds
    ? new Date(now.getTime() + error.retryAfterSeconds * 1000)
    : undefined;
}

function event(input: {
  relationship: TrackedGmailRelationship;
  message: GmailLifecycleMessage;
  eventType: GmailLifecycleEvent["eventType"];
  observedAt: Date;
  evidence: Record<string, unknown>;
}): GmailLifecycleEvent {
  return {
    id: eventId(
      input.relationship.operation.operationId,
      input.message.id,
      input.eventType,
    ),
    operationId: input.relationship.operation.operationId,
    providerMessageId: input.message.id,
    providerThreadId: input.message.threadId,
    eventType: input.eventType,
    occurredAt: occurredAt(input.message, input.observedAt).toISOString(),
    observedAt: input.observedAt.toISOString(),
    evidence: input.evidence,
  };
}

function linked(
  relationship: TrackedGmailRelationship,
  message: GmailLifecycleMessage,
  rfcMessageId: string | null,
  at: Date,
): GmailRelationshipLink {
  return {
    operationId: relationship.operation.operationId,
    gmailMessageId: message.id,
    gmailThreadId: message.threadId,
    rfcMessageId,
    lifecycleState: relationship.link?.lifecycleState ?? "sent",
    lastEventAt: relationship.link?.lastEventAt ?? at.toISOString(),
  };
}

function exactOutbound(
  relationship: TrackedGmailRelationship,
  message: GmailLifecycleMessage,
) {
  const operation = relationship.operation;
  const matchesProviderId = [
    operation.gmailSentMessageId,
    operation.gmailMessageId,
  ].includes(message.id);
  if (!matchesProviderId || !message.labelIds.includes("SENT")) return null;
  const identity = outboundIdentity(message);
  if (
    !identity.recipients.includes(normalized(relationship.recipientEmail)) ||
    identity.subject !== relationship.subject.trim()
  ) {
    return null;
  }
  return identity;
}

async function collectPages(input: {
  mode: "full" | "incremental" | "cursor-recovery";
  provider: GmailLifecycleProvider;
  historyId: string | null;
  tracked: readonly TrackedGmailRelationship[];
  maximumPages: number;
}) {
  const ids: string[] = [];
  let pageToken: string | undefined;
  let pagesRead = 0;
  let nextHistoryId = input.historyId;
  const earliest = input.tracked
    .map((item) => item.operation.sentAt ?? item.operation.completedAt)
    .filter((value): value is string => Boolean(value))
    .map((value) => new Date(value).getTime())
    .filter(Number.isFinite)
    .sort((a, b) => a - b)[0];

  do {
    if (pagesRead >= input.maximumPages) {
      throw new GmailLifecycleProviderError("gmail-sync-page-limit");
    }
    const page =
      input.mode === "incremental"
        ? await input.provider.listHistory({
            startHistoryId: input.historyId!,
            ...(pageToken ? { pageToken } : {}),
          })
        : await input.provider.listMessages({
            afterEpochSeconds: Math.max(
              0,
              Math.floor(((earliest ?? Date.now()) - 24 * 60 * 60_000) / 1000),
            ),
            ...(pageToken ? { pageToken } : {}),
          });
    ids.push(...page.messageIds);
    pagesRead += 1;
    pageToken = page.nextPageToken;
    if ("historyId" in page && typeof page.historyId === "string") {
      nextHistoryId = page.historyId;
    }
  } while (pageToken);

  return { ids, pagesRead, nextHistoryId };
}

export async function syncGmailLifecycle(input: {
  repository: GmailLifecycleRepository;
  provider: GmailLifecycleProvider;
  now?: () => Date;
  runId?: string;
  maximumPages?: number;
  maximumMessages?: number;
}): Promise<GmailLifecycleSyncResult> {
  const now = input.now ?? (() => new Date());
  const startedAt = now();
  const runId = input.runId ?? `gmail-sync:${randomUUID()}`;
  const state = input.repository.getSyncState();
  let mode: GmailLifecycleSyncResult["mode"] = state.historyId
    ? "incremental"
    : "full";
  if (
    !input.repository.acquireSyncLease({
      runId,
      at: startedAt,
      expiresAt: new Date(startedAt.getTime() + 2 * 60_000),
    })
  ) {
    return {
      status: "busy",
      mode,
      messagesExamined: 0,
      eventsCreated: 0,
      historyId: state.historyId,
    };
  }
  input.repository.beginSyncRun({
    runId,
    mode,
    previousHistoryId: state.historyId,
    at: startedAt,
  });

  let pagesRead = 0;
  let messagesExamined = 0;
  let eventsCreated = 0;
  try {
    const profile = await input.provider.getProfile();
    const tracked = input.repository.listTrackedRelationships();
    if (!tracked.length) {
      input.repository.completeSyncRun({
        runId,
        nextHistoryId: profile.historyId,
        pagesRead,
        messagesExamined,
        eventsCreated,
        at: now(),
      });
      return {
        status: "completed",
        mode,
        messagesExamined,
        eventsCreated,
        historyId: profile.historyId,
      };
    }

    const exactIds = tracked.flatMap((item) =>
      [item.operation.gmailSentMessageId, item.operation.gmailMessageId].filter(
        (value): value is string => Boolean(value),
      ),
    );
    let collected;
    try {
      collected = await collectPages({
        mode,
        provider: input.provider,
        historyId: state.historyId,
        tracked,
        maximumPages: input.maximumPages ?? 20,
      });
    } catch (error) {
      if (!(error instanceof GmailHistoryExpiredError)) throw error;
      mode = "cursor-recovery";
      input.repository.changeSyncRunMode(runId, mode);
      collected = await collectPages({
        mode,
        provider: input.provider,
        historyId: null,
        tracked,
        maximumPages: input.maximumPages ?? 20,
      });
    }
    pagesRead = collected.pagesRead;
    const ids = [...new Set([...exactIds, ...collected.ids])];
    if (ids.length > (input.maximumMessages ?? 1_000)) {
      throw new GmailLifecycleProviderError("gmail-sync-message-limit");
    }

    const messages: GmailLifecycleMessage[] = [];
    for (const id of ids) {
      const message = await input.provider.getMessage(id);
      if (message) messages.push(message);
    }
    messagesExamined = messages.length;
    messages.sort((a, b) => Number(a.internalDate) - Number(b.internalDate));

    for (const relationship of tracked) {
      for (const message of messages) {
        const identity = exactOutbound(relationship, message);
        if (!identity) continue;
        const observedAt = now();
        input.repository.linkSentMessage({
          operationId: relationship.operation.operationId,
          messageId: message.id,
          threadId: message.threadId,
          rfcMessageId: identity.rfcMessageId,
          at: observedAt,
        });
        relationship.link = linked(
          relationship,
          message,
          identity.rfcMessageId,
          observedAt,
        );
        if (
          input.repository.recordLifecycleEvent(
            event({
              relationship,
              message,
              eventType: "sent-observed",
              observedAt,
              evidence: {
                providerIdentityMatched: true,
                recipientMatched: true,
                subjectMatched: true,
                label: "SENT",
              },
            }),
          ) === "created"
        ) {
          eventsCreated += 1;
        }
        break;
      }
    }

    for (const message of messages) {
      const dsn = parseDeliveryStatus(message);
      if (dsn) {
        const bounceMatches = dsn.permanent && dsn.originalMessageId
          ? tracked.filter(
              (item) =>
                item.link?.rfcMessageId === dsn.originalMessageId &&
                dsn.recipients.includes(normalized(item.recipientEmail)),
            )
          : [];
        if (bounceMatches.length === 1) {
          const observedAt = now();
          if (input.repository.recordLifecycleEvent(event({relationship:bounceMatches[0]!,message,eventType:"bounce-observed",observedAt,evidence:safeDsnEvidence(dsn)})) === "created") eventsCreated += 1;
        } else {
          const threadMatches = tracked.filter((item) => item.link?.gmailThreadId === message.threadId);
          for (const relationship of threadMatches) {
            const observedAt = now();
            if (input.repository.recordLifecycleEvent(event({relationship,message,eventType:"uncertain-observed",observedAt,evidence:{...safeDsnEvidence(dsn),qualifiedPermanentBounce:false}})) === "created") eventsCreated += 1;
          }
        }
        continue;
      }

      const linkedRelationships = tracked.filter(
        (item) => item.link?.gmailThreadId === message.threadId,
      );
      for (const relationship of linkedRelationships) {
        const classification = classifyInboundMessage({
          message,
          link: relationship.link!,
          recipientEmail: relationship.recipientEmail,
          accountEmail: profile.emailAddress,
        });
        if (classification.kind === "ignored") continue;
        const observedAt = now();
        if (
          input.repository.recordLifecycleEvent(
            event({
              relationship,
              message,
              eventType:
                classification.kind === "reply"
                  ? "reply-observed"
                  : "uncertain-observed",
              observedAt,
              evidence: classification.evidence,
            }),
          ) === "created"
        ) {
          eventsCreated += 1;
        }
      }
    }

    const nextHistoryId = collected.nextHistoryId ?? profile.historyId;
    input.repository.completeSyncRun({
      runId,
      nextHistoryId,
      pagesRead,
      messagesExamined,
      eventsCreated,
      at: now(),
    });
    return {
      status: "completed",
      mode,
      messagesExamined,
      eventsCreated,
      historyId: nextHistoryId,
    };
  } catch (error) {
    const classified =
      error instanceof GmailLifecycleProviderError
        ? error
        : new GmailLifecycleProviderError("gmail-sync-failed");
    const at = now();
    const deferredUntil = retryAfter(classified, at);
    if (eventsCreated > 0 || messagesExamined > 0) {
      input.repository.partialSyncRun({
        runId,
        category: classified.category,
        ...(deferredUntil ? { retryAfter: deferredUntil } : {}),
        pagesRead,
        messagesExamined,
        eventsCreated,
        at,
      });
      return {
        status: "partial",
        mode,
        messagesExamined,
        eventsCreated,
        historyId: state.historyId,
      };
    }
    input.repository.failSyncRun({
      runId,
      category: classified.category,
      ...(deferredUntil ? { retryAfter: deferredUntil } : {}),
      at,
    });
    throw classified;
  }
}
