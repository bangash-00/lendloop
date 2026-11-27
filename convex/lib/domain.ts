export type UserRole = "user" | "admin";
export type ToolCategory =
  | "power-tools"
  | "garden"
  | "kitchen"
  | "camping"
  | "electronics"
  | "automotive"
  | "other";
export type ToolCondition = "like-new" | "good" | "fair";
export type ToolAvailability = "available" | "borrowed" | "unavailable";
export type LoanStatus =
  | "pending"
  | "approved"
  | "declined"
  | "returned"
  | "cancelled";

export interface ActorContext {
  _id: string;
  role: UserRole;
}

export interface ToolRecordLike {
  _id: string;
  name: string;
  category: ToolCategory;
  condition: ToolCondition;
  shortDescription: string;
  ownerId: string;
  availabilityStatus: ToolAvailability;
}

export interface LoanRecordLike {
  _id: string;
  toolId: string;
  ownerId: string;
  borrowerId: string;
  startDate: string;
  endDate: string;
  status: LoanStatus;
}

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Validates YYYY-MM-DD range with startDate <= endDate and sane calendar dates.
 */
export function validateDateRange(startDate: string, endDate: string): void {
  if (!ISO_DATE_RE.test(startDate) || !ISO_DATE_RE.test(endDate)) {
    throw new Error("Dates must follow YYYY-MM-DD format.");
  }
  const s = Date.parse(`${startDate}T00:00:00Z`);
  const e = Date.parse(`${endDate}T00:00:00Z`);
  if (Number.isNaN(s) || Number.isNaN(e)) {
    throw new Error("Invalid calendar date.");
  }
  if (s > e) {
    throw new Error("End date must be on or after start date.");
  }
}

/**
 * Checks whether two inclusive YYYY-MM-DD date ranges overlap.
 */
export function datesOverlap(
  aStart: string,
  aEnd: string,
  bStart: string,
  bEnd: string
): boolean {
  return aStart <= bEnd && bStart <= aEnd;
}

/**
 * Data minimization: public tool list exposes strictly _id, name, and category.
 * Owner identity, descriptions, and user metadata are stripped at the server boundary.
 */
export function toPublicToolView(tool: ToolRecordLike): {
  _id: string;
  name: string;
  category: ToolCategory;
} {
  return {
    _id: tool._id,
    name: tool.name,
    category: tool.category,
  };
}

export function canEditTool(actor: ActorContext, tool: ToolRecordLike): boolean {
  return actor._id === tool.ownerId;
}

export function canDeleteTool(actor: ActorContext, tool: ToolRecordLike): boolean {
  return actor.role === "admin" || actor._id === tool.ownerId;
}

export function canManageIncomingLoan(
  actor: ActorContext,
  loan: LoanRecordLike
): boolean {
  return actor._id === loan.ownerId;
}

export function canCancelLoan(actor: ActorContext, loan: LoanRecordLike): boolean {
  return actor._id === loan.borrowerId && loan.status === "pending";
}

export function canViewAllLoans(actor: ActorContext): boolean {
  return actor.role === "admin";
}

export function canSetTrustedLender(actor: ActorContext): boolean {
  return actor.role === "admin";
}

export function isLoanOverdue(
  loan: Pick<LoanRecordLike, "status" | "endDate">,
  todayIsoDate: string
): boolean {
  return loan.status === "approved" && loan.endDate < todayIsoDate;
}

export function computeDaysOverdue(endDate: string, todayIsoDate: string): number {
  const endMs = Date.parse(`${endDate}T00:00:00Z`);
  const todayMs = Date.parse(`${todayIsoDate}T00:00:00Z`);
  if (Number.isNaN(endMs) || Number.isNaN(todayMs) || todayMs <= endMs) {
    return 0;
  }
  return Math.floor((todayMs - endMs) / 86_400_000);
}

export function formatRelativeActivity(
  timestampMs: number | undefined,
  summary: string | undefined,
  nowMs: number = Date.now()
): string | null {
  if (!timestampMs || !summary) return null;
  const diffDays = Math.floor((nowMs - timestampMs) / 86_400_000);
  if (diffDays <= 0) return `${summary} today`;
  if (diffDays === 1) return `${summary} 1 day ago`;
  return `${summary} ${diffDays} days ago`;
}
