import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { TOOL_AVAILABILITY, TOOL_CATEGORIES, TOOL_CONDITIONS } from "./schema";
import { requireCurrentUser } from "./lib/auth";
import { canDeleteTool, canEditTool, toPublicToolView } from "./lib/domain";

/**
 * Public read-only listing: exposes ONLY tool id, name, and category for available tools.
 * Zero owner details or private notes cross the public boundary.
 */
export const listPublicAvailable = query({
  args: {},
  handler: async (ctx) => {
    const tools = await ctx.db
      .query("tools")
      .withIndex("by_status", (q) => q.eq("availabilityStatus", "available"))
      .order("desc")
      .collect();

    return tools.map((t) =>
      toPublicToolView({
        _id: t._id,
        name: t.name,
        category: t.category,
        condition: t.condition,
        shortDescription: t.shortDescription,
        ownerId: t.ownerId,
        availabilityStatus: t.availabilityStatus,
      })
    );
  },
});

export const listAuthenticatedTools = query({
  args: {
    category: v.optional(TOOL_CATEGORIES),
  },
  handler: async (ctx, args) => {
    const me = await requireCurrentUser(ctx);
    const rawTools = args.category
      ? await ctx.db
          .query("tools")
          .withIndex("by_category", (q) => q.eq("category", args.category!))
          .order("desc")
          .collect()
      : await ctx.db.query("tools").order("desc").collect();

    const ownerIds = Array.from(new Set(rawTools.map((t) => t.ownerId)));
    const owners = await Promise.all(ownerIds.map((id) => ctx.db.get(id)));
    const ownerMap = new Map(
      owners.filter(Boolean).map((u) => [u!._id, u!])
    );

    return rawTools.map((t) => {
      const owner = ownerMap.get(t.ownerId);
      return {
        _id: t._id,
        name: t.name,
        category: t.category,
        condition: t.condition,
        shortDescription: t.shortDescription,
        availabilityStatus: t.availabilityStatus,
        isOwnListing: t.ownerId === me._id,
        ownerDisplayName: owner?.displayName ?? "Neighbor",
        ownerTrustedLender: owner?.trustedLender ?? false,
        createdAt: t.createdAt,
      };
    });
  },
});

export const listMyListings = query({
  args: {},
  handler: async (ctx) => {
    const me = await requireCurrentUser(ctx);
    return await ctx.db
      .query("tools")
      .withIndex("by_owner", (q) => q.eq("ownerId", me._id))
      .order("desc")
      .collect();
  },
});

export const createTool = mutation({
  args: {
    name: v.string(),
    category: TOOL_CATEGORIES,
    condition: TOOL_CONDITIONS,
    shortDescription: v.string(),
  },
  handler: async (ctx, args) => {
    const me = await requireCurrentUser(ctx);
    const name = args.name.trim();
    const shortDescription = args.shortDescription.trim();

    if (name.length < 2 || name.length > 80) {
      throw new Error("Tool name must be between 2 and 80 characters.");
    }
    if (shortDescription.length < 6 || shortDescription.length > 280) {
      throw new Error("Short description must be between 6 and 280 characters.");
    }

    const now = Date.now();
    return await ctx.db.insert("tools", {
      name,
      category: args.category,
      condition: args.condition,
      shortDescription,
      ownerId: me._id,
      availabilityStatus: "available",
      createdAt: now,
      updatedAt: now,
    });
  },
});

export const updateTool = mutation({
  args: {
    toolId: v.id("tools"),
    name: v.optional(v.string()),
    category: v.optional(TOOL_CATEGORIES),
    condition: v.optional(TOOL_CONDITIONS),
    shortDescription: v.optional(v.string()),
    availabilityStatus: v.optional(TOOL_AVAILABILITY),
  },
  handler: async (ctx, args) => {
    const me = await requireCurrentUser(ctx);
    const tool = await ctx.db.get(args.toolId);
    if (!tool) {
      throw new Error("Tool not found.");
    }
    if (
      !canEditTool(
        { _id: me._id, role: me.role },
        {
          _id: tool._id,
          name: tool.name,
          category: tool.category,
          condition: tool.condition,
          shortDescription: tool.shortDescription,
          ownerId: tool.ownerId,
          availabilityStatus: tool.availabilityStatus,
        }
      )
    ) {
      throw new Error("Forbidden: only the tool owner can edit this listing.");
    }

    const patch: Partial<{
      name: string;
      category: typeof tool.category;
      condition: typeof tool.condition;
      shortDescription: string;
      availabilityStatus: typeof tool.availabilityStatus;
      updatedAt: number;
    }> = { updatedAt: Date.now() };

    if (args.name !== undefined) {
      const n = args.name.trim();
      if (n.length < 2 || n.length > 80) {
        throw new Error("Tool name must be between 2 and 80 characters.");
      }
      patch.name = n;
    }
    if (args.category !== undefined) patch.category = args.category;
    if (args.condition !== undefined) patch.condition = args.condition;
    if (args.shortDescription !== undefined) {
      const d = args.shortDescription.trim();
      if (d.length < 6 || d.length > 280) {
        throw new Error("Short description must be between 6 and 280 characters.");
      }
      patch.shortDescription = d;
    }
    if (args.availabilityStatus !== undefined) {
      patch.availabilityStatus = args.availabilityStatus;
    }

    await ctx.db.patch(tool._id, patch);
    return { toolId: tool._id };
  },
});

export const deleteTool = mutation({
  args: {
    toolId: v.id("tools"),
  },
  handler: async (ctx, args) => {
    const me = await requireCurrentUser(ctx);
    const tool = await ctx.db.get(args.toolId);
    if (!tool) {
      throw new Error("Tool not found.");
    }
    if (
      !canDeleteTool(
        { _id: me._id, role: me.role },
        {
          _id: tool._id,
          name: tool.name,
          category: tool.category,
          condition: tool.condition,
          shortDescription: tool.shortDescription,
          ownerId: tool.ownerId,
          availabilityStatus: tool.availabilityStatus,
        }
      )
    ) {
      throw new Error("Forbidden: you do not have permission to delete this tool.");
    }

    const activeApprovedLoan = await ctx.db
      .query("loans")
      .withIndex("by_tool", (q) => q.eq("toolId", tool._id))
      .filter((q) => q.eq(q.field("status"), "approved"))
      .first();

    if (activeApprovedLoan) {
      throw new Error(
        "Cannot delete a tool while an approved loan is active. Mark the loan returned first."
      );
    }

    const pendingLoans = await ctx.db
      .query("loans")
      .withIndex("by_tool", (q) => q.eq("toolId", tool._id))
      .filter((q) => q.eq(q.field("status"), "pending"))
      .collect();

    for (const loan of pendingLoans) {
      await ctx.db.patch(loan._id, {
        status: "declined",
        updatedAt: Date.now(),
      });
    }

    await ctx.db.delete(tool._id);
    return { deletedId: tool._id };
  },
});
