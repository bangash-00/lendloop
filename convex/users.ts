import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import {
  getCurrentUserOrNull,
  parseAdminClerkIds,
  requireAdmin,
  requireCurrentUser,
} from "./lib/auth";

export const ensureCurrentUser = mutation({
  args: {},
  handler: async (ctx) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) {
      throw new Error("Unauthorized: sign in to initialize profile.");
    }

    const adminIds = parseAdminClerkIds();
    const shouldBeAdmin = adminIds.has(identity.subject);

    const existing = await ctx.db
      .query("users")
      .withIndex("by_clerk_id", (q) => q.eq("clerkId", identity.subject))
      .unique();

    const safeName =
      identity.givenName ||
      identity.name?.split(" ")[0] ||
      identity.nickname ||
      "Neighbor";

    if (existing) {
      const nextRole = shouldBeAdmin ? "admin" : existing.role;
      if (
        existing.displayName !== safeName ||
        existing.role !== nextRole ||
        (identity.email && existing.contactChannel !== identity.email)
      ) {
        await ctx.db.patch(existing._id, {
          displayName: safeName,
          role: nextRole,
          ...(identity.email ? { contactChannel: identity.email } : {}),
        });
      }
      return existing._id;
    }

    return await ctx.db.insert("users", {
      clerkId: identity.subject,
      displayName: safeName,
      contactChannel: identity.email,
      role: shouldBeAdmin ? "admin" : "user",
      trustedLender: false,
      createdAt: Date.now(),
    });
  },
});

export const getMe = query({
  args: {},
  handler: async (ctx) => {
    const user = await getCurrentUserOrNull(ctx);
    if (!user) return null;
    return {
      _id: user._id,
      displayName: user.displayName,
      role: user.role,
      trustedLender: user.trustedLender,
    };
  },
});

export const listUsersForAdmin = query({
  args: {},
  handler: async (ctx) => {
    await requireAdmin(ctx);
    const all = await ctx.db.query("users").collect();
    return all.map((u) => ({
      _id: u._id,
      displayName: u.displayName,
      role: u.role,
      trustedLender: u.trustedLender,
      createdAt: u.createdAt,
    }));
  },
});

export const setTrustedLender = mutation({
  args: {
    userId: v.id("users"),
    trustedLender: v.boolean(),
  },
  handler: async (ctx, args) => {
    await requireAdmin(ctx);
    const target = await ctx.db.get(args.userId);
    if (!target) {
      throw new Error("User not found.");
    }
    await ctx.db.patch(args.userId, { trustedLender: args.trustedLender });
    return { userId: args.userId, trustedLender: args.trustedLender };
  },
});

export const updateDisplayName = mutation({
  args: { displayName: v.string() },
  handler: async (ctx, args) => {
    const me = await requireCurrentUser(ctx);
    const trimmed = args.displayName.trim();
    if (trimmed.length < 2 || trimmed.length > 40) {
      throw new Error("Display name must be between 2 and 40 characters.");
    }
    await ctx.db.patch(me._id, { displayName: trimmed });
  },
});
