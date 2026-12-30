import type { Metadata } from "next";
import Link from "next/link";
import { Ongoing } from "@/app/_components/cbt/ongoing";
import { accessOf, examPath, listExams, onlyStageLabel, pageMetadata, type PublicExam, roundCountLabel } from "@/lib/exams";
import { SITE_DESCRIPTION, SITE_NAME } from "@/lib/site";

export function generateMetadata(): Metadata {
  return pageMetadata("/", { title: { absolute: SITE_NAME }, description: SITE_DESCRIPTION });
}

/** 풀 수 있는 회차의 수(무료와 이용권). 이용권이 있어도 열리지 않는 회차를 세면 부풀린 말이 된다. */
function openCount(exam: PublicExam): number {
  return exam.rounds.filter((round) => accessOf(round) !== "unopened").length;
}

export default function HomePage() {
  const exams = listExams();

  if (exams.length === 0) {
    return (
      <main className="mx-auto flex w-full max-w-page flex-1 flex-col items-center justify-center gap-3 px-5 py-16 text-center">
        <h1 className="text-2xl font-bold tracking-tight">{SITE_NAME}</h1>
        <p className="text-base text-neutral-600 dark:text-neutral-400">
          준비 중입니다.
        </p>
      </main>
    );
  }

  return (
    <main className="mx-auto flex w-full max-w-page flex-1 flex-col gap-6 px-5 py-10 break-keep">
      <header className="flex flex-col gap-2">
        <h1 className="text-2xl font-bold tracking-tight">{SITE_NAME}</h1>
        <p className="leading-relaxed text-neutral-700 dark:text-neutral-300">{SITE_DESCRIPTION}</p>
      </header>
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
                className="flex min-h-16 flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-xl border border-neutral-300 px-4 py-3 wrap-anywhere active:bg-neutral-100 dark:border-neutral-700 dark:active:bg-neutral-900"
              >
                {exam.onlyStage === undefined ? (
                  <span className="text-lg font-semibold">{exam.name}</span>
                ) : (
                  <span className="flex flex-col gap-0.5">
                    <span className="text-lg font-semibold">{exam.name}</span>
                    <span className="text-sm text-neutral-600 dark:text-neutral-400">{onlyStageLabel(exam.onlyStage)}</span>
                  </span>
                )}
                <span className="shrink-0 text-sm text-neutral-600 dark:text-neutral-400">
                  {roundCountLabel(openCount(exam))}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </section>
      <Ongoing exams={exams} />
    </main>
  );
}
