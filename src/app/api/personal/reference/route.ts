import { requireOwner } from "@/infrastructure/personal/owner-request";
import { privateWorkspaceEnabled } from "@/infrastructure/personal/owner-store";
import { personalReferenceCatalog } from "@/domain/candidates/reference-catalog";

export async function GET(request: Request) {
  if (privateWorkspaceEnabled()) {
    try {
      await requireOwner();
    } catch {
      return new Response(null, { status: 401 });
    }
  } else if (process.env.NETWORKPILOT_PERSONAL_LIVE_DISCOVERY !== "true") {
    return new Response(null, { status: 404 });
  }
  const params = new URL(request.url).searchParams;
  const kind = params.get("kind");
  const query = params.get("q") ?? "";
  if ((kind !== "title" && kind !== "company" && kind !== "industry") || query.length > 160) return new Response(null, {status: 400});
  return Response.json(personalReferenceCatalog(kind, query, Number(params.get("offset") ?? 0)), {
    headers: {"Cache-Control": "private, max-age=300"},
  });
}
