"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { UserButton, useUser } from "@clerk/nextjs";
import { useMutation, useQuery } from "convex/react";
import {
  Activity,
  Award,
  Calendar,
  Check,
  Edit3,
  Plus,
  RotateCcw,
  Shield,
  Trash2,
  Wrench,
  X,
} from "lucide-react";
import { api } from "../../convex/_generated/api";
import { Id } from "../../convex/_generated/dataModel";
import { isBackendConfigured } from "./Providers";

const CATEGORIES = [
  { value: "power-tools", label: "Power Tools" },
  { value: "garden", label: "Garden" },
  { value: "kitchen", label: "Kitchen" },
  { value: "camping", label: "Camping" },
  { value: "electronics", label: "Electronics" },
  { value: "automotive", label: "Automotive" },
  { value: "other", label: "Other" },
] as const;

const CONDITIONS = [
  { value: "like-new", label: "Like New" },
  { value: "good", label: "Good" },
  { value: "fair", label: "Fair" },
] as const;

type CategoryValue = (typeof CATEGORIES)[number]["value"];
type ConditionValue = (typeof CONDITIONS)[number]["value"];
type TabKey = "browse" | "listings" | "my-requests" | "incoming" | "admin";

function WorkspaceInner() {
  const { isSignedIn } = useUser();
  const ensureCurrentUser = useMutation(api.users.ensureCurrentUser);

  const [activeTab, setActiveTab] = useState<TabKey>("browse");
  const [selectedCategory, setSelectedCategory] = useState<CategoryValue | "all">("all");
  const [notice, setNotice] = useState<{ kind: "success" | "error"; text: string } | null>(
    null
  );

  // Borrow modal state
  const [borrowTarget, setBorrowTarget] = useState<{
    _id: Id<"tools">;
    name: string;
  } | null>(null);
  const [startDate, setStartDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [endDate, setEndDate] = useState(() =>
    new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10)
  );
  const [borrowNotes, setBorrowNotes] = useState("");

  // New / Edit listing state
  const [newName, setNewName] = useState("");
  const [newCategory, setNewCategory] = useState<CategoryValue>("power-tools");
  const [newCondition, setNewCondition] = useState<ConditionValue>("good");
  const [newDesc, setNewDesc] = useState("");
  const [editingId, setEditingId] = useState<Id<"tools"> | null>(null);

  useEffect(() => {
    if (isSignedIn) {
      ensureCurrentUser().catch((err) => {
        setNotice({
          kind: "error",
          text: err instanceof Error ? err.message : "Failed to sync user profile.",
        });
      });
    }
  }, [isSignedIn, ensureCurrentUser]);

  const me = useQuery(api.users.getMe);
  const tools = useQuery(
    api.tools.listAuthenticatedTools,
    selectedCategory === "all" ? {} : { category: selectedCategory }
  );
  const myListings = useQuery(api.tools.listMyListings);
  const myRequests = useQuery(api.loans.listMyRequests);
  const incomingRequests = useQuery(api.loans.listIncomingRequests);
  const adminLoans = useQuery(
    api.loans.listAllLoansForAdmin,
    me?.role === "admin" ? {} : "skip"
  );
  const adminUsers = useQuery(
    api.users.listUsersForAdmin,
    me?.role === "admin" ? {} : "skip"
  );

  const createTool = useMutation(api.tools.createTool);
  const updateTool = useMutation(api.tools.updateTool);
  const deleteTool = useMutation(api.tools.deleteTool);
  const requestBorrow = useMutation(api.loans.requestBorrow);
  const approveRequest = useMutation(api.loans.approveRequest);
  const declineRequest = useMutation(api.loans.declineRequest);
  const markReturned = useMutation(api.loans.markReturned);
  const cancelMyRequest = useMutation(api.loans.cancelMyRequest);
  const setTrustedLender = useMutation(api.users.setTrustedLender);

  const catLabel = useMemo(
    () => Object.fromEntries(CATEGORIES.map((c) => [c.value, c.label])),
    []
  );

  async function handleSaveTool(e: React.FormEvent) {
    e.preventDefault();
    setNotice(null);
    try {
      if (editingId) {
        await updateTool({
          toolId: editingId,
          name: newName,
          category: newCategory,
          condition: newCondition,
          shortDescription: newDesc,
        });
        setNotice({ kind: "success", text: "Listing updated cleanly." });
      } else {
        await createTool({
          name: newName,
          category: newCategory,
          condition: newCondition,
          shortDescription: newDesc,
        });
        setNotice({ kind: "success", text: "Tool added to the neighborhood board." });
      }
      setEditingId(null);
      setNewName("");
      setNewDesc("");
    } catch (err) {
      setNotice({
        kind: "error",
        text: err instanceof Error ? err.message : "Unable to save listing.",
      });
    }
  }

  async function handleSubmitBorrow(e: React.FormEvent) {
    e.preventDefault();
    if (!borrowTarget) return;
    setNotice(null);
    try {
      await requestBorrow({
        toolId: borrowTarget._id,
        startDate,
        endDate,
        notes: borrowNotes || undefined,
      });
      setNotice({
        kind: "success",
        text: `Borrow request sent for ${borrowTarget.name}. n8n notification queued.`,
      });
      setBorrowTarget(null);
      setBorrowNotes("");
      setActiveTab("my-requests");
    } catch (err) {
      setNotice({
        kind: "error",
        text: err instanceof Error ? err.message : "Could not request tool.",
      });
    }
  }

  return (
    <div className="ll-shell">
      <header className="ll-header">
        <Link href="/" className="ll-brand">
          <span className="ll-logo" aria-hidden="true">
            <Wrench size={20} />
          </span>
          <div>
            <div className="ll-brand-title">LendLoop</div>
            <div className="ll-brand-tagline">
              Borrow what you need. Lend what you don&rsquo;t.
            </div>
          </div>
        </Link>

        <div className="ll-nav-actions">
          {me && (
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <span style={{ fontSize: "0.9rem", fontWeight: 600 }}>{me.displayName}</span>
              {me.trustedLender && (
                <span className="ll-badge ll-badge-trusted">
                  <Award size={13} /> Trusted Lender
                </span>
              )}
              {me.role === "admin" && (
                <span className="ll-badge ll-badge-borrowed">
                  <Shield size={13} /> Admin
                </span>
              )}
            </div>
          )}
          <UserButton />
        </div>
      </header>

      <nav className="ll-tabs" aria-label="Workspace sections">
        <button
          type="button"
          className={`ll-tab ${activeTab === "browse" ? "ll-tab-active" : ""}`}
          onClick={() => setActiveTab("browse")}
        >
          Browse Tools
        </button>
        <button
          type="button"
          className={`ll-tab ${activeTab === "listings" ? "ll-tab-active" : ""}`}
          onClick={() => setActiveTab("listings")}
        >
          My Listings ({myListings?.length ?? 0})
        </button>
        <button
          type="button"
          className={`ll-tab ${activeTab === "my-requests" ? "ll-tab-active" : ""}`}
          onClick={() => setActiveTab("my-requests")}
        >
          My Requests ({myRequests?.length ?? 0})
        </button>
        <button
          type="button"
          className={`ll-tab ${activeTab === "incoming" ? "ll-tab-active" : ""}`}
          onClick={() => setActiveTab("incoming")}
        >
          Incoming Requests ({incomingRequests?.length ?? 0})
        </button>
        {me?.role === "admin" && (
          <button
            type="button"
            className={`ll-tab ${activeTab === "admin" ? "ll-tab-active" : ""}`}
            onClick={() => setActiveTab("admin")}
          >
            Admin Moderation
          </button>
        )}
      </nav>

      {notice && (
        <div
          className={`ll-banner ${
            notice.kind === "error" ? "ll-banner-error" : "ll-banner-success"
          }`}
          role="status"
        >
          {notice.text}
        </div>
      )}

      {activeTab === "browse" && (
        <section>
          <div className="ll-filters" role="group" aria-label="Filter tools by category">
            <button
              type="button"
              className={`ll-pill ${selectedCategory === "all" ? "ll-pill-active" : ""}`}
              onClick={() => setSelectedCategory("all")}
            >
              All Categories
            </button>
            {CATEGORIES.map((c) => (
              <button
                key={c.value}
                type="button"
                className={`ll-pill ${selectedCategory === c.value ? "ll-pill-active" : ""}`}
                onClick={() => setSelectedCategory(c.value)}
              >
                {c.label}
              </button>
            ))}
          </div>

          <div className="ll-grid">
            {(tools ?? []).map((t) => (
              <article key={t._id} className="ll-card" style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", gap: 14 }}>
                <div>
                  <div style={{ display: "flex", justifyContent: "space-between", gap: 8, marginBottom: 8, flexWrap: "wrap" }}>
                    <span className="ll-badge">{catLabel[t.category] ?? t.category}</span>
                    <span
                      className={`ll-badge ${
                        t.availabilityStatus === "available"
                          ? "ll-badge-available"
                          : t.availabilityStatus === "borrowed"
                          ? "ll-badge-borrowed"
                          : "ll-badge-unavailable"
                      }`}
                    >
                      {t.availabilityStatus}
                    </span>
                  </div>
                  <h3 style={{ fontSize: "1.15rem", marginBottom: 6 }}>{t.name}</h3>
                  <p className="ll-muted" style={{ marginBottom: 10 }}>{t.shortDescription}</p>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", fontSize: "0.83rem", color: "#535954" }}>
                    <span>Owner: <strong>{t.ownerDisplayName}</strong></span>
                    <span>• Condition: {t.condition}</span>
                    {t.ownerTrustedLender && (
                      <span className="ll-badge ll-badge-trusted">
                        <Award size={12} /> Trusted Lender
                      </span>
                    )}
                  </div>
                </div>

                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  {!t.isOwnListing && t.availabilityStatus !== "unavailable" && (
                    <button
                      type="button"
                      className="ll-btn ll-btn-primary ll-btn-sm"
                      onClick={() => setBorrowTarget({ _id: t._id, name: t.name })}
                    >
                      <Calendar size={14} /> Request to Borrow
                    </button>
                  )}
                  {me?.role === "admin" && (
                    <button
                      type="button"
                      className="ll-btn ll-btn-danger ll-btn-sm"
                      onClick={async () => {
                        try {
                          await deleteTool({ toolId: t._id });
                          setNotice({ kind: "success", text: `Removed listing "${t.name}".` });
                        } catch (err) {
                          setNotice({
                            kind: "error",
                            text: err instanceof Error ? err.message : "Delete failed.",
                          });
                        }
                      }}
                    >
                      <Trash2 size={14} /> Admin Remove
                    </button>
                  )}
                </div>
              </article>
            ))}
          </div>
        </section>
      )}

      {activeTab === "listings" && (
        <section style={{ display: "grid", gridTemplateColumns: "minmax(280px, 380px) 1fr", gap: 24, alignItems: "start" }}>
          <form className="ll-card ll-form" onSubmit={handleSaveTool}>
            <h2 style={{ fontSize: "1.3rem" }}>
              {editingId ? "Edit Tool Listing" : "List a Tool to Lend"}
            </h2>
            <div className="ll-field">
              <label htmlFor="tool-name">Tool Name</label>
              <input
                id="tool-name"
                className="ll-input"
                required
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="e.g., Bosch Orbital Sander"
              />
            </div>
            <div className="ll-field">
              <label htmlFor="tool-cat">Category</label>
              <select
                id="tool-cat"
                className="ll-select"
                value={newCategory}
                onChange={(e) => setNewCategory(e.target.value as CategoryValue)}
              >
                {CATEGORIES.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="ll-field">
              <label htmlFor="tool-cond">Condition</label>
              <select
                id="tool-cond"
                className="ll-select"
                value={newCondition}
                onChange={(e) => setNewCondition(e.target.value as ConditionValue)}
              >
                {CONDITIONS.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="ll-field">
              <label htmlFor="tool-desc">Short Description</label>
              <textarea
                id="tool-desc"
                className="ll-textarea"
                rows={3}
                required
                value={newDesc}
                onChange={(e) => setNewDesc(e.target.value)}
                placeholder="Accessories included, pickup notes, or safety tips"
              />
            </div>
            <div style={{ display: "flex", gap: 8 }}>
              <button type="submit" className="ll-btn ll-btn-primary">
                <Plus size={16} /> {editingId ? "Save Changes" : "Publish Tool"}
              </button>
              {editingId && (
                <button
                  type="button"
                  className="ll-btn ll-btn-secondary"
                  onClick={() => {
                    setEditingId(null);
                    setNewName("");
                    setNewDesc("");
                  }}
                >
                  Cancel
                </button>
              )}
            </div>
          </form>

          <div className="ll-grid">
            {(myListings ?? []).map((t) => (
              <article key={t._id} className="ll-card">
                <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 8 }}>
                  <span className="ll-badge">{catLabel[t.category] ?? t.category}</span>
                  <span
                    className={`ll-badge ${
                      t.availabilityStatus === "available"
                        ? "ll-badge-available"
                        : t.availabilityStatus === "borrowed"
                        ? "ll-badge-borrowed"
                        : "ll-badge-unavailable"
                    }`}
                  >
                    {t.availabilityStatus}
                  </span>
                </div>
                <h3 style={{ fontSize: "1.1rem", marginBottom: 6 }}>{t.name}</h3>
                <p className="ll-muted" style={{ marginBottom: 12 }}>{t.shortDescription}</p>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  <button
                    type="button"
                    className="ll-btn ll-btn-secondary ll-btn-sm"
                    onClick={() => {
                      setEditingId(t._id);
                      setNewName(t.name);
                      setNewCategory(t.category);
                      setNewCondition(t.condition);
                      setNewDesc(t.shortDescription);
                    }}
                  >
                    <Edit3 size={14} /> Edit
                  </button>
                  {t.availabilityStatus !== "borrowed" && (
                    <button
                      type="button"
                      className="ll-btn ll-btn-secondary ll-btn-sm"
                      onClick={() =>
                        updateTool({
                          toolId: t._id,
                          availabilityStatus:
                            t.availabilityStatus === "available" ? "unavailable" : "available",
                        })
                      }
                    >
                      {t.availabilityStatus === "available" ? "Pause Listing" : "Mark Available"}
                    </button>
                  )}
                  <button
                    type="button"
                    className="ll-btn ll-btn-danger ll-btn-sm"
                    onClick={async () => {
                      try {
                        await deleteTool({ toolId: t._id });
                        setNotice({ kind: "success", text: "Tool removed." });
                      } catch (err) {
                        setNotice({
                          kind: "error",
                          text: err instanceof Error ? err.message : "Delete failed.",
                        });
                      }
                    }}
                  >
                    <Trash2 size={14} /> Delete
                  </button>
                </div>
              </article>
            ))}
          </div>
        </section>
      )}

      {activeTab === "my-requests" && (
        <section className="ll-grid">
          {(myRequests ?? []).map((loan) => (
            <article key={loan._id} className="ll-card">
              <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 8 }}>
                <span className="ll-badge">{catLabel[loan.toolCategory] ?? loan.toolCategory}</span>
                <span className="ll-badge">{loan.status}</span>
              </div>
              <h3 style={{ fontSize: "1.1rem", marginBottom: 4 }}>{loan.toolName}</h3>
              <p className="ll-muted">
                Lender: <strong>{loan.ownerDisplayName}</strong> • {loan.startDate} to {loan.endDate}
              </p>
              {loan.recentAutomationActivity && (
                <div className="ll-activity-note">
                  <Activity size={14} />
                  <span>{loan.recentAutomationActivity}</span>
                </div>
              )}
              {loan.status === "pending" && (
                <div style={{ marginTop: 12 }}>
                  <button
                    type="button"
                    className="ll-btn ll-btn-secondary ll-btn-sm"
                    onClick={() => cancelMyRequest({ loanId: loan._id })}
                  >
                    Cancel Request
                  </button>
                </div>
              )}
            </article>
          ))}
        </section>
      )}

      {activeTab === "incoming" && (
        <section className="ll-grid">
          {(incomingRequests ?? []).map((loan) => (
            <article key={loan._id} className="ll-card">
              <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 8 }}>
                <span className="ll-badge">{catLabel[loan.toolCategory] ?? loan.toolCategory}</span>
                <span className="ll-badge">{loan.status}</span>
              </div>
              <h3 style={{ fontSize: "1.1rem", marginBottom: 4 }}>{loan.toolName}</h3>
              <p className="ll-muted" style={{ marginBottom: 8 }}>
                Borrower: <strong>{loan.borrowerDisplayName}</strong> • {loan.startDate} to {loan.endDate}
              </p>
              {loan.notes && <p className="ll-muted" style={{ marginBottom: 10 }}>Note: {loan.notes}</p>}
              {loan.recentAutomationActivity && (
                <div className="ll-activity-note">
                  <Activity size={14} />
                  <span>{loan.recentAutomationActivity}</span>
                </div>
              )}
              <div style={{ display: "flex", gap: 8, marginTop: 12, flexWrap: "wrap" }}>
                {loan.status === "pending" && (
                  <>
                    <button
                      type="button"
                      className="ll-btn ll-btn-primary ll-btn-sm"
                      onClick={() => approveRequest({ loanId: loan._id })}
                    >
                      <Check size={14} /> Approve
                    </button>
                    <button
                      type="button"
                      className="ll-btn ll-btn-danger ll-btn-sm"
                      onClick={() => declineRequest({ loanId: loan._id })}
                    >
                      <X size={14} /> Decline
                    </button>
                  </>
                )}
                {loan.status === "approved" && (
                  <button
                    type="button"
                    className="ll-btn ll-btn-secondary ll-btn-sm"
                    onClick={() => markReturned({ loanId: loan._id })}
                  >
                    <RotateCcw size={14} /> Mark Returned
                  </button>
                )}
              </div>
            </article>
          ))}
        </section>
      )}

      {activeTab === "admin" && me?.role === "admin" && (
        <section style={{ display: "flex", flexDirection: "column", gap: 28 }}>
          <div className="ll-card">
            <h2 style={{ fontSize: "1.25rem", marginBottom: 14 }}>Lender Verification</h2>
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              {(adminUsers ?? []).map((u) => (
                <div
                  key={u._id}
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    paddingBottom: 10,
                    borderBottom: "1px solid #e2dcd0",
                  }}
                >
                  <div>
                    <strong>{u.displayName}</strong>{" "}
                    <span className="ll-muted">({u.role})</span>
                  </div>
                  <button
                    type="button"
                    className={`ll-btn ll-btn-sm ${
                      u.trustedLender ? "ll-btn-secondary" : "ll-btn-primary"
                    }`}
                    onClick={() =>
                      setTrustedLender({
                        userId: u._id,
                        trustedLender: !u.trustedLender,
                      })
                    }
                  >
                    <Award size={14} />{" "}
                    {u.trustedLender ? "Revoke Trusted Lender" : "Mark Trusted Lender"}
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div className="ll-card">
            <h2 style={{ fontSize: "1.25rem", marginBottom: 14 }}>All Neighborhood Loans</h2>
            <div className="ll-grid">
              {(adminLoans ?? []).map((l) => (
                <article key={l._id} className="ll-card">
                  <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 6 }}>
                    <strong>{l.toolName}</strong>
                    <span className="ll-badge">{l.status}</span>
                  </div>
                  <p className="ll-muted">
                    {l.borrowerDisplayName} → {l.ownerDisplayName} ({l.startDate} to {l.endDate})
                  </p>
                  {l.recentAutomationActivity && (
                    <div className="ll-activity-note">
                      <Activity size={14} />
                      <span>{l.recentAutomationActivity}</span>
                    </div>
                  )}
                </article>
              ))}
            </div>
          </div>
        </section>
      )}

      {borrowTarget && (
        <div className="ll-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="borrow-modal-title">
          <form className="ll-modal ll-form" onSubmit={handleSubmitBorrow}>
            <h2 id="borrow-modal-title" style={{ fontSize: "1.3rem" }}>
              Request to Borrow: {borrowTarget.name}
            </h2>
            <div className="ll-field">
              <label htmlFor="borrow-start">Start Date</label>
              <input
                id="borrow-start"
                type="date"
                className="ll-input"
                required
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
              />
            </div>
            <div className="ll-field">
              <label htmlFor="borrow-end">Return Date</label>
              <input
                id="borrow-end"
                type="date"
                className="ll-input"
                required
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
              />
            </div>
            <div className="ll-field">
              <label htmlFor="borrow-notes">Pickup Note (optional)</label>
              <textarea
                id="borrow-notes"
                className="ll-textarea"
                rows={2}
                value={borrowNotes}
                onChange={(e) => setBorrowNotes(e.target.value)}
                placeholder="Preferred pickup time"
              />
            </div>
            <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
              <button
                type="button"
                className="ll-btn ll-btn-secondary"
                onClick={() => setBorrowTarget(null)}
              >
                Cancel
              </button>
              <button type="submit" className="ll-btn ll-btn-primary">
                Send Request
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

export function WorkspaceClient() {
  if (!isBackendConfigured) {
    return (
      <div className="ll-shell">
        <header className="ll-header">
          <Link href="/" className="ll-brand">
            <span className="ll-logo">
              <Wrench size={20} />
            </span>
            <div>
              <div className="ll-brand-title">LendLoop Workspace</div>
              <div className="ll-brand-tagline">
                Borrow what you need. Lend what you don&rsquo;t.
              </div>
            </div>
          </Link>
        </header>
        <div className="ll-card" style={{ marginTop: 28 }}>
          <h2>Environment Setup Required</h2>
          <p className="ll-muted" style={{ marginTop: 8 }}>
            Configure <code>NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY</code>,{" "}
            <code>CLERK_SECRET_KEY</code>, and <code>NEXT_PUBLIC_CONVEX_URL</code> in{" "}
            <code>.env.local</code>, then run <code>npx convex dev</code> and{" "}
            <code>npm run dev</code>.
          </p>
        </div>
      </div>
    );
  }
  return <WorkspaceInner />;
}
