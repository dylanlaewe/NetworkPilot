import type { GmailDraftOperation } from "@/application/email-drafts";

export const GMAIL_READONLY_SCOPE =
  "https://www.googleapis.com/auth/gmail.readonly" as const;

export interface GmailMessageHeader {
  name: string;
  value: string;
}

export interface GmailMessagePart {
  mimeType?: string;
  headers?: readonly GmailMessageHeader[];
  body?: { data?: string; attachmentId?: string };
  parts?: readonly GmailMessagePart[];
}

export interface GmailLifecycleMessage {
  id: string;
  threadId: string;
  labelIds: readonly string[];
  historyId: string | null;
  internalDate: string;
  payload: GmailMessagePart;
}

export interface GmailLifecycleProvider {
  getProfile(): Promise<{ emailAddress: string; historyId: string }>;
  getMessage(messageId: string): Promise<GmailLifecycleMessage | null>;
  listHistory(input: {
    startHistoryId: string;
    pageToken?: string;
  }): Promise<{
    messageIds: readonly string[];
    historyId: string;
    nextPageToken?: string;
  }>;
  listMessages(input: {
    afterEpochSeconds: number;
    pageToken?: string;
  }): Promise<{
    messageIds: readonly string[];
    nextPageToken?: string;
  }>;
}

export interface GmailRelationshipLink {
  operationId: string;
  gmailMessageId: string;
  gmailThreadId: string;
  rfcMessageId: string | null;
  lifecycleState: "sent" | "replied" | "bounced" | "uncertain";
  lastEventAt: string;
}

export interface TrackedGmailRelationship {
  operation: GmailDraftOperation;
  recipientEmail: string;
  subject: string;
  manualOutcome:
    | "awaiting-response"
    | "replied"
    | "meeting-scheduled"
    | "declined"
    | "opt-out"
    | "no-response"
    | "hard-bounce"
    | null;
  link: GmailRelationshipLink | null;
}

export type GmailLifecycleEventType =
  | "sent-observed"
  | "reply-observed"
  | "bounce-observed"
  | "uncertain-observed";

export interface GmailLifecycleEvent {
  id: string;
  operationId: string;
  providerMessageId: string;
  providerThreadId: string;
  eventType: GmailLifecycleEventType;
  occurredAt: string;
  observedAt: string;
  evidence: Record<string, unknown>;
}

export interface GmailLifecycleSyncState {
  historyId: string | null;
  status: "never-synced" | "healthy" | "needs-attention";
  lastAttemptAt: string | null;
  lastSuccessAt: string | null;
  lastErrorCategory: string | null;
  retryAfter: string | null;
}

export interface GmailLifecycleRepository {
  getSyncState(): GmailLifecycleSyncState;
  acquireSyncLease(input: {
    runId: string;
    at: Date;
    expiresAt: Date;
  }): boolean;
  listTrackedRelationships(): TrackedGmailRelationship[];
  beginSyncRun(input: {
    runId: string;
    mode: "full" | "incremental" | "cursor-recovery";
    previousHistoryId: string | null;
    at: Date;
  }): void;
  changeSyncRunMode(
    runId: string,
    mode: "full" | "incremental" | "cursor-recovery",
  ): void;
  linkSentMessage(input: {
    operationId: string;
    messageId: string;
    threadId: string;
    rfcMessageId: string | null;
    at: Date;
  }): void;
  recordLifecycleEvent(event: GmailLifecycleEvent): "created" | "existing";
  completeSyncRun(input: {
    runId: string;
    nextHistoryId: string;
    pagesRead: number;
    messagesExamined: number;
    eventsCreated: number;
    at: Date;
  }): void;
  partialSyncRun(input: {
    runId: string;
    category: string;
    retryAfter?: Date;
    pagesRead: number;
    messagesExamined: number;
    eventsCreated: number;
    at: Date;
  }): void;
  failSyncRun(input: {
    runId: string;
    category: string;
    retryAfter?: Date;
    at: Date;
  }): void;
}

export class GmailLifecycleProviderError extends Error {
  constructor(
    readonly category: string,
    readonly status: number | null = null,
    readonly retryAfterSeconds: number | null = null,
  ) {
    super(category);
  }
}

export class GmailHistoryExpiredError extends GmailLifecycleProviderError {
  constructor() {
    super("gmail-history-cursor-expired", 404);
  }
}
