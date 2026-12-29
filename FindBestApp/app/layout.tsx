import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { REGISTER_WORKER } from "@/lib/offline";
import { OFFLINE_ENABLED, SITE_DESCRIPTION, SITE_NAME } from "@/lib/site";
import { SiteFooter } from "./_components/site-footer";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: SITE_NAME,
    template: `%s | ${SITE_NAME}`,
  },
  description: SITE_DESCRIPTION,
};

// 주소창과 상태 줄의 색. 아래 body의 바탕(white, neutral-950)과 같다.
export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#0a0a0a" },
  ],
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="ko">
      <body className="flex min-h-dvh flex-col bg-white text-neutral-900 antialiased dark:bg-neutral-950 dark:text-neutral-100">
        {children}
        <SiteFooter />
        {OFFLINE_ENABLED && <script dangerouslySetInnerHTML={{ __html: REGISTER_WORKER }} />}
      </body>
    </html>
  );
}
