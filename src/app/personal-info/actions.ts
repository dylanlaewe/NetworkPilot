"use server";

import { normalizeSource, profileFields, sourceLimit } from "@/application/personal-profile/profile";
import { requireOwner } from "@/infrastructure/personal/owner-request";
import { openPrivateWorkspace, ownerSessionIsValid } from "@/infrastructure/personal/owner-store";
import { generatePersonalProfile } from "@/infrastructure/personal/profile-model";
import { clearRetainedSource, readProfile, readRetainedSource, retainSource, writeProfile, type RetainedSource } from "@/infrastructure/personal/profile-storage";
import { confirmProfileFacts, profileFactToken } from "@/infrastructure/personal/profile-fact-approval";
import { readResume, resumeText } from "@/infrastructure/personal/resume-text";

const generating = new Set<string>();

export async function prepareResume(form: FormData) {
  await requireOwner(true);
  try {
    const file = await readResume(form.get("resume"));
    return { text: await resumeText(file) } as const;
  } catch (error) {
    return { error: error instanceof Error ? error.message : "This file could not be read. Paste your career context to continue." } as const;
  }
}

export async function saveCareerSource(form: FormData) {
  const owner = await requireOwner(true);
  const raw = form.get("context");
  if (typeof raw !== "string") return { error: "Paste your career context or choose a file." } as const;
  const text = normalizeSource(raw);
  const source: RetainedSource = { text };
  const entry = form.get("resume");
  try {
    if (entry instanceof File && entry.size) {
      const file = await readResume(entry);
      source.file = { kind: file.kind, name: file.name, bytes: file.bytes.toString("base64") };
    }
  } catch {
    return { error: "Choose a PDF or plain-text résumé up to 4 MB." } as const;
  }
  const db = openPrivateWorkspace(owner.name, "write");
  try {
    return db.transaction(() => {
      if (!ownerSessionIsValid(db, owner.token)) throw new Error("owner-sign-in-required");
      const previous = readRetainedSource(db);
      const file = source.file ?? previous?.file;
      if ((!text && !file) || text.length > sourceLimit)
        return { error: "Add career context within the length limit or choose a résumé." } as const;
      retainSource(db, { text, file });
      return { name: file?.name ?? null } as const;
    }).immediate();
  } finally {
    db.close();
  }
}

export async function removeCareerSource() {
  const { name } = await requireOwner(true);
  const db = openPrivateWorkspace(name, "write");
  try {
    clearRetainedSource(db);
  } finally {
    db.close();
  }
}

export async function suggestCareerProfile(text: string, consent: boolean) {
  const { name, token } = await requireOwner(true);
  if (typeof text !== "string" || typeof consent !== "boolean")
    return { error: "Add career context within the length limit." } as const;
  if (generating.has(name)) return { error: "A profile request is already running. Wait for it to finish." } as const;
  generating.add(name);
  try {
    const result = await generatePersonalProfile({ text, consent });
    if (!("suggestions" in result) || !result.suggestions) return { error: result.error ?? "No suggestions were available." } as const;
    const db = openPrivateWorkspace(name, "read");
    try {
      if (!ownerSessionIsValid(db, token)) return { error: "Sign in again to review profile suggestions." } as const;
      return { suggestions: { ...result.suggestions,
        facts: result.suggestions.facts.map(fact => ({ ...fact, approvalToken: profileFactToken(token, fact) })),
      } } as const;
    } finally { db.close(); }
  } finally {
    generating.delete(name);
  }
}

export async function saveCareerProfile(version: number, fields: unknown, factTokens: unknown = []) {
  const { name, token } = await requireOwner(true);
  const parsed = profileFields.safeParse(fields);
  if (!parsed.success || !Number.isSafeInteger(version) || version < 0)
    return { error: "Check the field lengths and choose a listed career stage." } as const;
  if (!(parsed.data.approvedFacts?.length ||
        Object.entries(parsed.data).some(([key, value]) => key !== "approvedFacts" && key !== "voice" && (Array.isArray(value) ? value.length > 0 : Boolean(value)))))
    return { error: "Add at least one detail or goal to save your profile." } as const;
  const db = openPrivateWorkspace(name, "write");
  try {
    const previous = readProfile(db);
    if (!previous) return { error: "Finish the first-run setup to save your profile." } as const;
    const approved = confirmProfileFacts({ session: token, requested: parsed.data.approvedFacts ?? [],
      tokens: factTokens, previous: previous.fields.approvedFacts ?? [] });
    if (!approved) return { error: "Review the source and confirm each new fact before saving it." } as const;
    if (!ownerSessionIsValid(db, token)) return { error: "Sign in again to save this profile." } as const;
    const outcome = writeProfile(db, version, parsed.data);
    if ("conflict" in outcome) return { error: "The saved profile changed in another tab. Copy your edits before reloading." } as const;
    return outcome;
  } finally {
    db.close();
  }
}
