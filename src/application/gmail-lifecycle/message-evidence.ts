import type {
  GmailLifecycleMessage,
  GmailMessageHeader,
  GmailMessagePart,
  GmailRelationshipLink,
} from "./types";

const normalized = (value: string) => value.trim().toLowerCase();

export function messageHeaders(message: GmailLifecycleMessage) {
  const headers = new Map<string, string[]>();
  for (const header of message.payload.headers ?? []) {
    const name = normalized(header.name);
    headers.set(name, [...(headers.get(name) ?? []), header.value.trim()]);
  }
  return headers;
}

export function firstHeader(
  headers: Map<string, string[]>,
  name: string,
): string | null {
  return headers.get(normalized(name))?.[0] ?? null;
}

export function emailAddresses(value: string | null): string[] {
  if (!value) return [];
  const bracketed = [...value.matchAll(/<([^<>\s]+@[^<>\s]+)>/g)].map(
    (match) => match[1]!,
  );
  const bare = value
    .replace(/<[^<>]+>/g, " ")
    .split(/[;,\s]+/)
    .filter((part) => /^[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+$/.test(part));
  return [...new Set([...bracketed, ...bare].map(normalized))];
}

function parts(part: GmailMessagePart): GmailMessagePart[] {
  return [part, ...(part.parts ?? []).flatMap(parts)];
}

function decodeBody(part: GmailMessagePart): string | null {
  if (!part.body?.data) return null;
  try {
    return Buffer.from(part.body.data, "base64url").toString("utf8");
  } catch {
    return null;
  }
}

function unfoldedFields(value: string): Map<string, string[]> {
  const fields = new Map<string, string[]>();
  const unfolded = value.replace(/\r?\n[ \t]+/g, " ");
  for (const line of unfolded.split(/\r?\n/)) {
    const separator = line.indexOf(":");
    if (separator <= 0) continue;
    const name = normalized(line.slice(0, separator));
    const field = line.slice(separator + 1).trim();
    fields.set(name, [...(fields.get(name) ?? []), field]);
  }
  return fields;
}

const dsnRecipient = (value: string) =>
  normalized(value.includes(";") ? value.slice(value.indexOf(";") + 1) : value);

export interface ParsedDsn {
  permanent: boolean;
  recipients: readonly string[];
  originalMessageId: string | null;
  action: string | null;
  status: string | null;
  diagnostic: string | null;
}

export function parseDeliveryStatus(message: GmailLifecycleMessage): ParsedDsn | null {
  const headers = messageHeaders(message);
  const contentType = firstHeader(headers, "content-type")?.toLowerCase() ?? "";
  const allParts = parts(message.payload);
  const reports = allParts.filter(
    (part) => normalized(part.mimeType ?? "") === "message/delivery-status",
  );
  if (!reports.length && !contentType.includes("report-type=delivery-status")) {
    return null;
  }

  const fields = reports
    .map(decodeBody)
    .filter((value): value is string => Boolean(value))
    .map(unfoldedFields);
  const values = (name: string) =>
    fields.flatMap((field) => field.get(name) ?? []);
  const action = values("action").find(Boolean)?.toLowerCase() ?? null;
  const status = values("status").find(Boolean)?.toLowerCase() ?? null;
  const recipients = [
    ...values("original-recipient"),
    ...values("final-recipient"),
    ...(firstHeader(headers, "x-failed-recipients")?.split(",") ?? []),
  ]
    .map(dsnRecipient)
    .filter(Boolean);
  const returned = allParts.find(
    (part) => normalized(part.mimeType ?? "") === "message/rfc822",
  );
  const returnedHeaders = returned?.headers ?? [];
  const returnedMessageId = returnedHeaders.find(
    (header) => normalized(header.name) === "message-id",
  )?.value;
  const originalMessageId =
    values("original-message-id").find(Boolean) ?? returnedMessageId ?? null;
  const diagnostic = values("diagnostic-code").find(Boolean) ?? null;
  return {
    permanent: action === "failed" && Boolean(status?.startsWith("5.")),
    recipients: [...new Set(recipients)],
    originalMessageId: originalMessageId?.trim() ?? null,
    action,
    status,
    diagnostic,
  };
}

export function isAutomatedNoise(message: GmailLifecycleMessage): boolean {
  const headers = messageHeaders(message);
  const autoSubmitted = normalized(firstHeader(headers, "auto-submitted") ?? "");
  const precedence = normalized(firstHeader(headers, "precedence") ?? "");
  const from = emailAddresses(firstHeader(headers, "from"));
  return (
    (Boolean(autoSubmitted) && autoSubmitted !== "no") ||
    ["bulk", "junk", "list"].includes(precedence) ||
    headers.has("list-id") ||
    headers.has("x-autoreply") ||
    headers.has("x-autorespond") ||
    from.some((address) =>
      /(^|[._-])(mailer-daemon|postmaster|no-?reply|do-?not-?reply)([._@-]|$)/i.test(
        address,
      ),
    )
  );
}

export function outboundIdentity(message: GmailLifecycleMessage) {
  const headers = messageHeaders(message);
  return {
    recipients: emailAddresses(firstHeader(headers, "to")),
    subject: firstHeader(headers, "subject")?.trim() ?? "",
    rfcMessageId: firstHeader(headers, "message-id")?.trim() ?? null,
  };
}

export type InboundClassification =
  | { kind: "reply"; from: string; evidence: Record<string, unknown> }
  | { kind: "uncertain"; from: string; evidence: Record<string, unknown> }
  | { kind: "ignored" };

export function classifyInboundMessage(input: {
  message: GmailLifecycleMessage;
  link: GmailRelationshipLink;
  recipientEmail: string;
  accountEmail: string;
}): InboundClassification {
  const { message, link } = input;
  if (message.threadId !== link.gmailThreadId) return { kind: "ignored" };
  if (message.id === link.gmailMessageId || message.labelIds.includes("SENT")) {
    return { kind: "ignored" };
  }
  const headers = messageHeaders(message);
  const from = emailAddresses(firstHeader(headers, "from"))[0] ?? "";
  if (!from || from === normalized(input.accountEmail) || isAutomatedNoise(message)) {
    return { kind: "ignored" };
  }
  const inReplyTo = firstHeader(headers, "in-reply-to")?.trim() ?? null;
  const references = firstHeader(headers, "references") ?? "";
  const referencesOwned = Boolean(
    link.rfcMessageId &&
      (inReplyTo === link.rfcMessageId || references.includes(link.rfcMessageId)),
  );
  const evidence = {
    fromDomain: from.split("@")[1] ?? "unknown",
    recipientMatched: from === normalized(input.recipientEmail),
    referencesOwned,
  };
  if (from === normalized(input.recipientEmail) || referencesOwned) {
    return { kind: "reply", from, evidence };
  }
  return { kind: "uncertain", from, evidence };
}

export function occurredAt(message: GmailLifecycleMessage, observedAt: Date): Date {
  const milliseconds = Number(message.internalDate);
  if (!Number.isFinite(milliseconds)) return observedAt;
  const providerTime = new Date(milliseconds);
  return providerTime.getTime() > observedAt.getTime() + 5 * 60_000
    ? observedAt
    : providerTime;
}

export function safeDsnEvidence(dsn: ParsedDsn) {
  return {
    action: dsn.action,
    status: dsn.status,
    diagnostic:
      dsn.diagnostic
        ?.replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, "[redacted-email]")
        .slice(0, 240) ?? null,
    recipientCount: dsn.recipients.length,
    originalMessageIdMatched: Boolean(dsn.originalMessageId),
  };
}

export function header(
  headers: readonly GmailMessageHeader[] | undefined,
  name: string,
) {
  return headers?.find((item) => normalized(item.name) === normalized(name))
    ?.value;
}
