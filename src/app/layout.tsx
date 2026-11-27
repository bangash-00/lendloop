import type { Metadata } from "next";
import "./globals.css";
import { Providers } from "@/components/Providers";

export const metadata: Metadata = {
  title: "LendLoop — Neighborhood Tool Lending Board",
  description:
    "Borrow what you need. Lend what you don’t. A secure neighborhood tool-sharing board powered by Next.js, Clerk, Convex, and n8n.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
