import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "RecoverIQ", template: "%s · RecoverIQ" },
  description:
    "AI-powered Revenue Recovery and Orchestration Platform for merchants",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className="min-h-svh font-sans antialiased">{children}</body>
    </html>
  );
}
