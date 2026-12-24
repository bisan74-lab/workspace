import { SITE_NAME } from "@/lib/site";

export default function HomePage() {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col items-center justify-center gap-3 px-6 py-16 text-center">
      <h1 className="text-2xl font-bold tracking-tight">{SITE_NAME}</h1>
      <p className="text-base text-neutral-600 dark:text-neutral-400">
        준비 중입니다.
      </p>
    </main>
  );
}
