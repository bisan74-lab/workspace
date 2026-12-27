"use client";

import ErrorPage from "./error";
import "./globals.css";

// 틀(`layout.tsx`)까지 깨진 때의 화면(W-18). 틀을 대신하므로 언어, 글꼴, 배색을 스스로 갖춘다. 글은 `error.tsx`와 같다.

export default function GlobalError() {
  return (
    <html lang="ko">
      <body className="flex min-h-dvh flex-col bg-white text-neutral-900 antialiased dark:bg-neutral-950 dark:text-neutral-100">
        <ErrorPage />
      </body>
    </html>
  );
}
