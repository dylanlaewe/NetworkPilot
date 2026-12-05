import { createHmac, timingSafeEqual } from "node:crypto";
import { factFromCareerLine, type ApprovedProfileFact } from "@/application/personal-profile/approved-facts";

function canonicalFact(fact: ApprovedProfileFact) {
  return JSON.stringify([fact.evidence, fact.sentence, fact.topics]);
}

export function profileFactToken(ownerSession: string, fact: ApprovedProfileFact) {
  return createHmac("sha256", ownerSession).update("profile-fact-v1\0").update(canonicalFact(fact)).digest("hex");
}

export function confirmProfileFacts(input: {
  session: string;
  requested: ApprovedProfileFact[];
  tokens: unknown;
  previous: ApprovedProfileFact[];
}) {
  const tokens = Array.isArray(input.tokens) ? input.tokens.slice(0, 8) : [];
  const previous = new Set(input.previous.map(canonicalFact));
  return input.requested.every(fact => {
    const normalized = factFromCareerLine(fact.evidence);
    if (!normalized || canonicalFact(normalized) !== canonicalFact(fact)) return false;
    if (previous.has(canonicalFact(fact))) return true;
    const digest = Buffer.from(profileFactToken(input.session, fact), "hex");
    return tokens.some(token => typeof token === "string" && /^[a-f0-9]{64}$/.test(token) &&
      timingSafeEqual(digest, Buffer.from(token, "hex")));
  });
}
