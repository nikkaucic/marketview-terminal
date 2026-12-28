import "./globals.css";
import "./marketview.css";

import localFont from "next/font/local";

// Inter (variable, with the optical-size axis: 30-36px prices get the display
// cut, 12-14px labels the text cut, from one file) for words and figures, set
// with tabular numbers; Geist Mono where the system shows its work (contract
// ids, hashes). Both self-hosted from app/fonts, so the page makes no request
// to a font host and the build needs no network.
const sans = localFont({
  src: [{ path: "./fonts/inter-latin-opsz-normal.woff2", weight: "100 900", style: "normal" }],
  variable: "--font-sans", display: "swap",
  fallback: ["system-ui", "Segoe UI", "Helvetica Neue", "Arial", "sans-serif"],
});
const mono = localFont({
  src: [
    { path: "./fonts/geist-mono-latin-400-normal.woff2", weight: "400", style: "normal" },
    { path: "./fonts/geist-mono-latin-500-normal.woff2", weight: "500", style: "normal" },
    { path: "./fonts/geist-mono-latin-600-normal.woff2", weight: "600", style: "normal" },
  ],
  variable: "--font-mono", display: "swap",
  fallback: ["ui-monospace", "SF Mono", "Menlo", "Consolas", "monospace"],
});

export const metadata = {
  metadataBase: new URL("https://marketview-terminal.vercel.app"),
  title: "MarketView",
  description:
    "MarketView: what to buy now, what to wait for, what to close — an AI PM " +
    "desk's calls on a quant-screened core book, with the levels, a paper book " +
    "and a sealed record behind every call.",
  openGraph: {
    title: "MarketView",
    siteName: "MarketView",
    url: "https://marketview-terminal.vercel.app",
    type: "website",
    description:
      "What to buy now, what to wait for, what to close: an AI PM desk's calls " +
      "on a quant-screened core book, with a paper book and a sealed record.",
  },
  // The card image comes from app/opengraph-image.tsx and app/twitter-image.tsx
  // (Next adds og:image / twitter:image and their sizes automatically).
  twitter: {
    card: "summary_large_image",
    title: "MarketView",
    description:
      "What to buy now, what to wait for, what to close: an AI PM desk's calls " +
      "on a quant-screened core book, with a paper book and a sealed record.",
  },
  robots: { index: false, follow: false },
};

export const viewport = { width: "device-width", initialScale: 1, themeColor: "#FFFFFF", colorScheme: "light" };

export default function RootLayout({ children }) {
  return (
    <html lang="en" className={`${sans.variable} ${mono.variable}`}>
      <body>{children}</body>
    </html>
  );
}
