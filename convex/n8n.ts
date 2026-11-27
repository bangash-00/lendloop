import { v } from "convex/values";
import { internalAction } from "./_generated/server";
import { internal } from "./_generated/api";
import {
  SIGNATURE_HEADER,
  TIMESTAMP_HEADER,
  signWebhookPayload,
} from "./lib/hmac";

const MAX_ATTEMPTS = 3;

export const dispatchRequestEvent = internalAction({
  args: {
    loanId: v.id("loans"),
    eventType: v.union(
      v.literal("request_created"),
      v.literal("request_approved"),
      v.literal("request_declined"),
      v.literal("loan_returned")
    ),
    toolName: v.string(),
    status: v.string(),
    startDate: v.string(),
    endDate: v.string(),
    recipientRole: v.union(v.literal("lender"), v.literal("borrower")),
  },
  handler: async (ctx, args) => {
    const webhookUrl = process.env.N8N_REQUEST_WEBHOOK_URL;
    const hmacSecret = process.env.LENDLOOP_HMAC_SECRET;
    const idempotencyKey = `${args.eventType}:${args.loanId}:${args.status}`;

    // Minimal payload: excludes owner/borrower emails, addresses, and internal Clerk IDs.
    const minimalPayload = {
      idempotencyKey,
      eventType: args.eventType,
      loanId: args.loanId,
      toolName: args.toolName,
      status: args.status,
      startDate: args.startDate,
      endDate: args.endDate,
      recipientRole: args.recipientRole,
    };

    if (!webhookUrl || !hmacSecret) {
      await ctx.runMutation(internal.loans.recordAutomationEventInternal, {
        loanId: args.loanId,
        eventType: args.eventType,
        direction: "outbound_to_n8n",
        idempotencyKey: `${idempotencyKey}:unconfigured`,
        status: "failed",
        summary: "n8n webhook skipped (missing env config)",
      });
      return { delivered: false, reason: "n8n environment variables not set" };
    }

    const rawBody = JSON.stringify(minimalPayload);
    let lastError = "Unknown error";

    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
      try {
        const timestampMs = String(Date.now());
        const signature = await signWebhookPayload(
          hmacSecret,
          timestampMs,
          rawBody
        );

        const res = await fetch(webhookUrl, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            [SIGNATURE_HEADER]: signature,
            [TIMESTAMP_HEADER]: timestampMs,
          },
          body: rawBody,
        });

        if (res.ok) {
          await ctx.runMutation(internal.loans.recordAutomationEventInternal, {
            loanId: args.loanId,
            eventType: args.eventType,
            direction: "outbound_to_n8n",
            idempotencyKey,
            status: "sent",
            summary: `Notification dispatched (${args.status})`,
          });
          return { delivered: true, attempt };
        }
        lastError = `HTTP ${res.status}`;
      } catch (err) {
        lastError = err instanceof Error ? err.message : String(err);
      }
    }

    await ctx.runMutation(internal.loans.recordAutomationEventInternal, {
      loanId: args.loanId,
      eventType: args.eventType,
      direction: "outbound_to_n8n",
      idempotencyKey: `${idempotencyKey}:failed`,
      status: "failed",
      summary: `n8n delivery failed after ${MAX_ATTEMPTS} retries (${lastError})`,
    });
    throw new Error(`n8n webhook failed after ${MAX_ATTEMPTS} retries: ${lastError}`);
  },
});
