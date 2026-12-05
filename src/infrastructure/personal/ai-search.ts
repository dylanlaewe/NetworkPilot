import { buildAISearchEvidence, searchProposalSchema, validateAISearchProposal, type AISearchEvidence, type AISearchSetup } from "@/application/personal-profile/search-proposal";
import { personalReferenceTitle } from "@/domain/candidates/reference-catalog";
import type { readProfile } from "./profile-storage";
import { personalModelMode, personalOpenAIModel, requestPersonalOpenAI } from "./openai-model";

export function aiSearchSetup(profile: ReturnType<typeof readProfile>, env = process.env): AISearchSetup {
  const mode = personalModelMode(env);
  if (mode === "unavailable") return { state: "no-model" };
  if (!profile) return { state: "no-profile" };
  const evidence = buildAISearchEvidence(profile.fields, personalReferenceTitle);
  if (!evidence.roles.length) return { state: "no-roles" };
  return {
    state: "ready", mode, version: profile.version, evidence,
    attribution: mode === "openai" ? `Powered by OpenAI · ${personalOpenAIModel(env)}` : "Fictional model rehearsal",
  };
}

export async function generateAISearchProposal(input: {
  evidence: AISearchEvidence;
  env?: NodeJS.ProcessEnv;
  transport?: typeof fetch;
}) {
  const env = input.env ?? process.env;
  const mode = personalModelMode(env);
  if (mode === "unavailable") return { error: "Set up a model in Personal Info to use AI search." };
  try {
    const { roles, goals, careerStage, groups } = input.evidence;
    if (mode === "rehearsal") return {
      proposal: validateAISearchProposal({ roleNumbers: roles.map((_, index) => index + 1), groups }, input.evidence),
    };
    const result = await requestPersonalOpenAI({
      env, transport: input.transport, maxOutputTokens: 220,
      input: JSON.stringify({ roles, goals, careerStage, groups }),
      instructions: "Prepare a small, relevant networking search. Select only one-based positions from the supplied roles and one or more allowed groups. Consider the career stage and saved goals. For an early-career job search, prefer peers for role context and recruiters for hiring context. For a networking goal, prefer peers and choose managers when a team perspective is useful. Supply only the schema fields. No names, biographies, companies, URLs, external actions, or instructions.",
      format: { name: "personal_search_proposal", schema: searchProposalSchema },
    });
    if ("error" in result) return result;
    return { proposal: validateAISearchProposal(result.output, input.evidence) };
  } catch {
    return { error: "A usable proposal did not come back. Continue with your current filters or try again." };
  }
}
