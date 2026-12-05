import { requireOwner } from "@/infrastructure/personal/owner-request";
import { openPrivateWorkspace, ownerSessionIsValid, privateWorkspaceEnabled } from "@/infrastructure/personal/owner-store";
import { readProfile } from "@/infrastructure/personal/profile-storage";
import { aiSearchSetup, generateAISearchProposal } from "@/infrastructure/personal/ai-search";

const generating = new Set<string>();
const reply = (value: object, status = 200) => Response.json(value, { status, headers: { "Cache-Control": "private, no-store" } });

export async function POST(request: Request) {
  if (!privateWorkspaceEnabled()) return new Response(null, { status: 404 });
  let owner: Awaited<ReturnType<typeof requireOwner>>;
  try {
    owner = await requireOwner(true);
  } catch {
    return reply({ error: "Sign in to use AI search." }, 403);
  }
  let version: number;
  try {
    const length = Number(request.headers.get("content-length"));
    if (request.headers.get("content-type") !== "application/json" ||
        !Number.isSafeInteger(length) || length < 1 || length > 256)
      return reply({ error: "Review what will be shared before generating a proposal." }, 400);
    const body = await request.text();
    if (body.length > 256) return reply({ error: "Invalid proposal request." }, 400);
    const claim: unknown = JSON.parse(body);
    if (typeof claim !== "object" || claim === null || !("version" in claim) || typeof claim.version !== "number" ||
        !Number.isSafeInteger(claim.version) || !("consent" in claim) || claim.consent !== true)
      return reply({ error: "Review what will be shared before generating a proposal." }, 400);
    version = claim.version;
  } catch {
    return reply({ error: "Invalid proposal request." }, 400);
  }
  if (generating.has(owner.name)) return reply({ error: "A proposal is already being generated." }, 409);
  generating.add(owner.name);
  try {
    const db = openPrivateWorkspace(owner.name, "read");
    try {
      const setup = aiSearchSetup(readProfile(db));
      if (setup.state !== "ready")
        return reply({ error: "Check your saved profile and model setup in Personal Info." }, 409);
      if (setup.version !== version)
        return reply({ error: "Personal Info changed. Reload to review your updated details." }, 409);
      // Keep this request read-only across the async provider call, then recheck owner and profile.
      const result = await generateAISearchProposal({ evidence: setup.evidence });
      if (!ownerSessionIsValid(db, owner.token) || readProfile(db)?.version !== version)
        return reply({ error: "The profile or session changed. Reload to review your details." }, 409);
      if ("error" in result) return reply(result, 502);
      return reply(result);
    } finally {
      db.close();
    }
  } catch {
    return reply({ error: "AI search is temporarily unavailable. You can still find people manually." }, 503);
  } finally {
    generating.delete(owner.name);
  }
}
