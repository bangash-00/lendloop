import { describe, expect, it } from "vitest";
import {
  canCancelLoan,
  canDeleteTool,
  canEditTool,
  canManageIncomingLoan,
  canSetTrustedLender,
  canViewAllLoans,
  computeDaysOverdue,
  datesOverlap,
  formatRelativeActivity,
  isLoanOverdue,
  toPublicToolView,
  validateDateRange,
  type ActorContext,
  type LoanRecordLike,
  type ToolRecordLike,
} from "../convex/lib/domain";

const owner: ActorContext = { _id: "user_owner", role: "user" };
const borrower: ActorContext = { _id: "user_borrower", role: "user" };
const admin: ActorContext = { _id: "user_admin", role: "admin" };

const sampleTool: ToolRecordLike = {
  _id: "tool_1",
  name: "DeWalt 20V Hammer Drill",
  category: "power-tools",
  condition: "like-new",
  shortDescription: "Private owner notes & condition",
  ownerId: owner._id,
  availabilityStatus: "available",
};

const sampleLoan: LoanRecordLike = {
  _id: "loan_1",
  toolId: sampleTool._id,
  ownerId: owner._id,
  borrowerId: borrower._id,
  startDate: "2026-11-20",
  endDate: "2026-11-24",
  status: "pending",
};

describe("RBAC & Data Minimization", () => {
  it("strips owner identity and private fields from public tool listings", () => {
    const pub = toPublicToolView(sampleTool);
    expect(pub).toEqual({
      _id: "tool_1",
      name: "DeWalt 20V Hammer Drill",
      category: "power-tools",
    });
    expect("ownerId" in pub).toBe(false);
    expect("shortDescription" in pub).toBe(false);
  });

  it("enforces owner-only editing and admin/owner deletion", () => {
    expect(canEditTool(owner, sampleTool)).toBe(true);
    expect(canEditTool(borrower, sampleTool)).toBe(false);
    expect(canEditTool(admin, sampleTool)).toBe(false);

    expect(canDeleteTool(owner, sampleTool)).toBe(true);
    expect(canDeleteTool(borrower, sampleTool)).toBe(false);
    expect(canDeleteTool(admin, sampleTool)).toBe(true);
  });

  it("restricts loan approval/return to owner and cancellation to pending borrower", () => {
    expect(canManageIncomingLoan(owner, sampleLoan)).toBe(true);
    expect(canManageIncomingLoan(borrower, sampleLoan)).toBe(false);
    expect(canManageIncomingLoan(admin, sampleLoan)).toBe(false);

    expect(canCancelLoan(borrower, sampleLoan)).toBe(true);
    expect(canCancelLoan(owner, sampleLoan)).toBe(false);
    expect(canCancelLoan(borrower, { ...sampleLoan, status: "approved" })).toBe(false);
  });

  it("restricts admin moderation endpoints strictly to admin role", () => {
    expect(canViewAllLoans(admin)).toBe(true);
    expect(canViewAllLoans(owner)).toBe(false);
    expect(canSetTrustedLender(admin)).toBe(true);
    expect(canSetTrustedLender(borrower)).toBe(false);
  });
});

describe("Date Validation & Overdue Calculations", () => {
  it("validates date ranges and detects overlapping intervals", () => {
    expect(() => validateDateRange("2026-11-27", "2026-11-29")).not.toThrow();
    expect(() => validateDateRange("2026-11-29", "2026-11-27")).toThrow();
    expect(() => validateDateRange("11/27/2026", "2026-11-29")).toThrow();

    expect(datesOverlap("2026-11-20", "2026-11-25", "2026-11-24", "2026-11-28")).toBe(true);
    expect(datesOverlap("2026-11-20", "2026-11-22", "2026-11-23", "2026-11-25")).toBe(false);
  });

  it("identifies overdue approved loans and computes overdue days accurately", () => {
    expect(
      isLoanOverdue({ status: "approved", endDate: "2026-11-24" }, "2026-11-27")
    ).toBe(true);
    expect(
      isLoanOverdue({ status: "returned", endDate: "2026-11-24" }, "2026-11-27")
    ).toBe(false);
    expect(
      isLoanOverdue({ status: "approved", endDate: "2026-11-27" }, "2026-11-27")
    ).toBe(false);

    expect(computeDaysOverdue("2026-11-24", "2026-11-27")).toBe(3);
    expect(computeDaysOverdue("2026-11-27", "2026-11-27")).toBe(0);
    expect(
      formatRelativeActivity(1_760_000_000_000 - 2 * 86_400_000, "Reminder sent", 1_760_000_000_000)
    ).toBe("Reminder sent 2 days ago");
  });
});
