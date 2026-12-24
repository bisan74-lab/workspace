import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "페이지를 찾을 수 없습니다",
};

export default function NotFound() {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col items-center justify-center gap-3 px-6 py-16 text-center">
      <h1 className="text-2xl font-bold tracking-tight">
        페이지를 찾을 수 없습니다
      </h1>
      <p className="text-base text-neutral-600 dark:text-neutral-400">
        주소가 바뀌었거나 없는 페이지입니다.
      </p>
      <Link
        href="/"
        className="mt-3 inline-flex min-h-12 items-center justify-center rounded-lg bg-neutral-900 px-6 text-base font-semibold text-white dark:bg-neutral-100 dark:text-neutral-900"
      >
        홈으로 가기
      </Link>
    </main>
  );
}
