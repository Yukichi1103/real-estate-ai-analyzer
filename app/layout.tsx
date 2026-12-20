import type { Metadata, Viewport } from "next";
import "./globals.css";
import "./market.css";
import "./report.css";
import "./documents.css";
import "./fixes.css";
import "./phase2.css";
import "./premium.css";
import "./focus.css";

export const metadata: Metadata = { title: "Real Estate AI Analyzer", description: "公開データに基づく不動産仕入れ分析" };
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#0b3b35" };
export default function Layout({ children }: { children: React.ReactNode }) {
  return <html lang="ja"><body>{children}</body></html>;
}
