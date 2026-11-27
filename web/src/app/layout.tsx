import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "Tradebook — Wholesale CRM",
    template: "%s · Tradebook",
  },
  description:
    "Wholesale business management CRM with read-only Innoventry sync, receivables, dispatch and reporting.",
  applicationName: "Tradebook",
};

export const viewport: Viewport = {
  themeColor: "#08211e",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
