import type { Metadata } from "next";
import Link from "next/link";
import { examPath, listExams, pageMetadata, roundCountLabel } from "@/lib/exams";
import { SITE_DESCRIPTION, SITE_NAME } from "@/lib/site";

export function generateMetadata(): Metadata {
  return pageMetadata("/", { title: { absolute: SITE_NAME }, description: SITE_DESCRIPTION });
}

export default function HomePage() {
  const exams = listExams();

  if (exams.length === 0) {
    return (
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col items-center justify-center gap-3 px-5 py-16 text-center">
        <h1 className="text-2xl font-bold tracking-tight">{SITE_NAME}</h1>
        <p className="text-base text-neutral-600 dark:text-neutral-400">
          준비 중입니다.
        </p>
      </main>
    );
  }

  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-6 px-5 py-10 break-keep">
      <h1 className="text-2xl font-bold tracking-tight">{SITE_NAME}</h1>
      <section aria-labelledby="exams-heading" className="flex flex-col gap-3">
        <h2
          id="exams-heading"
          className="text-sm font-semibold text-neutral-600 dark:text-neutral-400"
        >
          종목
        </h2>
        <ul className="flex flex-col gap-3">
          {exams.map((exam) => (
            <li key={exam.id}>
              <Link
                href={examPath(exam.id)}
                className="flex min-h-16 items-center justify-between gap-3 rounded-xl border border-neutral-300 px-4 py-3 active:bg-neutral-100 dark:border-neutral-700 dark:active:bg-neutral-900"
              >
                <span className="text-lg font-semibold">{exam.name}</span>
                <span className="shrink-0 text-sm text-neutral-600 dark:text-neutral-400">
                  {roundCountLabel(exam.rounds.length)}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}
