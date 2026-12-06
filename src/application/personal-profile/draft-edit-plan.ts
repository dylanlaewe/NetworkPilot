import { z } from "zod";
import { assertDylanVoice } from "@/domain/drafting/voice";
import type { PersonalDraftCopy } from "./draft-copy";

const changes = ["tighten", "warm-closing", "direct-closing", "shorter-subject"] as const;
const planShape = z.strictObject({ changes: z.array(z.enum(changes)).min(1).max(3) });
export const draftEditPlanSchema = {
  type: "object", additionalProperties: false, required: ["changes"],
  properties: { changes: { type: "array", items: { type: "string", enum: changes } } },
};

export function parseDraftEditInstruction(value: string) {
  const instruction = value.trim();
  if (!instruction || instruction.length > 350 ||
      /@|https?:|www\.|\b(?:sk|pk)-[A-Za-z0-9_-]+|(?:\d[\s().+-]*){7}|\b[\w-]+\.(?:com|net|org|edu|gov|io|test|example|co)\b/i.test(instruction))
    return null;
  return instruction;
}

export function rehearsalDraftEditPlan(instruction: string) {
  return { changes: [
    /\b(?:warm|friendly|softer|thank)\w*\b/i.test(instruction) ? "warm-closing" :
      /\b(?:closing|sign-off)\b/i.test(instruction) && /\bdirect\b/i.test(instruction) ? "direct-closing" :
      /\b(?:subject|headline)\b/i.test(instruction) ? "shorter-subject" :
        /\b(?:direct|concise|short|tight|trim)\w*\b/i.test(instruction) ? "tighten" : "direct-closing",
  ] };
}

export function applyDraftEditPlan(copy: PersonalDraftCopy, subjectHint: string, raw: unknown) {
  const plan = planShape.parse(raw);
  let { subject, body } = copy;
  const steps = new Set(plan.changes);
  if (steps.has("warm-closing") && steps.has("direct-closing")) throw new Error("draft-edit-conflicting-plan");
  if (steps.has("tighten")) {
    body = body.replace("Could you point me to the best place to track new openings?", "Could you point me to where new roles are posted?")
      .replace("Would you have 10 minutes sometime to talk about what you look for in candidates?", "Would you have 10 minutes to talk about what you look for in candidates?")
      .replace("Could you share how you landed your first role and which skill from your day-to-day work you’d learn first?", "Could you share how you got started and one skill you’d learn first?")
      .replace("Could you suggest one title an early-career applicant should watch for?", "Could you suggest one entry-level title to watch for?")
      .replace("Could you suggest one skill from your day-to-day work that’s worth learning first?", "Could you suggest one skill to learn first?")
      .replace("Would you have 15 minutes to talk about what the work is like day to day?", "Would you have 15 minutes to talk about your work?")
      .replace("Would you be open to a 15-minute chat about what you look for when talking with candidates?", "Would you have 15 minutes to talk about what you look for in candidates?");
  }
  if (steps.has("warm-closing")) body = body.replace(/\n\nThanks,(\n[^\n]+)$/, "\n\nThank you,$1");
  if (steps.has("direct-closing")) body = body.replace(/\n\nThank you,(\n[^\n]+)$/, "\n\nThanks,$1");
  if (steps.has("shorter-subject") && subjectHint.length < subject.length) subject = subjectHint;
  if (subject === copy.subject && body === copy.body) throw new Error("draft-edit-no-safe-change");
  assertDylanVoice(subject, body, { semanticAsks: true });
  if (/\[[^\]]+\]/.test(subject + body)) throw new Error("draft-edit-placeholder");
  return { subject, body };
}
