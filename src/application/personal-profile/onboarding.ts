import { z } from "zod";
import { profileFields } from "./profile";

export const onboardingPrompts = [
  ["goal", "What would you like to do?"],
  ["stage", "Where are you in your career?"],
  ["roles", "What roles interest you?"],
  ["industry", "Which industries interest you?"],
  ["about", "What are you doing now?"],
  ["education", "School and degree"],
  ["work", "Work experience"],
  ["resume", "Add a résumé"],
  ["external", "Get information from ChatGPT or Claude"],
  ["review", "Review your profile"],
] as const;

export const onboardingProgress = z.object({
  step: z.enum(["start", "source", "project", ...onboardingPrompts.map(([step]) => step)])
    .transform(step => step === "project" ? "work" : step),
  fields: profileFields,
  projectApproved: z.boolean(),
  editing: z.boolean().optional(),
  usedAI: z.boolean().optional(),
});
export type OnboardingProgress = z.infer<typeof onboardingProgress>;
