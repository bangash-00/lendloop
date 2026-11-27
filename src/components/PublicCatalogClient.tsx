"use client";

import React from "react";
import Link from "next/link";
import { SignInButton, SignedIn, SignedOut, UserButton } from "@clerk/nextjs";
import { useQuery } from "convex/react";
import { ArrowRight, Hammer, ShieldCheck, Wrench } from "lucide-react";
import { api } from "../../convex/_generated/api";
import { isBackendConfigured } from "./Providers";

const CATEGORY_LABELS: Record<string, string> = {
  "power-tools": "Power Tools",
  garden: "Garden",
  kitchen: "Kitchen",
  camping: "Camping",
  electronics: "Electronics",
  automotive: "Automotive",
  other: "Other",
};

const DEMO_PUBLIC_TOOLS = [
  { _id: "demo-1", name: "DeWalt 20V Cordless Hammer Drill", category: "power-tools" },
  { _id: "demo-2", name: "Fiskars Telescoping Tree Pruner", category: "garden" },
  { _id: "demo-3", name: "KitchenAid 5-Quart Stand Mixer", category: "kitchen" },
  { _id: "demo-4", name: "REI Co-op 4-Person Dome Tent", category: "camping" },
];

function LivePublicToolsList() {
  const tools = useQuery(api.tools.listPublicAvailable);

  if (tools === undefined) {
    return (
      <div className="ll-card">
        <p className="ll-muted">Loading available neighborhood tools from Convex...</p>
      </div>
    );
  }

  if (tools.length === 0) {
    return (
      <div className="ll-card">
        <p className="ll-muted">
          No tools are currently marked available. Sign in to list the first tool on your block.
        </p>
      </div>
    );
  }

  return (
    <div className="ll-grid">
      {tools.map((tool) => (
        <article key={tool._id} className="ll-card">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12 }}>
            <h3 style={{ fontSize: "1.1rem", lineHeight: 1.3 }}>{tool.name}</h3>
            <span className="ll-badge ll-badge-available">
              {CATEGORY_LABELS[tool.category] ?? tool.category}
            </span>
          </div>
        </article>
      ))}
    </div>
  );
}

export function PublicCatalogClient() {
  const configured = isBackendConfigured;

  return (
    <div className="ll-shell">
      <header className="ll-header">
        <div className="ll-brand">
          <span className="ll-logo" aria-hidden="true">
            <Wrench size={20} />
          </span>
          <div>
            <div className="ll-brand-title">LendLoop</div>
            <div className="ll-brand-tagline">
              Borrow what you need. Lend what you don&rsquo;t.
            </div>
          </div>
        </div>

        <nav className="ll-nav-actions" aria-label="Primary navigation">
          {configured ? (
            <>
              <SignedOut>
                <SignInButton mode="modal" forceRedirectUrl="/workspace">
                  <button type="button" className="ll-btn ll-btn-primary">
                    Sign in to lend or borrow
                  </button>
                </SignInButton>
              </SignedOut>
              <SignedIn>
                <Link href="/workspace" className="ll-btn ll-btn-primary">
                  Open Neighborhood Board <ArrowRight size={16} />
                </Link>
                <UserButton />
              </SignedIn>
            </>
          ) : (
            <Link href="/workspace" className="ll-btn ll-btn-primary">
              Sign in to lend or borrow
            </Link>
          )}
        </nav>
      </header>

      <main>
        <section className="ll-hero">
          <div>
            <h1>Share workshop gear across your street without buying twice.</h1>
            <p>
              LendLoop keeps neighborhood borrowing simple and accountable: browse
              available tools below with zero owner details exposed publicly, then
              sign in to list items, request dates, and track automated return reminders.
            </p>
            <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
              {configured ? (
                <>
                  <SignedOut>
                    <SignInButton mode="modal" forceRedirectUrl="/workspace">
                      <button type="button" className="ll-btn ll-btn-primary">
                        Sign in to lend or borrow <ArrowRight size={16} />
                      </button>
                    </SignInButton>
                  </SignedOut>
                  <SignedIn>
                    <Link href="/workspace" className="ll-btn ll-btn-primary">
                      Go to Workspace <ArrowRight size={16} />
                    </Link>
                  </SignedIn>
                </>
              ) : (
                <Link href="/workspace" className="ll-btn ll-btn-primary">
                  Sign in to lend or borrow <ArrowRight size={16} />
                </Link>
              )}
              <a href="#available-tools" className="ll-btn ll-btn-secondary">
                Browse Available Tools
              </a>
            </div>
          </div>

          <aside className="ll-stat-panel" aria-label="Security and workflow highlights">
            <div className="ll-stat-row">
              <span className="ll-muted">Public Privacy Guard</span>
              <strong>Name &amp; Category Only</strong>
            </div>
            <div className="ll-stat-row">
              <span className="ll-muted">Access Control</span>
              <strong>Clerk + Convex RBAC</strong>
            </div>
            <div className="ll-stat-row">
              <span className="ll-muted">Alerts &amp; Reminders</span>
              <strong>Signed HMAC n8n Flows</strong>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: "0.86rem", color: "#1b4d3e" }}>
              <ShieldCheck size={17} />
              <span>Owner identities remain hidden until you sign in.</span>
            </div>
          </aside>
        </section>

        <section id="available-tools">
          <div className="ll-section-header">
            <div>
              <h2>Available Tools on the Board</h2>
              <p className="ll-muted">
                Read-only public snapshot showing tool name and category only.
              </p>
            </div>
            <span className="ll-badge">
              <Hammer size={14} /> Public View
            </span>
          </div>

          {configured ? (
            <LivePublicToolsList />
          ) : (
            <div>
              <div className="ll-banner">
                Previewing sample catalog while <code>NEXT_PUBLIC_CONVEX_URL</code> is
                not set. Connect Convex to stream live community tools.
              </div>
              <div className="ll-grid">
                {DEMO_PUBLIC_TOOLS.map((tool) => (
                  <article key={tool._id} className="ll-card">
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12 }}>
                      <h3 style={{ fontSize: "1.1rem", lineHeight: 1.3 }}>{tool.name}</h3>
                      <span className="ll-badge ll-badge-available">
                        {CATEGORY_LABELS[tool.category] ?? tool.category}
                      </span>
                    </div>
                  </article>
                ))}
              </div>
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
