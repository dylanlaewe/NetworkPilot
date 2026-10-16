import { describe, expect, it } from "vitest";
import type { GmailLifecycleMessage, GmailRelationshipLink } from "./types";
import {
  classifyInboundMessage,
  occurredAt,
  parseDeliveryStatus,
} from "./message-evidence";

const encoded = (value: string) => Buffer.from(value).toString("base64url");
const message = (
  id: string,
  headers: Array<{ name: string; value: string }>,
  input: Partial<GmailLifecycleMessage> = {},
): GmailLifecycleMessage => ({
  id,
  threadId: "thread-one",
  labelIds: ["INBOX"],
  historyId: "101",
  internalDate: String(Date.parse("2026-10-16T12:00:00Z")),
  payload: { mimeType: "text/plain", headers },
  ...input,
});
const link: GmailRelationshipLink = {
  operationId: "operation-one",
  gmailMessageId: "sent-one",
  gmailThreadId: "thread-one",
  rfcMessageId: "<networkpilot-one@example.invalid>",
  lifecycleState: "sent",
  lastEventAt: "2026-10-16T11:00:00Z",
};

describe("Gmail lifecycle evidence", () => {
  it("accepts only a standard permanent DSN and preserves exact linking fields", () => {
    const deliveryStatus = [
      "Reporting-MTA: dns; mx.example.invalid",
      "",
      "Original-Recipient: rfc822;person@example.invalid",
      "Final-Recipient: rfc822;person@example.invalid",
      "Action: failed",
      "Status: 5.1.1",
      "Original-Message-ID: <networkpilot-one@example.invalid>",
      "Diagnostic-Code: smtp; 550 fictional mailbox unavailable",
    ].join("\r\n");
    const parsed = parseDeliveryStatus(
      message("dsn-one", [{ name: "Content-Type", value: "multipart/report; report-type=delivery-status" }], {
        payload: {
          mimeType: "multipart/report",
          headers: [{ name: "Content-Type", value: "multipart/report; report-type=delivery-status" }],
          parts: [{ mimeType: "message/delivery-status", body: { data: encoded(deliveryStatus) } }],
        },
      }),
    );
    expect(parsed).toMatchObject({
      permanent: true,
      recipients: ["person@example.invalid"],
      originalMessageId: "<networkpilot-one@example.invalid>",
      action: "failed",
      status: "5.1.1",
    });
  });

  it("does not promote delayed or informal bounce-looking mail", () => {
    const delayed = "Final-Recipient: rfc822;person@example.invalid\r\nAction: delayed\r\nStatus: 4.2.0";
    expect(
      parseDeliveryStatus(
        message("dsn-delayed", [{ name: "Content-Type", value: "multipart/report; report-type=delivery-status" }], {
          payload: {
            mimeType: "multipart/report",
            headers: [{ name: "Content-Type", value: "multipart/report; report-type=delivery-status" }],
            parts: [{ mimeType: "message/delivery-status", body: { data: encoded(delayed) } }],
          },
        }),
      )?.permanent,
    ).toBe(false);
    expect(parseDeliveryStatus(message("ordinary", [{ name: "Subject", value: "Undeliverable maybe" }]))).toBeNull();
  });

  it("recognizes a recipient or referenced participant reply and rejects self/automatic noise", () => {
    const classify = (value: GmailLifecycleMessage) =>
      classifyInboundMessage({
        message: value,
        link,
        recipientEmail: "person@example.invalid",
        accountEmail: "operator@example.invalid",
      });
    expect(classify(message("reply-one", [{ name: "From", value: "Person <person@example.invalid>" }])).kind).toBe("reply");
    expect(
      classify(
        message("assistant-reply", [
          { name: "From", value: "Assistant <assistant@example.invalid>" },
          { name: "In-Reply-To", value: "<networkpilot-one@example.invalid>" },
        ]),
      ).kind,
    ).toBe("reply");
    expect(classify(message("self", [{ name: "From", value: "operator@example.invalid" }])).kind).toBe("ignored");
    expect(
      classify(
        message("vacation", [
          { name: "From", value: "person@example.invalid" },
          { name: "Auto-Submitted", value: "auto-replied" },
        ]),
      ).kind,
    ).toBe("ignored");
  });

  it("keeps unrelated participants uncertain and clamps provider clock skew", () => {
    const uncertain = classifyInboundMessage({
      message: message("other", [{ name: "From", value: "other@example.invalid" }]),
      link,
      recipientEmail: "person@example.invalid",
      accountEmail: "operator@example.invalid",
    });
    expect(uncertain.kind).toBe("uncertain");
    const observedAt = new Date("2026-10-16T12:00:00Z");
    expect(
      occurredAt(
        message("future", [], { internalDate: String(observedAt.getTime() + 60 * 60_000) }),
        observedAt,
      ),
    ).toEqual(observedAt);
  });
});
