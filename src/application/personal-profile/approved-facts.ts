import { z } from "zod";

export const profileVoices = ["direct", "warm"] as const;
export type ProfileVoice = (typeof profileVoices)[number];
export const profileFactTopics = ["analytics", "product", "engineering", "operations", "research", "design"] as const;
type ProfileFactTopic = (typeof profileFactTopics)[number];

const topicPatterns: Record<ProfileFactTopic, RegExp> = {
  analytics: /\b(?:analytics|analyst|data analysis|business intelligence|bi|sql|reporting|dashboards?|tableau|power bi)\b/i,
  product: /\b(?:product|roadmap|usability)\b/i,
  engineering: /\b(?:engineer(?:ing)?|developer|software|api|automation|pipeline|programming)\b/i,
  operations: /\b(?:operations|logistics|process improvement|supply chain|workflow)\b/i,
  research: /\b(?:research|experiment(?:s|ation)?|clinical trials?)\b/i,
  design: /\b(?:design|designer|ux|prototyping|accessibility)\b/i,
};

export const approvedProfileFact = z.strictObject({
  evidence: z.string().min(10).max(180),
  sentence: z.string().min(12).max(185),
  topics: z.array(z.enum(profileFactTopics)).min(1).max(profileFactTopics.length),
});
export type ApprovedProfileFact = z.infer<typeof approvedProfileFact>;
export type ProposedProfileFact = ApprovedProfileFact & { approvalToken: string };

export function factFromCareerLine(line: string): ApprovedProfileFact | undefined {
  const evidence = line.normalize("NFC").trim().replace(/^[•*-]\s+/, "").replace(/ +/g, " ");
  if (evidence.length > 180 || !/^[\p{L}][\p{L}\p{M}\p{N} .,%&()+/'’-]+$/u.test(evidence) ||
      /\b(?:would|could|wish|aspir\w*|never|without|no|planned|planning|learning to|sample|fictional example|ignore|instruction|attached|unauthorized)\b/i.test(evidence) ||
      /\b[\w-]+\.[a-z]{2,}\b/i.test(evidence) || /[.!?]\s+\p{Lu}/u.test(evidence)) return;
  const fact = evidence.match(/^(?:I )?(Built|Developed|Designed|Created|Automated|Analyzed|Implemented|Maintained|Tested|Researched|Supported|Improved) (.+)$/i);
  const topics = profileFactTopics.filter((topic) => topicPatterns[topic].test(evidence));
  if (!fact || !topics.length) return;
  const sentence = `I ${fact[1].toLowerCase()} ${fact[2].replace(/\.$/, "")}.`;
  return approvedProfileFact.safeParse({ evidence, sentence, topics }).data;
}

export function relevantApprovedFact(facts: readonly ApprovedProfileFact[], context: string) {
  return facts.find(fact => {
    const normalized = factFromCareerLine(fact.evidence);
    return normalized?.sentence === fact.sentence &&
      normalized.topics.length === fact.topics.length && normalized.topics.every(topic => fact.topics.includes(topic)) &&
      fact.topics.some(topic => topicPatterns[topic].test(context));
  });
}
