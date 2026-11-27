# LendLoop — Neighborhood Tool-Lending Board

> **Borrow what you need. Lend what you don't.**

LendLoop is a neighborhood tool-lending application built with **Next.js (App Router)**, **TypeScript**, **Clerk**, **Convex**, and **n8n**. Neighbors can browse an anonymized public catalog of available tools, sign in via Clerk to list gear, request date ranges, approve/decline/return loans, and receive automated alerts and daily overdue reminders backed by signed, idempotent n8n workflows.

---

## Architecture Overview

```
Browser (Next.js App Router + Clerk)
   │
   ├── Public `/` ──▶ Convex query `tools:listPublicAvailable`
   │                  (strictly returns `{ _id, name, category }` only)
   │
   └── Auth `/workspace` (Clerk JWT)
          │
          ├── Convex Queries/Mutations (`tools:*`, `loans:*`, `users:*`)
          │      └── Enforces RBAC (`user` vs `admin`) inside Convex server handlers
          │
          ├── Outbound Webhook Action (`n8n:dispatchRequestEvent`)
          │      └── Signs minimal payload with `X-LendLoop-Signature` (HMAC-SHA256)
          │          + `X-LendLoop-Timestamp` → POST `/webhook/lendloop/request-event`
          │
          └── Inbound Convex HTTP Router (`convex/http.ts`)
                 ├── `GET  /api/n8n/overdue-loans`   (HMAC verified)
                 ├── `POST /api/n8n/reminder-status` (HMAC verified + `idempotencyKey` dedup)
                 └── `POST /api/n8n/error-report`    (HMAC verified failure visibility)
```

---

## Local Setup Guide

### 1. Prerequisites
- Node.js 20+ and npm
- Docker + Docker Compose (for self-hosted n8n)
- A Clerk application (with a JWT template named **`convex`**)
- A Convex project (`npx convex dev`)

### 2. Configure Environment Variables
Copy the example environment file and fill in your credentials:

```bash
cp .env.example .env.local
```

Generate a strong bidirectional webhook secret:

```bash
openssl rand -hex 32
```

Set the same `LENDLOOP_HMAC_SECRET` in:
1. `.env.local` / Docker Compose shell environment (consumed by n8n via `$env.LENDLOOP_HMAC_SECRET`)
2. Convex deployment environment variables:
   ```bash
   npx convex env set CLERK_JWT_ISSUER_DOMAIN "https://your-instance.clerk.accounts.dev"
   npx convex env set LENDLOOP_HMAC_SECRET "<your-32-byte-hex-secret>"
   npx convex env set N8N_REQUEST_WEBHOOK_URL "http://localhost:5678/webhook/lendloop/request-event"
   # Optional: comma-separated Clerk user IDs promoted to admin server-side
   npx convex env set ADMIN_CLERK_IDS "user_2abc..."
   ```

### 3. Start Convex & Seed Demo Data

```bash
npm install
npx convex dev
```

In a second terminal (once `npx convex dev` syncs schema & codegen):

```bash
npx convex run seed:seedDemo
```

### 4. Start Self-Hosted n8n via Docker Compose

```bash
docker compose up -d
```

Open n8n at `http://localhost:5678`, then import the three exported workflows from `n8n/workflows/`:
1. `n8n/workflows/error-handler.json` *(import first so other workflows link to it cleanly)*
2. `n8n/workflows/request-notification.json`
3. `n8n/workflows/overdue-reminders.json`

Activate all three workflows. **Zero secrets are stored inside the JSON exports** — every secret is injected via Docker runtime environment variables (`{{$env.LENDLOOP_HMAC_SECRET}}`, `{{$env.CONVEX_SITE_URL}}`, `{{$env.NOTIFICATION_WEBHOOK_URL}}`).

### 5. Run Next.js & Verification Suite

```bash
npm run dev
# Verification commands
npm run typecheck
npm test
npm run lint
npm run build
```

---

## Security & Data-Minimization Decisions

1. **Public Endpoint Privacy Boundary (`convex/tools.ts:listPublicAvailable`)**:
   - The unauthenticated homepage query maps records through `toPublicToolView()` inside Convex before returning over the network, exposing **only `{ _id, name, category }`** for `available` tools. Owner IDs, display names, conditions, and notes never leave the server for unauthenticated callers.
2. **Server-Enforced RBAC (`convex/lib/auth.ts`, `convex/lib/domain.ts`)**:
   - Client arguments are never trusted for identity or role. Every protected query/mutation derives the caller from `ctx.auth.getUserIdentity()`.
   - Admin promotion happens exclusively via server env `ADMIN_CLERK_IDS` (checked inside `ensureCurrentUser`), never from client mutation arguments.
   - `user` accounts can only edit/delete their own listings, cancel their own pending requests, or approve/decline/return requests for tools they own.
   - `admin` accounts can remove any non-active listing, inspect all loans (`listAllLoansForAdmin`), and grant/revoke the `Trusted Lender` badge (`setTrustedLender`).
3. **Bidirectional Webhook Authentication (`convex/lib/hmac.ts`)**:
   - Every request between Convex and n8n carries `X-LendLoop-Timestamp` and `X-LendLoop-Signature: v1=<hex(HMAC-SHA256(secret, timestamp + "." + body))>`.
   - Both sides verify signatures using constant-time string comparison and enforce a strict **±5-minute replay protection window**.
4. **Data Minimization in n8n Payloads**:
   - Outbound request notifications transmit only `loanId`, `eventType`, `toolName`, `status`, date window, `recipientRole`, and `idempotencyKey` — avoiding raw personal emails or street addresses in workflow execution logs.
5. **Idempotent Write-Backs & Visible Failure Handling**:
   - Daily overdue reminders attach a deterministic `idempotencyKey` (`overdue:<loanId>:<YYYY-MM-DD>`), enforced by the `by_idempotency_key` index in `automationEvents`. Re-deliveries return `{ alreadyProcessed: true }` without double-incrementing `overdueReminderCount`.
   - Convex actions retry outbound calls 3 times and persist delivery failures to `automationEvents`; n8n HTTP nodes configure `retryOnFail: true` (`maxTries: 3`) and route unhandled failures through `LendLoop - Error Handler` to `/api/n8n/error-report`.

---

## What I Would Change for Production

1. **Secrets & Key Rotation**: Store `LENDLOOP_HMAC_SECRET` in AWS Secrets Manager / Doppler with dual-key rotation (`v1`, `v2` signature verification) instead of a single static secret.
2. **Real User Notification Routing via Clerk/Resend**: Resolve recipient email/push tokens lazily inside a dedicated delivery action or encrypted token store rather than broadcasting to a single neighborhood webhook sink, keeping PII out of n8n execution history.
3. **Edge Rate Limiting & Abuse Protection**: Place Convex HTTP actions behind an API gateway or Cloudflare Worker enforcing per-IP rate limits and WAF rules on `/api/n8n/*`.
4. **Timezone-Aware Scheduling & Escalation**: Store each user's IANA timezone and trigger overdue reminders in local morning hours, escalating after N days overdue with lender copy.
5. **End-to-End Integration & CI Pipeline**: Add ephemeral Convex/Clerk test fixtures in GitHub Actions to execute full Playwright user-flow tests alongside `vitest` unit/security tests before deployment.
