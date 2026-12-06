import { z } from "zod";
import { educationDetails, workDetails } from "./career-history";
import { approvedProfileFact, factFromCareerLine, profileVoices } from "./approved-facts";

export const sourceLimit = 24_000;
export const resumeFileLimit = 4 * 1024 * 1024;
export const careerStages = [
  ["early-career", "Early career / New grad"],
  ["experienced", "Experienced professional"],
  ["career-change", "Career change"],
  ["returning", "Returning to work"],
] as const;

const stageIds = careerStages.map(([id]) => id);
export const profileFields = z.object({
  name: z.string().trim().max(100),
  headline: z.string().trim().max(160),
  background: z.string().trim().max(4000),
  education: educationDetails.optional(),
  work: workDetails.optional(),
  targetRoles: z.string().trim().max(500),
  industries: z.array(z.object({ value: z.string().trim().min(1).max(160), label: z.string().trim().min(1).max(160) })).max(6).optional(),
  findJob: z.boolean(),
  stage: z.union([z.literal(""), z.enum(stageIds)]),
  growNetwork: z.boolean(),
  customGoal: z.string().trim().max(240),
  approvedFacts: z.array(approvedProfileFact).max(8).optional(),
  voice: z.enum(profileVoices).optional(),
});
export type ProfileFields = z.infer<typeof profileFields>;
export const emptyProfile: ProfileFields = {
  name: "", headline: "", background: "", targetRoles: "",
  findJob: false, stage: "", growNetwork: false, customGoal: "",
};
export const savedProfile = z.object({
  version: z.number().int().positive(),
  fields: profileFields,
});

export function normalizeSource(text: string) {
  return text.normalize("NFC").replace(/\r\n?/g, "\n").replace(/\u0000/g, "").trim();
}

const modelSelections = z.object({
  headline: z.string(),
  facts: z.array(z.string()).max(8),
  preferences: z.array(z.string()).max(6).optional(),
});

export function groundedSuggestions(raw: unknown, source: string) {
  const result = modelSelections.parse(raw);
  const sourceLines = new Set(normalizeSource(source).split("\n").map(collapseWhitespace));
  const contained = (value: string, limit: number) => {
    const text = collapseWhitespace(value);
    return text.length <= limit && sourceLines.has(text) ? text : "";
  };
  const headline = contained(result.headline, 160);
  const facts = [...new Set(result.facts.map((fact) => contained(fact, 480)).filter(Boolean))];
  const preferences = (result.preferences ?? []).map((line) => contained(line, 180)).filter(Boolean);
  const roles = preferences.flatMap(line => line.match(/^target roles?:\s*(.+)$/i)?.[1].split(/[,;]/) ?? [])
    .map(role => role.trim()).filter(role => /^[\p{L}][\p{L}\p{N} &/+()-]{0,63}$/u.test(role))
    .slice(0, 6);
  const goals = {
    findJob: preferences.some(line => /^goal:\s*find a job[.!]?$/i.test(line)),
    growNetwork: preferences.some(line => /^goal:\s*grow my network[.!]?$/i.test(line)),
  };
  const voice = profileVoices.find(value => preferences.some(line => new RegExp(`^voice:\\s*${value}[.!]?$`, "i").test(line)));
  if (!headline && !facts.length && !roles.length && !goals.findJob && !goals.growNetwork && !voice)
    throw new Error("no-supported-profile-evidence");
  return { headline, background: facts.join("\n"), facts: facts.flatMap(line => factFromCareerLine(line) ?? []),
    preferences: { roles, ...goals, voice } };
}

function collapseWhitespace(text: string) {
  return text.normalize("NFC").replace(/\s+/g, " ").trim();
}
