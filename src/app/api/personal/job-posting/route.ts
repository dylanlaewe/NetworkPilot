import { privateWorkspaceEnabled } from "@/infrastructure/personal/owner-store";
import { requireOwner } from "@/infrastructure/personal/owner-request";
import { jobPostingEndpoint, loadJobPosting } from "@/infrastructure/personal/job-posting";

const awaiting = new Set<string>();
const reply = (value: object, status = 200) => Response.json(value, { status, headers: { "Cache-Control": "private, no-store" } });

export async function POST(request: Request) {
  if (!privateWorkspaceEnabled()) return new Response(null, { status: 404 });
  const owner = await requireOwner(true).catch(() => undefined);
  if (!owner) return reply({ error: "Sign in to load a posting." }, 403);
  const size = Number(request.headers.get("content-length"));
  if (!Number.isSafeInteger(size) || size < 1 || size > 4096 || request.headers.get("content-type") !== "application/json")
    return reply({ error: "Paste a job link or enter the job details below." }, 400);
  const input = await request.json().catch(() => null) as { url?: unknown } | null;
  if (typeof input?.url !== "string") return reply({ error: "Paste a job link or enter the job details below." }, 400);
  if (awaiting.has(owner.name)) return reply({ error: "A posting is already loading." }, 409);
  awaiting.add(owner.name);
  try {
    if (process.env.NETWORKPILOT_PERSONAL_MOCK === "true") {
      const endpoint = jobPostingEndpoint(input.url.trim());
      if (endpoint?.kind === "greenhouse" && endpoint.url.pathname === "/v1/boards/networkpilot-fixture/jobs/100")
        return reply({ posting: { title: "Product Analyst", company: "Fictional Research Lab", description: "Build reports and analyze product usage." } });
      if (endpoint?.kind === "greenhouse" && endpoint.url.pathname === "/v1/boards/networkpilot-fixture/jobs/101")
        return reply({ posting: { title: "Business Operations Analyst", company: "Fictional Cedar College", description: "Use service data to improve how the college runs its campus operations." } });
      if (endpoint) return reply({ error: "This rehearsal loads the example posting only. Paste other job details below." }, 422);
    }
    const result = await loadJobPosting(input.url);
    return reply(result, result.posting ? 200 : 422);
  } finally { awaiting.delete(owner.name); }
}
