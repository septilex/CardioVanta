import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { SiteHeader } from "../components/shell/SiteHeader";
import { SiteFooter } from "../components/shell/SiteFooter";
import "../styles/tokens.css";
import "../styles/base.css";
import "../styles/components.css";
import "../styles/shell.css";
import "../styles/pages.css";

const inter = localFont({
  src: [
    { path: "../../public/fonts/Inter-Regular.woff2", weight: "400", style: "normal" },
    { path: "../../public/fonts/Inter-Medium.woff2", weight: "500", style: "normal" },
    { path: "../../public/fonts/Inter-SemiBold.woff2", weight: "600", style: "normal" },
    { path: "../../public/fonts/Inter-Bold.woff2", weight: "700", style: "normal" },
  ],
  variable: "--cv-font-inter",
  display: "swap",
});

const newsreader = localFont({
  src: [{ path: "../../public/fonts/Newsreader-Bold.woff2", weight: "700", style: "normal" }],
  variable: "--cv-font-newsreader",
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: "CardioVanta | Calibrated, explainable cardiovascular intelligence",
    template: "%s | CardioVanta",
  },
  description:
    "A research platform for calibrated, explainable cardiovascular machine learning. Its assessment estimates the probability of existing significant obstructive coronary artery disease; it is not a diagnosis or a prediction of future events.",
};

export const viewport: Viewport = {
  themeColor: "#f6f3ee",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${inter.variable} ${newsreader.variable}`}>
      <body>
        <a className="cv-skip" href="#main">
          Skip to content
        </a>
        <SiteHeader />
        <main id="main" tabIndex={-1}>
          {children}
        </main>
        <SiteFooter />
      </body>
    </html>
  );
}
