import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

export const TOOL_CATEGORIES = v.union(
  v.literal("power-tools"),
  v.literal("garden"),
  v.literal("kitchen"),
  v.literal("camping"),
  v.literal("electronics"),
  v.literal("automotive"),
  v.literal("other")
);

export const TOOL_CONDITIONS = v.union(
  v.literal("like-new"),
  v.literal("good"),
  v.literal("fair")
);

export const TOOL_AVAILABILITY = v.union(
  v.literal("available"),
  v.literal("borrowed"),
  v.literal("unavailable")
);

export const LOAN_STATUS = v.union(
  v.literal("pending"),
  v.literal("approved"),
  v.literal("declined"),
  v.literal("returned"),
  v.literal("cancelled")
);

export const AUTOMATION_EVENT_TYPE = v.union(
  v.literal("request_created"),
  v.literal("request_approved"),
  v.literal("request_declined"),
  v.literal("request_cancelled"),
  v.literal("loan_returned"),
  v.literal("overdue_reminder"),
  v.literal("workflow_error")
);

export default defineSchema({
  users: defineTable({
    clerkId: v.string(),
    displayName: v.string(),
    contactChannel: v.optional(v.string()),
    role: v.union(v.literal("user"), v.literal("admin")),
    trustedLender: v.boolean(),
    createdAt: v.number(),
  }).index("by_clerk_id", ["clerkId"]),

  tools: defineTable({
    name: v.string(),
    category: TOOL_CATEGORIES,
    condition: TOOL_CONDITIONS,
    shortDescription: v.string(),
    ownerId: v.id("users"),
    availabilityStatus: TOOL_AVAILABILITY,
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_owner", ["ownerId"])
    .index("by_category", ["category"])
    .index("by_status", ["availabilityStatus"]),

  loans: defineTable({
    toolId: v.id("tools"),
    ownerId: v.id("users"),
    borrowerId: v.id("users"),
    startDate: v.string(), // ISO YYYY-MM-DD
    endDate: v.string(),   // ISO YYYY-MM-DD
    status: LOAN_STATUS,
    notes: v.optional(v.string()),
    overdueReminderCount: v.number(),
    lastReminderAt: v.optional(v.number()),
    lastAutomationSummary: v.optional(v.string()),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_tool", ["toolId"])
    .index("by_owner", ["ownerId"])
    .index("by_borrower", ["borrowerId"])
    .index("by_status", ["status"])
    .index("by_status_end_date", ["status", "endDate"]),

  automationEvents: defineTable({
    loanId: v.optional(v.id("loans")),
    eventType: AUTOMATION_EVENT_TYPE,
    direction: v.union(
      v.literal("outbound_to_n8n"),
      v.literal("inbound_from_n8n")
    ),
    idempotencyKey: v.string(),
    status: v.union(
      v.literal("sent"),
      v.literal("acknowledged"),
      v.literal("failed")
    ),
    summary: v.string(),
    createdAt: v.number(),
  })
    .index("by_loan", ["loanId"])
    .index("by_idempotency_key", ["idempotencyKey"]),
});
