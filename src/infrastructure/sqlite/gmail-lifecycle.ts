import { createHash } from "node:crypto";
import type {
  GmailLifecycleEvent,
  GmailLifecycleRepository,
  GmailLifecycleSyncState,
  GmailRelationshipLink,
  TrackedGmailRelationship,
} from "@/application/gmail-lifecycle";
import type { ManualOutreachOutcome } from "@/application/manual-outreach";
import { SqliteSimulationRepository } from "./database";

type SyncStateRow = {
  history_id: string | null;
  status: GmailLifecycleSyncState["status"];
  last_attempt_at_utc: string | null;
  last_success_at_utc: string | null;
  last_error_category: string | null;
  retry_after_utc: string | null;
};

type LinkRow = {
  operation_id: string;
  gmail_message_id: string;
  gmail_thread_id: string;
  rfc_message_id: string | null;
  lifecycle_state: GmailRelationshipLink["lifecycleState"];
  last_event_at_utc: string;
};

const relationshipLink = (row: LinkRow): GmailRelationshipLink => ({
  operationId: row.operation_id,
  gmailMessageId: row.gmail_message_id,
  gmailThreadId: row.gmail_thread_id,
  rfcMessageId: row.rfc_message_id,
  lifecycleState: row.lifecycle_state,
  lastEventAt: row.last_event_at_utc,
});

const stateFromRow = (row: SyncStateRow): GmailLifecycleSyncState => ({
  historyId: row.history_id,
  status: row.status,
  lastAttemptAt: row.last_attempt_at_utc,
  lastSuccessAt: row.last_success_at_utc,
  lastErrorCategory: row.last_error_category,
  retryAfter: row.retry_after_utc,
});

export class SqliteGmailLifecycleRepository
  implements GmailLifecycleRepository
{
  constructor(readonly database: SqliteSimulationRepository) {}

  getSyncState(): GmailLifecycleSyncState {
    const row = this.database.native
      .prepare(
        "SELECT history_id,status,last_attempt_at_utc,last_success_at_utc,last_error_category,retry_after_utc FROM gmail_lifecycle_sync_state WHERE provider='gmail'",
      )
      .get() as SyncStateRow;
    return stateFromRow(row);
  }

  acquireSyncLease(input: {
    runId: string;
    at: Date;
    expiresAt: Date;
  }): boolean {
    const result = this.database.native
      .prepare(
        "UPDATE gmail_lifecycle_sync_state SET lease_id=?,lease_expires_at_utc=?,last_attempt_at_utc=?,updated_at_utc=? WHERE provider='gmail' AND (lease_id IS NULL OR lease_expires_at_utc<? OR lease_id=?)",
      )
      .run(
        input.runId,
        input.expiresAt.toISOString(),
        input.at.toISOString(),
        input.at.toISOString(),
        input.at.toISOString(),
        input.runId,
      );
    return result.changes === 1;
  }

  listTrackedRelationships(): TrackedGmailRelationship[] {
    const rows = this.database.native
      .prepare(
        `SELECT g.draft_snapshot_id,g.operation_id,m.outcome,l.operation_id link_operation_id,
          l.gmail_message_id,l.gmail_thread_id,l.rfc_message_id,l.lifecycle_state,l.last_event_at_utc
         FROM gmail_draft_operations g
         LEFT JOIN manual_outreach_records m ON m.draft_snapshot_id=g.draft_snapshot_id
         LEFT JOIN gmail_relationship_links l ON l.operation_id=g.operation_id
         WHERE g.state='gmail-draft-created'
           AND (g.send_state IN ('sent','sending','send-status-uncertain') OR m.id IS NOT NULL)
         ORDER BY COALESCE(g.sent_at_utc,m.effective_sent_at_utc,g.completed_at_utc),g.operation_id`,
      )
      .all() as Array<{
      draft_snapshot_id: string;
      operation_id: string;
      outcome: ManualOutreachOutcome | null;
      link_operation_id: string | null;
      gmail_message_id: string | null;
      gmail_thread_id: string | null;
      rfc_message_id: string | null;
      lifecycle_state: GmailRelationshipLink["lifecycleState"] | null;
      last_event_at_utc: string | null;
    }>;
    return rows.map((row) => {
      const operation = this.database.findGmailDraftOperation(
        row.draft_snapshot_id,
      );
      if (!operation) throw new Error("gmail-lifecycle-operation-missing");
      return {
        operation,
        recipientEmail: operation.snapshot.recipientProfessionalEmail,
        subject: operation.snapshot.subject,
        manualOutcome: row.outcome,
        link:
          row.link_operation_id &&
          row.gmail_message_id &&
          row.gmail_thread_id &&
          row.lifecycle_state &&
          row.last_event_at_utc
            ? relationshipLink({
                operation_id: row.link_operation_id,
                gmail_message_id: row.gmail_message_id,
                gmail_thread_id: row.gmail_thread_id,
                rfc_message_id: row.rfc_message_id,
                lifecycle_state: row.lifecycle_state,
                last_event_at_utc: row.last_event_at_utc,
              })
            : null,
      };
    });
  }

  beginSyncRun(input: {
    runId: string;
    mode: "full" | "incremental" | "cursor-recovery";
    previousHistoryId: string | null;
    at: Date;
  }): void {
    this.database.native
      .prepare(
        "INSERT INTO gmail_lifecycle_sync_runs(id,mode,status,previous_history_id,started_at_utc) VALUES(?,?,'started',?,?)",
      )
      .run(
        input.runId,
        input.mode,
        input.previousHistoryId,
        input.at.toISOString(),
      );
  }

  changeSyncRunMode(
    runId: string,
    mode: "full" | "incremental" | "cursor-recovery",
  ): void {
    this.database.native
      .prepare("UPDATE gmail_lifecycle_sync_runs SET mode=? WHERE id=?")
      .run(mode, runId);
  }

  linkSentMessage(input: {
    operationId: string;
    messageId: string;
    threadId: string;
    rfcMessageId: string | null;
    at: Date;
  }): void {
    this.database.native
      .prepare(
        `INSERT INTO gmail_relationship_links(
          operation_id,gmail_message_id,gmail_thread_id,rfc_message_id,lifecycle_state,
          linked_at_utc,last_observed_at_utc,last_event_at_utc
        ) VALUES(?,?,?,?,'sent',?,?,?)
        ON CONFLICT(operation_id) DO UPDATE SET
          gmail_message_id=excluded.gmail_message_id,
          gmail_thread_id=excluded.gmail_thread_id,
          rfc_message_id=COALESCE(gmail_relationship_links.rfc_message_id,excluded.rfc_message_id),
          last_observed_at_utc=excluded.last_observed_at_utc`,
      )
      .run(
        input.operationId,
        input.messageId,
        input.threadId,
        input.rfcMessageId,
        input.at.toISOString(),
        input.at.toISOString(),
        input.at.toISOString(),
      );
  }

  private createOutreachForObservedSend(
    operationId: string,
    occurredAt: string,
    providerMessageId: string,
  ) {
    const operation = this.database.native
      .prepare(
        "SELECT draft_snapshot_id,send_state FROM gmail_draft_operations WHERE operation_id=?",
      )
      .get(operationId) as
      | { draft_snapshot_id: string; send_state: string }
      | undefined;
    if (!operation) throw new Error("gmail-lifecycle-operation-missing");
    if (operation.send_state !== "sent") {
      this.database.native
        .prepare(
          "UPDATE gmail_draft_operations SET send_state='sent',sent_at_utc=COALESCE(sent_at_utc,?),gmail_sent_message_id=COALESCE(gmail_sent_message_id,?),updated_at_utc=? WHERE operation_id=?",
        )
        .run(occurredAt, providerMessageId, occurredAt, operationId);
    }
    if (this.database.findManualOutreach(operation.draft_snapshot_id)) return;
    const resolved = this.database.resolveManualDraft(operation.draft_snapshot_id);
    if (!resolved) throw new Error("gmail-lifecycle-identity-unavailable");
    const id = `manual-outreach:${createHash("sha256")
      .update(operation.draft_snapshot_id)
      .digest("hex")}`;
    this.database.createManualOutreach({
      id,
      draftSnapshotId: operation.draft_snapshot_id,
      gmailOperationId: operationId,
      candidateId: resolved.candidateId,
      companyId: resolved.companyId,
      identitySource: resolved.identitySource,
      confirmationSource: "networkpilot-gmail-send",
      confirmedAt: occurredAt,
      effectiveSentAt: occurredAt,
      outcome: "awaiting-response",
      operationVersion: "gmail-lifecycle-v1",
      createdAt: occurredAt,
      updatedAt: occurredAt,
      outreachTrack:
        resolved.operation.outreachTrack ??
        resolved.operation.snapshot.outreachTrack ??
        "professional",
    });
  }

  private projectOutcome(event: GmailLifecycleEvent) {
    const row = this.database.native
      .prepare(
        `SELECT r.id,r.draft_snapshot_id,r.candidate_id,r.identity_source,r.outcome
         FROM manual_outreach_records r
         WHERE r.gmail_operation_id=?`,
      )
      .get(event.operationId) as
      | {
          id: string;
          draft_snapshot_id: string;
          candidate_id: string;
          identity_source: "prospect" | "imported-candidate";
          outcome: ManualOutreachOutcome;
        }
      | undefined;
    if (!row) return;
    if (event.eventType === "reply-observed") {
      if (!["awaiting-response", "no-response"].includes(row.outcome)) return;
      this.database.native
        .prepare(
          "UPDATE manual_outreach_records SET outcome='replied',updated_at_utc=? WHERE id=?",
        )
        .run(event.observedAt, row.id);
      return;
    }
    if (event.eventType !== "bounce-observed") return;
    if (!["awaiting-response", "no-response"].includes(row.outcome)) return;
    this.database.native
      .prepare(
        "UPDATE manual_outreach_records SET outcome='hard-bounce',updated_at_utc=? WHERE id=?",
      )
      .run(event.observedAt, row.id);
    const reason = "Gmail DSN confirmed a permanent delivery failure";
    if (row.identity_source === "prospect") {
      this.database.native
        .prepare(
          "INSERT OR IGNORE INTO suppression_entries(prospect_id,reason,created_at_utc) VALUES(?,?,?)",
        )
        .run(row.candidate_id, reason, event.observedAt);
    } else {
      this.database.native
        .prepare(
          "INSERT OR IGNORE INTO candidate_suppression_entries(candidate_id,reason,created_at_utc) VALUES(?,?,?)",
        )
        .run(row.candidate_id, reason, event.observedAt);
    }
  }

  recordLifecycleEvent(event: GmailLifecycleEvent): "created" | "existing" {
    return this.database.native.transaction(() => {
      const result = this.database.native
        .prepare(
          `INSERT OR IGNORE INTO gmail_lifecycle_events(
            id,operation_id,provider_message_id,provider_thread_id,event_type,
            occurred_at_utc,observed_at_utc,evidence_json
          ) VALUES(?,?,?,?,?,?,?,?)`,
        )
        .run(
          event.id,
          event.operationId,
          event.providerMessageId,
          event.providerThreadId,
          event.eventType,
          event.occurredAt,
          event.observedAt,
          JSON.stringify(event.evidence),
        );
      if (result.changes === 0) return "existing" as const;
      if (event.eventType === "sent-observed") {
        this.createOutreachForObservedSend(
          event.operationId,
          event.occurredAt,
          event.providerMessageId,
        );
      }
      this.projectOutcome(event);
      const state =
        event.eventType === "reply-observed"
          ? "replied"
          : event.eventType === "bounce-observed"
            ? "bounced"
            : event.eventType === "uncertain-observed"
              ? "uncertain"
              : "sent";
      this.database.native
        .prepare(
          `UPDATE gmail_relationship_links SET
            lifecycle_state=CASE
              WHEN ?='uncertain' AND lifecycle_state IN ('replied','bounced') THEN lifecycle_state
              WHEN ?='replied' AND lifecycle_state='bounced' THEN 'uncertain'
              WHEN ?='bounced' AND lifecycle_state='replied' THEN 'uncertain'
              ELSE ?
            END,
            last_observed_at_utc=?,last_event_at_utc=?
           WHERE operation_id=?`,
        )
        .run(
          state,
          state,
          state,
          state,
          event.observedAt,
          event.occurredAt,
          event.operationId,
        );
      return "created" as const;
    })();
  }

  private finish(input: {
    runId: string;
    status: "completed" | "partial" | "failed";
    category?: string;
    retryAfter?: Date;
    nextHistoryId?: string;
    pagesRead?: number;
    messagesExamined?: number;
    eventsCreated?: number;
    at: Date;
  }) {
    this.database.native.transaction(() => {
      this.database.native
        .prepare(
          `UPDATE gmail_lifecycle_sync_runs SET status=?,next_history_id=?,pages_read=?,messages_examined=?,events_created=?,error_category=?,retry_after_utc=?,completed_at_utc=? WHERE id=?`,
        )
        .run(
          input.status,
          input.nextHistoryId ?? null,
          input.pagesRead ?? 0,
          input.messagesExamined ?? 0,
          input.eventsCreated ?? 0,
          input.category ?? null,
          input.retryAfter?.toISOString() ?? null,
          input.at.toISOString(),
          input.runId,
        );
      this.database.native
        .prepare(
          `UPDATE gmail_lifecycle_sync_state SET
            history_id=CASE WHEN ?='completed' THEN ? ELSE history_id END,
            status=CASE WHEN ?='completed' THEN 'healthy' ELSE 'needs-attention' END,
            last_success_at_utc=CASE WHEN ?='completed' THEN ? ELSE last_success_at_utc END,
            last_error_category=?,retry_after_utc=?,lease_id=NULL,lease_expires_at_utc=NULL,
            updated_at_utc=?
           WHERE provider='gmail' AND lease_id=?`,
        )
        .run(
          input.status,
          input.nextHistoryId ?? null,
          input.status,
          input.status,
          input.at.toISOString(),
          input.category ?? null,
          input.retryAfter?.toISOString() ?? null,
          input.at.toISOString(),
          input.runId,
        );
      if (
        [
          "gmail-authentication-failed",
          "gmail-authorization-failed",
          "gmail-oauth-disconnected",
          "gmail-lifecycle-scope-required",
          "gmail-account-ambiguous",
        ].includes(input.category ?? "")
      ) {
        this.database.native
          .prepare(
            "UPDATE gmail_connection_metadata SET connection_state='reauthorization-required',updated_at_utc=? WHERE provider='gmail'",
          )
          .run(input.at.toISOString());
      }
    })();
  }

  completeSyncRun(input: {
    runId: string;
    nextHistoryId: string;
    pagesRead: number;
    messagesExamined: number;
    eventsCreated: number;
    at: Date;
  }): void {
    this.finish({ ...input, status: "completed" });
  }

  partialSyncRun(input: {
    runId: string;
    category: string;
    retryAfter?: Date;
    pagesRead: number;
    messagesExamined: number;
    eventsCreated: number;
    at: Date;
  }): void {
    this.finish({ ...input, status: "partial" });
  }

  failSyncRun(input: {
    runId: string;
    category: string;
    retryAfter?: Date;
    at: Date;
  }): void {
    this.finish({ ...input, status: "failed" });
  }
}

export function loadGmailLifecycleSyncState(
  database: SqliteSimulationRepository,
): GmailLifecycleSyncState {
  return new SqliteGmailLifecycleRepository(database).getSyncState();
}
