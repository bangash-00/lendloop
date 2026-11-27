import { httpRouter } from "convex/server";
import { httpAction } from "./_generated/server";
import { internal } from "./_generated/api";
import { Id } from "./_generated/dataModel";
import {
  SIGNATURE_HEADER,
  TIMESTAMP_HEADER,
  verifyWebhookSignature,
} from "./lib/hmac";

const http = httpRouter();

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

async function authorizeN8nRequest(
  request: Request,
  rawBodyForSignature: string
): Promise<Response | null> {
  const secret = process.env.LENDLOOP_HMAC_SECRET ?? "";
  const result = await verifyWebhookSignature({
    secret,
    signatureHeader: request.headers.get(SIGNATURE_HEADER),
    timestampHeader: request.headers.get(TIMESTAMP_HEADER),
    rawBody: rawBodyForSignature,
  });

  if (!result.ok) {
    return jsonResponse({ error: result.reason ?? "Unauthorized" }, 401);
  }
  return null;
}

/**
 * GET /api/n8n/overdue-loans?date=YYYY-MM-DD
 * Returns minimal overdue loan fields for daily n8n reminder workflow.
 * Signature is computed over `${timestamp}.GET:/api/n8n/overdue-loans`.
 */
http.route({
  path: "/api/n8n/overdue-loans",
  method: "GET",
  handler: httpAction(async (ctx, request) => {
    const authError = await authorizeN8nRequest(
      request,
      "GET:/api/n8n/overdue-loans"
    );
    if (authError) return authError;

    const url = new URL(request.url);
    const todayIsoDate =
      url.searchParams.get("date") ?? new Date().toISOString().slice(0, 10);

    const overdueLoans = await ctx.runQuery(
      internal.loans.getOverdueLoansInternal,
      { todayIsoDate }
    );

    return jsonResponse({
      date: todayIsoDate,
      count: overdueLoans.length,
      loans: overdueLoans,
    });
  }),
});

/**
 * POST /api/n8n/reminder-status
 * Idempotent write-back from n8n after reminder dispatch.
 */
http.route({
  path: "/api/n8n/reminder-status",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    const rawBody = await request.text();
    const authError = await authorizeN8nRequest(request, rawBody);
    if (authError) return authError;

    let body: {
      loanId?: string;
      idempotencyKey?: string;
      channel?: string;
      summary?: string;
    };
    try {
      body = JSON.parse(rawBody);
    } catch {
      return jsonResponse({ error: "Invalid JSON body" }, 400);
    }

    if (!body.loanId || !body.idempotencyKey) {
      return jsonResponse(
        { error: "loanId and idempotencyKey are required" },
        400
      );
    }

    const result = await ctx.runMutation(
      internal.loans.recordAutomationEventInternal,
      {
        loanId: body.loanId as Id<"loans">,
        eventType: "overdue_reminder",
        direction: "inbound_from_n8n",
        idempotencyKey: body.idempotencyKey,
        status: "acknowledged",
        summary: body.summary?.slice(0, 120) ?? "Reminder sent",
      }
    );

    return jsonResponse(result, 200);
  }),
});

/**
 * POST /api/n8n/error-report
 * Receives structured failure events from n8n Error Workflow so runs never fail silently.
 */
http.route({
  path: "/api/n8n/error-report",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    const rawBody = await request.text();
    const authError = await authorizeN8nRequest(request, rawBody);
    if (authError) return authError;

    let body: {
      loanId?: string;
      idempotencyKey?: string;
      workflowName?: string;
      errorMessage?: string;
    };
    try {
      body = JSON.parse(rawBody);
    } catch {
      return jsonResponse({ error: "Invalid JSON body" }, 400);
    }

    const key =
      body.idempotencyKey ??
      `err:${body.workflowName ?? "n8n"}:${Date.now()}`;

    const result = await ctx.runMutation(
      internal.loans.recordAutomationEventInternal,
      {
        ...(body.loanId ? { loanId: body.loanId as Id<"loans"> } : {}),
        eventType: "workflow_error",
        direction: "inbound_from_n8n",
        idempotencyKey: key,
        status: "failed",
        summary: `${body.workflowName ?? "Workflow"} error: ${
          body.errorMessage ?? "unknown"
        }`.slice(0, 140),
      }
    );

    return jsonResponse(result, 200);
  }),
});

export default http;
