import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { approveForGmailDraft } from "@/application/email-drafts";
import type { GmailLifecycleEvent } from "@/application/gmail-lifecycle";
import { migrateTestDatabase } from "./test-migrations";
import { seedFictionalData } from "./seed";
import { SqliteSimulationRepository } from "./database";
import { SqliteGmailLifecycleRepository } from "./gmail-lifecycle";

const directories: string[] = [];
const observedAt = "2026-10-16T12:05:00.000Z";

function setup(snapshotId = "lifecycle-snapshot") {
  const directory = mkdtempSync(join(tmpdir(), "networkpilot-gmail-lifecycle-"));
  directories.push(directory);
  const path = join(directory, "operational.sqlite");
  const database = new SqliteSimulationRepository(path);
  migrateTestDatabase(database);
  seedFictionalData(database);
  const prospect = database.listProspects()[0]!;
  const company = database.listTargetCompanies()[0]!;
  const operation = approveForGmailDraft(database, {
    snapshotId,
    recipientProfessionalEmail: prospect.email,
    recipientDisplayName: prospect.firstName,
    subject: "Fictional lifecycle subject",
    body: "A fictional approved message.",
    planningSnapshotId: `daily-command-center:${prospect.id}`,
    templateCatalogVersion: "fixture",
    evidenceIds: [],
    approvedAt: "2026-10-16T12:00:00.000Z",
    candidateId: prospect.id,
    companyId: company.id,
    companyDisplayName: company.canonicalName,
    professionalTitle: "Fictional professional",
  }, "fixture");
  database.beginGmailDraftAttempt(operation.operationId, new Date("2026-10-16T12:01:00Z"));
  database.completeGmailDraftOperation(operation.operationId, "draft-one", "sent-one", new Date("2026-10-16T12:02:00Z"));
  const lifecycle = new SqliteGmailLifecycleRepository(database);
  lifecycle.linkSentMessage({
    operationId: operation.operationId,
    messageId: "sent-one",
    threadId: "thread-one",
    rfcMessageId: "<networkpilot-one@example.invalid>",
    at: new Date("2026-10-16T12:03:00Z"),
  });
  return { path, database, lifecycle, operation, prospect };
}

const event = (
  operationId: string,
  eventType: GmailLifecycleEvent["eventType"],
  messageId: string,
): GmailLifecycleEvent => ({
  id: `event:${operationId}:${eventType}:${messageId}`,
  operationId,
  providerMessageId: messageId,
  providerThreadId: "thread-one",
  eventType,
  occurredAt: observedAt,
  observedAt,
  evidence: { fixture: true },
});

afterEach(() => {
  while (directories.length) rmSync(directories.pop()!, { recursive: true, force: true });
});

describe("SQLite Gmail lifecycle history", () => {
  it("creates Sent history from exact provider evidence and applies a reply exactly once", () => {
    const { database, lifecycle, operation } = setup();
    const sentEvent = event(operation.operationId, "sent-observed", "sent-one");
    expect(lifecycle.recordLifecycleEvent(sentEvent)).toBe("created");
    expect(lifecycle.recordLifecycleEvent(sentEvent)).toBe("existing");
    expect(database.findManualOutreach(operation.snapshot.snapshotId)).toMatchObject({
      confirmationSource: "networkpilot-gmail-send",
      outcome: "awaiting-response",
      effectiveSentAt: observedAt,
    });
    expect(lifecycle.recordLifecycleEvent(event(operation.operationId, "reply-observed", "reply-one"))).toBe("created");
    expect(database.findManualOutreach(operation.snapshot.snapshotId)?.outcome).toBe("replied");
    expect(database.native.prepare("SELECT event_type FROM gmail_lifecycle_events ORDER BY occurred_at_utc,id").all()).toEqual([
      { event_type: "reply-observed" },
      { event_type: "sent-observed" },
    ]);
    database.close();
  });

  it("suppresses only after a durable permanent-bounce event", () => {
    const { database, lifecycle, operation, prospect } = setup("bounce-snapshot");
    lifecycle.recordLifecycleEvent(event(operation.operationId, "sent-observed", "sent-one"));
    lifecycle.recordLifecycleEvent(event(operation.operationId, "bounce-observed", "dsn-one"));
    expect(database.findManualOutreach(operation.snapshot.snapshotId)?.outcome).toBe("hard-bounce");
    expect(database.native.prepare("SELECT candidate_id,reason FROM candidate_suppression_entries WHERE candidate_id=?").get(prospect.id)).toEqual({
      candidate_id: prospect.id,
      reason: "Gmail DSN confirmed a permanent delivery failure",
    });
    database.close();
  });

  it("keeps lifecycle evidence append-only and preserves a settled manual outcome on conflicting later evidence", () => {
    const { database, lifecycle, operation } = setup("conflict-snapshot");
    lifecycle.recordLifecycleEvent(event(operation.operationId, "sent-observed", "sent-one"));
    lifecycle.recordLifecycleEvent(event(operation.operationId, "reply-observed", "reply-one"));
    lifecycle.recordLifecycleEvent(event(operation.operationId, "bounce-observed", "dsn-late"));
    expect(database.findManualOutreach(operation.snapshot.snapshotId)?.outcome).toBe("replied");
    expect(database.native.prepare("SELECT lifecycle_state FROM gmail_relationship_links WHERE operation_id=?").get(operation.operationId)).toEqual({ lifecycle_state: "uncertain" });
    expect(() => database.native.prepare("UPDATE gmail_lifecycle_events SET evidence_json='{}' WHERE id LIKE 'event:%'").run()).toThrow("gmail-lifecycle-events-append-only");
    expect(() => database.native.prepare("DELETE FROM gmail_lifecycle_events WHERE id LIKE 'event:%'").run()).toThrow("gmail-lifecycle-events-append-only");
    database.close();
  });

  it("persists its cursor across restarts and recovers an expired lease", () => {
    const { path, database, lifecycle } = setup("restart-snapshot");
    const at = new Date("2026-10-16T12:00:00Z");
    expect(lifecycle.acquireSyncLease({ runId: "run-one", at, expiresAt: new Date("2026-10-16T12:02:00Z") })).toBe(true);
    lifecycle.beginSyncRun({ runId: "run-one", mode: "full", previousHistoryId: null, at });
    lifecycle.completeSyncRun({ runId: "run-one", nextHistoryId: "history-500", pagesRead: 1, messagesExamined: 0, eventsCreated: 0, at: new Date("2026-10-16T12:01:00Z") });
    database.close();

    const reopened = new SqliteSimulationRepository(path);
    const resumed = new SqliteGmailLifecycleRepository(reopened);
    expect(resumed.getSyncState()).toMatchObject({ historyId: "history-500", status: "healthy" });
    expect(resumed.acquireSyncLease({ runId: "run-two", at: new Date("2026-10-16T12:03:00Z"), expiresAt: new Date("2026-10-16T12:05:00Z") })).toBe(true);
    reopened.close();
  });
});
