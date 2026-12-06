import { assertDylanVoice, BANNED_OUTREACH_PHRASES } from "@/domain/drafting/voice";
import type { RecipientBucket } from "@/domain/recipient-buckets";
import { relevantApprovedFact } from "./approved-facts";
import type { ProfileFields } from "./profile";

export const personalDraftIntents = [
  { id: "recruiter", label: "Recruiter outreach", asks: [
    { id: "candidate-criteria", label: "10-minute conversation about candidate criteria" },
    { id: "hiring-updates", label: "Which job title to watch" },
    { id: "recruiting-chat", label: "15-minute chat about recruiting" },
  ] },
  { id: "peer", label: "Peer networking", asks: [
    { id: "first-role", label: "First role and one skill to learn" },
    { id: "getting-started", label: "One tip for getting started" },
    { id: "peer-chat", label: "15-minute chat about the work" },
  ] },
  { id: "leadership", label: "Leadership guidance", asks: [
    { id: "first-contribution", label: "What helps a new hire contribute early" },
    { id: "management-transition", label: "Moving from individual contributor to manager" },
    { id: "leadership-advice", label: "One piece of career advice" },
    { id: "leadership-chat", label: "15-minute chat about their career path" },
  ] },
  { id: "referral", label: "Referral request", asks: [
    { id: "referral-process", label: "How referrals work" },
  ] },
] as const;

export type PersonalDraftIntent = (typeof personalDraftIntents)[number]["id"];
export type PersonalDraftAsk = (typeof personalDraftIntents)[number]["asks"][number]["id"] | "future-referral";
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

export function draftTargetRole(input: { searchRoles?: readonly string[]; searchGoal?: string; recipientTitle: string; profile?: ProfileFields }) {
  const fromSearch = input.searchRoles?.length ? input.searchRoles : input.searchGoal ? [input.searchGoal] : undefined;
  if (!fromSearch) {
    const saved = savedDraftTargetRoles(input.profile);
    return saved.length === 1 ? saved[0] : undefined;
  }
  const titles = [...new Map(fromSearch.map((title) => [title.trim().toLowerCase(), title])).values()];
  const title = titles.length === 1 ? titles[0] :
    titles.find((target) => target.trim().toLowerCase() === input.recipientTitle.trim().toLowerCase());
  return title ? roleName(title) || undefined : undefined;
}

function leadershipBucket(bucket: RecipientBucket) {
  return bucket === "managers" || bucket === "executives" || bucket === "ceos";
}

export function defaultPersonalDraftChoice(bucket: RecipientBucket, profile?: ProfileFields): PersonalDraftChoice {
  if (bucket === "recruiters") return { intent: "recruiter", ask: "candidate-criteria" };
  if (bucket === "managers" && profile?.findJob && ["early-career", "career-change", "returning"].includes(profile.stage))
    return { intent: "leadership", ask: "first-contribution" };
  if (leadershipBucket(bucket)) return { intent: "leadership", ask: "leadership-advice" };
  return { intent: "peer", ask: "first-role" };
}

export function allowedPersonalDraftIntents(bucket: RecipientBucket) {
  return personalDraftIntents.filter(({ id }) => {
    if (id === "recruiter") return bucket === "recruiters";
    if (id === "leadership") return leadershipBucket(bucket);
    return true;
  });
}

export function isPersonalDraftChoiceAvailable(bucket: RecipientBucket, choice: PersonalDraftChoice) {
  return allowedPersonalDraftIntents(bucket).some(({ id, asks }) =>
    id === choice.intent && (asks.some(({ id: ask }) => ask === choice.ask && personalAskAvailable(bucket, ask)) ||
      (id === "referral" && choice.ask === "future-referral")));
}

export function personalAskAvailable(bucket: RecipientBucket, ask: PersonalDraftAsk) {
  return (ask !== "management-transition" && ask !== "first-contribution") || bucket === "managers";
}

const leadershipCopy = {
  managers: {
    subject: "A question about your work",
    reason: "",
    ask: "Could you share one skill that helps someone do this work well?",
  },
  executives: {
    subject: "A question about growing into leadership",
    reason: "I’m interested in how people take on broader responsibility while staying close to the work.",
    ask: "Could you share one experience that helped prepare you for that shift?",
  },
  ceos: {
    subject: "A question about preparing for leadership",
    reason: "I’m interested in what prepares someone to run a company.",
    ask: "Could you share one kind of experience you’d seek out early if you were starting again?",
  },
} as const;

function askFor(choice: PersonalDraftChoice, recipient: PersonalCopyContext, role: string, company: string, earlyCareer: boolean) {
  switch (choice.ask) {
    case "candidate-criteria":
      return "Would you have 10 minutes sometime to talk about what you look for in candidates?";
    case "hiring-updates":
      return role && earlyCareer ? "Could you suggest one title an early-career applicant should watch for?"
        : role ? "Could you suggest a job title to look for on your careers page?"
        : "Could you point me to where your company posts new openings?";
    case "recruiting-chat":
      return "Would you be open to a 15-minute chat about what you look for when talking with candidates?";
    case "peer-chat":
      return earlyCareer
        ? "Would you have 15 minutes to talk about how you got started?"
        : "Would you have 15 minutes to talk about what the work is like day to day?";
    case "first-role":
      return "Could you share how you landed your first role and which skill from your day-to-day work you’d learn first?";
    case "first-contribution":
      if (earlyCareer) return role
        ? `Could you share what you’d look for in a new grad applying for ${article(role)} ${role} role and which skill you’d recommend sharpening first?`
        : "Could you share what you’d look for in a new grad entering this field and which skill you’d recommend sharpening first?";
      return role ? `Could you share what helps someone new to ${article(role)} ${role} role contribute early?` :
        "Could you share what helps someone new to this work contribute early?";
    case "management-transition":
      return "Could you share one skill you’d focus on before taking a first management role?";
    case "getting-started":
      return "Could you suggest one skill from your day-to-day work that’s worth learning first?";
    case "leadership-advice": {
      const lane = leadershipCopy[recipient.bucket as keyof typeof leadershipCopy];
      return lane.ask;
    }
    case "leadership-chat":
      return "Would you have 15 minutes to talk about your career path?";
    case "future-referral":
    case "referral-process":
      return company ? `Could you tell me how employee referrals work at ${company}?` : "Could you tell me how employee referrals work at your company?";
  }
}

function shortSubject(text: string, fallback: string) {
  return text.length <= 64 && !/\b(?:connecting|opportunity)\b/i.test(text) ? text : fallback;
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
  const title = roleName(recipient.title);
  const employer = clean(recipient.company);
  const company = contextPattern.test(employer) && safeCopyText(employer) ? employer : "";
  const role = choice.targetRole ? roleName(choice.targetRole) : "";
  if (choice.targetRole && !role) throw new Error("personal-draft-target-role-invalid");
  const greeting = namePattern.test(firstName) && safeCopyText(firstName) ? `Hi ${firstName},` : "Hi,";
  const sender = clean(profile?.name ?? "");
  const closing = profile?.voice === "warm" ? "Thank you" : "Thanks";
  const signOff = namePattern.test(sender) && safeCopyText(sender) ? `${closing},\n${sender}` : "Thanks for your time.";
  const earlyCareer = profile?.stage === "early-career";
  const relevantContext = choice.intent === "recruiter" || choice.intent === "referral" ? role : `${role} ${title}`;
  const fact = relevantApprovedFact(profile?.approvedFacts ?? [], relevantContext)?.sentence;
  const approvedFact = fact && safeCopyText(fact) ? fact : "";
  const includeCareerStage = earlyCareer && !approvedFact;
  const observedRole = title
    ? `I saw you’re ${article(title)} ${title}${company ? ` at ${company}` : ""}.`
    : company ? `I saw you work at ${company}.` : "";
  const asksAbout = role ? `${role} roles` : "future roles";
  let subject: string;
  let opening: string;
  switch (choice.intent) {
    case "recruiter":
      subject = role ? shortSubject(`${role} roles${company ? ` at ${company}` : ""}`, "Following hiring updates") : "Following hiring updates";
      opening = `I’m ${includeCareerStage ? "early in my career and " : ""}exploring ${asksAbout}${company ? ` at ${company}` : ""}.`;
      break;
    case "peer":
      subject = title ? shortSubject(`Your work as ${article(title)} ${title}`, "A question about your work") : "A question about your work";
      opening = [observedRole, role && (!title || role.toLowerCase() !== title.toLowerCase())
        ? `I’m exploring ${role} roles and would value your perspective.`
        : role || includeCareerStage ? `I’m ${includeCareerStage ? "early in my career and " : ""}exploring similar work.` : "",
      ].filter(Boolean).join(" ");
      break;
    case "leadership": {
      const lane = leadershipCopy[recipient.bucket as keyof typeof leadershipCopy];
      if (choice.ask === "first-contribution") {
        subject = role ? shortSubject(`Getting started as ${article(role)} ${role}`, "Getting started in your field") : "Getting started in your field";
        opening = [observedRole, role
          ? `I’m looking for ${earlyCareer ? "my first" : "a"} ${role} role.`
          : earlyCareer ? "I’m looking for my first role in this field." : "I’m looking to do similar work."].filter(Boolean).join(" ");
      } else if (choice.ask === "management-transition") {
        subject = "A question about moving into management";
        opening = [observedRole, "I’m interested in moving from individual contributor to manager."].filter(Boolean).join(" ");
      } else {
        subject = lane.subject;
        opening = [observedRole, includeCareerStage ? "I’m early in my career." : "", lane.reason].filter(Boolean).join(" ");
      }
      break;
    }
    case "referral":
      subject = "A question about referrals";
      opening = `I’m exploring ${asksAbout}${company ? ` at ${company}` : ""}.`;
  }
  const ask = askFor(choice, recipient, role, company, earlyCareer);
  const body = [greeting, [opening, approvedFact].filter(Boolean).join(" "), ask, signOff].filter(Boolean).join("\n\n");
  assertDylanVoice(subject, body, { semanticAsks: true });
  return { subject, body };
}

function article(title: string) {
  if (/^(?:uni|user|euro|one)/i.test(title)) return "a";
  if (/^[A-Z]{2,5}\b/.test(title) && !/^(?:NASA|NATO|OPEC)\b/.test(title))
    return /^[AEFHILMNORSX]/.test(title) ? "an" : "a";
  return /^[aeiou]/i.test(title) ? "an" : "a";
}
