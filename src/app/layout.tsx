import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Process OS",
  description: "Describe a business process in natural language and get a live process graph.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="antialiased">{children}</body>
    </html>
  );
}
