import { resolve } from "node:path";
import { GmailDraftAdapter, FetchGmailTransport, FetchGoogleOAuthTransport, GoogleOAuthSession, MacOsKeychainGoogleTokenStore, readGmailConfig, validStoredGmailScopes } from "@/infrastructure/providers/gmail";
import type { GmailConnectionMetadata } from "@/application/email-drafts";
import { SqliteSimulationRepository } from "./database";

const CHECK = "personal.gmail.connection-check";
export const personalGmailStore = new MacOsKeychainGoogleTokenStore("com.networkpilot.gmail-oauth.personal-preview");
const existingStore = new MacOsKeychainGoogleTokenStore();

export function ownerGmailConnection(): GmailConnectionMetadata | null {
  const path = process.env.NETWORKPILOT_PERSONAL_HISTORY_DATABASE;
  if (!path || resolve(path) === process.env.NETWORKPILOT_DATABASE_PATH) return null;
  const history = new SqliteSimulationRepository(path, { readonly: true, fileMustExist: true });
  try { return history.getGmailConnectionMetadata(); } finally { history.close(); }
}

export function personalGmailMetadata(repository: SqliteSimulationRepository) {
  return repository.getGmailConnectionMetadata() ?? ownerGmailConnection();
}

export async function loadPersonalGmailCredential(repository: SqliteSimulationRepository) {
  const own = repository.getGmailConnectionMetadata();
  const metadata = own ?? ownerGmailConnection();
  if (!metadata?.accountEmail || metadata.state !== "connected") return null;
  const token = await (own ? personalGmailStore : existingStore).load();
  return token?.accountEmail?.toLowerCase() === metadata.accountEmail.toLowerCase() && validStoredGmailScopes(token.grantedScopes) ? token : null;
}

export function personalGmailAdapter(repository: SqliteSimulationRepository) {
  const config = readGmailConfig(process.env);
  const usesOwnStore = Boolean(repository.getGmailConnectionMetadata());
  let refreshed: Awaited<ReturnType<typeof loadPersonalGmailCredential>> | undefined;
  const session = new GoogleOAuthSession(config, new FetchGoogleOAuthTransport(), {
    async load() { return refreshed ?? await loadPersonalGmailCredential(repository); },
    async save(tokens) { refreshed = tokens; if (usesOwnStore) await personalGmailStore.save(tokens); },
    async delete() { refreshed = null; if (usesOwnStore) await personalGmailStore.delete(); },
  });
  return new GmailDraftAdapter(config, new FetchGmailTransport(), session);
}

export function personalGmailCheckState(repository: SqliteSimulationRepository) {
  const value = repository.getSetting(CHECK);
  return value ? JSON.parse(value) as { at: string; healthy: boolean } : null;
}

export async function checkPersonalGmail(repository: SqliteSimulationRepository) {
  let healthy = false;
  try { await personalGmailAdapter(repository).connectedAccount(); healthy = true; }
  finally { repository.setSetting(CHECK, JSON.stringify({ at: new Date().toISOString(), healthy }), new Date()); }
}
