import type { Metadata } from "next";
import { Geist } from "next/font/google";
import { Nav } from "@/components/nav";
import "./globals.css";

const geist = Geist({ subsets: ["latin", "latin-ext"], variable: "--font-geist" });

export const metadata: Metadata = { title: "Document Intelligence", description: "Read, check and search business documents" };

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={geist.variable}>
      <body className="min-h-dvh font-sans antialiased">
        <Nav />
        <main className="mx-auto max-w-7xl px-4 pt-8 pb-20 sm:px-6">{children}</main>
      </body>
    </html>
  );
}
