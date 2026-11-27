import { v } from "convex/values";
import {
  internalMutation,
  internalQuery,
  mutation,
  query,
} from "./_generated/server";
import { internal } from "./_generated/api";
import { requireAdmin, requireCurrentUser } from "./lib/auth";
import {
  canCancelLoan,
  canManageIncomingLoan,
  computeDaysOverdue,
  datesOverlap,
  formatRelativeActivity,
  isLoanOverdue,
  validateDateRange,
} from "./lib/domain";

export const requestBorrow = mutation({
  args: {
    toolId: v.id("tools"),
    startDate: v.string(),
    endDate: v.string(),
    notes: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const borrower = await requireCurrentUser(ctx);
    validateDateRange(args.startDate, args.endDate);

    const tool = await ctx.db.get(args.toolId);
    if (!tool) {
      throw new Error("Tool not found.");
    }
    if (tool.ownerId === borrower._id) {
      throw new Error("You cannot request to borrow your own listing.");
    }
    if (tool.availabilityStatus === "unavailable") {
      throw new Error("This tool is currently marked unavailable by its owner.");
    }

    const approvedLoans = await ctx.db
      .query("loans")
      .withIndex("by_tool", (q) => q.eq("toolId", tool._id))
      .filter((q) => q.eq(q.field("status"), "approved"))
      .collect();

    for (const active of approvedLoans) {
      if (datesOverlap(args.startDate, args.endDate, active.startDate, active.endDate)) {
        throw new Error(
          `Requested dates overlap with an approved loan (${active.startDate} to ${active.endDate}).`
        );
      }
    }

    const now = Date.now();
    const notes = args.notes?.trim().slice(0, 240);
    const loanId = await ctx.db.insert("loans", {
      toolId: tool._id,
      ownerId: tool.ownerId,
      borrowerId: borrower._id,
      startDate: args.startDate,
      endDate: args.endDate,
      status: "pending",
      ...(notes ? { notes } : {}),
      overdueReminderCount: 0,
      lastAutomationSummary: "Notification queued",
      createdAt: now,
      updatedAt: now,
    });

    await ctx.scheduler.runAfter(0, internal.n8n.dispatchRequestEvent, {
      loanId,
      eventType: "request_created",
      toolName: tool.name,
      status: "pending",
      startDate: args.startDate,
      endDate: args.endDate,
      recipientRole: "lender",
    });

    return loanId;
  },
});

export const approveRequest = mutation({
  args: { loanId: v.id("loans") },
  handler: async (ctx, args) => {
    const actor = await requireCurrentUser(ctx);
    const loan = await ctx.db.get(args.loanId);
    if (!loan) throw new Error("Loan request not found.");

    if (
      !canManageIncomingLoan(
        { _id: actor._id, role: actor.role },
        {
          _id: loan._id,
          toolId: loan.toolId,
          ownerId: loan.ownerId,
          borrowerId: loan.borrowerId,
          startDate: loan.startDate,
          endDate: loan.endDate,
          status: loan.status,
        }
      )
    ) {
      throw new Error("Forbidden: only the tool owner can approve this request.");
    }

    if (loan.status !== "pending") {
      throw new Error(`Cannot approve a loan in '${loan.status}' status.`);
    }

    const tool = await ctx.db.get(loan.toolId);
    if (!tool) throw new Error("Associated tool no longer exists.");

    const existingApproved = await ctx.db
      .query("loans")
      .withIndex("by_tool", (q) => q.eq("toolId", loan.toolId))
      .filter((q) => q.eq(q.field("status"), "approved"))
      .collect();

    for (const active of existingApproved) {
      if (datesOverlap(loan.startDate, loan.endDate, active.startDate, active.endDate)) {
        throw new Error("Dates conflict with an already approved loan on this tool.");
      }
    }

    const now = Date.now();
    await ctx.db.patch(loan._id, {
      status: "approved",
      lastAutomationSummary: "Approval alert queued",
      updatedAt: now,
    });
    await ctx.db.patch(tool._id, {
      availabilityStatus: "borrowed",
      updatedAt: now,
    });

    await ctx.scheduler.runAfter(0, internal.n8n.dispatchRequestEvent, {
      loanId: loan._id,
      eventType: "request_approved",
      toolName: tool.name,
      status: "approved",
      startDate: loan.startDate,
      endDate: loan.endDate,
      recipientRole: "borrower",
    });

    return { loanId: loan._id, status: "approved" };
  },
});

export const declineRequest = mutation({
  args: { loanId: v.id("loans") },
  handler: async (ctx, args) => {
    const actor = await requireCurrentUser(ctx);
    const loan = await ctx.db.get(args.loanId);
    if (!loan) throw new Error("Loan request not found.");

    if (
      !canManageIncomingLoan(
        { _id: actor._id, role: actor.role },
        {
          _id: loan._id,
          toolId: loan.toolId,
          ownerId: loan.ownerId,
          borrowerId: loan.borrowerId,
          startDate: loan.startDate,
          endDate: loan.endDate,
          status: loan.status,
        }
      )
    ) {
      throw new Error("Forbidden: only the tool owner can decline this request.");
    }

    if (loan.status !== "pending") {
      throw new Error(`Cannot decline a loan in '${loan.status}' status.`);
    }

    const tool = await ctx.db.get(loan.toolId);
    const now = Date.now();
    await ctx.db.patch(loan._id, {
      status: "declined",
      lastAutomationSummary: "Decline notice queued",
      updatedAt: now,
    });

    await ctx.scheduler.runAfter(0, internal.n8n.dispatchRequestEvent, {
      loanId: loan._id,
      eventType: "request_declined",
      toolName: tool?.name ?? "Tool",
      status: "declined",
      startDate: loan.startDate,
      endDate: loan.endDate,
      recipientRole: "borrower",
    });

    return { loanId: loan._id, status: "declined" };
  },
});

export const markReturned = mutation({
  args: { loanId: v.id("loans") },
  handler: async (ctx, args) => {
    const actor = await requireCurrentUser(ctx);
    const loan = await ctx.db.get(args.loanId);
    if (!loan) throw new Error("Loan not found.");

    if (
      !canManageIncomingLoan(
        { _id: actor._id, role: actor.role },
        {
          _id: loan._id,
          toolId: loan.toolId,
          ownerId: loan.ownerId,
          borrowerId: loan.borrowerId,
          startDate: loan.startDate,
          endDate: loan.endDate,
          status: loan.status,
        }
      )
    ) {
      throw new Error("Forbidden: only the tool owner can mark a loan returned.");
    }

    if (loan.status !== "approved") {
      throw new Error("Only approved loans can be marked returned.");
    }

    const tool = await ctx.db.get(loan.toolId);
    const now = Date.now();
    await ctx.db.patch(loan._id, {
      status: "returned",
      lastAutomationSummary: "Return receipt queued",
      updatedAt: now,
    });

    if (tool) {
      const stillBorrowed = await ctx.db
        .query("loans")
        .withIndex("by_tool", (q) => q.eq("toolId", tool._id))
        .filter((q) => q.eq(q.field("status"), "approved"))
        .first();
      if (!stillBorrowed) {
        await ctx.db.patch(tool._id, {
          availabilityStatus: "available",
          updatedAt: now,
        });
      }
    }

    await ctx.scheduler.runAfter(0, internal.n8n.dispatchRequestEvent, {
      loanId: loan._id,
      eventType: "loan_returned",
      toolName: tool?.name ?? "Tool",
      status: "returned",
      startDate: loan.startDate,
      endDate: loan.endDate,
      recipientRole: "borrower",
    });

    return { loanId: loan._id, status: "returned" };
  },
});

export const cancelMyRequest = mutation({
  args: { loanId: v.id("loans") },
  handler: async (ctx, args) => {
    const actor = await requireCurrentUser(ctx);
    const loan = await ctx.db.get(args.loanId);
    if (!loan) throw new Error("Loan not found.");

    if (
      !canCancelLoan(
        { _id: actor._id, role: actor.role },
        {
          _id: loan._id,
          toolId: loan.toolId,
          ownerId: loan.ownerId,
          borrowerId: loan.borrowerId,
          startDate: loan.startDate,
          endDate: loan.endDate,
          status: loan.status,
        }
      )
    ) {
      throw new Error("Forbidden: only the borrower can cancel a pending request.");
    }

    await ctx.db.patch(loan._id, {
      status: "cancelled",
      updatedAt: Date.now(),
    });
    return { loanId: loan._id, status: "cancelled" };
  },
});

export const listMyRequests = query({
  args: {},
  handler: async (ctx) => {
    const me = await requireCurrentUser(ctx);
    const loans = await ctx.db
      .query("loans")
      .withIndex("by_borrower", (q) => q.eq("borrowerId", me._id))
      .order("desc")
      .collect();

    return await Promise.all(
      loans.map(async (loan) => {
        const [tool, owner, events] = await Promise.all([
          ctx.db.get(loan.toolId),
          ctx.db.get(loan.ownerId),
          ctx.db
            .query("automationEvents")
            .withIndex("by_loan", (q) => q.eq("loanId", loan._id))
            .order("desc")
            .take(3),
        ]);
        const recentActivity =
          formatRelativeActivity(loan.lastReminderAt, "Reminder sent") ??
          loan.lastAutomationSummary ??
          null;
        return {
          _id: loan._id,
          toolName: tool?.name ?? "Removed tool",
          toolCategory: tool?.category ?? "other",
          ownerDisplayName: owner?.displayName ?? "Neighbor",
          ownerTrustedLender: owner?.trustedLender ?? false,
          startDate: loan.startDate,
          endDate: loan.endDate,
          status: loan.status,
          notes: loan.notes,
          overdueReminderCount: loan.overdueReminderCount,
          recentAutomationActivity: recentActivity,
          events: events.map((e) => ({
            _id: e._id,
            eventType: e.eventType,
            status: e.status,
            summary: e.summary,
            createdAt: e.createdAt,
          })),
        };
      })
    );
  },
});

export const listIncomingRequests = query({
  args: {},
  handler: async (ctx) => {
    const me = await requireCurrentUser(ctx);
    const loans = await ctx.db
      .query("loans")
      .withIndex("by_owner", (q) => q.eq("ownerId", me._id))
      .order("desc")
      .collect();

    return await Promise.all(
      loans.map(async (loan) => {
        const [tool, borrower, events] = await Promise.all([
          ctx.db.get(loan.toolId),
          ctx.db.get(loan.borrowerId),
          ctx.db
            .query("automationEvents")
            .withIndex("by_loan", (q) => q.eq("loanId", loan._id))
            .order("desc")
            .take(3),
        ]);
        const recentActivity =
          formatRelativeActivity(loan.lastReminderAt, "Reminder sent") ??
          loan.lastAutomationSummary ??
          null;
        return {
          _id: loan._id,
          toolName: tool?.name ?? "Removed tool",
          toolCategory: tool?.category ?? "other",
          borrowerDisplayName: borrower?.displayName ?? "Neighbor",
          startDate: loan.startDate,
          endDate: loan.endDate,
          status: loan.status,
          notes: loan.notes,
          overdueReminderCount: loan.overdueReminderCount,
          recentAutomationActivity: recentActivity,
          events: events.map((e) => ({
            _id: e._id,
            eventType: e.eventType,
            status: e.status,
            summary: e.summary,
            createdAt: e.createdAt,
          })),
        };
      })
    );
  },
});

export const listAllLoansForAdmin = query({
  args: {},
  handler: async (ctx) => {
    await requireAdmin(ctx);
    const allLoans = await ctx.db.query("loans").order("desc").collect();
    return await Promise.all(
      allLoans.map(async (loan) => {
        const [tool, owner, borrower] = await Promise.all([
          ctx.db.get(loan.toolId),
          ctx.db.get(loan.ownerId),
          ctx.db.get(loan.borrowerId),
        ]);
        return {
          _id: loan._id,
          toolName: tool?.name ?? "Removed tool",
          ownerDisplayName: owner?.displayName ?? "Unknown",
          borrowerDisplayName: borrower?.displayName ?? "Unknown",
          startDate: loan.startDate,
          endDate: loan.endDate,
          status: loan.status,
          overdueReminderCount: loan.overdueReminderCount,
          recentAutomationActivity:
            formatRelativeActivity(loan.lastReminderAt, "Reminder sent") ??
            loan.lastAutomationSummary ??
            null,
        };
      })
    );
  },
});

export const getOverdueLoansInternal = internalQuery({
  args: { todayIsoDate: v.string() },
  handler: async (ctx, args) => {
    const approved = await ctx.db
      .query("loans")
      .withIndex("by_status", (q) => q.eq("status", "approved"))
      .collect();

    const overdue = approved.filter((loan) =>
      isLoanOverdue({ status: loan.status, endDate: loan.endDate }, args.todayIsoDate)
    );

    return await Promise.all(
      overdue.map(async (loan) => {
        const [tool, borrower] = await Promise.all([
          ctx.db.get(loan.toolId),
          ctx.db.get(loan.borrowerId),
        ]);
        return {
          loanId: loan._id,
          toolName: tool?.name ?? "Tool",
          borrowerDisplayName: borrower?.displayName ?? "Neighbor",
          endDate: loan.endDate,
          daysOverdue: computeDaysOverdue(loan.endDate, args.todayIsoDate),
          idempotencyKey: `overdue:${loan._id}:${args.todayIsoDate}`,
        };
      })
    );
  },
});

export const recordAutomationEventInternal = internalMutation({
  args: {
    loanId: v.optional(v.id("loans")),
    eventType: v.union(
      v.literal("request_created"),
      v.literal("request_approved"),
      v.literal("request_declined"),
      v.literal("request_cancelled"),
      v.literal("loan_returned"),
      v.literal("overdue_reminder"),
      v.literal("workflow_error")
    ),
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
  },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("automationEvents")
      .withIndex("by_idempotency_key", (q) =>
        q.eq("idempotencyKey", args.idempotencyKey)
      )
      .unique();

    if (existing) {
      return { alreadyProcessed: true, eventId: existing._id };
    }

    const now = Date.now();
    const eventId = await ctx.db.insert("automationEvents", {
      loanId: args.loanId,
      eventType: args.eventType,
      direction: args.direction,
      idempotencyKey: args.idempotencyKey,
      status: args.status,
      summary: args.summary,
      createdAt: now,
    });

    if (args.loanId) {
      const loan = await ctx.db.get(args.loanId);
      if (loan) {
        if (args.eventType === "overdue_reminder" && args.status === "acknowledged") {
          await ctx.db.patch(loan._id, {
            overdueReminderCount: loan.overdueReminderCount + 1,
            lastReminderAt: now,
            lastAutomationSummary: args.summary,
            updatedAt: now,
          });
        } else {
          await ctx.db.patch(loan._id, {
            lastAutomationSummary: args.summary,
            updatedAt: now,
          });
        }
      }
    }

    return { alreadyProcessed: false, eventId };
  },
});
