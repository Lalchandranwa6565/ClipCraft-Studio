import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { AuthProvider } from "./lib/auth-context";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "ClipCraft Studio — Make a little video. Make a big impression.",
  description:
    "Turn your app into a scroll-stopping promo video with beginner-friendly tools, ready-made templates, and in-browser exports.",
  metadataBase: new URL(process.env.APP_BASE_URL || "https://clipcraft.studio"),
  openGraph: {
    type: "website",
    siteName: "ClipCraft Studio",
    title: "ClipCraft Studio — Make a little video. Make a big impression.",
    description:
      "Turn your app into a scroll-stopping promo video with beginner-friendly tools, ready-made templates, and in-browser exports.",
    images: [{ url: "/opengraph-image", width: 1200, height: 630, alt: "ClipCraft Studio video creation workspace" }],
  },
  twitter: {
    card: "summary_large_image",
    title: "ClipCraft Studio — Make a little video. Make a big impression.",
    description:
      "Turn your app into a scroll-stopping promo video with beginner-friendly tools, ready-made templates, and in-browser exports.",
    images: ["/opengraph-image"],
  },
  icons: { icon: "/favicon.ico" },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col"><AuthProvider>{children}</AuthProvider></body>
    </html>
  );
}
