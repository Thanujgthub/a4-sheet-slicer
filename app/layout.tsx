import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Sheet Slicer",
  description: "Turn long cheatsheet PDFs into clean A4 printable pages."
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
