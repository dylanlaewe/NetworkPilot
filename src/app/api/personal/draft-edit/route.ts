import { z } from "zod";
import { applyDraftEditPlan, parseDraftEditInstruction } from "@/application/personal-profile/draft-edit-plan";
import { proposeDraftEditPlan } from "@/infrastructure/personal/ai-draft-edit";
import { requireOwner } from "@/infrastructure/personal/owner-request";
import { openPrivateWorkspace, ownerSessionIsValid, privateWorkspaceEnabled } from "@/infrastructure/personal/owner-store";
import { inspectPersonalDraftForEdit, openPersonalLive } from "@/infrastructure/sqlite/personal-live-discovery";

const inputShape = z.strictObject({
  candidateId: z.string().min(1).max(256),
  snapshotId: z.string().regex(/^command-center:[a-f0-9]{64}$/),
  revision: z.string().regex(/^(?:[a-f0-9]{64})?$/),
  subject: z.string().max(64),
  body: z.string().min(1).max(15_000),
  instruction: z.string().max(350),
  consent: z.literal(true),
});
const running = new Set<string>();
const respond = (data: object, status = 200) => Response.json(data, { status, headers: { "Cache-Control": "private, no-store" } });

export async function POST(request: Request) {
  if (!privateWorkspaceEnabled()) return new Response(null, { status: 404 });
  let owner: Awaited<ReturnType<typeof requireOwner>>;
  try {
    owner = await requireOwner(true);
  } catch {
    return respond({ error: "Sign in to preview a draft edit." }, 403);
  }
  const length = Number(request.headers.get("content-length"));
  if (request.headers.get("content-type") !== "application/json" ||
      !Number.isSafeInteger(length) || length <= 0 || length > 64_000)
    return respond({ error: "This edit request exceeds the preview limit." }, 400);
  let data: z.infer<typeof inputShape>;
  try {
    data = inputShape.parse(await request.json());
  } catch {
    return respond({ error: "Check the instruction and confirm what will be shared." }, 400);
  }
  const instruction = parseDraftEditInstruction(data.instruction);
  if (!instruction)
    return respond({ error: "Enter a short wording instruction without addresses, phone numbers, links, or keys." }, 400);
  if (running.has(owner.name)) return respond({ error: "A draft edit preview is already running." }, 409);
  running.add(owner.name);
  try {
    const inspect = () => {
      const local = openPersonalLive(true);
      try {
        const review = inspectPersonalDraftForEdit(local, data);
        return { intent: review.personalDraftChoice?.intent ?? "peer", recipient: review.recipientEmail };
      } finally { local.close(); }
    };
    const original = inspect();
    const subjectHints = { recruiter: "Hiring updates", peer: "A question about your work", leadership: "Career advice", referral: "A referral question" } as const;
    const result = await proposeDraftEditPlan({
      instruction,
      intent: original.intent,
      hasSubject: data.subject.length > subjectHints[original.intent].length,
      hasClosing: /\n\n(?:Thanks|Thank you),\n[^\n]+$/.test(data.body),
    });
    if ("error" in result) return respond(result, 502);
    const db = openPrivateWorkspace(owner.name, "read");
    try {
      if (!ownerSessionIsValid(db, owner.token)) return respond({ error: "Your session expired. Sign in again before previewing an edit." }, 409);
    } finally { db.close(); }
    if (inspect().recipient !== original.recipient)
      return respond({ error: "The recipient changed. Reopen the draft before previewing an edit." }, 409);
    const copy = applyDraftEditPlan({ subject: data.subject, body: data.body }, subjectHints[original.intent], result.output);
    return respond({ copy });
  } catch (error) {
    const code = error instanceof Error ? error.message : "";
    if (code === "personal-apollo-draft-stale")
      return respond({ error: "This draft changed. Reopen it before previewing an edit." }, 409);
    return respond({ error: "No safe wording change was available for that instruction. Your draft is unchanged." }, 422);
  } finally {
    running.delete(owner.name);
  }
}
