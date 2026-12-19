import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Civic Invoice Review — Accounts Payable Prototype",
  description:
    "Human-in-the-loop invoice extraction and validation prototype for a city council accounts team.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen font-sans">{children}</body>
    </html>
  );
}
