import { z } from "zod";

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
  targetRoles: z.string().trim().max(500),
  findJob: z.boolean(),
  stage: z.union([z.literal(""), z.enum(stageIds)]),
  growNetwork: z.boolean(),
  customGoal: z.string().trim().max(240),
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
});
type Suggestions = Pick<ProfileFields, "headline" | "background">;

export function groundedSuggestions(raw: unknown, source: string): Suggestions {
  const result = modelSelections.parse(raw);
  const sourceLines = new Set(normalizeSource(source).split("\n").map(collapseWhitespace));
  const contained = (value: string, limit: number) => {
    const text = collapseWhitespace(value);
    return text.length <= limit && sourceLines.has(text) ? text : "";
  };
  const headline = contained(result.headline, 160);
  const facts = [...new Set(result.facts.map((fact) => contained(fact, 480)).filter(Boolean))];
  if (!headline && !facts.length) throw new Error("no-supported-profile-evidence");
  return { headline, background: facts.join("\n") };
}

function collapseWhitespace(text: string) {
  return text.normalize("NFC").replace(/\s+/g, " ").trim();
}
