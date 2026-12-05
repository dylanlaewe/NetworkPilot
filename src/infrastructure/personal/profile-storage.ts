import type Database from "better-sqlite3";
import { profileFields, savedProfile, type ProfileFields } from "@/application/personal-profile/profile";
import { readPrivateSetting, writePrivateSetting } from "./owner-store";

const profileKey = "personal.profile.v1";
const sourceKey = "personal.profile-source.v1";

export function readProfile(db: Database.Database) {
  const value = readPrivateSetting(db, profileKey);
  return value === undefined ? null : savedProfile.parse(JSON.parse(value));
}

export function writeProfile(db: Database.Database, version: number, input: ProfileFields) {
  const fields = profileFields.parse(input);
  if (!fields.findJob) fields.stage = "";
  return db.transaction(() => {
    const current = readProfile(db)?.version ?? 0;
    if (current !== version) return { conflict: true } as const;
    const profile = { version: current + 1, fields };
    writePrivateSetting(db, profileKey, JSON.stringify(profile));
    return { profile } as const;
  }).immediate();
}

export type RetainedSource = { text: string; file?: { name: string; kind: "pdf" | "text"; bytes: string } };

export function readRetainedSource(db: Database.Database): RetainedSource | null {
  const value = readPrivateSetting(db, sourceKey);
  return value === undefined ? null : JSON.parse(value) as RetainedSource;
}

export function retainSource(db: Database.Database, source: RetainedSource) {
  writePrivateSetting(db, sourceKey, JSON.stringify(source));
}

export function clearRetainedSource(db: Database.Database) {
  db.prepare("DELETE FROM campaign_settings WHERE key = ?").run(sourceKey);
}
