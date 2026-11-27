import { describe, expect, it } from "vitest";
import {
  constantTimeEqual,
  signWebhookPayload,
  verifyWebhookSignature,
} from "../convex/lib/hmac";

const TEST_SECRET = "0123456789abcdef0123456789abcdef";

describe("Bidirectional n8n Webhook HMAC Signing & Verification", () => {
  it("signs and verifies a valid payload within timestamp window", async () => {
    const now = 1_760_000_000_000;
    const rawBody = JSON.stringify({ loanId: "loan_123", status: "approved" });
    const sig = await signWebhookPayload(TEST_SECRET, String(now), rawBody);

    expect(sig.startsWith("v1=")).toBe(true);
    const res = await verifyWebhookSignature({
      secret: TEST_SECRET,
      signatureHeader: sig,
      timestampHeader: String(now),
      rawBody,
      nowMs: now + 30_000,
    });
    expect(res).toEqual({ ok: true });
  });

  it("rejects tampered payloads", async () => {
    const now = 1_760_000_000_000;
    const rawBody = JSON.stringify({ loanId: "loan_123", status: "approved" });
    const sig = await signWebhookPayload(TEST_SECRET, String(now), rawBody);

    const res = await verifyWebhookSignature({
      secret: TEST_SECRET,
      signatureHeader: sig,
      timestampHeader: String(now),
      rawBody: JSON.stringify({ loanId: "loan_123", status: "returned" }),
      nowMs: now + 1000,
    });
    expect(res.ok).toBe(false);
    expect(res.reason).toContain("Invalid HMAC");
  });

  it("rejects replayed requests outside the 5-minute skew window", async () => {
    const oldTs = 1_760_000_000_000;
    const rawBody = "GET:/api/n8n/overdue-loans";
    const sig = await signWebhookPayload(TEST_SECRET, String(oldTs), rawBody);

    const res = await verifyWebhookSignature({
      secret: TEST_SECRET,
      signatureHeader: sig,
      timestampHeader: String(oldTs),
      rawBody,
      nowMs: oldTs + 6 * 60 * 1000,
    });
    expect(res.ok).toBe(false);
    expect(res.reason).toContain("replay protection");
  });

  it("rejects missing headers and performs constant-time string comparison", async () => {
    const missing = await verifyWebhookSignature({
      secret: TEST_SECRET,
      signatureHeader: null,
      timestampHeader: null,
      rawBody: "{}",
    });
    expect(missing.ok).toBe(false);
    expect(constantTimeEqual("v1=abc", "v1=abc")).toBe(true);
    expect(constantTimeEqual("v1=abc", "v1=abd")).toBe(false);
    expect(constantTimeEqual("v1=abc", "v1=abcd")).toBe(false);
  });
});
