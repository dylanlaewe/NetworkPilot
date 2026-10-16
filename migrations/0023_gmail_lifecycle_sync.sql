CREATE TABLE gmail_lifecycle_sync_state (
  provider TEXT PRIMARY KEY CHECK(provider = 'gmail'),
  history_id TEXT,
  status TEXT NOT NULL CHECK(status IN ('never-synced','healthy','needs-attention')),
  last_attempt_at_utc TEXT,
  last_success_at_utc TEXT,
  last_error_category TEXT,
  retry_after_utc TEXT,
  lease_id TEXT,
  lease_expires_at_utc TEXT,
  updated_at_utc TEXT NOT NULL
);

INSERT OR IGNORE INTO gmail_lifecycle_sync_state(
  provider, history_id, status, last_attempt_at_utc, last_success_at_utc,
  last_error_category, retry_after_utc, lease_id, lease_expires_at_utc,
  updated_at_utc
) VALUES('gmail', NULL, 'never-synced', NULL, NULL, NULL, NULL, NULL, NULL, '1970-01-01T00:00:00.000Z');

CREATE TABLE gmail_relationship_links (
  operation_id TEXT PRIMARY KEY REFERENCES gmail_draft_operations(operation_id),
  gmail_message_id TEXT NOT NULL,
  gmail_thread_id TEXT NOT NULL,
  rfc_message_id TEXT,
  lifecycle_state TEXT NOT NULL CHECK(lifecycle_state IN ('sent','replied','bounced','uncertain')),
  linked_at_utc TEXT NOT NULL,
  last_observed_at_utc TEXT NOT NULL,
  last_event_at_utc TEXT NOT NULL
);

CREATE INDEX gmail_relationship_links_thread_idx
  ON gmail_relationship_links(gmail_thread_id, last_event_at_utc);
CREATE INDEX gmail_relationship_links_message_idx
  ON gmail_relationship_links(gmail_message_id);
CREATE INDEX gmail_relationship_links_rfc_message_idx
  ON gmail_relationship_links(rfc_message_id) WHERE rfc_message_id IS NOT NULL;

CREATE TABLE gmail_lifecycle_events (
  id TEXT PRIMARY KEY,
  operation_id TEXT NOT NULL REFERENCES gmail_draft_operations(operation_id),
  provider_message_id TEXT NOT NULL,
  provider_thread_id TEXT NOT NULL,
  event_type TEXT NOT NULL CHECK(event_type IN ('sent-observed','reply-observed','bounce-observed','uncertain-observed')),
  occurred_at_utc TEXT NOT NULL,
  observed_at_utc TEXT NOT NULL,
  evidence_json TEXT NOT NULL,
  UNIQUE(operation_id, provider_message_id, event_type)
);

CREATE INDEX gmail_lifecycle_events_operation_idx
  ON gmail_lifecycle_events(operation_id, occurred_at_utc, id);

CREATE TRIGGER gmail_lifecycle_events_append_only_update
BEFORE UPDATE ON gmail_lifecycle_events
BEGIN
  SELECT RAISE(ABORT, 'gmail-lifecycle-events-append-only');
END;

CREATE TRIGGER gmail_lifecycle_events_append_only_delete
BEFORE DELETE ON gmail_lifecycle_events
BEGIN
  SELECT RAISE(ABORT, 'gmail-lifecycle-events-append-only');
END;

CREATE TABLE gmail_lifecycle_sync_runs (
  id TEXT PRIMARY KEY,
  mode TEXT NOT NULL CHECK(mode IN ('full','incremental','cursor-recovery')),
  status TEXT NOT NULL CHECK(status IN ('started','completed','partial','failed')),
  previous_history_id TEXT,
  next_history_id TEXT,
  pages_read INTEGER NOT NULL DEFAULT 0,
  messages_examined INTEGER NOT NULL DEFAULT 0,
  events_created INTEGER NOT NULL DEFAULT 0,
  error_category TEXT,
  retry_after_utc TEXT,
  started_at_utc TEXT NOT NULL,
  completed_at_utc TEXT
);

CREATE INDEX gmail_lifecycle_sync_runs_started_idx
  ON gmail_lifecycle_sync_runs(started_at_utc DESC);
