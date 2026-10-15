import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "PandaMesh — Trusted Agent Work & Payment",
  description: "Plan, verify and settle AI-agent work through a cryptographic escrow simulation.",
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
