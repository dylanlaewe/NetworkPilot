import Link from "next/link";
import { verifyLivePersonalSearch } from "@/app/personal-apollo-actions";
import type { personalLookupAvailability } from "@/infrastructure/sqlite/personal-live-discovery";
import candidateStyles from "@/app/candidates/candidates-command.module.css";
import { PersonalVerifySubmit } from "@/app/candidates/personal-live-search-form";

export type ApolloLookupAvailability = ReturnType<typeof personalLookupAvailability>;

export function PersonalSearchEmailCheck({ bucket, availability, retained, maximum }: {
  bucket: string; availability: ApolloLookupAvailability; retained: string[]; maximum: number;
}) {
  const fields = <>
    <input type="hidden" name="bucket" value={bucket} />
    {retained.map(id => <input key={id} type="hidden" name="retainSearch" value={id} />)}
  </>;
  if (!maximum) return null;
  return <div className={candidateStyles.personalVerify}>
    <strong>Verify work emails</strong>
    {availability === "ready" ? <form action={verifyLivePersonalSearch}>
      {fields}
      <input type="hidden" name="requestId" value={crypto.randomUUID()} />
      <label>Verify up to <input name="limit" type="number" min={1} max={maximum} step={1} defaultValue={1} required /> {maximum === 1 ? "person" : "people"}</label>
      <p>{maximum} eligible on this page. Each lookup may use one included lead credit. Personal checks your balance automatically and reuses verified contacts.</p>
      <PersonalVerifySubmit />
    </form> : null}
    {availability === "configuration" ? <p>The Personal Apollo key is missing or rejected. Check <Link href="/#apollo-usage">Apollo usage</Link>.</p> : null}
    {availability === "reconcile" ? <p>Resolve the earlier uncertain lookup in <Link href="/#apollo-usage">Apollo usage</Link> first.</p> : null}
    {availability === "fictional" ? <p>Live work-email checks are unavailable in the fictional rehearsal.</p> : null}
  </div>;
}
