import { z } from "zod";
import { profileFields } from "./profile";

export const onboardingPrompts = [
  ["goal", "What would you like to do?"],
  ["stage", "Where are you in your career?"],
  ["roles", "What roles interest you?"],
  ["industry", "Which industries interest you?"],
  ["about", "What are you doing now?"],
  ["project", "What work are you proud of?"],
  ["review", "Review your profile"],
] as const;

export const onboardingProgress = z.object({
  step: z.enum(["start", "source", ...onboardingPrompts.map(([step]) => step)]),
  fields: profileFields,
  projectApproved: z.boolean(),
  editing: z.boolean().optional(),
  usedAI: z.boolean().optional(),
});
export type OnboardingProgress = z.infer<typeof onboardingProgress>;
