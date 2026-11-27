"use client";

import React, { ReactNode } from "react";
import { ClerkProvider, useAuth } from "@clerk/nextjs";
import { ConvexProvider, ConvexReactClient } from "convex/react";
import { ConvexProviderWithClerk } from "convex/react-clerk";

const convexUrl = process.env.NEXT_PUBLIC_CONVEX_URL;
const clerkPublishableKey = process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY;

const convexClient = convexUrl ? new ConvexReactClient(convexUrl) : null;

export const isBackendConfigured = Boolean(convexUrl && clerkPublishableKey);

export function Providers({ children }: { children: ReactNode }) {
  if (!clerkPublishableKey || !convexClient) {
    return (
      <>
        <div
          style={{
            background: "#fbf2df",
            color: "#7a4e0d",
            padding: "10px 20px",
            fontSize: "0.86rem",
            textAlign: "center",
            borderBottom: "1px solid #ead8b1",
          }}
        >
          Setup mode: configure <code>NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY</code> and{" "}
          <code>NEXT_PUBLIC_CONVEX_URL</code> in <code>.env.local</code> to enable
          live authentication and Convex persistence.
        </div>
        {children}
      </>
    );
  }

  return (
    <ClerkProvider publishableKey={clerkPublishableKey}>
      <ConvexProviderWithClerk client={convexClient} useAuth={useAuth}>
        {children}
      </ConvexProviderWithClerk>
    </ClerkProvider>
  );
}

export function UnauthenticatedConvexProvider({
  children,
}: {
  children: ReactNode;
}) {
  if (!convexClient) return <>{children}</>;
  return <ConvexProvider client={convexClient}>{children}</ConvexProvider>;
}
