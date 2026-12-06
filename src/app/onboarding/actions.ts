"use server";

import { factFromCareerLine, type ApprovedProfileFact } from "@/application/personal-profile/approved-facts";
import { onboardingProgress, type OnboardingProgress } from "@/application/personal-profile/onboarding";
import { clearOnboarding, readOnboarding, writeOnboarding } from "@/infrastructure/personal/onboarding-storage";
import { requireOwner } from "@/infrastructure/personal/owner-request";
import { openPrivateWorkspace, ownerSessionIsValid } from "@/infrastructure/personal/owner-store";
import { readProfile, writeProfile } from "@/infrastructure/personal/profile-storage";
import { suggestCareerProfile } from "../personal-info/actions";

async function withIncompleteWorkspace<T>(callback: (db: ReturnType<typeof openPrivateWorkspace>) => T) {
  const owner = await requireOwner(true);
  const db = openPrivateWorkspace(owner.name, "write");
  try {
    return db.transaction(() => {
      if (!ownerSessionIsValid(db, owner.token)) throw new Error("owner-sign-in-required");
      if (readProfile(db)) throw new Error("onboarding-already-complete");
      return callback(db);
    }).immediate();
  } finally {
    db.close();
  }
}

export async function keepOnboardingProgress(input: OnboardingProgress) {
  const progress = onboardingProgress.parse(input);
  await withIncompleteWorkspace(db => writeOnboarding(db, { progress, facts: readOnboarding(db)?.facts ?? [] }));
}

export async function suggestOnboardingProfile(text: string, consent: boolean, input: OnboardingProgress) {
  const current = onboardingProgress.parse(input);
  if (current.step !== "source" || typeof text !== "string" || consent !== true)
    return { error: "Review the career text and confirm before generating suggestions." } as const;
  await withIncompleteWorkspace(() => undefined);
  // Reuse the same owner-checked request slot as the regular Personal Info action.
  const result = await suggestCareerProfile(text, consent);
  if (!("suggestions" in result) || !result.suggestions) return { error: result.error ?? "No suggestions were available." } as const;
  const { headline, preferences } = result.suggestions;
  const hasGoal = current.fields.findJob || current.fields.growNetwork || current.fields.customGoal;
  const progress: OnboardingProgress = { ...current, step: "goal", usedAI: true, fields: {
    ...current.fields,
    headline: current.fields.headline || headline,
    targetRoles: current.fields.targetRoles || preferences.roles.join(", "),
    findJob: hasGoal ? current.fields.findJob : preferences.findJob,
    growNetwork: hasGoal ? current.fields.growNetwork : preferences.growNetwork,
    voice: current.fields.voice ?? preferences.voice,
  } };
  const proposed = result.suggestions.facts.map(({ evidence, sentence, topics }) => ({ evidence, sentence, topics }));
  return withIncompleteWorkspace(db => {
    const approved = new Set((progress.fields.approvedFacts ?? []).map(fact => fact.evidence));
    const kept = (readOnboarding(db)?.facts ?? []).filter(fact => approved.has(fact.evidence));
    const facts = [...new Map([...kept, ...proposed].map(fact => [fact.evidence, fact])).values()].slice(0, 8);
    writeOnboarding(db, { progress, facts });
    return { progress, facts } as const;
  });
}

export async function finishOnboarding(input: OnboardingProgress) {
  const parsed = onboardingProgress.safeParse(input);
  if (!parsed.success || parsed.data.step !== "review") return { error: "Review your profile and check the field lengths." } as const;
  const { fields, projectApproved } = parsed.data;
  if (!fields.name || !fields.stage || (!fields.findJob && !fields.growNetwork && !fields.customGoal) || (fields.findJob && !fields.targetRoles))
    return { error: "Add a name, goal, career stage, and a target role if you’re looking for work." } as const;

  return withIncompleteWorkspace(db => {
    const wanted = new Set((fields.approvedFacts ?? []).map(fact => fact.evidence));
    const available = readOnboarding(db)?.facts ?? [];
    if ([...wanted].some(evidence => !available.some(fact => fact.evidence === evidence)))
      return { error: "Review your suggested facts again before saving them." } as const;
    const facts: ApprovedProfileFact[] = available.filter(fact => wanted.has(fact.evidence));
    const manual = projectApproved ? factFromCareerLine(fields.background) : undefined;
    if (manual && !facts.some(fact => fact.evidence === manual.evidence) && facts.length >= 8)
      return { error: "Select up to eight facts for new drafts." } as const;
    if (manual && !facts.some(fact => fact.evidence === manual.evidence)) facts.push(manual);
    const result = writeProfile(db, 0, { ...fields, approvedFacts: facts });
    if ("conflict" in result) return { error: "Your profile was saved in another tab. Open Today to continue." } as const;
    clearOnboarding(db);
    return { ok: true } as const;
  });
}
