import { assertDylanVoice, BANNED_OUTREACH_PHRASES } from "@/domain/drafting/voice";
import type { RecipientBucket } from "@/domain/recipient-buckets";
import type { ProfileFields } from "./profile";

export const personalDraftIntents = [
  { id: "recruiter", label: "Recruiter outreach", asks: [
    { id: "hiring-updates", label: "Where to follow hiring updates" },
    { id: "recruiting-chat", label: "15-minute chat about recruiting" },
  ] },
  { id: "peer", label: "Peer networking", asks: [
    { id: "peer-chat", label: "15-minute chat about the work" },
    { id: "getting-started", label: "One tip for getting started" },
  ] },
  { id: "referral", label: "Referral request", asks: [
    { id: "future-referral", label: "Consider a referral if there’s a fit" },
    { id: "referral-process", label: "How referrals work" },
  ] },
] as const;

export type PersonalDraftIntent = (typeof personalDraftIntents)[number]["id"];
export type PersonalDraftAsk = (typeof personalDraftIntents)[number]["asks"][number]["id"];
export type PersonalDraftChoice = { intent: PersonalDraftIntent; ask: PersonalDraftAsk; targetRole?: string };
export type PersonalDraftCopy = { subject: string; body: string };
export type PersonalDraftEdit = PersonalDraftCopy & {
  resumeId?: string;
  continueWithoutAttachment?: boolean;
  choice?: PersonalDraftChoice;
};
export type PersonalCopyContext = { firstName: string; title: string; company: string; bucket: RecipientBucket };

const clean = (text: string) => text.normalize("NFC").replace(/[–—]/g, "-").trim().replace(/ +/g, " ");
const rolePattern = /^[\p{L}\p{N}][\p{L}\p{M}\p{N} &/+.,()'-]{0,62}[\p{L}\p{M}\p{N}+#)]$/u;
const namePattern = /^[\p{L}\p{M}][\p{L}\p{M} .’'-]{0,79}$/u;
const contextPattern = /^[\p{L}\p{N}\p{M}][\p{L}\p{M}\p{N} &/+.,()’'#-]{0,119}$/u;

function safeCopyText(value: string) {
  return !/[\r\n\t]/.test(value) &&
    !/\b(?:would you|could you|can you|could I|may I|can I|would it be possible|would love to|please (?:send|share|introduce|refer|review|connect)|found you on LinkedIn|current student|previously (?:a |worked as a )?product manager)\b/i.test(value) &&
    !/\b[\w-]+\.(?:com|org|net|io|edu|gov)\b/i.test(value) &&
    !BANNED_OUTREACH_PHRASES.some((phrase) => value.toLowerCase().includes(phrase));
}

function roleName(value: string) {
  const role = clean(value);
  return rolePattern.test(role) && safeCopyText(value) ? role : "";
}

export function savedDraftTargetRoles(profile: ProfileFields | undefined) {
  if (!profile?.findJob) return [];
  return [...new Set(profile.targetRoles.split(/[,;\n]/).map(roleName).filter(Boolean))].slice(0, 6);
}

export function parsePersonalDraftChoice(input: FormData): PersonalDraftChoice {
  const intent = personalDraftIntents.find(({ id }) => id === input.get("intent"));
  const ask = intent?.asks.find(({ id }) => id === input.get("ask"));
  const rawRole = input.get("targetRole");
  if (!intent || !ask || (rawRole !== null && typeof rawRole !== "string"))
    throw new Error("personal-draft-intent-unavailable");
  const targetRole = typeof rawRole === "string" ? roleName(rawRole) : "";
  if (rawRole && !targetRole) throw new Error("personal-draft-target-role-invalid");
  return { intent: intent.id, ask: ask.id, ...(targetRole ? { targetRole } : {}) };
}

export function defaultPersonalDraftChoice(bucket: RecipientBucket): PersonalDraftChoice {
  return bucket === "recruiters" ? { intent: "recruiter", ask: "hiring-updates" } : { intent: "peer", ask: "peer-chat" };
}

export function allowedPersonalDraftIntents(bucket: RecipientBucket) {
  return personalDraftIntents.filter(({ id }) => id !== "recruiter" || bucket === "recruiters");
}

export function isPersonalDraftChoiceAvailable(bucket: RecipientBucket, choice: PersonalDraftChoice) {
  return allowedPersonalDraftIntents(bucket).some(({ id, asks }) =>
    id === choice.intent && asks.some(({ id: ask }) => ask === choice.ask));
}

function askFor(choice: PersonalDraftChoice, role: string, company: string) {
  switch (choice.ask) {
    case "hiring-updates":
      return "Could you point me to the best place to follow hiring updates?";
    case "recruiting-chat":
      return "Would you be open to a 15-minute chat about what you look for when talking with candidates?";
    case "peer-chat":
      return "Would you be open to a 15-minute chat about what your day-to-day work looks like?";
    case "getting-started":
      return "Could you share one thing you wish you’d known when you started in this kind of work?";
    case "future-referral":
      return `If ${role ? `${article(role)} ${role} position` : "a position"} opens${company ? ` at ${company}` : ""} and you think I might be a fit, would you consider referring me?`;
    case "referral-process":
      return "Could you tell me how employee referrals work there?";
  }
}

function signature(profile?: ProfileFields) {
  const name = clean(profile?.name ?? "");
  return namePattern.test(name) && safeCopyText(name) ? name : "Dylan";
}

export function renderPersonalDraftCopy(input: {
  recipient: PersonalCopyContext;
  profile?: ProfileFields;
  choice: PersonalDraftChoice;
}): PersonalDraftCopy {
  const { recipient, profile, choice } = input;
  if (!isPersonalDraftChoiceAvailable(recipient.bucket, choice))
    throw new Error("personal-draft-intent-unavailable");

  const firstName = clean(recipient.firstName);
  const title = clean(recipient.title);
  const employer = clean(recipient.company);
  const company = contextPattern.test(employer) && safeCopyText(employer) ? employer : "";
  const currentTitle = roleName(title) || "";
  const role = choice.targetRole ? roleName(choice.targetRole) : "";
  if (choice.targetRole && !role) throw new Error("personal-draft-target-role-invalid");
  const greeting = namePattern.test(firstName) && safeCopyText(firstName) ? `Hi ${firstName},` : "Hi,";
  const roleInterest = role ? `I’m exploring ${role} roles.` : "";
  const work = currentTitle
    ? `I’d like to hear about your work as ${article(currentTitle)} ${currentTitle}${company ? ` at ${company}` : ""}.`
    : company ? `I’d like to learn about the work at ${company}.` : "";
  const subject = choice.intent === "recruiter" ? "A question about recruiting"
    : choice.intent === "referral" ? "A question about referrals" : "A question about your work";
  const opening = choice.intent === "recruiter" ? (role ? `I’m exploring ${role} roles${company ? ` at ${company}` : ""}.`
      : company ? `I’m interested in future roles at ${company}.` : "I’m interested in future roles at your company.")
    : choice.intent === "referral" ? (role
      ? `I’m exploring ${role} roles${company ? ` and wanted to introduce myself to someone at ${company}` : ""}.`
      : company ? `I’m interested in future roles at ${company}.` : "I’m interested in future roles at your company.")
    : [roleInterest, work].filter(Boolean).join(" ");
  const ask = askFor(choice, role, company);
  const body = [greeting, opening, ask, `Thanks,\n${signature(profile)}`].filter(Boolean).join("\n\n");
  assertDylanVoice(subject, body, { semanticAsks: true });
  return { subject, body };
}

function article(title: string) {
  if (/^(?:uni|user|euro|one)/i.test(title)) return "a";
  if (/^[A-Z]{2,5}\b/.test(title) && !/^(?:NASA|NATO|OPEC)\b/.test(title))
    return /^[AEFHILMNORSX]/.test(title) ? "an" : "a";
  return /^[aeiou]/i.test(title) ? "an" : "a";
}
