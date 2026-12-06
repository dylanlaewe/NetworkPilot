import type Database from "better-sqlite3";
import { z } from "zod";
import { approvedProfileFact } from "@/application/personal-profile/approved-facts";
import { onboardingProgress } from "@/application/personal-profile/onboarding";
import { readPrivateSetting, writePrivateSetting } from "./owner-store";

const key = "personal.onboarding.v1";
const checkpoint = z.object({
  progress: onboardingProgress,
  facts: z.array(approvedProfileFact).max(8),
});

export function readOnboarding(db: Database.Database) {
  const raw = readPrivateSetting(db, key);
  return raw ? checkpoint.parse(JSON.parse(raw)) : null;
}

export function writeOnboarding(db: Database.Database, input: z.infer<typeof checkpoint>) {
  writePrivateSetting(db, key, JSON.stringify(checkpoint.parse(input)));
}

export function clearOnboarding(db: Database.Database) {
  db.prepare("DELETE FROM campaign_settings WHERE key = ?").run(key);
}
