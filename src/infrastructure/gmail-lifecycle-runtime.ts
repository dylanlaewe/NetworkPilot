import {
  GMAIL_READONLY_SCOPE,
  syncGmailLifecycle,
  type GmailLifecycleSyncResult,
} from "@/application/gmail-lifecycle";
import {
  FetchGmailTransport,
  FetchGoogleOAuthTransport,
  GmailLifecycleAdapter,
  GoogleOAuthSession,
  MacOsKeychainGoogleTokenStore,
  readGmailConfig,
} from "@/infrastructure/providers/gmail";
import { SqliteSimulationRepository } from "@/infrastructure/sqlite/database";
import { SqliteGmailLifecycleRepository } from "@/infrastructure/sqlite/gmail-lifecycle";
import { resolveManualOutreachDatabaseSelection } from "@/infrastructure/sqlite/manual-outreach-operator";
import {
  assertRuntimeSchemaVersion,
  GMAIL_LIFECYCLE_RUNTIME_SCHEMA,
} from "@/infrastructure/sqlite/schema-contract";

export type RuntimeGmailSyncResult =
  | GmailLifecycleSyncResult
  | { status: "disabled" | "authorization-required" | "deferred" };

export async function runRuntimeGmailLifecycleSync(input: {
  force?: boolean;
  now?: () => Date;
} = {}): Promise<RuntimeGmailSyncResult> {
  const config = readGmailConfig(process.env);
  if (!config.enabled || !config.lifecycleSyncEnabled) return { status: "disabled" };
  const repository = new SqliteSimulationRepository(
    resolveManualOutreachDatabaseSelection().path,
  );
  try {
    assertRuntimeSchemaVersion(repository.native, GMAIL_LIFECYCLE_RUNTIME_SCHEMA);
    const lifecycle = new SqliteGmailLifecycleRepository(repository);
    const state = lifecycle.getSyncState();
    const now = input.now ?? (() => new Date());
    if (
      !input.force &&
      state.retryAfter &&
      new Date(state.retryAfter).getTime() > now().getTime()
    ) {
      return { status: "deferred" };
    }
    const tokens = new MacOsKeychainGoogleTokenStore();
    const stored = await tokens.load().catch(() => null);
    if (!stored?.grantedScopes.includes(GMAIL_READONLY_SCOPE)) {
      const metadata = repository.getGmailConnectionMetadata();
      repository.saveGmailConnectionMetadata({
        accountEmail: stored?.accountEmail ?? metadata?.accountEmail ?? null,
        grantedScopes: stored?.grantedScopes ?? metadata?.grantedScopes ?? [],
        state: "reauthorization-required",
        updatedAt: now().toISOString(),
      });
      return { status: "authorization-required" };
    }
    const session = new GoogleOAuthSession(
      config,
      new FetchGoogleOAuthTransport(),
      tokens,
      now,
      repository,
    );
    const provider = new GmailLifecycleAdapter(
      config,
      new FetchGmailTransport(),
      session,
    );
    return await syncGmailLifecycle({ repository: lifecycle, provider, now });
  } finally {
    repository.close();
  }
}
