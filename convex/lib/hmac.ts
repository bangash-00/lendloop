export const SIGNATURE_HEADER = "x-lendloop-signature";
export const TIMESTAMP_HEADER = "x-lendloop-timestamp";
export const MAX_TIMESTAMP_SKEW_MS = 5 * 60 * 1000;

const encoder = new TextEncoder();

function toHex(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let out = "";
  for (let i = 0; i < bytes.length; i++) {
    out += bytes[i].toString(16).padStart(2, "0");
  }
  return out;
}

/**
 * Constant-time string equality check to prevent timing side-channel leaks.
 */
export function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let mismatch = 0;
  for (let i = 0; i < a.length; i++) {
    mismatch |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return mismatch === 0;
}

/**
 * Computes HMAC-SHA256 over `${timestamp}.${rawBody}`.
 */
export async function signWebhookPayload(
  secret: string,
  timestampMs: string,
  rawBody: string
): Promise<string> {
  if (!secret || secret.length < 16) {
    throw new Error("LendLoop HMAC secret must be at least 16 characters.");
  }
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const canonical = `${timestampMs}.${rawBody}`;
  const sig = await crypto.subtle.sign("HMAC", key, encoder.encode(canonical));
  return `v1=${toHex(sig)}`;
}

export interface VerifySignatureResult {
  ok: boolean;
  reason?: string;
}

/**
 * Verifies incoming HMAC-SHA256 signature and timestamp freshness window.
 */
export async function verifyWebhookSignature(params: {
  secret: string;
  signatureHeader: string | null;
  timestampHeader: string | null;
  rawBody: string;
  nowMs?: number;
  maxSkewMs?: number;
}): Promise<VerifySignatureResult> {
  const {
    secret,
    signatureHeader,
    timestampHeader,
    rawBody,
    nowMs = Date.now(),
    maxSkewMs = MAX_TIMESTAMP_SKEW_MS,
  } = params;

  if (!secret || secret.length < 16) {
    return { ok: false, reason: "Server HMAC secret is not configured" };
  }
  if (!signatureHeader || !timestampHeader) {
    return { ok: false, reason: "Missing signature or timestamp headers" };
  }

  const parsedTs = Number(timestampHeader);
  if (!Number.isFinite(parsedTs)) {
    return { ok: false, reason: "Invalid timestamp header" };
  }
  if (Math.abs(nowMs - parsedTs) > maxSkewMs) {
    return { ok: false, reason: "Timestamp outside replay protection window" };
  }

  const expected = await signWebhookPayload(secret, timestampHeader, rawBody);
  if (!constantTimeEqual(signatureHeader, expected)) {
    return { ok: false, reason: "Invalid HMAC signature" };
  }

  return { ok: true };
}
