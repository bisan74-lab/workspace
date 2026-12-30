import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AccessBadge } from "@/app/_components/access-badge";
import { Breadcrumb } from "@/app/_components/breadcrumb";
import { PageTitle } from "@/app/_components/page-title";
import { NOT_SOLD } from "@/app/_components/pass-guide";
import {
  examPath,
  examTitle,
  examTrail,
  findExam,
  listExams,
  pageMetadata,
  passingLabel,
  passRounds,
  questionCountLabel,
  recordPath,
  roundPath,
  roundTitle,
} from "@/lib/exams";

// 종목 홈 `/<종목>`. 공개 회차가 있는 종목만 빌드 때 미리 만들고, 목록에 없는 주소는 404다.
export const dynamicParams = false;

export function generateStaticParams() {
  return listExams().map((exam) => ({ exam: exam.id }));
}

export async function generateMetadata(props: PageProps<"/[exam]">): Promise<Metadata> {
  const { exam: examId } = await props.params;
  const exam = findExam(examId);
  if (exam === null) return {};
  const title = examTitle(exam);
  return pageMetadata(examPath(exam.id), {
    title,
    description: `${title}의 회차 목록과 합격 기준`,
  });
}

export default async function ExamPage(props: PageProps<"/[exam]">) {
  const { exam: examId } = await props.params;
  const exam = findExam(examId);
  if (exam === null) notFound();

  return (
    <main className="mx-auto flex w-full max-w-page flex-1 flex-col gap-6 px-5 py-6 break-keep">
      <Breadcrumb trail={examTrail(exam)} />
      <header className="flex flex-col gap-2">
        <PageTitle title={examTitle(exam)} onlyStage={exam.onlyStage} />
        <p className="text-sm leading-relaxed text-neutral-700 dark:text-neutral-300">
          {`합격 기준: ${passingLabel(exam.passing)}`}
        </p>
        <Link
          href={recordPath(exam.id)}
          prefetch={false}
          className="mt-1 flex min-h-12 items-center justify-center rounded-lg border border-neutral-500 px-4 text-base font-semibold active:bg-neutral-100 dark:border-neutral-400 dark:active:bg-neutral-900"
        >
          학습 기록과 오답노트
        </Link>
      </header>
      <section aria-labelledby="rounds-heading" className="flex flex-col gap-3">
        <h2
          id="rounds-heading"
          className="text-sm font-semibold text-neutral-600 dark:text-neutral-400"
        >
          회차
        </h2>
        {passRounds(exam).length === 0 ? null : <p className="text-sm leading-relaxed">{NOT_SOLD}</p>}
        <ol className="flex flex-col gap-3">
          {exam.rounds.map((round) => (
            <li key={round.year}>
              <Link
                href={roundPath(round)}
                className="flex min-h-16 flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-xl border border-neutral-300 px-4 py-3 active:bg-neutral-100 dark:border-neutral-700 dark:active:bg-neutral-900"
              >
                <span className="flex flex-col gap-0.5">
                  <span className="text-lg font-semibold">{roundTitle(round)}</span>
                  <span className="text-sm text-neutral-600 dark:text-neutral-400">
                    {questionCountLabel(round.questionCount)}
                  </span>
                </span>
                <AccessBadge round={round} />
              </Link>
            </li>
          ))}
        </ol>
      </section>
    </main>
  );
}
