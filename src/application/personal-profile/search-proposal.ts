import { z } from "zod";
import { careerStages, type ProfileFields } from "./profile";
import { BUCKET_LABELS } from "@/domain/recipient-buckets";

const proposalGroups = ["peers", "recruiters", "managers"] as const;
export type ProposalGroup = (typeof proposalGroups)[number];

export type AISearchEvidence = {
  roles: string[];
  goals: string[];
  careerStage: string | null;
  groups: ProposalGroup[];
};

export type AISearchProposal = {
  roles: string[];
  groups: ProposalGroup[];
  rationale: string;
};

export type AISearchSetup =
  | { state: "no-model" | "no-profile" | "no-roles" }
  | { state: "ready"; mode: "openai" | "rehearsal"; attribution: string; version: number; evidence: AISearchEvidence };

export function buildAISearchEvidence(
  fields: ProfileFields,
  findCatalogTitle: (role: string) => string | undefined,
): AISearchEvidence {
  const targets = fields.targetRoles.split(/[,;\n]/).map(findCatalogTitle).filter((title) => title !== undefined);
  const headline = targets.length ? undefined : findCatalogTitle(fields.headline) ??
    findCatalogTitle(fields.headline.replace(/^(?:early[- ]career|entry[- ]level|junior|aspiring)\s+/i, ""));
  const roles = [...new Set(headline ? [headline] : targets)].slice(0, 6);
  const goals = [fields.findJob ? "Find a job" : "", fields.growNetwork ? "Grow my network" : ""].filter(Boolean);
  const careerStage = fields.findJob ? careerStages.find(([id]) => id === fields.stage)?.[1] ?? null : null;
  const groups: ProposalGroup[] = ["peers"];
  if (fields.findJob) groups.push("recruiters");
  if (fields.growNetwork) groups.push("managers");
  return { roles, goals, careerStage, groups };
}

const outputShape = z.strictObject({
  roleNumbers: z.array(z.number().int().positive()).min(1).max(6),
  groups: z.array(z.enum(proposalGroups)).min(1).max(3),
});

export const searchProposalSchema = {
  type: "object",
  additionalProperties: false,
  properties: {
    roleNumbers: { type: "array", items: { type: "integer" } },
    groups: { type: "array", items: { type: "string", enum: proposalGroups } },
  },
  required: ["roleNumbers", "groups"],
};

export function validateAISearchProposal(output: unknown, evidence: AISearchEvidence): AISearchProposal {
  const choice = outputShape.parse(output);
  const roles = [...new Set(choice.roleNumbers)].map((index) => evidence.roles[index - 1]);
  if (roles.some((role) => role === undefined) || choice.groups.some((group) => !evidence.groups.includes(group)))
    throw new Error("ai-search-outside-saved-evidence");
  const groups = [...new Set(choice.groups)];
  const target = roles.join(", ");
  const reasons = groups.map((group) => {
    if (group === "recruiters") return "Recruiters can help you understand hiring for your target roles.";
    if (group === "managers") return "Team leaders can offer a view of how the work is organized.";
    return evidence.careerStage === "Early career / New grad"
      ? "Peers can share how they got started in the work."
      : "Peers can share what the work looks like day to day.";
  });
  return { roles, groups, rationale: [`Start with ${target} from your saved Personal Info.`, ...reasons.slice(0, 2)].join(" ") };
}

export function aiSearchGroupNames(groups: readonly ProposalGroup[]) {
  return groups.map((group) => BUCKET_LABELS[group]).join(", ");
}
