import { internalMutation } from "./_generated/server";

export const seedDemo = internalMutation({
  args: {},
  handler: async (ctx) => {
    const existingTools = await ctx.db.query("tools").take(1);
    if (existingTools.length > 0) {
      return { seeded: false, message: "Database already contains tools." };
    }

    const now = Date.now();
    const lenderId = await ctx.db.insert("users", {
      clerkId: "seed_lender_maya",
      displayName: "Maya",
      role: "user",
      trustedLender: true,
      createdAt: now,
    });

    const borrowerId = await ctx.db.insert("users", {
      clerkId: "seed_borrower_liam",
      displayName: "Liam",
      role: "user",
      trustedLender: false,
      createdAt: now,
    });

    const drillId = await ctx.db.insert("tools", {
      name: "DeWalt 20V Cordless Hammer Drill",
      category: "power-tools",
      condition: "like-new",
      shortDescription:
        "Includes 2 batteries, charger, and masonry bit case for weekend projects.",
      ownerId: lenderId,
      availabilityStatus: "available",
      createdAt: now,
      updatedAt: now,
    });

    await ctx.db.insert("tools", {
      name: "Fiskars Telescoping Tree Pruner",
      category: "garden",
      condition: "good",
      shortDescription:
        "Extends up to 12 ft for trimming high backyard branches safely.",
      ownerId: lenderId,
      availabilityStatus: "available",
      createdAt: now,
      updatedAt: now,
    });

    const tentId = await ctx.db.insert("tools", {
      name: "REI Co-op 4-Person Dome Tent",
      category: "camping",
      condition: "like-new",
      shortDescription:
        "Waterproof rainfly, aluminum poles, clean footprint included.",
      ownerId: lenderId,
      availabilityStatus: "borrowed",
      createdAt: now,
      updatedAt: now,
    });

    await ctx.db.insert("tools", {
      name: "KitchenAid 5-Quart Stand Mixer",
      category: "kitchen",
      condition: "good",
      shortDescription:
        "Comes with dough hook, flat beater, and wire whip attachments.",
      ownerId: borrowerId,
      availabilityStatus: "available",
      createdAt: now,
      updatedAt: now,
    });

    // Seed one overdue loan so overdue-reminder workflow can be tested immediately
    const pastEnd = new Date(now - 2 * 86_400_000).toISOString().slice(0, 10);
    const pastStart = new Date(now - 5 * 86_400_000).toISOString().slice(0, 10);

    const overdueLoanId = await ctx.db.insert("loans", {
      toolId: tentId,
      ownerId: lenderId,
      borrowerId,
      startDate: pastStart,
      endDate: pastEnd,
      status: "approved",
      notes: "Weekend mountain trip",
      overdueReminderCount: 1,
      lastReminderAt: now - 86_400_000,
      lastAutomationSummary: "Reminder sent",
      createdAt: now - 5 * 86_400_000,
      updatedAt: now - 86_400_000,
    });

    await ctx.db.insert("automationEvents", {
      loanId: overdueLoanId,
      eventType: "overdue_reminder",
      direction: "inbound_from_n8n",
      idempotencyKey: `overdue:${overdueLoanId}:seed`,
      status: "acknowledged",
      summary: "Reminder sent",
      createdAt: now - 86_400_000,
    });

    return {
      seeded: true,
      drillId,
      tentId,
      overdueLoanId,
    };
  },
});
