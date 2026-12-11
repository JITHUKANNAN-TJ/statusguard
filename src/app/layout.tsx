import type { Metadata, Viewport } from "next";
import Script from "next/script";
import { Geist, Geist_Mono, Roboto } from "next/font/google";
import "./globals.css";

/**
 * React reveals server-streamed content (`div[id^="S:"]` hidden segments)
 * through `$RC` → `requestAnimationFrame` → `$RV`. rAF does not fire while a
 * tab is not painting (background tab, throttled/hidden window), which can
 * leave pages stuck on their static shell. This timer-based fallback drains
 * the same `$RB` queue React uses, and — as a side effect of running `$RV`
 * once — switches all later reveals to React's setTimeout path so streamed
 * content always appears even without animation frames.
 */
const revealFallback = `(function () {
  var tries = 0;
  var iv = setInterval(function () {
    tries++;
    try {
      var rb = window.$RB;
      if (rb && rb.length && typeof window.$RV === "function") window.$RV(rb);
      if (typeof window.$RT === "number" && (!rb || !rb.length)) {
        clearInterval(iv);
        return;
      }
    } catch (e) {}
    if (tries >= 240) clearInterval(iv);
  }, 250);
})();`;

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

// Used by the ops-console map chrome (Google-style presentation).
const roboto = Roboto({
  variable: "--font-roboto",
  subsets: ["latin"],
  weight: ["400", "500", "700"],
});

export const metadata: Metadata = {
  title: {
    default: "StatusGuard — Verified Delivery Status",
    template: "%s · StatusGuard",
  },
  description:
    "Real-time validation pipeline that ensures every delivery status code is accurate, verifiable, and updated only at the consignee's doorstep.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} ${roboto.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        <Script
          id="sg-reveal-fallback"
          strategy="beforeInteractive"
          dangerouslySetInnerHTML={{ __html: revealFallback }}
        />
        {children}
      </body>
    </html>
  );
}
